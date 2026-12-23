import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {DEV_STAFF_PROFILES} from '../api/client/fixtures';
import type {ApplicationIntakeSnapshot, StaffSession, UploadedFileSlotRecord} from '../api/contracts/types';
import {adminApi, companySubmissionFixture} from '../api/endpoints/adminApi';
import {createEmptyApplicantSlot} from '../features/bangladesh/companyBatchState';
import {reviewCompanySubmission} from '../features/bangladesh/companySubmission';
import {OW14_REQUIRED_FM05_FIELD_IDS, validateFullApplicationIntake} from '../utilities/validation';
function buildValidSnapshot(
  overrides: Partial<ApplicationIntakeSnapshot> = {},
): ApplicationIntakeSnapshot {
  return {
    destinationCountry: 'Serbia',
    serviceType: 'Serbia Employment Verification',
    employmentBasis: 'Direct Employer Contract',
    givenNames: 'Tahmidul',
    surname: 'Karim',
    surnameAtBirth: '',
    nameInBangla: 'তাহমিদুল করিম',
    dateOfBirth: '1994-06-15',
    placeOfBirth: 'Dhaka',
    countryOfBirth: 'Bangladesh',
    currentNationalities: 'Bangladeshi',
    nationalityAtBirth: 'Bangladeshi',
    passportType: 'ORDINARY',
    otherPassportType: '',
    passportNumber: 'BA8899001',
    passportIssuingCountry: 'Bangladesh',
    passportIssuingAuthority: 'DIP Dhaka',
    placeOfPassportIssue: 'Dhaka',
    passportIssueDate: '2023-02-10',
    passportExpiryDate: '2033-02-09',
    contactRoute: 'PHONE',
    applicantMobile: '+8801711998877',
    applicantEmail: 'tahmidul.test@oneworldbd.test',
    addressCountry: 'Bangladesh',
    division: 'Dhaka',
    district: 'Dhaka',
    addressType: 'RESIDENTIAL',
    postalCode: '1213',
    addressLine: 'House 21, Road 8, Banani, Dhaka',
    employerLegalName: 'Dunav Build d.o.o.',
    employerRegistrationNumber: 'APR-4411223',
    employerTaxIdentifier: 'PIB-109988776',
    employerRegisteredAddress: 'Bulevar Mihajla Pupina 14, Belgrade',
    employerContactPerson: 'Milan Jovanovic',
    employerContactPhone: '+381115550101',
    employerContactEmail: 'hr@dunavbuild.test',
    jobTitle: 'Site Electrician',
    monthlySalary: '760',
    salaryCurrency: 'EUR',
    representativeActing: false,
    applicationComments: 'Walk-in or grouped verification intake test',
    ...overrides,
  };
}

function buildRequiredDocs(prefix = 'doc'): UploadedFileSlotRecord[] {
  return OW14_REQUIRED_FM05_FIELD_IDS.map((fieldId, idx) => ({
    fileId: `file-${prefix}-${idx + 1}`,
    linkId: `link-${prefix}-${idx + 1}`,
    fieldId,
    labelEn: fieldId,
    labelBn: fieldId,
    fileName: `${prefix}-${fieldId.toLowerCase()}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: 180_000,
    sha256: `sha256:${prefix}-${fieldId}`,
    uploadedAt: '2026-12-21T10:00:00Z',
    uploadedBy: 'Farhana Rahman',
    status: 'ATTACHED',
  }));
}

function getProfile(role: StaffSession['activeRole']): StaffSession {
  const found = DEV_STAFF_PROFILES.find((p) => p.activeRole === role);
  if (found) return found;
  const bdLead = DEV_STAFF_PROFILES[0];
  return {
    ...bdLead,
    staffId: `stf-test-${role.toLowerCase()}`,
    activeRole: role,
    authorizedRoles: [role],
    office: role.startsWith('RS_') ? 'RS' : role === 'SUPER_ADMIN' ? 'GLOBAL' : 'BD',
  };
}


const actor = getProfile('BD_INTAKE');
const slots = (count: number) => Array.from({length: count}, (_, i) => createEmptyApplicantSlot({
  slotId: 'slot-' + (i + 1),
  snapshot: buildValidSnapshot({givenNames: ['Nasrin','Awlad','Rafi','Mina'][i] ?? 'Applicant', passportNumber: 'BA889900' + i}),
  documents: buildRequiredDocs('applicant-' + i), consentAccepted: true,
}));
const review = (s: ReturnType<typeof slots>) => reviewCompanySubmission(s, x =>
  validateFullApplicationIntake(x.snapshot,x.documents,x.consentAccepted).valid);
const finalize = (s: ReturnType<typeof slots>, submissionId: string) =>
  companySubmissionFixture.finalize({submissionId, companyId:'comp-dhaka-01', companyName:'Padma', slots:s, actor});
const pay = (submissionId: string, requestKey: string, outcome: 'PAID'|'PENDING'|'FAILED') =>
  companySubmissionFixture.pay({submissionId,requestKey,outcome,channel:'ONLINE',
    methodGroup:'MOBILE_BANKING',selectedMethod:'bKash (Simulated)',actor});

for (const count of [1,2,3,4]) test('review and lock all ' + count + ' applicants', async () => {
  const s=slots(count), id='SUB-'+randomUUID();
  assert.equal(review(s).totalBdt,5500*count);
  assert.equal(review(s).completed,count);
  const cases=await finalize(s,id);
  assert.equal(cases.length,count);
  assert.equal(new Set(cases.map(c=>c.caseId)).size,count);
  assert.ok(cases.every(c=>c.locked && c.companySubmissionId===id));
  assert.equal((await finalize(s,id)).length,count);
  const paid=await pay(id,randomUUID(),'PAID');
  assert.ok(paid.every(c=>c.paidStatus==='PAID' && c.paymentHistory.filter(p=>p.status==='PAID').length===1));
  assert.equal(new Set(paid.map(c=>c.paymentHistory[0].receiptReference)).size,count);
  assert.ok(paid.every(c=>c.simulationCitizenAccess?.caseId===c.caseId));
  const replay=await pay(id,randomUUID(),'PAID');
  assert.ok(replay.every(c=>c.paymentHistory.filter(p=>p.status==='PAID').length===1));
});

test('adding, removing, missing consent and duplicate passports update review', async () => {
  const s=slots(3);
  assert.equal(review(s).totalBdt,16500);
  assert.equal(review(s.slice(0,2)).totalBdt,11000);
  s[1].consentAccepted=false;
  assert.equal(review(s).pending,1);
  assert.equal(review(s).canFinalize,false);
  await assert.rejects(finalize(s,'SUB-'+randomUUID()),/VALIDATION_FAILED/);
  s[1].consentAccepted=true;
  s[1].snapshot.passportNumber=s[0].snapshot.passportNumber;
  assert.equal(review(s).canFinalize,false);
  await assert.rejects(finalize(s,'SUB-'+randomUUID()),/VALIDATION_FAILED/);
});

test('pending, cancellation, failed retry and successful settlement', async () => {
  const id='SUB-'+randomUUID();
  await finalize(slots(2),id);
  const key=randomUUID();
  const pending=await pay(id,key,'PENDING');
  assert.ok(pending.every(c=>c.paidStatus==='PENDING'));
  assert.ok((await pay(id,key,'PENDING')).every(c=>c.paymentHistory.length===1));
  await assert.rejects(pay(id,randomUUID(),'PAID'),/PAYMENT_PENDING/);
  await assert.rejects(pay(id,key,'PAID'),/IDEMPOTENCY_CONFLICT/);
  assert.ok((await companySubmissionFixture.cancelPending(id,actor)).every(c=>c.paidStatus==='UNPAID'));
  assert.ok((await pay(id,randomUUID(),'FAILED')).every(c=>c.paidStatus==='FAILED'));
  assert.ok((await pay(id,randomUUID(),'PAID')).every(c=>c.paidStatus==='PAID'));
});

test('concurrent submissions cannot create duplicate cases', async () => {
  const id='SUB-'+randomUUID(), s=slots(2);
  const results=await Promise.allSettled([finalize(s,id),finalize(s,id)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(companySubmissionFixture.read(id,actor).length,2);
});

test('saved group resumes with stable cases and removes withdrawn drafts before locking', async () => {
  const id='SUB-'+randomUUID(), s=slots(3);
  const saved=await companySubmissionFixture.save({submissionId:id,companyId:'comp-dhaka-01',companyName:'Padma',slots:s,actor});
  const restored=s.map(slot=>{
    const record=saved.find(c=>c.companyApplicantSlotId===slot.slotId)!;
    return {...slot,draftCaseId:record.caseId,draftRecord:record};
  });
  const locked=await finalize(restored.slice(0,2),id);
  assert.equal(locked.length,2);
  assert.equal(companySubmissionFixture.read(id,actor).length,2);
  const paid=await pay(id,randomUUID(),'PAID');
  assert.equal(paid.length,2);
  assert.ok(paid.every(c=>c.paidStatus==='PAID'));
});

test('each company applicant appears in the queue through submission and payment states', async () => {
  const id='SUB-'+randomUUID(), s=slots(3);
  const saved=await companySubmissionFixture.save({submissionId:id,companyId:'comp-dhaka-01',companyName:'Padma',slots:s,actor});
  const restored=s.map(slot=>{
    const record=saved.find(c=>c.companyApplicantSlotId===slot.slotId)!;
    return {...slot,draftCaseId:record.caseId,draftRecord:record};
  });
  const queue=async (status?: 'DRAFT'|'AWAITING_PAYMENT'|'PENDING_REVIEW'|'READY_FOR_TRANSFER') =>
    (await adminApi.getBangladeshQueue({page:0,pageSize:200,reviewStatus:status ?? 'ALL'})).data!.queue.items;
  for (const c of saved) {
    const row=(await queue('DRAFT')).find(r=>r.caseId===c.caseId);
    assert.equal(row?.paidStatus,'UNPAID');
    assert.equal(row?.applicantName,c.applicantName);
  }
  const locked=await finalize(restored,id);
  for (const c of locked) {
    const row=(await queue('AWAITING_PAYMENT')).find(r=>r.caseId===c.caseId);
    assert.equal(row?.paidStatus,'UNPAID');
  }
  await pay(id,randomUUID(),'PENDING');
  for (const c of locked) assert.equal((await queue()).find(r=>r.caseId===c.caseId)?.paidStatus,'PENDING');
  await companySubmissionFixture.cancelPending(id,actor);
  await pay(id,randomUUID(),'FAILED');
  for (const c of locked) assert.equal((await queue()).find(r=>r.caseId===c.caseId)?.paidStatus,'FAILED');
  const paid=await pay(id,randomUUID(),'PAID');
  const firstPage=(await adminApi.getBangladeshQueue({page:0,pageSize:20})).data!.queue.items;
  for (const c of paid) {
    const row=firstPage.find(r=>r.caseId===c.caseId);
    assert.ok(row, 'new submission must appear on the first page');
    assert.equal(row.paidStatus,'PAID');
    assert.equal(row.reviewStatus,c.reviewStatus);
    assert.ok(['PENDING_REVIEW','READY_FOR_TRANSFER'].includes(row.reviewStatus));
    const searched=(await adminApi.getBangladeshQueue({page:0,pageSize:20,search:c.reference})).data!.queue.items;
    assert.equal(searched.length,1);
    assert.equal(searched[0].caseId,c.caseId);
  }
});

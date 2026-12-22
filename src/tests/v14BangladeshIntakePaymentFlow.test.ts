import assert from 'node:assert/strict';
import test from 'node:test';
import { OwbdApiError } from '../api/client/apiClient';
import { DEV_STAFF_PROFILES } from '../api/client/fixtures';
import type {
  ApplicationIntakeSnapshot,
  StaffSession,
  UploadedFileSlotRecord,
} from '../api/contracts/types';
import { adminApi } from '../api/endpoints/adminApi';
import {
  buildPerApplicantFeeBreakdown,
  buildSerbiaHandoffProjection,
  evaluatePaymentSettlementGuard,
  filterAndPaginateRoster,
  formatSyntheticDemoCode,
  getAuthorizedSimulationAccessForCase,
  SERBIA_DOWNSTREAM_SEQUENCE,
  summarizeDocumentSlots,
} from '../features/bangladesh/intakePaymentRules';
import { TRANSLATIONS } from '../localization/translations';
import {
  OW14_REQUIRED_FM05_FIELD_IDS,
  validateFullApplicationIntake,
} from '../utilities/validation';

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

test('Pure rules: sequential demo codes, fee breakdown, doc summary, and Serbia 7-stage sequence', () => {
  assert.equal(formatSyntheticDemoCode(1), '111111');
  assert.equal(formatSyntheticDemoCode(2), '222222');
  assert.equal(formatSyntheticDemoCode(3), '333333');

  const breakdown = buildPerApplicantFeeBreakdown({
    caseId: 'case-bd-x1',
    reference: 'OWBD-2026-00999',
    applicantName: 'Nadia Islam',
    submissionMode: 'INDIVIDUAL_WALK_IN',
    submittingCompanyName: null,
    recruitingAgencyName: null,
    employerDeclaredName: 'Belgrade Steel d.o.o.',
    amountBdt: 5500,
  });
  assert.equal(breakdown.totalBdt, 5500);
  assert.equal(
    breakdown.lineItems.reduce((sum, item) => sum + item.amountBdt, 0),
    5500,
  );
  assert.equal(breakdown.submittingCompanyName, null);

  const partialDocs = buildRequiredDocs('p1').slice(0, 5);
  const partialSummary = summarizeDocumentSlots(partialDocs);
  assert.equal(partialSummary.requiredAttached, 5);
  assert.equal(partialSummary.allRequiredPresent, false);

  const fullSummary = summarizeDocumentSlots(buildRequiredDocs('p2'));
  assert.equal(fullSummary.requiredAttached, 6);
  assert.equal(fullSummary.allRequiredPresent, true);

  assert.equal(SERBIA_DOWNSTREAM_SEQUENCE.length, 7);
  assert.deepEqual(
    SERBIA_DOWNSTREAM_SEQUENCE.map((s) => s.stageKey),
    [
      'PHYSICAL',
      'LEGAL',
      'FINAL',
      'PENDING_REFERRAL',
      'TRANSLATION',
      'MINISTRY_SIM',
      'RELEASE_5_COPY',
    ],
  );
});

test('Step-3 intake validation enforces exact 6 required document slots and preserves 2 optional slots', () => {
  const snapshot = buildValidSnapshot();
  const fiveDocs = buildRequiredDocs('incomplete').slice(0, 5); // missing OW14-F02
  const failRes = validateFullApplicationIntake(snapshot, fiveDocs, true, 3);
  assert.equal(failRes.valid, false);
  assert.ok(failRes.errors['OW14-F02']);

  const sixDocs = buildRequiredDocs('complete');
  const passRes = validateFullApplicationIntake(snapshot, sixDocs, true, 3);
  assert.equal(passRes.valid, true);
});

test('Walk-in individual flow: version history, payment failure + retry, idempotency, single receipt, demo code & Serbia handoff', async () => {
  const bdLead = getProfile('BD_LEAD');
  const queueBefore = await adminApi.getBangladeshQueue({ page: 0, pageSize: 200 });
  const initialTotal = queueBefore.data?.queue.total ?? 0;

  const snapV1 = buildValidSnapshot({
    givenNames: 'Arif',
    surname: 'Hossain',
    passportNumber: 'WA1234567',
  });
  const docs = buildRequiredDocs('walkin-1');

  const draft1 = await adminApi.saveAssistedDraft({
    snapshot: snapV1,
    documents: docs,
    submissionMode: 'INDIVIDUAL_WALK_IN',
    submittingCompanyId: null,
    submittingCompanyName: null,
    recruitingAgencyName: 'Direct Applicant Desk',
    actor: bdLead,
  });
  assert.ok(draft1.data);
  const caseId = draft1.data.caseId;
  assert.equal(draft1.data.submissionMode, 'INDIVIDUAL_WALK_IN');
  assert.equal(draft1.data.accountType, 'INDIVIDUAL');
  assert.equal(draft1.data.submittingCompanyId, null);
  assert.equal(draft1.data.versionHistory?.length, 1);
  assert.equal(draft1.data.versionHistory?.[0].versionNumber, 1);

  // Edit draft -> preserves v1 in versionHistory and creates v2
  const snapV2 = buildValidSnapshot({
    givenNames: 'Arif',
    surname: 'Hossain Chowdhury',
    passportNumber: 'WA1234567',
  });
  const draft2 = await adminApi.saveAssistedDraft({
    caseId,
    expectedRevision: draft1.data.revision,
    snapshot: snapV2,
    documents: docs,
    submissionMode: 'INDIVIDUAL_WALK_IN',
    actor: bdLead,
  });
  assert.equal(draft2.data?.applicationVersion, 2);
  assert.equal(draft2.data?.versionHistory?.length, 2);
  assert.equal(draft2.data?.versionHistory?.[0].snapshotCopy?.surname, 'Hossain');
  assert.equal(draft2.data?.versionHistory?.[1].snapshotCopy?.surname, 'Hossain Chowdhury');

  // Finalize & lock -> preserves FINALIZED_LOCKED entry + per-applicant fee breakdown
  const finalized = await adminApi.finalizeAssistedApplication({
    caseId,
    expectedRevision: draft2.data?.revision,
    snapshot: snapV2,
    documents: docs,
    consentAccepted: true,
    submissionMode: 'INDIVIDUAL_WALK_IN',
    actor: bdLead,
  });
  assert.equal(finalized.data?.locked, true);
  assert.equal(finalized.data?.feeBreakdown?.totalBdt, 5500);
  assert.equal(finalized.data?.versionHistory?.length, 4);
  assert.equal(finalized.data?.versionHistory?.[3].eventType, 'FINALIZED_LOCKED');

  // Simulated FAILED attempt -> zero receipt, zero demo code
  const failedPay = await adminApi.createAndSimulatePayment({
    caseId,
    channel: 'ONLINE',
    methodGroup: 'MOBILE_BANKING',
    selectedMethod: 'bKash',
    outcome: 'FAILED',
    actor: bdLead,
  });
  assert.equal(failedPay.data?.paidStatus, 'FAILED');
  assert.equal(failedPay.data?.paymentHistory[0].receiptReference, null);
  assert.equal(failedPay.data?.simulationCitizenAccess, null);

  const deniedSimBeforePaid = await adminApi.getSimulationCitizenAccess(caseId, bdLead);
  assert.equal(deniedSimBeforePaid.data, null);

  // Retry with PAID + idempotency key -> single receipt, sequential demo code, notification preview, Serbia handoff queued
  const settleKey = `settle-walkin-${Date.now()}`;
  const paidRes = await adminApi.createAndSimulatePayment({
    caseId,
    channel: 'ONLINE',
    methodGroup: 'MOBILE_BANKING',
    selectedMethod: 'bKash',
    outcome: 'PAID',
    idempotencyKey: settleKey,
    actor: bdLead,
  });
  assert.equal(paidRes.data?.paidStatus, 'PAID');
  const paidReceipts = paidRes.data?.paymentHistory.filter(
    (p) => p.status === 'PAID' && p.receiptReference,
  );
  assert.equal(paidReceipts?.length, 1);

  const issuedCode = paidRes.data?.simulationCitizenAccess?.demoLoginCode ?? '';
  assert.match(issuedCode, /^\d{6}$/);
  assert.equal(
    paidRes.data?.simulationCitizenAccess?.notificationPreview.receiptReference,
    paidReceipts?.[0].receiptReference,
  );
  assert.match(
    paidRes.data?.simulationCitizenAccess?.notificationPreview.simulationDisclaimer ?? '',
    /no real SMS or email/i,
  );

  // Scoped retrieval succeeds ONLY when viewing this exact caseId
  const scoped = await adminApi.getSimulationCitizenAccess(caseId, bdLead);
  assert.equal(scoped.data?.demoLoginCode, issuedCode);

  const crossCaseCheck = getAuthorizedSimulationAccessForCase({
    targetCaseId: caseId,
    viewingCaseId: 'case-bd-other',
    caseRecord: paidRes.data ?? null,
    actor: bdLead,
  });
  assert.equal(crossCaseCheck, null);

  // Serbia handoff projection shows queued for Serbia
  const handoff = buildSerbiaHandoffProjection(paidRes.data!);
  assert.equal(handoff.eligibleForSerbiaQueue, true);
  assert.equal(handoff.queueState, 'QUEUED_FOR_HANDOFF');

  // Idempotent replay with same key -> returns existing state with STILL 1 receipt
  const replayRes = await adminApi.createAndSimulatePayment({
    caseId,
    channel: 'ONLINE',
    methodGroup: 'MOBILE_BANKING',
    selectedMethod: 'bKash',
    outcome: 'PAID',
    idempotencyKey: settleKey,
    actor: bdLead,
  });
  assert.equal(
    replayRes.data?.paymentHistory.filter((p) => p.status === 'PAID').length,
    1,
  );

  // Duplicate settlement attempt with NEW key -> blocked with 409 PAYMENT_ALREADY_SETTLED
  await assert.rejects(
    () =>
      adminApi.createAndSimulatePayment({
        caseId,
        channel: 'ONLINE',
        methodGroup: 'CARD',
        selectedMethod: 'Visa',
        outcome: 'PAID',
        idempotencyKey: `${settleKey}-dup`,
        actor: bdLead,
      }),
    (err: unknown) =>
      err instanceof OwbdApiError &&
      err.code === 'PAYMENT_ALREADY_SETTLED' &&
      err.status === 409,
  );

  // Check list queue response does NOT leak simulationCitizenAccess
  const listRes = await adminApi.getBangladeshQueue({ page: 0, pageSize: 200 });
  assert.equal(listRes.data?.queue.total, initialTotal + 1);
  const listedWalkin = listRes.data?.queue.items.find((c) => c.caseId === caseId);
  assert.ok(listedWalkin);
  assert.equal(listedWalkin.simulationCitizenAccess, null);

  // Guard pure settlement evaluator directly too
  const guardDup = evaluatePaymentSettlementGuard({
    paidStatus: 'PAID',
    paymentHistory: paidRes.data!.paymentHistory,
    processedIdempotencyKeys: new Set([settleKey]),
    idempotencyKey: 'another-key',
    outcome: 'PAID',
  });
  assert.equal(guardDup.allowed, false);
  assert.equal(guardDup.reason, 'ALREADY_SETTLED');
});

test('Company representative grouping: 3 independent applicants, distinct entity roles, isolated codes, and unlimited >12 roster', async () => {
  const bdLead = getProfile('BD_LEAD');
  const docs = buildRequiredDocs('comp-batch');
  const createdIds: string[] = [];

  for (let i = 1; i <= 3; i += 1) {
    const snap = buildValidSnapshot({
      givenNames: `BatchWorker${i}`,
      surname: 'Miah',
      passportNumber: `CB90000${i}`,
      employerLegalName: `Serbian Employer ${i} d.o.o.`,
    });
    const finalized = await adminApi.finalizeAssistedApplication({
      snapshot: snap,
      documents: docs,
      consentAccepted: true,
      submissionMode: 'COMPANY_REPRESENTATIVE',
      submittingCompanyId: 'comp-dhaka-01',
      recruitingAgencyName: 'Padma Recruiting Agency Ltd.',
      recruitingAgencyLicenseNumber: 'RL-1482',
      actor: bdLead,
    });
    assert.ok(finalized.data);
    createdIds.push(finalized.data.caseId);
    assert.equal(finalized.data.submittingCompanyId, 'comp-dhaka-01');
    assert.equal(finalized.data.submittingCompanyName, 'Padma Overseas Recruiting Ltd.');
    assert.equal(finalized.data.recruitingAgencyName, 'Padma Recruiting Agency Ltd.');
    assert.equal(finalized.data.employerDeclaredName, `Serbian Employer ${i} d.o.o.`);
  }

  // Distinct independent caseIds & references
  assert.equal(new Set(createdIds).size, 3);

  // Settle applicant #1 and #2 independently; leave #3 unpaid
  const p1 = await adminApi.createAndSimulatePayment({
    caseId: createdIds[0],
    channel: 'BRANCH',
    methodGroup: 'INTERNET_BANKING',
    selectedMethod: 'BRAC Bank',
    outcome: 'PAID',
    actor: bdLead,
  });
  const p2 = await adminApi.createAndSimulatePayment({
    caseId: createdIds[1],
    channel: 'ONLINE',
    methodGroup: 'CARD',
    selectedMethod: 'Mastercard',
    outcome: 'PAID',
    actor: bdLead,
  });

  assert.notEqual(
    p1.data?.simulationCitizenAccess?.demoLoginCode,
    p2.data?.simulationCitizenAccess?.demoLoginCode,
  );
  // Applicant #3 remains unpaid & gets zero demo code
  const p3Sim = await adminApi.getSimulationCitizenAccess(createdIds[2], bdLead);
  assert.equal(p3Sim.data, null);

  // Roster on comp-dhaka-01 never exposes login codes on any item
  const comp1Roster = await adminApi.getBangladeshCompanyRoster('comp-dhaka-01');
  assert.ok((comp1Roster.data?.length ?? 0) >= 3);
  for (const row of comp1Roster.data ?? []) {
    assert.equal('demoLoginCode' in row, false);
    assert.equal('simulationCitizenAccess' in row, false);
    assert.ok(row.documentStatusSummary);
    assert.ok(row.nextAction);
  }

  // Unlimited roster verification: comp-dhaka-03 has 14 synthetic applicants (>12 cap)
  const comp3Roster = await adminApi.getBangladeshCompanyRoster('comp-dhaka-03');
  assert.ok((comp3Roster.data?.length ?? 0) >= 14);
  const page0 = filterAndPaginateRoster(comp3Roster.data!, {
    search: '',
    paymentFilter: 'ALL',
    docFilter: 'ALL',
    page: 0,
    pageSize: 10,
  });
  const page1 = filterAndPaginateRoster(comp3Roster.data!, {
    search: '',
    paymentFilter: 'ALL',
    docFilter: 'ALL',
    page: 1,
    pageSize: 10,
  });
  assert.equal(page0.items.length, 10);
  assert.ok(page1.items.length >= 4);
  assert.equal(page0.totalPages, 2);

  const failedOnly = filterAndPaginateRoster(comp3Roster.data!, {
    search: '',
    paymentFilter: 'FAILED',
    docFilter: 'ALL',
    page: 0,
    pageSize: 10,
  });
  assert.ok(failedOnly.total >= 1);
  assert.ok(failedOnly.items.every((item) => item.paidStatus === 'FAILED'));
});

test('Permission boundary: non-intake BD roles, Serbia roles, Super Admin, and revoked sessions are blocked (403 FORBIDDEN)', async () => {
  const deniedRoles: StaffSession[] = [
    getProfile('BD_REVIEWER'),
    getProfile('BD_TRANSLATOR'),
    getProfile('RS_INSPECTOR'),
    getProfile('SUPER_ADMIN'),
    { ...getProfile('BD_INTAKE'), status: 'REVOKED' },
  ];
  const snap = buildValidSnapshot();
  const docs = buildRequiredDocs('perm');

  for (const actor of deniedRoles) {
    await assert.rejects(
      () =>
        adminApi.saveAssistedDraft({
          snapshot: snap,
          documents: docs,
          submissionMode: 'INDIVIDUAL_WALK_IN',
          actor,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'FORBIDDEN' && err.status === 403,
    );

    await assert.rejects(
      () =>
        adminApi.createAndSimulatePayment({
          caseId: 'case-bd-1001',
          channel: 'ONLINE',
          methodGroup: 'CARD',
          selectedMethod: 'Visa',
          outcome: 'PAID',
          actor,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'FORBIDDEN' && err.status === 403,
    );

    await assert.rejects(
      () =>
        adminApi.saveBangladeshCompany({
          legalName: 'Blocked Co.',
          registrationCode: 'REG-000',
          tradeLicenseNumber: 'TL-000',
          recruitingLicenseNumber: 'RL-000',
          contactPerson: 'Test',
          contactEmail: 't@example.com',
          contactPhone: '+8801700000000',
          address: 'Dhaka',
          district: 'Dhaka',
          actor,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'FORBIDDEN' && err.status === 403,
    );
  }
});

test('Three-locale parity holds for all V1.4 R3 Bangladesh intake, payment, and Citizen simulation keys', () => {
  const enKeys = Object.keys(TRANSLATIONS.en);
  assert.deepEqual(Object.keys(TRANSLATIONS['bn-BD']), enKeys);
  assert.deepEqual(Object.keys(TRANSLATIONS['sr-Cyrl-RS']), enKeys);
});

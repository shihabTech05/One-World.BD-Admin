import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type {
  ApplicationIntakeSnapshot,
  BangladeshApplicationRecord,
  UploadedFileSlotRecord,
} from '../api/contracts/types';
import {
  DEFAULT_PER_APPLICANT_FEE_BDT,
  createEmptyApplicantSlot,
  removeApplicantSlot,
  summarizeApplicantSlot,
  summarizeCompanyBatch,
} from '../features/bangladesh/companyBatchState';
import { OW14_REQUIRED_FM05_FIELD_IDS } from '../utilities/validation';

const ROOT = path.resolve(import.meta.dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeSnapshot(overrides: Partial<ApplicationIntakeSnapshot> = {}): ApplicationIntakeSnapshot {
  return {
    destinationCountry: 'Serbia',
    verificationService: 'Serbia Employment Verification',
    employmentBasis: 'Direct Employer Contract',
    givenNames: '',
    surname: '',
    dateOfBirth: '',
    placeOfBirth: '',
    countryOfBirth: 'Bangladesh',
    currentNationality: 'Bangladesh',
    sex: 'Male',
    maritalStatus: 'Single',
    passportNumber: '',
    passportIssueDate: '',
    passportExpiryDate: '',
    mobileNumber: '',
    emailAddress: '',
    addressLine1: '',
    division: '',
    district: '',
    employerLegalName: '',
    employerRegistrationNumber: '',
    employerAddress: '',
    employerCity: '',
    employerPhone: '',
    employerEmail: '',
    jobTitle: '',
    workLocation: '',
    ...overrides,
  } as ApplicationIntakeSnapshot;
}

function makeRequiredDocs(count: number = OW14_REQUIRED_FM05_FIELD_IDS.length): UploadedFileSlotRecord[] {
  return OW14_REQUIRED_FM05_FIELD_IDS.slice(0, count).map((fieldId, idx) => ({
    fileId: `file-${idx + 1}`,
    linkId: `lnk-${idx + 1}`,
    fieldId,
    labelEn: fieldId,
    labelBn: fieldId,
    fileName: `${fieldId}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: 12000,
    sha256: `sha256:${String(idx + 1).repeat(64)}`,
    uploadedAt: '2026-12-22T06:00:00.000Z',
    uploadedBy: 'Farhana Rahman',
    status: 'ATTACHED',
  }));
}

function makeDraftRecord(overrides: Partial<BangladeshApplicationRecord> = {}): BangladeshApplicationRecord {
  return {
    caseId: 'case-1',
    reference: 'OWBD-2026-01901',
    applicantName: 'Tanvir Ahmed',
    passportNumber: 'A12345678',
    employerDeclaredName: 'Danube Logistics d.o.o.',
    reviewStatus: 'DRAFT',
    paidStatus: 'UNPAID',
    locked: false,
    revision: 1,
    amountBdt: DEFAULT_PER_APPLICANT_FEE_BDT,
    documents: [],
    paymentHistory: [],
    ...overrides,
  } as BangladeshApplicationRecord;
}

test('createEmptyApplicantSlot clones snapshot and documents with safe defaults', () => {
  const inputSnapshot = makeSnapshot({ givenNames: 'Tanvir' });
  const inputDocs = makeRequiredDocs(1);

  const slot = createEmptyApplicantSlot({
    slotId: 'slot-1',
    snapshot: inputSnapshot,
    documents: inputDocs,
    recruitingAgencyName: 'Padma Overseas Recruiting Ltd.',
    recruitingAgencyLicenseNumber: 'RL-1441',
  });

  inputSnapshot.givenNames = 'Mutated';
  inputDocs.pop();

  assert.equal(slot.slotId, 'slot-1');
  assert.equal(slot.activeStep, 1);
  assert.equal(slot.consentAccepted, false);
  assert.equal(slot.snapshot.givenNames, 'Tanvir');
  assert.equal(slot.documents.length, 1);
  assert.equal(slot.recruitingAgencyName, 'Padma Overseas Recruiting Ltd.');
  assert.equal(slot.recruitingAgencyLicenseNumber, 'RL-1441');
  assert.equal(slot.paymentChannel, 'ONLINE');
  assert.equal(slot.paymentGroup, 'MOBILE_BANKING');
});

test('summarizeApplicantSlot progresses cleanly across all 5 readiness states', () => {
  const emptySlot = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: makeSnapshot(),
  });
  const emptySummary = summarizeApplicantSlot(emptySlot, 0, 2);
  assert.equal(emptySummary.statusKind, 'NEEDS_DETAILS');
  assert.equal(emptySummary.statusTone, 'warning');
  assert.equal(emptySummary.hasTypedName, false);
  assert.equal(emptySummary.amountBdt, DEFAULT_PER_APPLICANT_FEE_BDT);
  assert.equal(emptySummary.canRemove, true);

  const identityOnly = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: makeSnapshot({
      givenNames: 'Tanvir',
      surname: 'Ahmed',
      passportNumber: 'A12345678',
      employerLegalName: 'Danube Logistics d.o.o.',
    }),
    documents: makeRequiredDocs(2),
  });
  const needsDocs = summarizeApplicantSlot(identityOnly, 0, 2);
  assert.equal(needsDocs.statusKind, 'NEEDS_DOCS');
  assert.equal(needsDocs.displayName, 'Tanvir Ahmed');
  assert.equal(needsDocs.identifierText, 'A12345678');
  assert.equal(needsDocs.requiredAttached, 2);
  assert.equal(needsDocs.requiredTotal, OW14_REQUIRED_FM05_FIELD_IDS.length);
  assert.equal(needsDocs.missingRequiredDocs, OW14_REQUIRED_FM05_FIELD_IDS.length - 2);
  assert.equal(needsDocs.canRemove, true);

  const readySlot = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: identityOnly.snapshot,
    documents: makeRequiredDocs(),
  });
  const ready = summarizeApplicantSlot(readySlot, 0, 1);
  assert.equal(ready.statusKind, 'READY_TO_FINALIZE');
  assert.equal(ready.missingRequiredDocs, 0);
  assert.equal(ready.canRemove, false, 'single remaining slot must not be removable');

  const lockedSlot = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: identityOnly.snapshot,
    documents: makeRequiredDocs(),
    draftRecord: makeDraftRecord({ locked: true, paidStatus: 'UNPAID', reviewStatus: 'AWAITING_PAYMENT' }),
  });
  const awaiting = summarizeApplicantSlot(lockedSlot, 0, 2);
  assert.equal(awaiting.statusKind, 'AWAITING_PAYMENT');
  assert.equal(awaiting.statusTone, 'info');
  assert.equal(awaiting.identifierText, 'OWBD-2026-01901');
  assert.equal(awaiting.canRemove, false, 'locked slot must not be removable');

  const paidSlot = createEmptyApplicantSlot({
    slotId: 's-1',
    snapshot: identityOnly.snapshot,
    documents: makeRequiredDocs(),
    draftRecord: makeDraftRecord({ locked: true, paidStatus: 'PAID', amountBdt: 6000 }),
  });
  const paid = summarizeApplicantSlot(paidSlot, 0, 2);
  assert.equal(paid.statusKind, 'PAID');
  assert.equal(paid.statusTone, 'success');
  assert.equal(paid.amountBdt, 6000);
  assert.equal(paid.canRemove, false, 'paid slot must not be removable');
});

test('summarizeCompanyBatch aggregates totals and status counts accurately', () => {
  const core = makeSnapshot({
    givenNames: 'Karim',
    surname: 'Hossain',
    passportNumber: 'B99887766',
    employerLegalName: 'Balkan Build d.o.o.',
  });

  const slots = [
    createEmptyApplicantSlot({
      slotId: 's-1',
      snapshot: core,
      documents: makeRequiredDocs(),
      draftRecord: makeDraftRecord({ locked: true, paidStatus: 'PAID', amountBdt: 5500 }),
    }),
    createEmptyApplicantSlot({
      slotId: 's-2',
      snapshot: core,
      documents: makeRequiredDocs(),
      draftRecord: makeDraftRecord({ locked: true, paidStatus: 'UNPAID', amountBdt: 5500 }),
    }),
    createEmptyApplicantSlot({
      slotId: 's-3',
      snapshot: core,
      documents: makeRequiredDocs(),
    }),
    createEmptyApplicantSlot({
      slotId: 's-4',
      snapshot: makeSnapshot(),
    }),
  ];

  const batch = summarizeCompanyBatch(slots);
  assert.equal(batch.count, 4);
  assert.equal(batch.totalBdt, 22000);
  assert.equal(batch.paidCount, 1);
  assert.equal(batch.awaitingPaymentCount, 1);
  assert.equal(batch.readyCount, 1);
  assert.equal(batch.draftCount, 2);
  assert.equal(batch.allPaid, false);

  const allPaidBatch = summarizeCompanyBatch([slots[0]]);
  assert.equal(allPaidBatch.allPaid, true);
  assert.equal(allPaidBatch.totalBdt, 5500);
});

test('removeApplicantSlot enforces single-slot and locked/paid guards and preserves active selection', () => {
  const s1 = createEmptyApplicantSlot({ slotId: 'slot-1', snapshot: makeSnapshot() });
  const s2 = createEmptyApplicantSlot({
    slotId: 'slot-2',
    snapshot: makeSnapshot(),
    draftRecord: makeDraftRecord({ locked: true, paidStatus: 'UNPAID' }),
  });
  const s3 = createEmptyApplicantSlot({
    slotId: 'slot-3',
    snapshot: makeSnapshot(),
    draftRecord: makeDraftRecord({ locked: false, paidStatus: 'PAID' }),
  });
  const s4 = createEmptyApplicantSlot({ slotId: 'slot-4', snapshot: makeSnapshot() });

  // Never removes the only remaining slot
  const only = removeApplicantSlot([s1], 'slot-1', 'slot-1');
  assert.equal(only.slots.length, 1);
  assert.equal(only.nextActiveSlotId, 'slot-1');

  // Unknown slot id is a no-op
  const missing = removeApplicantSlot([s1, s4], 'slot-999', 'slot-1');
  assert.equal(missing.slots.length, 2);
  assert.equal(missing.nextActiveSlotId, 'slot-1');

  // Locked or paid slots cannot be removed
  const lockedAttempt = removeApplicantSlot([s1, s2], 'slot-2', 'slot-2');
  assert.equal(lockedAttempt.slots.length, 2);
  assert.equal(lockedAttempt.nextActiveSlotId, 'slot-2');

  const paidAttempt = removeApplicantSlot([s1, s3], 'slot-3', 'slot-3');
  assert.equal(paidAttempt.slots.length, 2);
  assert.equal(paidAttempt.nextActiveSlotId, 'slot-3');

  // Removing active last draft selects previous slot
  const removeLast = removeApplicantSlot([s1, s2, s4], 'slot-4', 'slot-4');
  assert.deepEqual(removeLast.slots.map((s) => s.slotId), ['slot-1', 'slot-2']);
  assert.equal(removeLast.nextActiveSlotId, 'slot-2');

  // Removing active first draft selects next slot
  const removeFirst = removeApplicantSlot([s1, s4], 'slot-1', 'slot-1');
  assert.deepEqual(removeFirst.slots.map((s) => s.slotId), ['slot-4']);
  assert.equal(removeFirst.nextActiveSlotId, 'slot-4');

  // Removing inactive slot keeps current active slot
  const removeInactive = removeApplicantSlot([s1, s4], 'slot-4', 'slot-1');
  assert.deepEqual(removeInactive.slots.map((s) => s.slotId), ['slot-1']);
  assert.equal(removeInactive.nextActiveSlotId, 'slot-1');
});

test('OwDocumentUploader hides redundant ready chip on empty optional slots', () => {
  const src = readRepoFile('src/shared/documents/OwDocumentUploader.tsx');
  assert.match(src, /\{\(hasFiles \|\| required\) && \(\s*<OwStatusChip/);
  const chipBlockMatch = src.match(/<OwStatusChip[\s\S]*?\/>/);
  assert.ok(chipBlockMatch, 'OwStatusChip block should exist');
  assert.doesNotMatch(chipBlockMatch[0], /t\('docUploadReady'\)/);
});

test('Company batch localization keys exist in EN, BN, and SR locales', () => {
  const requiredKeys = [
    'batchSwitchHeading',
    'batchApplicantLabel',
    'batchAddApplicant',
    'batchSummaryTitle',
    'batchTotalLabel',
    'batchApplicantsCount',
    'batchPaidCount',
    'batchNotSavedYet',
    'batchPaidStatus',
    'batchAwaitingPayment',
    'batchReadyToFinalize',
    'batchNeedsDetails',
    'batchNeedsDocs',
    'batchRemoveApplicant',
    'batchIndependentNote',
  ];

  for (const localeFile of [
    'src/localization/locales/en.ts',
    'src/localization/locales/bn-BD.ts',
    'src/localization/locales/sr-Cyrl-RS.ts',
  ]) {
    const src = readRepoFile(localeFile);
    for (const key of requiredKeys) {
      assert.match(src, new RegExp(`\\b${key}:`), `${localeFile} is missing key ${key}`);
    }
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { build30Criteria } from '../api/client/fixtures';
import {
  evaluateInspectionLockReadiness,
  validateAssistedIntake,
  validateInspectionCriterion,
  validateTransferPrerequisites,
} from '../utilities/validation';

test('validateInspectionCriterion enforces outcome-specific rules and never passes UNABLE_TO_VERIFY', () => {
  const missingEvidence = validateInspectionCriterion({
    outcome: 'SATISFACTORY',
    observation: 'Checked original registry printout',
    reason: '',
    naTrigger: '',
    evidenceAttached: false,
  });
  assert.equal(missingEvidence.valid, false);

  const validSatisfactory = validateInspectionCriterion({
    outcome: 'SATISFACTORY',
    observation: 'Checked original registry printout',
    reason: '',
    naTrigger: '',
    evidenceAttached: true,
  });
  assert.equal(validSatisfactory.valid, true);
  assert.equal(validSatisfactory.isPassing, true);

  const unableToVerify = validateInspectionCriterion({
    outcome: 'UNABLE_TO_VERIFY',
    observation: '',
    reason: 'Site gate locked; employer unavailable during scheduled visit.',
    naTrigger: '',
    evidenceAttached: false,
  });
  assert.equal(unableToVerify.valid, true);
  assert.equal(unableToVerify.isPassing, false);
});

test('evaluateInspectionLockReadiness requires all 30 criteria valid', () => {
  const partial = evaluateInspectionLockReadiness(build30Criteria(27));
  assert.equal(partial.total, 30);
  assert.equal(partial.completedValid, 27);
  assert.equal(partial.canLock, false);

  const complete = evaluateInspectionLockReadiness(build30Criteria(30));
  assert.equal(complete.total, 30);
  assert.equal(complete.completedValid, 30);
  assert.equal(complete.canLock, true);
});

test('validateTransferPrerequisites blocks unpaid, unlocked, or already transferred cases', () => {
  const unpaid = validateTransferPrerequisites(
    {
      locked: true,
      paidStatus: 'UNPAID',
      reviewStatus: 'AWAITING_PAYMENT',
      routing: 'DIRECT_DEFAULT',
      transferReference: null,
    },
    '',
  );
  assert.equal(unpaid.valid, false);

  const optionalMissingReason = validateTransferPrerequisites(
    {
      locked: true,
      paidStatus: 'PAID',
      reviewStatus: 'IN_REVIEW',
      routing: 'OPTIONAL_REVIEW',
      transferReference: null,
    },
    'short',
  );
  assert.equal(optionalMissingReason.valid, false);

  const readyDirect = validateTransferPrerequisites(
    {
      locked: true,
      paidStatus: 'PAID',
      reviewStatus: 'READY_FOR_TRANSFER',
      routing: 'DIRECT_DEFAULT',
      transferReference: null,
    },
    '',
  );
  assert.equal(readyDirect.valid, true);
});

test('validateAssistedIntake rejects missing required fields', () => {
  const empty = validateAssistedIntake({
    serviceType: '',
    applicantFullName: '',
    passportNumber: '123',
    dateOfBirth: '',
    phoneNumber: '',
    employerName: '',
    jobRole: '',
    monthlySalaryEur: '0',
    passportScanAttached: false,
    offerLetterAttached: false,
  });
  assert.equal(empty.valid, false);
  assert.ok(Object.keys(empty.errors).length >= 8);
});

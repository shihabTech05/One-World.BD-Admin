import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDeliveryRetryPayload, validateDistributionLedgerPayload } from '../api/client/runtimeValidation';

test('hosted delivery records retain the destination, acknowledgement and retention evidence', () => {
  const row = { deliveryId: 'd-1', recipient: 'ARCHIVE', recipientCategory: 'ARCHIVE',
    reportVersion: 2, status: 'AVAILABLE', mode: 'INTERNAL', revision: 4,
    updatedAt: '2026-12-21T10:00:00Z',
    copyEvidence: { retainUntil: '2033-12-21T10:00:00Z', reportDigest: 'a'.repeat(64),
      acknowledgedAt: '2026-12-21T10:00:00Z', ackDigest: 'a'.repeat(64), recordedAttempts: 2 } };
  const result = validateDistributionLedgerPayload<typeof row[]>({ items: [row] });
  assert.equal(result.valid, true);
  assert.equal(result.data?.[0].status, 'DELIVERED_SIMULATED');
  assert.equal(result.data?.[0].copyEvidence.ackDigest, row.copyEvidence.reportDigest);
  assert.equal(validateDistributionLedgerPayload({ items: [{ ...row, status: 'UNKNOWN' }] }).valid, false);
});

test('retry requires a queued delivery confirmation and current revision', () => {
  const row = { deliveryId: 'd-1', recipient: 'BD_MINISTRY', status: 'QUEUED', revision: 3 };
  assert.equal(validateDeliveryRetryPayload(row).valid, true);
  assert.equal(validateDeliveryRetryPayload({ ...row, status: 'FAILED' }).valid, false);
  assert.equal(validateDeliveryRetryPayload({ ...row, revision: undefined }).valid, false);
});

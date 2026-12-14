import test from 'node:test';
import assert from 'node:assert/strict';
import { validateHostedAcceptanceEvidence } from '../../scripts/release-gate.mjs';
import { HOSTED_ACCEPTANCE_JOURNEYS } from '../../scripts/hosted-acceptance-journeys.mjs';

const endpoint = 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api';
const sha = '7d61732bc9265e710e2d940bba99d5243b6bc5b6';
const evidence = {
  authVerified: true, functionalPassed: true, sourceCommit: sha,
  frontendVersion: 'test-only', backendVersion: 'test-only', approvedEndpoint: endpoint,
  executionId: 'synthetic-validator-test', executedAt: '2026-12-14T10:00:00Z',
  testResults: HOSTED_ACCEPTANCE_JOURNEYS.map((j) => ({ id: j.id, status: 'PASS', detail: 'Synthetic unit-test evidence only' })),
};
test('V4.6 D10 rejects missing, duplicate, substituted and contradictory mandatory journey evidence', () => {
  const check = (testResults: unknown[]) => validateHostedAcceptanceEvidence({ ...evidence, testResults }, endpoint, sha).ok;
  const rows = evidence.testResults;
  assert.equal(rows.length, 16);
  assert.equal(check(rows), true);
  assert.equal(check(rows.slice(0, 1)), false);
  assert.equal(check(rows.slice(0, 15)), false);
  assert.equal(check([...rows.slice(0, 15), rows[0]]), false);
  assert.equal(check([...rows.slice(0, 15), { ...rows[15], id: 'unknown' }]), false);
  assert.equal(check([...rows.slice(0, 15), { ...rows[15], status: 'FAIL', passed: true }]), false);
  assert.equal(check([...rows.slice(0, 15), { ...rows[15], passed: false }]), false);
  assert.equal(check([...rows.slice(0, 15), { ...rows[15], detail: '' }]), false);
  assert.equal(check([...rows, rows[0]]), false);
});

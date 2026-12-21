import test from 'node:test';
import assert from 'node:assert/strict';
import { runHostedAcceptanceHandoff, HOSTED_ACCEPTANCE_JOURNEYS } from '../../scripts/hosted-acceptance-handoff.mjs';
import { createHostedAcceptanceMock, TEST_EMPLOYER_ID } from './helpers/hostedAcceptanceMock.ts';

const origin = 'https://kxnwyeqyutuedowmrjll.supabase.co';
const api = `${origin}/functions/v1/owbd-api`;
const env = {
  VITE_OWBD_DATA_MODE: 'connected',
  VITE_OWBD_API_BASE_URL: api,
  VITE_OWBD_SUPABASE_URL: origin,
  VITE_OWBD_SUPABASE_ANON_KEY: 'unit-test-public',
  EXPECTED_SOURCE_COMMIT: '24ec4158deae822e89af1eaa2d302aa01f62b7b4',
  OWBD_FRONTEND_VERSION: 'v4.8.0',
  OWBD_BACKEND_VERSION: 'r42-unit',
  OWBD_TEST_BD_EMAIL: 'bd-synth@example.invalid',
  OWBD_TEST_RS_EMAIL: 'rs-synth@example.invalid',
  OWBD_TEST_ADMIN_EMAIL: 'admin-synth@example.invalid',
  OWBD_TEST_BD_PASSWORD: 'unit-test',
  OWBD_TEST_RS_PASSWORD: 'unit-test',
  OWBD_TEST_ADMIN_PASSWORD: 'unit-test',
  OWBD_TEST_EMPLOYER_ID: TEST_EMPLOYER_ID,
  OWBD_TEST_EMPLOYER_LEGAL_NAME: 'Synthetic Registered Test Employer',
};
const journeyStatus = (result: Awaited<ReturnType<typeof runHostedAcceptanceHandoff>>, id: string) =>
  result.evidence?.testResults.find((item: { id: string }) => item.id === id)?.status;

test('local test transport exercises the direct 16-journey runner without writing hosted evidence', async () => {
  const mock = createHostedAcceptanceMock(api);
  const result = await runHostedAcceptanceHandoff({ env, fetchImpl: mock.fetchImpl });
  assert.equal(result.passed, true, result.errors.join('; '));
  assert.equal(result.evidence?.testResults.length, HOSTED_ACCEPTANCE_JOURNEYS.length);
  assert.ok(result.evidence?.testResults.every((item: { status: string }) => item.status === 'PASS'));

  const forms = mock.calls.filter((call) => call.operationId === 'A02').map((call) => call.body);
  assert.deepEqual(forms.map((body) => body.formId), ['FM03', 'FM04', 'FM05']);
  assert.ok(forms[0].fields['F-0018']);
  assert.equal(forms[0].fields['F-0330'], 'PBD-D03');
  assert.equal(forms[0].fields['F-0331'], 'PBD-D03-01');
  assert.ok(Array.isArray(forms[0].fields['F-0010']));
  assert.ok(forms[1].fields['F-0091']);
  assert.ok(forms[2].fields['F-0267']);
  assert.ok(forms.every((body) => !('F-0329' in body.fields) && !('R7X01' in body.fields)));

  const payment = mock.calls.find((call) => call.operationId === 'A10');
  assert.equal(payment?.body.outcome, 'PAID');
  assert.equal(payment?.body.channel, 'ONLINE');
  assert.match(payment?.body.selectedMethod ?? '', /Simulated/);
  const transfer = mock.calls.find((call) => call.operationId === 'A29');
  const receive = mock.calls.find((call) => call.operationId === 'A30');
  assert.ok(transfer?.route.includes('/handoff/550e8400-e29b-41d4-a716-446655440020'));
  assert.ok(receive?.route.includes('/handoff/transfer-synthetic-001/receive'));
  assert.ok(mock.calls.filter((call) => call.operationId === 'A60').length >= 2);
  assert.ok(mock.calls.some((call) => call.operationId === 'A37' && call.body.criteria.length === 30));
  assert.ok(mock.calls.some((call) => call.operationId === 'A47' && call.body.reason.includes('synthetic')));
  assert.ok(mock.calls.some((call) => call.operationId === 'A48' && call.body.reason.includes('synthetic')));

  assert.match(result.evidence?.testResults.find((item: { id: string }) => item.id === 'J16_PERSISTENT_SQL_VERIFICATION')?.detail ?? '',
    /hosted API read-back plus audit; this runner did not issue direct SQL/i);
  assert.ok(!JSON.stringify(result.evidence).includes('d'.repeat(64)));
  assert.deepEqual(mock.calls.filter((call) => call.route.startsWith('/files/grants/')).map((call) => call.phase),
    ['active', 'active', 'revoked', 'logged-out']);
  assert.ok(mock.calls.every((call) => call.operationId !== 'A02' || call.workspace === 'admin:bangladesh'));
  assert.ok(mock.calls.every((call) => call.operationId !== 'A32' || call.workspace === 'admin:serbia'));
});

test('supplemental PASS entries cannot override directly executed journeys, including J16', async () => {
  const supplementalJourneyResults = ['J07_ASSISTED_APPLICATION', 'J16_PERSISTENT_SQL_VERIFICATION'].map((id) => ({
    id, status: 'PASS', detail: 'No hosted execution was performed; this should be rejected.', executedAt: new Date().toISOString(),
  }));
  const result = await runHostedAcceptanceHandoff({ env, supplementalJourneyResults, fetchImpl: async () => {
    throw new Error('A supplemental result must be rejected before any network call.');
  } });
  assert.equal(result.passed, false);
  assert.equal(result.evidence, null);
  assert.ok(result.errors.some((error) => typeof error === 'string' && error.includes('SUPPLEMENTAL_RUNNER_JOURNEY_FORBIDDEN')));
});

for (const [name, options, id] of [
  ['A50 file grant not readable', { grantPrecheckFails: true }, 'J08_PRIVATE_DOCUMENT_LIFECYCLE'],
  ['same grant still readable after A77', { grantStillWorks: true }, 'J15_LOGOUT_AND_GRANT_REVOCATION'],
  ['provider logout ineffective', { denyAfterLogout: false }, 'J15_LOGOUT_AND_GRANT_REVOCATION'],
  ['grant URL outside the approved API origin', { foreignGrant: true }, 'J08_PRIVATE_DOCUMENT_LIFECYCLE'],
  ['A78 wrong managed identity', { wrongSubject: true }, 'J01_MANAGED_STAFF_SIGN_IN'],
  ['A78 nonstaff role', { wrongScope: true }, 'J01_MANAGED_STAFF_SIGN_IN'],
  ['wrong-office denial uses the wrong error code', { wrongDenialCode: true }, 'J05_WRONG_OFFICE_DENIAL'],
  ['A34 omits one canonical inspection criterion', { omitCriterion: true }, 'J12_SERBIA_INSPECTION_DECISION'],
] as const) {
  test(`runner rejects ${name}`, async () => {
    const mock = createHostedAcceptanceMock(api, options);
    const result = await runHostedAcceptanceHandoff({ env, fetchImpl: mock.fetchImpl });
    assert.equal(result.passed, false);
    assert.equal(journeyStatus(result, id), 'FAIL');
  });
}


test('runner rejects an unverified backend before managed sign-in or writes', async () => {
  const mock = createHostedAcceptanceMock(api, { backendVersion: 'outdated-version' });
  const result = await runHostedAcceptanceHandoff({ env, fetchImpl: mock.fetchImpl });
  assert.equal(result.passed, false);
  assert.equal(result.evidence, null);
  assert.match(result.errors.join(' '), /BACKEND_VERSION_UNVERIFIED/);
  assert.ok(mock.calls.every(call => call.route.startsWith('/help')));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { activateHostedSyntheticApplicant } from './hosted-acceptance-handoff.mjs';

const envelope = (data) => ({
  meta: { contractVersion: '1.1', requestId: 'synthetic-request', serverTime: new Date().toISOString() },
  data,
});

test('hosted acceptance activates its own simulated applicant before evidence checks', async () => {
  const caseId = '123e4567-e89b-12d3-a456-426614174000';
  const accessToken = 'synthetic-managed-session';
  const requests = [];
  const fetchImpl = async (url, options) => {
    const route = new URL(url).pathname;
    const body = options?.body ? JSON.parse(options.body) : undefined;
    requests.push({ route, body, authorization: options?.headers?.Authorization });
    if (route.endsWith('/simulated-access')) {
      assert.equal(body.requestKey.length, 36);
      return { status: 200, json: async () => envelope({
        state: 'ISSUED',
        caseId,
        loginCode: '123456',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }) };
    }
    if (route.endsWith('/account/simulation/first-time')) {
      assert.deepEqual(body, { phone: '+8801700000000', code: '123456' });
      return { status: 200, json: async () => envelope({ next: 'CREATE_PASSWORD', setupToken: 'a'.repeat(64) }) };
    }
    if (route.endsWith('/account/simulation/set-password')) {
      assert.equal(body.setupToken, 'a'.repeat(64));
      assert.equal(body.password, body.confirmPassword);
      assert.match(body.password, /^OWBD-Acceptance#[A-F0-9]{12}$/);
      return { status: 200, json: async () => envelope({
        next: 'PROFILE',
        session: { access_token: accessToken },
      }) };
    }
    if (route.endsWith('/cases/'+caseId)) {
      assert.equal(options.headers.Authorization, 'Bearer '+accessToken);
      return { status: 200, json: async () => envelope({ caseId }) };
    }
    if (route.endsWith('/me/cases')) {
      assert.equal(options.headers.Authorization, 'Bearer '+accessToken);
      assert.equal(new URL(url).searchParams.get('limit'), '50');
      return { status: 200, json: async () => envelope({ items: [{ caseId, reference: 'SYNTH-ABCDEF123456' }], total: 1 }) };
    }
    throw new Error('Unexpected hosted activation request: '+route);
  };

  const result = await activateHostedSyntheticApplicant({
    cfg: {
      apiBaseUrl: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
      anonKey: 'publishable-test-key',
    },
    intakeToken: 'synthetic-bd-intake-session',
    state: { caseId, applicantMobile: '+8801700000000' },
    marker: 'ABCDEF123456',
    fetchImpl,
  });

  assert.equal(result, accessToken);
  assert.deepEqual(requests.map((request) => request.route), [
    '/functions/v1/owbd-api/office/cases/'+caseId+'/simulated-access',
    '/functions/v1/owbd-api/account/simulation/first-time',
    '/functions/v1/owbd-api/account/simulation/set-password',
    '/functions/v1/owbd-api/cases/'+caseId,
    '/functions/v1/owbd-api/me/cases',
  ]);
});

test('paid manual handoff and returning login keep the exact case in My applications', async () => {
  const caseId = '223e4567-e89b-12d3-a456-426614174000';
  const firstToken = 'first-activation-managed-session';
  const returningToken = 'returning-managed-session';
  const requests = [];
  const fetchImpl = async (url, options) => {
    const parsed = new URL(url);
    const route = parsed.pathname;
    const body = options?.body ? JSON.parse(options.body) : undefined;
    requests.push({ route, body, authorization: options?.headers?.Authorization });
    if (route.endsWith('/manual-access')) {
      assert.equal(body.requestKey.length, 36);
      return { status: 200, json: async () => envelope({
        caseId, loginCode: '654321', expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }) };
    }
    if (route.endsWith('/account/simulation/first-time')) {
      assert.deepEqual(body, { phone: '+8801700000001', code: '654321' });
      return { status: 200, json: async () => envelope({ next: 'CREATE_PASSWORD', setupToken: 'b'.repeat(64) }) };
    }
    if (route.endsWith('/account/simulation/set-password')) {
      assert.equal(body.setupToken, 'b'.repeat(64));
      assert.equal(body.password, body.confirmPassword);
      return { status: 200, json: async () => envelope({
        next: 'PROFILE', session: { access_token: firstToken },
      }) };
    }
    if (route.endsWith('/account/simulation/login')) {
      assert.deepEqual(body, { phone: '+8801700000001', password: 'OWBD-Acceptance#ABCDEF123456' });
      return { status: 200, json: async () => envelope({
        next: 'PROFILE', session: { access_token: returningToken },
      }) };
    }
    if (route.endsWith('/cases/'+caseId)) {
      assert.ok(['Bearer '+firstToken, 'Bearer '+returningToken].includes(options.headers.Authorization));
      return { status: 200, json: async () => envelope({ caseId }) };
    }
    if (route.endsWith('/me/cases')) {
      assert.ok(['Bearer '+firstToken, 'Bearer '+returningToken].includes(options.headers.Authorization));
      assert.equal(parsed.searchParams.get('locale'), 'EN');
      assert.equal(parsed.searchParams.get('limit'), '50');
      return { status: 200, json: async () => envelope({ items: [{ caseId, reference: 'SYNTH-PAID-CASE' }], total: 1 }) };
    }
    throw new Error('Unexpected paid applicant request: '+route);
  };

  const result = await activateHostedSyntheticApplicant({
    cfg: {
      apiBaseUrl: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
      anonKey: 'publishable-test-key',
      backendVersion: 'owbd-api-manual-handoff-v1',
    },
    intakeToken: 'synthetic-bd-intake-session',
    state: { caseId, applicantMobile: '+8801700000001' },
    marker: 'ABCDEF123456',
    fetchImpl,
  });

  assert.equal(result, firstToken);
  assert.deepEqual(requests.map((request) => request.route), [
    '/functions/v1/owbd-api/office/cases/'+caseId+'/manual-access',
    '/functions/v1/owbd-api/account/simulation/first-time',
    '/functions/v1/owbd-api/account/simulation/set-password',
    '/functions/v1/owbd-api/cases/'+caseId,
    '/functions/v1/owbd-api/me/cases',
    '/functions/v1/owbd-api/account/simulation/login',
    '/functions/v1/owbd-api/cases/'+caseId,
    '/functions/v1/owbd-api/me/cases',
  ]);
});

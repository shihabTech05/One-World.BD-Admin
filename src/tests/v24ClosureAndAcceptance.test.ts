import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { adminApi } from '../api/endpoints/adminApi';
import { DEV_STAFF_PROFILES } from '../api/client/fixtures';
import { resolveAppEnvironment, setRuntimeEnvironmentOverrideForTests } from '../app/configuration/env';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('V2.4 B06 (ADM-109): Retention worker A81 stays strictly backend-internal; PoliciesCalendarPage exposes FM30 config only without file deletion', async () => {
  // 1. Registry never exposes backend-internal workers (A13, A43, A55, A81, A82)
  const opIds = new Set(ADMIN_OPERATIONS_REGISTRY.map((o) => o.operationId));
  for (const internalOp of ['A13', 'A43', 'A55', 'A81', 'A82']) {
    assert.equal(opIds.has(internalOp), false, `Backend-internal worker ${internalOp} must not be exposed`);
  }

  // 2. PoliciesCalendarPage handles FM30 policy configuration only and prohibits browser-side file deletion
  const policiesSrc = readRepoFile('src/features/administration/PoliciesCalendarPage.tsx');
  assert.ok(policiesSrc.includes('FM30'), 'FM30 retention policy domain must be exposed');
  assert.ok(
    policiesSrc.includes('Retention settings configure policy only and never delete files from the browser.'),
    'Explicit retention boundary notice must be visible',
  );
  assert.equal(/\(A81\)|worker A81/i.test(policiesSrc), false);
  assert.equal(/\/a81|purgeFiles|deleteDocumentFromBrowser/i.test(policiesSrc), false);

  // 3. Stage & transition FM30 policy in fixture store without touching case/document counts
  const superAdmin = DEV_STAFF_PROFILES.find((p) => p.activeRole === 'SUPER_ADMIN')!;
  assert.ok(superAdmin);

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({ PROD: false, VITE_OWBD_DATA_MODE: 'fixtures' }),
    );
    const beforeQueue = await adminApi.getBangladeshQueue({ page: 0, pageSize: 50 });
    const beforeCaseCount = beforeQueue.data?.queue.total ?? 0;
    assert.ok(beforeCaseCount > 0);

    const staged = await adminApi.stagePolicyVersion({
      formId: 'FM30',
      category: 'RETENTION',
      nameEn: 'V2.4 Retention Config Check',
      nameBn: 'ধারণ নীতি যাচাই',
      version: 'RET-2026.9',
      effectiveDate: '2026-09-01',
      summary: 'Policy-only configuration check; worker A81 stays server-side.',
      configFields: { primaryParameter: '2555', unitOrScope: 'ALL_CASE_DOCUMENTS' },
      actor: superAdmin,
    });
    assert.equal(staged.ok, true);
    assert.equal(staged.data?.formId, 'FM30');
    assert.equal(staged.data?.category, 'RETENTION');
    assert.equal(staged.data?.status, 'STAGED');

    const validated = await adminApi.transitionPolicyStatus({
      policyId: staged.data!.policyId,
      nextStatus: 'VALIDATED',
      expectedRevision: staged.data!.revision,
      actor: superAdmin,
    });
    assert.equal(validated.data?.status, 'VALIDATED');
    assert.equal(validated.data?.revision, 2);

    const afterQueue = await adminApi.getBangladeshQueue({ page: 0, pageSize: 50 });
    assert.equal(afterQueue.data?.queue.total, beforeCaseCount, 'Retention policy config must not delete cases');
  } finally {
    setRuntimeEnvironmentOverrideForTests(null);
  }

  // 4. Connected mode routes FM30 via A59 /admin/policies/.../version with X-OWBD-Expected-Revision (never /a81)
  const originalFetch = globalThis.fetch;
  const capturedCalls: Array<{ url: string; method: string; headers: Record<string, string>; body: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    capturedCalls.push({
      url: String(input),
      method: String(init?.method ?? 'GET'),
      headers,
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return new Response(
      JSON.stringify({
        data: {
          policyId: 'pol-fm30-1',
          formId: 'FM30',
          category: 'RETENTION',
          nameEn: 'Retention Policy',
          nameBn: 'ধারণ নীতি',
          version: 'RET-2026.9',
          status: 'VALIDATED',
          effectiveDate: '2026-09-01',
          summary: 'Policy config',
          revision: 2,
        },
        meta: {
          requestId: '11111111-1111-4111-8111-111111111111',
          serverTime: new Date().toISOString(),
          contractVersion: '1.1',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const apiClientMod = await import('../api/client/apiClient');
  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: true,
        VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
      }),
    );
    apiClientMod.setAuthTokenProvider(() => 'valid-bearer-token-for-a59');
    await adminApi.transitionPolicyStatus({
      policyId: 'pol-fm30-1',
      nextStatus: 'VALIDATED',
      expectedRevision: 1,
      actor: superAdmin,
    });
    assert.equal(capturedCalls.length, 1);
    assert.match(capturedCalls[0].url, /\/admin\/policies\/pol-fm30-1\/version$/);
    assert.equal(capturedCalls[0].headers['x-owbd-operation-id'], 'A59');
    assert.equal(capturedCalls[0].headers['x-owbd-expected-revision'], '1');
  } finally {
    apiClientMod.setAuthTokenProvider(() => null);
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
  }
});

test('V2.4 P01/P02/P06: Mobile login optimization, duplicate-submit ref guard, CI check separation, and ADM-109 matrix closure remain honest', () => {
  const loginSrc = readRepoFile('src/features/authentication/LoginPage.tsx');
  assert.ok(loginSrc.includes('submittingRef'), 'Synchronous submittingRef duplicate-submit guard must exist');
  assert.ok(loginSrc.includes("display: { xs: 'none', md: 'block' }"), 'Mobile view must hide nonessential decorative elements');
  assert.ok(loginSrc.includes('data-testid="login-branding-panel"'));

  const ciSrc = readRepoFile('.github/workflows/admin-pages.yml');
  const chromeIdx = ciSrc.indexOf('Check development login autocomplete & compiled routes in Chrome');
  const gateIdx = ciSrc.indexOf('Mandatory hosted production release gate (D10)');
  assert.ok(chromeIdx > 0 && gateIdx > 0 && chromeIdx < gateIdx, 'Independent Chrome checks must run before hosted release gate');
  assert.equal(ciSrc.includes('continue-on-error: true'), false, 'Release gate must never be bypassed');

  const adm109 = ADM_ACCEPTANCE_MATRIX.find((item) => item.itemId === 'ADM-109');
  assert.ok(adm109);
  assert.equal(adm109.frontendStatus, 'VERIFIED FRONTEND');
  assert.equal(adm109.connectedApiStatus, 'UNVERIFIED');
  assert.equal(adm109.contractReconciliationStatus, 'PASS');

  const b06Verified = ADM_ACCEPTANCE_MATRIX.filter(
    (item) => item.batch === 'B06' && item.frontendStatus === 'VERIFIED FRONTEND',
  ).length;
  assert.equal(b06Verified, 14, 'All 14/14 B06 requirements should be VERIFIED FRONTEND');

  const totalVerified = ADM_ACCEPTANCE_MATRIX.filter(
    (item) => item.frontendStatus === 'VERIFIED FRONTEND',
  ).length;
  assert.equal(totalVerified, 121, 'Frontend status remains 121/122; ADM-121 is partial across the API registry despite passing the 16-journey hosted suite');
});

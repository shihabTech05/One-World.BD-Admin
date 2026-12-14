import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  APPROVED_SUPABASE_HOST,
  isApprovedEndpointOrigin,
  resolveAppEnvironment,
  setRuntimeEnvironmentOverrideForTests,
} from '../app/configuration/env';
import {
  executeConnectedBinaryFetch,
  OwbdApiError,
  resetApiClientRuntimeStateForTests,
  setAuthTokenProvider,
} from '../api/client/apiClient';
import { createScopedQueryKey } from '../api/client/queryKeys';
import {
  validateFileGrantPayload,
  validateReleasedReportPayload,
  validateUploadStagePayload,
} from '../api/client/runtimeValidation';
import { adminApi } from '../api/endpoints/adminApi';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';
import { computeSha256HexSync } from '../utilities/documentCrypto';
import { EN_TRANSLATIONS } from '../localization/locales/en';
import { BN_BD_TRANSLATIONS } from '../localization/locales/bn-BD';
import { SR_CYRL_RS_TRANSLATIONS } from '../localization/locales/sr-Cyrl-RS';
import { runReleaseGate, MANDATORY_HOSTED_JOURNEYS } from '../../scripts/release-gate.mjs';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeTempDist(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v21-gate-'));
  fs.writeFileSync(path.join(dir, 'bun.lock'), '# bun lock\n');
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.writeFileSync(path.join(dir, 'dist', 'index.html'), '<!doctype html><html></html>');
  return dir;
}

const VALID_API_URL = `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`;

function makeCanonicalOkResponse(): Response {
  return new Response(
    JSON.stringify({
      data: { status: 'healthy' },
      meta: {
        contractVersion: '1.1',
        requestId: '22222222-2222-4222-8222-222222222222',
        serverTime: new Date().toISOString(),
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

test('V2.1 D05: exact approved hostnames, standard port 443, and rejection of arbitrary subdomains and acceptance/staging slugs', () => {
  assert.equal(isApprovedEndpointOrigin(VALID_API_URL, true), true);
  assert.equal(isApprovedEndpointOrigin('https://api.oneworldbd.org/v1', true), true);
  assert.equal(isApprovedEndpointOrigin('https://api.oneworldbd.org:443/v1', true), true);

  // Arbitrary subdomains and nonstandard ports MUST be rejected in production
  assert.equal(isApprovedEndpointOrigin('https://evil.oneworldbd.org/v1', true), false);
  assert.equal(isApprovedEndpointOrigin('https://attacker.oneworld.bd/v1', true), false);
  assert.equal(isApprovedEndpointOrigin(`https://${APPROVED_SUPABASE_HOST}:8443/functions/v1/owbd-api`, true), false);
  assert.equal(isApprovedEndpointOrigin('https://wrongproject.supabase.co/functions/v1/owbd-api', true), false);

  const acceptanceEnv = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api-acceptance`,
  });
  assert.equal(acceptanceEnv.configurationErrorCode, 'CANDIDATE_ENDPOINT_FORBIDDEN');

  const stagingEnv = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api-staging`,
  });
  assert.equal(stagingEnv.configurationErrorCode, 'CANDIDATE_ENDPOINT_FORBIDDEN');

  const badPortEnv = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}:8443/functions/v1/owbd-api`,
  });
  assert.equal(badPortEnv.configurationErrorCode, 'UNAPPROVED_API_ORIGIN');
});

test('V2.1 D03: A77 logout always attempts provider sign-out even when backend grant revocation fails and never fabricates confirmation', async () => {
  const originalFetch = globalThis.fetch;
  const called: string[] = [];

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: false,
        VITE_OWBD_DATA_MODE: 'connected',
        VITE_OWBD_API_BASE_URL: VALID_API_URL,
        VITE_OWBD_SUPABASE_URL: `https://${APPROVED_SUPABASE_HOST}`,
        VITE_OWBD_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.key',
      }),
    );
    setAuthTokenProvider(() => 'managed-jwt-token-logout-v21');

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      called.push(url);
      if (url.endsWith('/session/revoke-file-grants')) {
        return new Response(JSON.stringify({ ok: false, error: { code: 'SERVER_ERROR', message: 'Grant revoke error' } }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/auth/v1/logout')) {
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch;

    const actor = {
      sessionId: 'sess-v21-logout',
      staffId: 'stf-1',
      fullName: 'Staff User',
      email: 'staff@oneworldbd.org',
      activeRole: 'BD_LEAD' as const,
      authorizedRoles: ['BD_LEAD' as const],
      office: 'BD' as const,
      authorizedWorkspaces: ['bangladesh' as const],
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      status: 'ACTIVE' as const,
      accessToken: 'managed-jwt-token-logout-v21',
    };

    await assert.rejects(
      () => adminApi.logoutStaff(actor),
      (err: unknown) =>
        err instanceof OwbdApiError &&
        Boolean(err.details?.some((d) => d.code === 'PROVIDER_LOGOUT_CONFIRMED')),
    );

    assert.equal(called.some((u) => u.endsWith('/session/revoke-file-grants')), true);
    assert.equal(
      called.some((u) => u.includes('/auth/v1/logout')),
      true,
      'Provider logout must still be attempted even when backend A77 grant revocation fails',
    );
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

test('V2.1 D06/D08/D09: mandatory binary upload gate blocks A05 when uploadUrl or file is missing, and A71 blocks unapproved grantUrl origin before sending token', async () => {
  const originalFetch = globalThis.fetch;
  const called: string[] = [];

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: false,
        VITE_OWBD_DATA_MODE: 'connected',
        VITE_OWBD_API_BASE_URL: VALID_API_URL,
      }),
    );
    setAuthTokenProvider(() => 'managed-jwt-doc-v21');

    const actor = {
      sessionId: 'sess-doc-v21',
      staffId: 'stf-bd-1',
      fullName: 'Intake Officer',
      email: 'intake@oneworldbd.org',
      activeRole: 'BD_INTAKE' as const,
      authorizedRoles: ['BD_INTAKE' as const],
      office: 'BD' as const,
      authorizedWorkspaces: ['bangladesh' as const],
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      status: 'ACTIVE' as const,
    };

    const bytes = new TextEncoder().encode('%PDF-1.4 test doc');
    const hash = computeSha256HexSync(bytes);
    const file = new File([bytes], 'test.pdf', { type: 'application/pdf' });

    // 1. Missing uploadUrl from A04 MUST fail closed and NEVER call A05
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      called.push(url);
      if (url.endsWith('/uploads/stage')) {
        return new Response(
          JSON.stringify({
            ok: true,
            operationId: 'A04',
            requestId: 'req-missing-url',
            timestamp: new Date().toISOString(),
            data: { stageId: 'stg-no-url' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 500 });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        adminApi.stageAndAttachFile({
          caseId: 'BD-1',
          fieldId: 'F-0260',
          labelEn: 'Passport',
          labelBn: 'পাসপোর্ট',
          file,
          fileName: 'test.pdf',
          mimeType: 'application/pdf',
          sizeBytes: bytes.byteLength,
          sha256: hash,
          actor,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_RESPONSE_SCHEMA',
    );
    assert.equal(called.some((u) => u.includes('/attach')), false);

    // 2. Missing File/Blob in connected mode MUST fail closed before any network request
    await assert.rejects(
      () =>
        adminApi.stageAndAttachFile({
          caseId: 'BD-1',
          fieldId: 'F-0260',
          labelEn: 'Passport',
          labelBn: 'পাসপোর্ট',
          fileName: 'test.pdf',
          mimeType: 'application/pdf',
          sizeBytes: bytes.byteLength,
          sha256: hash,
          actor,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'UPLOAD_BYTES_FAILED',
    );

    // 3. A04 validator accepts requiredHeaders & maxBytes aliases when requireUploadUrl is true
    const validStage = validateUploadStagePayload(
      {
        stageId: 'stg-ok-1',
        uploadUrl: `https://${APPROVED_SUPABASE_HOST}/storage/v1/upload/sign/private/1`,
        requiredHeaders: { 'x-upsert': 'false' },
        maxBytes: 10_485_760,
        expiresAt: new Date(Date.now() + 180_000).toISOString(),
      },
      { requireUploadUrl: true },
    );
    assert.equal(validStage.valid, true);
    assert.equal(validStage.data?.maxSizeBytes, 10_485_760);
    assert.equal(validStage.data?.uploadHeaders?.['x-upsert'], 'false');

    // 4. A50 validator accepts grantUrl and rejects non-HTTPS URLs
    const grantValid = validateFileGrantPayload({
      grantId: 'grt-1',
      fileId: 'fil-1',
      opaqueToken: 'tok-123',
      grantUrl: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api/files/grants/tok-123`,
      expiresAt: new Date(Date.now() + 180_000).toISOString(),
    });
    assert.equal(grantValid.valid, true);
    assert.ok(grantValid.data?.grantUrl?.startsWith('https://'));

    // 5. executeConnectedBinaryFetch MUST reject unapproved remote grantUrl BEFORE calling fetch (no credential forwarding!)
    let fetchInvokedForEvilOrigin = false;
    globalThis.fetch = (async () => {
      fetchInvokedForEvilOrigin = true;
      return new Response('leaked', { status: 200 });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        executeConnectedBinaryFetch({
          operationId: 'A71',
          pathOrUrl: 'https://evil-collector.example.com/steal-token',
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'UNAPPROVED_API_ORIGIN',
    );
    assert.equal(fetchInvokedForEvilOrigin, false, 'Bearer token must NEVER be sent to unapproved grantUrl origin');

    // 6. A80 released report validator accepts null or valid report and rejects malformed objects
    assert.equal(validateReleasedReportPayload(null).valid, true);
    assert.equal(
      validateReleasedReportPayload({
        reportId: 'rpt-1',
        reportReference: 'RPT-2026-001',
        version: 1,
        releasedAt: new Date().toISOString(),
      }).valid,
      true,
    );
    assert.equal(validateReleasedReportPayload({ bad: true }).valid, false);
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

test('V2.1 D10: all 16 mandatory release-gate scenarios pass/fail with strict connectivity and hosted acceptance rules', async () => {
  const tmpDir = makeTempDist();
  try {
    // 1. Valid endpoint + valid canonical 200 JSON -> PASS (connectivity)
    const s1 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => makeCanonicalOkResponse(),
    });
    assert.equal(s1.passed, true, 'Scenario 1: valid endpoint + 200 canonical JSON should pass');

    // 2. Missing API endpoint -> FAIL
    const s2 = await runReleaseGate({ rootDir: tmpDir, env: {}, skipLiveProbe: true });
    assert.equal(s2.passed, false, 'Scenario 2: missing endpoint must fail');

    // 3. Wrong Supabase project -> FAIL
    const s3 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: 'https://wrongproject.supabase.co/functions/v1/owbd-api' },
      skipLiveProbe: true,
    });
    assert.equal(s3.passed, false, 'Scenario 3: wrong Supabase project must fail');

    // 4. Candidate endpoint -> FAIL
    const s4 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api-candidate` },
      skipLiveProbe: true,
    });
    assert.equal(s4.passed, false, 'Scenario 4: candidate endpoint must fail');

    // 5. Acceptance endpoint -> FAIL
    const s5 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api-acceptance` },
      skipLiveProbe: true,
    });
    assert.equal(s5.passed, false, 'Scenario 5: acceptance endpoint must fail');

    // 6. Unauthorized nonstandard port -> FAIL
    const s6 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}:8443/functions/v1/owbd-api` },
      skipLiveProbe: true,
    });
    assert.equal(s6.passed, false, 'Scenario 6: unauthorized port must fail');

    // 7. Unexpected redirect -> FAIL
    const s7 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => {
        const res = makeCanonicalOkResponse();
        Object.defineProperty(res, 'redirected', { value: true, configurable: true });
        return res;
      },
    });
    assert.equal(s7.passed, false, 'Scenario 7: unexpected redirect must fail');

    // 8. HTTP 401 -> FAIL (NEVER falsely pass!)
    const s8 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED' } }), { status: 401 }),
    });
    assert.equal(s8.passed, false, 'Scenario 8: HTTP 401 must fail');

    // 9. HTTP 403 -> FAIL (NEVER falsely pass!)
    const s9 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => new Response(JSON.stringify({ error: { code: 'FORBIDDEN' } }), { status: 403 }),
    });
    assert.equal(s9.passed, false, 'Scenario 9: HTTP 403 must fail');

    // 10. HTTP 404 -> FAIL
    const s10 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => new Response('Not Found', { status: 404 }),
    });
    assert.equal(s10.passed, false, 'Scenario 10: HTTP 404 must fail');

    // 11. HTTP 429 -> FAIL (NEVER falsely pass!)
    const s11 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => new Response(JSON.stringify({ error: { code: 'RATE_LIMITED' } }), { status: 429 }),
    });
    assert.equal(s11.passed, false, 'Scenario 11: HTTP 429 must fail');

    // 12. HTTP 500 -> FAIL
    const s12 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => new Response('Server Error', { status: 500 }),
    });
    assert.equal(s12.passed, false, 'Scenario 12: HTTP 500 must fail');

    // 13. HTTP 200 malformed / non-canonical payload -> FAIL
    const s13 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => new Response('<html>not json</html>', { status: 200 }),
    });
    assert.equal(s13.passed, false, 'Scenario 13: HTTP 200 malformed body must fail');

    // 14. HTTP 200 valid + bound full hosted acceptance PASS -> PASS (D23)
    const s14 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: {
        authVerified: true,
        functionalPassed: true,
        sourceCommit: '387aa89',
        frontendVersion: '2.2.0',
        backendVersion: 'rev29',
        approvedEndpoint: VALID_API_URL,
        executionId: 'exec-v22-verified-001',
        executedAt: new Date().toISOString(),
        testResults: MANDATORY_HOSTED_JOURNEYS.map((j: { id: string; name: string }) => ({
          id: j.id,
          name: j.name,
          status: 'PASS',
          detail: `Verified live execution of ${j.id} against deployed owbd-api.`,
          executedAt: new Date().toISOString(),
        })),
      },
      fetchImpl: async () => makeCanonicalOkResponse(),
    });
    assert.equal(s14.passed, true, 'Scenario 14: HTTP 200 valid + bound hosted acceptance should pass');

    // 15. Hosted auth failure -> FAIL
    const s15 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: { authVerified: false, functionalPassed: true },
      fetchImpl: async () => makeCanonicalOkResponse(),
    });
    assert.equal(s15.passed, false, 'Scenario 15: hosted auth failure must fail');

    // 16. Hosted functional acceptance failure (or missing/unverified evidence) -> FAIL
    const s16 = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: { authVerified: true, functionalPassed: false },
      fetchImpl: async () => makeCanonicalOkResponse(),
    });
    assert.equal(s16.passed, false, 'Scenario 16: hosted functional acceptance failure must fail');

    // Extra: arbitrary subdomain must fail
    const sSub = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: 'https://evil.oneworldbd.org/functions/v1/owbd-api' },
      skipLiveProbe: true,
    });
    assert.equal(sSub.passed, false, 'Arbitrary subdomain must fail release gate');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('V2.1 D15/D17: office-scoped query keys (no raw token), 3-locale password/select keys, saved-value preservation, and feature Autocomplete/RadioGroup adoption', () => {
  // Query key includes office and never includes raw token
  const keyBd = createScopedQueryKey(
    { staffId: 'stf-1', sessionId: 'sess-1', office: 'BD', activeRole: 'BD_LEAD' },
    'bangladesh',
    'queue',
  );
  const keyRs = createScopedQueryKey(
    { staffId: 'stf-1', sessionId: 'sess-1', office: 'RS', activeRole: 'RS_LEAD' },
    'bangladesh',
    'queue',
  );
  assert.notDeepEqual(keyBd, keyRs);
  assert.equal(keyBd.includes('BD'), true);

  // 100% 3-locale parity including new V2.1 accessibility keys
  const enKeys = Object.keys(EN_TRANSLATIONS).sort();
  assert.deepEqual(Object.keys(BN_BD_TRANSLATIONS).sort(), enKeys);
  assert.deepEqual(Object.keys(SR_CYRL_RS_TRANSLATIONS).sort(), enKeys);
  for (const key of ['showPassword', 'hidePassword', 'loadingOptions', 'unresolvedReferenceValue'] as const) {
    assert.ok(EN_TRANSLATIONS[key].length > 0);
    assert.ok(BN_BD_TRANSLATIONS[key].length > 0);
    assert.ok(SR_CYRL_RS_TRANSLATIONS[key].length > 0);
  }

  // OwSelectField preserves non-empty saved value instead of clearing to ''
  const selectSrc = readRepoFile('src/shared/forms/OwSelectField.tsx');
  assert.equal(
    selectSrc.includes("optionValues.has(value) ? value : ''"),
    false,
    'OwSelectField must not silently erase saved values to empty string',
  );
  assert.ok(selectSrc.includes('hasUnresolvedSavedValue'));

  // LoginPage passes localized password visibility labels
  const loginSrc = readRepoFile('src/features/authentication/LoginPage.tsx');
  assert.ok(loginSrc.includes("showPasswordLabel={t('showPassword')}"));
  assert.ok(loginSrc.includes("hidePasswordLabel={t('hidePassword')}"));

  // AssistedIntakePage adopts OwAutocompleteField and OwRadioGroupField
  const intakeSrc = readRepoFile('src/features/bangladesh/AssistedIntakePage.tsx');
  assert.ok(intakeSrc.includes('<OwAutocompleteField'));
  assert.ok(intakeSrc.includes('<OwRadioGroupField'));
});

test('V2.1 D13 & D18: 68-operation reconciliation metadata and 122-requirement multi-stage statuses are complete and honest', () => {
  assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68);
  for (const op of ADMIN_OPERATIONS_REGISTRY) {
    assert.ok(op.transportType, `${op.operationId} missing transportType`);
    assert.ok(op.officeScope, `${op.operationId} missing officeScope`);
    assert.ok(op.requestSchema, `${op.operationId} missing requestSchema`);
    assert.ok(op.responseSchema, `${op.operationId} missing responseSchema`);
    assert.ok(op.sqlDependency, `${op.operationId} missing sqlDependency`);
    assert.ok(op.localVerification, `${op.operationId} missing localVerification`);
    assert.equal(op.hostedVerification, 'BLOCKED_BACKEND_404');
  }
  const a74 = ADMIN_OPERATIONS_REGISTRY.find((o) => o.operationId === 'A74');
  const a71 = ADMIN_OPERATIONS_REGISTRY.find((o) => o.operationId === 'A71');
  const a80 = ADMIN_OPERATIONS_REGISTRY.find((o) => o.operationId === 'A80');
  assert.equal(a74?.transportType, 'MANAGED_AUTH');
  assert.equal(a71?.transportType, 'BINARY_STREAM');
  assert.equal(a80?.status, 'API_INTEGRATED');
  assert.equal(a80?.runtimeValidated, true);

  const allowedStage = new Set([
    'NOT_STARTED',
    'PARTIAL',
    'IMPLEMENTED',
    'PASS',
    'FAIL',
    'BLOCKED',
    'SKIPPED',
    'NOT_APPLICABLE',
  ]);
  assert.equal(ADM_ACCEPTANCE_MATRIX.length, 122);
  for (const row of ADM_ACCEPTANCE_MATRIX) {
    assert.ok(allowedStage.has(row.sourceStatus!), `${row.itemId} invalid sourceStatus`);
    assert.ok(allowedStage.has(row.localVerificationStatus!), `${row.itemId} invalid localVerificationStatus`);
    assert.ok(allowedStage.has(row.contractReconciliationStatus!), `${row.itemId} invalid contractReconciliationStatus`);
    assert.ok(allowedStage.has(row.hostedAcceptanceStatus!), `${row.itemId} invalid hostedAcceptanceStatus`);
    assert.equal(row.productionReleaseStatus, 'BLOCKED', `${row.itemId} must remain BLOCKED for production release`);
  }

  const catSrc = readRepoFile('src/features/administration/ComponentCataloguePage.tsx');
  assert.ok(catSrc.includes('localVerificationStatus'));
  assert.ok(catSrc.includes('contractReconciliationStatus'));
  assert.ok(catSrc.includes('hostedAcceptanceStatus'));
  assert.ok(catSrc.includes('productionReleaseStatus'));
  assert.ok(catSrc.includes('transportType'));

  const intakeSrc = readRepoFile('src/features/bangladesh/AssistedIntakePage.tsx');
  assert.ok(intakeSrc.includes("next.district = ''"));
  assert.equal(intakeSrc.includes('nextDistricts[0]'), false);
});

test('V2.1 D06 Section 12.6: rejects unsupported MIME, >10 MiB file, wrong byte count, and expired A04 descriptor', async () => {
  const bytes = new TextEncoder().encode('%PDF-1.4 payload');
  const hash = computeSha256HexSync(bytes);
  const actor = {
    sessionId: 'sess-doc-neg',
    staffId: 'stf-neg',
    fullName: 'Intake Officer',
    email: 'intake@oneworldbd.org',
    activeRole: 'BD_INTAKE' as const,
    authorizedRoles: ['BD_INTAKE' as const],
    office: 'BD' as const,
    authorizedWorkspaces: ['bangladesh' as const],
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    status: 'ACTIVE' as const,
  };

  // Unsupported MIME
  await assert.rejects(
    () =>
      adminApi.stageAndAttachFile({
        caseId: 'BD-1',
        fieldId: 'F-0260',
        labelEn: 'Script',
        labelBn: 'স্ক্রিপ্ট',
        file: new File([bytes], 'bad.html', { type: 'text/html' }),
        fileName: 'bad.html',
        mimeType: 'text/html',
        sizeBytes: bytes.byteLength,
        sha256: hash,
        actor,
      }),
    (err: unknown) => err instanceof OwbdApiError && err.code === 'VALIDATION_ERROR',
  );

  // Oversized > 10 MiB
  await assert.rejects(
    () =>
      adminApi.stageAndAttachFile({
        caseId: 'BD-1',
        fieldId: 'F-0260',
        labelEn: 'Large',
        labelBn: 'বড়',
        fileName: 'huge.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 10 * 1024 * 1024 + 1,
        sha256: hash,
        actor,
      }),
    (err: unknown) => err instanceof OwbdApiError && err.code === 'VALIDATION_ERROR',
  );

  // Wrong declared byte count vs actual File bytes
  await assert.rejects(
    () =>
      adminApi.stageAndAttachFile({
        caseId: 'BD-1',
        fieldId: 'F-0260',
        labelEn: 'Mismatch',
        labelBn: 'অমিল',
        file: new File([bytes], 'doc.pdf', { type: 'application/pdf' }),
        fileName: 'doc.pdf',
        mimeType: 'application/pdf',
        sizeBytes: bytes.byteLength + 10,
        sha256: hash,
        actor,
      }),
    (err: unknown) => err instanceof OwbdApiError && err.code === 'DOCUMENT_INTEGRITY_FAILED',
  );

  // Expired A04 descriptor rejected
  const expiredRes = validateUploadStagePayload(
    {
      stageId: 'stg-exp',
      uploadUrl: `https://${APPROVED_SUPABASE_HOST}/storage/v1/upload/sign/private/1`,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    },
    { requireUploadUrl: true },
  );
  assert.equal(expiredRes.valid, false);
});


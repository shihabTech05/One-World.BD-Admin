import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adminApi } from '../api/endpoints/adminApi';
import { setAuthTokenProvider, OwbdApiError } from '../api/client/apiClient';
import { DEV_STAFF_PROFILES } from '../api/client/fixtures';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';
import { validateLogoutPayload } from '../api/client/runtimeValidation';
import { resolveAppEnvironment, setRuntimeEnvironmentOverrideForTests } from '../app/configuration/env';
import { isTimestampExpired, validateAuthenticatedStaffSession } from '../features/authentication/sessionSecurity';
import { runReleaseGate, validateHostedAcceptanceEvidence } from '../../scripts/release-gate.mjs';
import {
  HOSTED_ACCEPTANCE_JOURNEYS,
  validateHostedHandoffConfig,
  runHostedAcceptanceHandoff,
} from '../../scripts/hosted-acceptance-handoff.mjs';

const ROOT = process.cwd();
const PROD_API_URL = 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api';
const PROD_SUPABASE_URL = 'https://kxnwyeqyutuedowmrjll.supabase.co';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.sig';

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeEnvelope(data: unknown) {
  return {
    data,
    meta: {
      requestId: '66666666-6666-4666-8666-666666666666',
      serverTime: new Date().toISOString(),
      contractVersion: '1.1',
    },
  };
}

const bdOfficer = DEV_STAFF_PROFILES.find((p) => p.activeRole === 'BD_LEAD')!;

test('V4.5 P04-01: A77 exact contract ({} -> { accepted: boolean }) and strict provider logout isolation', async () => {
  // Exact payload validation: accept canonical { accepted: boolean } and explicit { signedOut: boolean }
  assert.deepEqual(validateLogoutPayload({ accepted: true }), {
    valid: true,
    data: { accepted: true, signedOut: true },
  });
  assert.deepEqual(validateLogoutPayload({ accepted: false }), {
    valid: true,
    data: { accepted: false, signedOut: false },
  });
  assert.deepEqual(validateLogoutPayload({ signedOut: true }), {
    valid: true,
    data: { signedOut: true },
  });

  // Reject speculative aliases & malformed shapes
  for (const invalid of [
    { revoked: true },
    { grantsRevoked: true },
    { revokedCount: 4 },
    { accepted: 'true' },
    {},
    null,
    undefined,
  ]) {
    assert.equal(validateLogoutPayload(invalid).valid, false);
  }

  const originalFetch = globalThis.fetch;
  let revokeCalls: Array<{ url: string; method: string; body: string }> = [];
  let providerLogoutCalls = 0;
  let revokeBehavior: () => Promise<Response> = async () =>
    new Response(JSON.stringify(makeEnvelope({ accepted: true })), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  let providerBehavior: () => Promise<Response> = async () => new Response(null, { status: 204 });

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/auth/v1/logout?scope=local')) {
      providerLogoutCalls += 1;
      return providerBehavior();
    }
    revokeCalls.push({
      url,
      method: String(init?.method ?? 'GET'),
      body: typeof init?.body === 'string' ? init.body : '',
    });
    return revokeBehavior();
  }) as typeof fetch;

  try {
    setAuthTokenProvider(() => 'valid-bd-bearer-token');

    // 1. Canonical { accepted: true } + provider HTTP 204 -> full confirmed remote session termination
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: true,
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        VITE_OWBD_SUPABASE_ANON_KEY: ANON_KEY,
      }),
    );
    const okRes = await adminApi.logoutStaff(bdOfficer);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.data?.grantsRevoked, true);
    assert.equal(okRes.data?.providerLogoutConfirmed, true);
    assert.equal(okRes.data?.remoteSessionTerminated, true);
    assert.equal(revokeCalls.length, 1);
    assert.equal(revokeCalls[0].method, 'POST');
    assert.match(revokeCalls[0].url, /\/session\/revoke-file-grants$/);
    assert.equal(revokeCalls[0].body, '{}');
    assert.equal(providerLogoutCalls, 1);

    // 2. Explicit server rejection { accepted: false } + provider HTTP 204 -> throws LOGOUT_REVOCATION_UNCONFIRMED
    revokeBehavior = async () =>
      new Response(JSON.stringify(makeEnvelope({ accepted: false })), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    await assert.rejects(
      () => adminApi.logoutStaff(bdOfficer),
      (err: unknown) =>
        err instanceof OwbdApiError &&
        err.code === 'LOGOUT_REVOCATION_UNCONFIRMED' &&
        Boolean(err.details?.some((d) => d.code === 'GRANTS_REVOCATION_UNCONFIRMED')) &&
        Boolean(err.details?.some((d) => d.code === 'PROVIDER_LOGOUT_CONFIRMED')),
    );

    // 3. Malformed payload ({}) -> throws INVALID_RESPONSE_SCHEMA while still calling provider logout
    const providerCallsBeforeMalformed = providerLogoutCalls;
    revokeBehavior = async () =>
      new Response(JSON.stringify(makeEnvelope({})), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    await assert.rejects(
      () => adminApi.logoutStaff(bdOfficer),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_RESPONSE_SCHEMA',
    );
    assert.equal(providerLogoutCalls, providerCallsBeforeMalformed + 1);

    // 4. Missing provider configuration (no anon key) -> NEVER fabricate providerLogoutConfirmed = true!
    revokeBehavior = async () =>
      new Response(JSON.stringify(makeEnvelope({ accepted: true })), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: true,
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
      }),
    );
    await assert.rejects(
      () => adminApi.logoutStaff(bdOfficer),
      (err: unknown) =>
        err instanceof OwbdApiError &&
        err.code === 'PROVIDER_LOGOUT_UNCONFIGURED' &&
        Boolean(err.details?.some((d) => d.code === 'GRANTS_REVOKED')) &&
        Boolean(err.details?.some((d) => d.code === 'PROVIDER_LOGOUT_UNCONFIRMED')) &&
        Boolean(err.details?.some((d) => d.code === 'PROVIDER_CONFIG_MISSING')),
    );

    // 5. Provider logout failure (HTTP 500) + grants accepted -> throws LOGOUT_REVOCATION_UNCONFIRMED
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: true,
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        VITE_OWBD_SUPABASE_ANON_KEY: ANON_KEY,
      }),
    );
    providerBehavior = async () => new Response('upstream failure', { status: 500 });
    await assert.rejects(
      () => adminApi.logoutStaff(bdOfficer),
      (err: unknown) =>
        err instanceof OwbdApiError &&
        err.code === 'LOGOUT_REVOCATION_UNCONFIRMED' &&
        Boolean(err.details?.some((d) => d.code === 'GRANTS_REVOKED')) &&
        Boolean(err.details?.some((d) => d.code === 'PROVIDER_LOGOUT_UNCONFIRMED')),
    );

    // 6. Network failure on A77 -> throws NETWORK_UNAVAILABLE while still attempting provider logout
    const providerCallsBeforeNetErr = providerLogoutCalls;
    providerBehavior = async () => new Response(null, { status: 204 });
    revokeBehavior = async () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(
      () => adminApi.logoutStaff(bdOfficer),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'NETWORK_UNAVAILABLE',
    );
    assert.equal(providerLogoutCalls, providerCallsBeforeNetErr + 1);
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    setAuthTokenProvider(() => null);
  }

  // Verify AuthContext cleanly separates local cleanup from confirmed remote termination
  const authContextSrc = readRepoFile('src/features/authentication/AuthContext.tsx');
  assert.match(authContextSrc, /remoteSessionTerminated:\s*boolean/);
  assert.match(authContextSrc, /abortControllerRef\.current\?\.abort\(\)/);
  assert.match(authContextSrc, /revokeAllTrackedObjectUrls\(\)/);
  assert.match(authContextSrc, /queryClient\.cancelQueries\(\)/);
  assert.match(authContextSrc, /queryClient\.clear\(\)/);
  assert.doesNotMatch(authContextSrc, /res\.data\?\.grantsRevoked\s*\?\?\s*res\.data\?\.signedOut/);
  assert.doesNotMatch(
    authContextSrc,
    /res\.data\?\.providerLogoutConfirmed\s*\?\?\s*res\.data\?\.signedOut/,
  );
});

test('V4.5 P04-02: A74/A76/A78 managed staff sign-in, restoration, expiry, revocation, and wrong-office denial', async () => {
  const originalFetch = globalThis.fetch;
  const futureExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  let accessResponseStatus = 200;
  let accessResponseBody: unknown = makeEnvelope({
    staffId: 'staff-bd-01',
    sessionId: 'sess-real-01',
    fullName: 'Nadia Rahman',
    email: 'nadia.lead@oneworldbd.org',
    status: 'ACTIVE',
    office: 'BD',
    activeRole: 'BD_LEAD',
    authorizedRoles: ['BD_LEAD'],
    authorizedWorkspaces: ['bangladesh'],
    expiresAt: futureExpiry,
  });

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/auth/v1/token?grant_type=password')) {
      return new Response(
        JSON.stringify({
          access_token: 'managed-jwt-token-abc',
          refresh_token: 'managed-refresh-xyz',
          expires_in: 3600,
          user: {
            id: 'auth-sub-bd-01',
            email: 'nadia.lead@oneworldbd.org',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('/session/access')) {
      return new Response(JSON.stringify(accessResponseBody), {
        status: accessResponseStatus,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.endsWith('/auth/staff/session')) {
      return new Response(JSON.stringify(accessResponseBody), {
        status: accessResponseStatus,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({
        error: { code: 'FORBIDDEN', message: 'Wrong office workspace denied.' },
        meta: makeEnvelope({}).meta,
      }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: true,
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        VITE_OWBD_SUPABASE_ANON_KEY: ANON_KEY,
      }),
    );

    // 1. Authorized managed staff sign-in (A74 -> A78) with real bearer token, zero MFA/device/IP gates
    const signIn = await adminApi.loginStaff('nadia.lead@oneworldbd.org', 'ValidStaffPass!2026');
    assert.equal(signIn.ok, true);
    assert.equal(signIn.data?.activeRole, 'BD_LEAD');
    assert.equal(signIn.data?.office, 'BD');
    assert.equal(signIn.data?.accessToken, 'managed-jwt-token-abc');
    assert.notEqual(signIn.data?.accessToken, signIn.data?.sessionId);
    assert.deepEqual(signIn.data?.authorizedWorkspaces, ['bangladesh']);

    // 2. Session restoration (A78)
    setAuthTokenProvider(() => 'managed-jwt-token-abc');
    const restored = await adminApi.restoreStaffSession('managed-jwt-token-abc');
    assert.equal(restored.ok, true);
    assert.equal(restored.data?.activeRole, 'BD_LEAD');

    // 3. Scope check (A76)
    const scoped = await adminApi.validateStaffSessionScope({
      accessToken: 'managed-jwt-token-abc',
      workspace: 'bangladesh',
      role: 'BD_LEAD',
    });
    assert.equal(scoped.ok, true);
    assert.equal(scoped.data?.office, 'BD');

    // 4. Wrong-office denial (403 FORBIDDEN on Serbia queue for BD actor)
    await assert.rejects(
      () => adminApi.getSerbiaQueue({ page: 1, pageSize: 10 }),
      (err: unknown) => err instanceof OwbdApiError && err.status === 403 && err.code === 'FORBIDDEN',
    );

    // 5. Citizen identity rejected fail-closed at runtime validation and sessionSecurity guard
    const citizenDto = {
      staffId: 'citizen-01',
      sessionId: 'sess-cit-01',
      fullName: 'Applicant One',
      email: 'citizen@example.com',
      accountType: 'CITIZEN',
      status: 'ACTIVE' as const,
      office: 'BD' as const,
      activeRole: 'BD_INTAKE' as const,
      authorizedRoles: ['BD_INTAKE' as const],
      authorizedWorkspaces: ['bangladesh' as const],
      accessToken: 'managed-jwt-token-abc',
      expiresAt: futureExpiry,
    };
    assert.equal(validateAuthenticatedStaffSession(citizenDto).failureCode, 'CITIZEN_IDENTITY_FORBIDDEN');
    accessResponseBody = makeEnvelope(citizenDto);
    await assert.rejects(
      () => adminApi.restoreStaffSession('managed-jwt-token-abc'),
      (err: unknown) =>
        err instanceof OwbdApiError &&
        (err.code === 'CITIZEN_IDENTITY_FORBIDDEN' || err.code === 'INVALID_RESPONSE_SCHEMA'),
    );

    // 6. Revoked session rejected with 401 SESSION_REVOKED
    accessResponseStatus = 401;
    accessResponseBody = {
      error: { code: 'SESSION_REVOKED', message: 'Session revoked.' },
      meta: makeEnvelope({}).meta,
    };
    await assert.rejects(
      () => adminApi.restoreStaffSession('managed-jwt-token-abc'),
      (err: unknown) => err instanceof OwbdApiError && err.status === 401 && err.code === 'SESSION_REVOKED',
    );

    // 7. Fail-closed expiresAt enforcement
    assert.equal(isTimestampExpired(new Date(Date.now() - 5_000).toISOString()), true);
    assert.equal(isTimestampExpired(''), true);
    assert.equal(isTimestampExpired(futureExpiry), false);
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    setAuthTokenProvider(() => null);
  }
});

test('V4.5 P04-03 & P04-08: D10 workflow downloads admin-dist, verifies provenance, enforces Pages workflow-only safeguard, and release-gate binds commit/run', async () => {
  const workflow = readRepoFile('.github/workflows/admin-pages.yml');

  // release-gate job must download admin-dist, verify dist/version.json, and pass evidence/commit/run env vars
  const releaseGateSection = workflow.slice(workflow.indexOf('  release-gate:'), workflow.indexOf('  deploy:'));
  assert.match(releaseGateSection, /actions\/download-artifact@v4/);
  assert.match(releaseGateSection, /name:\s*admin-dist/);
  assert.match(releaseGateSection, /path:\s*dist/);
  assert.match(releaseGateSection, /dist\/version\.json/);
  assert.match(releaseGateSection, /OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH:/);
  assert.match(releaseGateSection, /name:\s*hosted-acceptance-evidence/);
  assert.match(releaseGateSection, /scripts\/hosted-acceptance-transport\.mjs --write-github-env/);
  assert.match(releaseGateSection, /EXPECTED_SOURCE_COMMIT:\s*\$\{\{\s*github\.sha\s*\}\}/);
  assert.match(releaseGateSection, /EXPECTED_RUN_ID:\s*\$\{\{\s*github\.run_id\s*\}\}/);
  const hostedAcceptanceSection = workflow.slice(workflow.indexOf('  hosted-acceptance:'), workflow.indexOf('  release-gate:'));
  assert.match(hostedAcceptanceSection, /ADM-121 hosted synthetic acceptance/);
  assert.match(hostedAcceptanceSection, /EXPECTED_SOURCE_COMMIT:\s*\$\{\{\s*github\.sha\s*\}\}/);
  assert.match(hostedAcceptanceSection, /secrets\.OWBD_TEST_BD_EMAIL/);
  for (const role of ['BD', 'RS', 'ADMIN', 'RS_INTAKE', 'RS_LEAD', 'RS_INSPECTOR', 'RS_LEGAL', 'RS_DECIDER', 'RS_RELEASER', 'CLIENT', 'FOREIGN_CLIENT']) {
    const line = new RegExp('OWBD_TEST_' + role + '_PASSWORD:\\s*\\$\\{\\{\\s*secrets\\.OWBD_SIMULATED_PASSWORD\\s*\\}\\}');
    assert.match(hostedAcceptanceSection, line, role + ' must use the shared simulated password secret');
  }
  assert.match(hostedAcceptanceSection, /node scripts\/hosted-acceptance-handoff\.mjs/);
  assert.match(hostedAcceptanceSection, /actions\/upload-artifact@v4/);
  assert.doesNotMatch(releaseGateSection, /--skip-live-probe/);
  assert.doesNotMatch(releaseGateSection, /--connectivity-only/);
  assert.doesNotMatch(workflow, /continue-on-error:\s*true/);

  // deploy job must fail closed when Pages build_type != workflow (no warning-only legacy branch fallback)
  const deploySection = workflow.slice(workflow.indexOf('  deploy:'));
  assert.match(deploySection, /::error::/);
  assert.match(deploySection, /exit 1/);
  assert.doesNotMatch(deploySection, /pages-build-deployment/);

  // Runtime test of scripts/release-gate.mjs artifact provenance and commit-bound evidence
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v45-gate-'));
  try {
    fs.writeFileSync(path.join(tmpRoot, 'bun.lock'), '# mock bun lock\n', 'utf8');
    fs.mkdirSync(path.join(tmpRoot, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'dist', 'index.html'), '<html></html>', 'utf8');

    const commitSha = '3da8a06573f4754380f660fd5d6dc27eb930760f';
    const otherSha = '1111111111111111111111111111111111111111';
    const canonicalFetch = async () =>
      new Response(JSON.stringify(makeEnvelope({ status: 'ok' })), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    const passingEvidence = {
      authVerified: true,
      functionalPassed: true,
      sourceCommit: commitSha,
      frontendVersion: 'v4.6',
      backendVersion: 'owbd-api-live-r29',
      approvedEndpoint: PROD_API_URL,
      executionId: 'run-49267507189',
      executedAt: new Date().toISOString(),
      testResults: HOSTED_ACCEPTANCE_JOURNEYS.map((j: { id: string; name: string }) => ({
        id: j.id,
        name: j.name,
        status: 'PASS',
        detail: `Verified live execution of ${j.id} with canonical envelope and scope.`,
        executedAt: new Date().toISOString(),
      })),
    };

    // Missing dist/version.json when EXPECTED_SOURCE_COMMIT is set -> FAIL
    const missingVersion = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        EXPECTED_SOURCE_COMMIT: commitSha,
        EXPECTED_RUN_ID: '49267507189',
      },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: passingEvidence,
      fetchImpl: canonicalFetch,
    });
    assert.equal(missingVersion.passed, false);
    assert.ok(missingVersion.failures.some((f: string) => f.includes('ARTIFACT_PROVENANCE_MISSING')));

    // Mismatched dist/version.json sha -> FAIL
    fs.writeFileSync(
      path.join(tmpRoot, 'dist', 'version.json'),
      JSON.stringify({ sha: otherSha, build: '49267507189' }),
      'utf8',
    );
    const mismatchedArtifact = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        EXPECTED_SOURCE_COMMIT: commitSha,
        EXPECTED_RUN_ID: '49267507189',
      },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: passingEvidence,
      fetchImpl: canonicalFetch,
    });
    assert.equal(mismatchedArtifact.passed, false);
    assert.ok(mismatchedArtifact.failures.some((f: string) => f.includes('ARTIFACT_COMMIT_MISMATCH')));

    // Stale hosted evidence bound to a different sourceCommit -> FAIL
    fs.writeFileSync(
      path.join(tmpRoot, 'dist', 'version.json'),
      JSON.stringify({ sha: commitSha, build: '49267507189' }),
      'utf8',
    );
    const staleEvidenceCheck = validateHostedAcceptanceEvidence(
      { ...passingEvidence, sourceCommit: otherSha },
      PROD_API_URL,
      commitSha,
    );
    assert.equal(staleEvidenceCheck.ok, false);

    // Matching dist/version.json + canonical live probe + commit-bound evidence -> PASS
    const allMatch = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        EXPECTED_SOURCE_COMMIT: commitSha,
        EXPECTED_RUN_ID: '49267507189',
      },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: passingEvidence,
      fetchImpl: canonicalFetch,
    });
    assert.equal(allMatch.passed, true, allMatch.failures.join('; '));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('V4.5 P04-04: Authoritative 68-op API registry uses structured DTO request schemas and accurate transport classifications', () => {
  assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68);

  const byId = new Map(ADMIN_OPERATIONS_REGISTRY.map((op) => [op.operationId, op]));
  assert.equal(byId.get('A74')?.transportType, 'MANAGED_AUTH');
  assert.equal(byId.get('A74')?.gatewayRouteConfirmed, false);
  assert.equal(byId.get('A76')?.transportType, 'COMPOSITE_AUTH');
  assert.equal(byId.get('A76')?.gatewayRouteConfirmed, false);
  assert.equal(byId.get('A77')?.transportType, 'COMPOSITE_AUTH');
  assert.equal(byId.get('A77')?.gatewayRouteConfirmed, true);
  assert.equal(byId.get('A78')?.transportType, 'HTTP_API');
  assert.equal(byId.get('A78')?.gatewayRouteConfirmed, true);
  assert.equal(byId.get('A71')?.transportType, 'BINARY_STREAM');

  for (const op of ADMIN_OPERATIONS_REGISTRY) {
    assert.equal(op.status, 'API_INTEGRATED', `${op.operationId} must remain API_INTEGRATED`);
    assert.equal(op.runtimeValidated, true, `${op.operationId} must remain runtimeValidated`);
    assert.equal(
      op.sqlDependency,
      'UNRESOLVED_BACKEND_SOURCE_UNAVAILABLE',
      `${op.operationId} must not fabricate SQL names`,
    );
    assert.equal(
      op.hostedVerification,
      op.connectedAcceptanceEvidence?.includes('Main run #210') ? 'PARTIAL' : 'UNVERIFIED',
      `${op.operationId} must match exact hosted evidence without treating root 404 as an outage`,
    );
    assert.ok(op.requestSchema && op.requestSchema.length > 0, `${op.operationId} missing requestSchema`);
    assert.doesNotMatch(
      op.requestSchema,
      /^(GET|POST|PATCH|DELETE)\s+\//,
      `${op.operationId} requestSchema must be a structured DTO name, not a raw method/path string`,
    );
    assert.ok(op.errorEnvelope, `${op.operationId} missing errorEnvelope`);
    assert.ok(op.cacheInvalidation, `${op.operationId} missing cacheInvalidation`);
  }
});

test('V4.5 P04-07 & P04-08: Executable ADM-121 16-journey handoff fails closed offline and release integrity stays honest', async () => {
  // All 16 mandatory ADM-121 journeys are explicitly enumerated
  assert.equal(HOSTED_ACCEPTANCE_JOURNEYS.length, 16);

  // Fails closed when credentials or approved production URL are missing
  const missingCfg = validateHostedHandoffConfig({});
  assert.equal(missingCfg.ok, false);
  assert.ok(missingCfg.errors.length >= 6);

  // Rejects fixtures mode and candidate endpoints
  const candidateCfg = validateHostedHandoffConfig({
    VITE_OWBD_DATA_MODE: 'fixtures',
    VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api-candidate',
    VITE_OWBD_SUPABASE_URL: PROD_SUPABASE_URL,
    VITE_OWBD_SUPABASE_ANON_KEY: ANON_KEY,
    EXPECTED_SOURCE_COMMIT: '3da8a06573f4754380f660fd5d6dc27eb930760f',
    OWBD_TEST_BD_EMAIL: 'bd@test.invalid',
    OWBD_TEST_BD_PASSWORD: 'synthetic-password',
    OWBD_TEST_RS_EMAIL: 'rs@test.invalid',
    OWBD_TEST_RS_PASSWORD: 'synthetic-password',
    OWBD_TEST_ADMIN_EMAIL: 'admin@test.invalid',
    OWBD_TEST_ADMIN_PASSWORD: 'synthetic-password',
  });
  assert.equal(candidateCfg.ok, false);
  assert.ok(candidateCfg.errors.some((e: string) => e.includes('FIXTURE_MODE_FORBIDDEN')));
  assert.ok(candidateCfg.errors.some((e: string) => e.includes('VITE_OWBD_API_BASE_URL invalid')));

  // Offline/404 execution fails closed and NEVER fabricates passing evidence
  const live404 = await runHostedAcceptanceHandoff({
    env: {
      VITE_OWBD_DATA_MODE: 'connected',
      VITE_OWBD_API_BASE_URL: PROD_API_URL,
      VITE_OWBD_SUPABASE_URL: PROD_SUPABASE_URL,
      VITE_OWBD_SUPABASE_ANON_KEY: ANON_KEY,
      EXPECTED_SOURCE_COMMIT: '3da8a06573f4754380f660fd5d6dc27eb930760f',
      OWBD_TEST_BD_EMAIL: 'bd@test.invalid',
      OWBD_TEST_BD_PASSWORD: 'synthetic-password',
      OWBD_TEST_RS_EMAIL: 'rs@test.invalid',
      OWBD_TEST_RS_PASSWORD: 'synthetic-password',
      OWBD_TEST_ADMIN_EMAIL: 'admin@test.invalid',
      OWBD_TEST_ADMIN_PASSWORD: 'synthetic-password',
    },
    fetchImpl: async () => new Response(JSON.stringify({ code: 'NOT_FOUND' }), { status: 404 }),
  });
  assert.equal(live404.passed, false);
  assert.equal(live404.blocked, true);

  // Honest acceptance register preservation: 121/122 frontend verified, ADM-121 hosted PASS with selected-path API evidence
  const verifiedFrontendCount = ADM_ACCEPTANCE_MATRIX.filter(
    (item) => item.frontendStatus === 'VERIFIED FRONTEND',
  ).length;
  const hostedVerifiedCount = ADM_ACCEPTANCE_MATRIX.filter(
    (item) => item.connectedApiStatus === 'VERIFIED CONNECTED',
  ).length;
  const adm121 = ADM_ACCEPTANCE_MATRIX.find((item) => item.itemId === 'ADM-121');
  assert.equal(ADM_ACCEPTANCE_MATRIX.length, 122);
  assert.equal(verifiedFrontendCount, 121);
  assert.equal(hostedVerifiedCount, 0);
  assert.equal(adm121?.frontendStatus, 'PARTIAL');
  assert.equal(adm121?.hostedAcceptanceStatus, 'PASS');

  // Lockfile integrity: single authoritative bun.lock, zero competing package-lock.json
  assert.equal(fs.existsSync(path.join(ROOT, 'bun.lock')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'package-lock.json')), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adminApi } from '../api/endpoints/adminApi';
import { setAuthTokenProvider, OwbdApiError } from '../api/client/apiClient';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';
import { resolveAppEnvironment, setRuntimeEnvironmentOverrideForTests } from '../app/configuration/env';
import {
  MANDATORY_HOSTED_JOURNEYS,
  MANDATORY_HOSTED_JOURNEY_IDS,
} from '../../scripts/hosted-acceptance-registry.mjs';
import {
  runReleaseGate,
  validateHostedAcceptanceEvidence,
} from '../../scripts/release-gate.mjs';
import {
  HOSTED_ACCEPTANCE_JOURNEYS,
  runHostedAcceptanceHandoff,
} from '../../scripts/hosted-acceptance-handoff.mjs';

const ROOT = process.cwd();
const PROD_API_URL = 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api';
const PROD_SUPABASE_URL = 'https://kxnwyeqyutuedowmrjll.supabase.co';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.sig';
const COMMIT_SHA = '7d61732bc9265e710e2d940bba99d5243b6bc5b6';

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeEnvelope(data: unknown) {
  return {
    data,
    meta: {
      requestId: '77777777-7777-4777-8777-777777777777',
      serverTime: new Date().toISOString(),
      contractVersion: '1.1',
    },
  };
}

function makeAll16PassingResults() {
  const executedAt = new Date().toISOString();
  return MANDATORY_HOSTED_JOURNEYS.map((j: { id: string; name: string }) => ({
    id: j.id,
    name: j.name,
    status: 'PASS',
    detail: `Observed HTTP 200 canonical FINAL R3 envelope and verified actor scope for ${j.id}.`,
    executedAt,
  }));
}

function makeValidEvidence(overrides: Record<string, unknown> = {}) {
  return {
    authVerified: true,
    functionalPassed: true,
    sourceCommit: COMMIT_SHA,
    frontendVersion: 'v4.6.0',
    backendVersion: 'owbd-api-r29-live',
    approvedEndpoint: PROD_API_URL,
    executionId: 'adm121-live-20261214-001',
    executedAt: new Date().toISOString(),
    testResults: makeAll16PassingResults(),
    ...overrides,
  };
}

test('V4.6 F02: Shared 16-journey release-evidence validator rejects incomplete, duplicate, unknown, contradictory, placeholder, and unrelated-release evidence', async () => {
  // Single shared canonical registry consumed by both release-gate and handoff runner
  assert.equal(MANDATORY_HOSTED_JOURNEYS.length, 16);
  assert.equal(HOSTED_ACCEPTANCE_JOURNEYS.length, 16);
  assert.deepEqual(
    HOSTED_ACCEPTANCE_JOURNEYS.map((j: { id: string }) => j.id),
    MANDATORY_HOSTED_JOURNEY_IDS,
  );
  assert.equal(new Set(MANDATORY_HOSTED_JOURNEY_IDS).size, 16);

  const opts = { expectedFrontendVersion: 'v4.6.0', expectedBackendVersion: 'owbd-api-r29-live' };

  // Baseline valid 16-journey evidence PASSES
  assert.equal(
    validateHostedAcceptanceEvidence(makeValidEvidence(), PROD_API_URL, COMMIT_SHA, opts).ok,
    true,
  );

  // 1. Single-journey evidence (confirmed V4.5 defect) MUST FAIL
  const singleJourney = validateHostedAcceptanceEvidence(
    makeValidEvidence({ testResults: [makeAll16PassingResults()[0]] }),
    PROD_API_URL,
    COMMIT_SHA,
    opts,
  );
  assert.equal(singleJourney.ok, false);
  assert.match(singleJourney.reason ?? '', /INCOMPLETE_ACCEPTANCE_EVIDENCE/);

  // 2. Missing 1 of 16 mandatory journeys (15/16) MUST FAIL
  const fifteenJourneys = validateHostedAcceptanceEvidence(
    makeValidEvidence({ testResults: makeAll16PassingResults().slice(0, 15) }),
    PROD_API_URL,
    COMMIT_SHA,
    opts,
  );
  assert.equal(fifteenJourneys.ok, false);
  assert.match(fifteenJourneys.reason ?? '', /INCOMPLETE_ACCEPTANCE_EVIDENCE/);

  // 3. Duplicate mandatory journey ID (16 items with J01 duplicated and J16 omitted) MUST FAIL
  const dupResults = makeAll16PassingResults();
  dupResults[15] = { ...dupResults[0] };
  const duplicateCheck = validateHostedAcceptanceEvidence(
    makeValidEvidence({ testResults: dupResults }),
    PROD_API_URL,
    COMMIT_SHA,
    opts,
  );
  assert.equal(duplicateCheck.ok, false);
  assert.match(duplicateCheck.reason ?? '', /DUPLICATE_JOURNEY_ID/);

  // 4. Substituted unknown journey ID MUST FAIL
  const unknownResults = makeAll16PassingResults();
  unknownResults[15] = { ...unknownResults[15], id: 'J99_SUBSTITUTED_UNKNOWN' };
  const unknownCheck = validateHostedAcceptanceEvidence(
    makeValidEvidence({ testResults: unknownResults }),
    PROD_API_URL,
    COMMIT_SHA,
    opts,
  );
  assert.equal(unknownCheck.ok, false);
  assert.match(unknownCheck.reason ?? '', /UNKNOWN_JOURNEY_ID/);

  // 5. Boolean-only { passed: true } without explicit status: 'PASS' MUST FAIL
  const boolOnlyResults = makeAll16PassingResults().map((r, idx) =>
    idx === 0 ? { id: r.id, name: r.name, passed: true, detail: r.detail } : r,
  );
  const boolOnlyCheck = validateHostedAcceptanceEvidence(
    makeValidEvidence({ testResults: boolOnlyResults }),
    PROD_API_URL,
    COMMIT_SHA,
    opts,
  );
  assert.equal(boolOnlyCheck.ok, false);
  assert.match(boolOnlyCheck.reason ?? '', /JOURNEY_NOT_PASSED/);

  // 6. Contradictory journey flags ({ status: 'PASS', passed: false }) MUST FAIL
  const contradictoryJourneyResults = makeAll16PassingResults();
  contradictoryJourneyResults[3] = { ...contradictoryJourneyResults[3], passed: false } as never;
  const contradictoryJourney = validateHostedAcceptanceEvidence(
    makeValidEvidence({ testResults: contradictoryJourneyResults }),
    PROD_API_URL,
    COMMIT_SHA,
    opts,
  );
  assert.equal(contradictoryJourney.ok, false);
  assert.match(contradictoryJourney.reason ?? '', /JOURNEY_NOT_PASSED/);

  // 7. Contradictory top-level flags (manualPass: true / blocked: true / passed: false / status: 'PARTIAL') MUST FAIL
  for (const badTop of [
    { manualPass: true },
    { blocked: true },
    { passed: false },
    { status: 'PARTIAL' },
  ]) {
    const res = validateHostedAcceptanceEvidence(
      makeValidEvidence(badTop),
      PROD_API_URL,
      COMMIT_SHA,
      opts,
    );
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /CONTRADICTORY_ACCEPTANCE_EVIDENCE/);
  }

  // 8. Missing or placeholder execution evidence MUST FAIL
  for (const badDetail of ['', 'ok', 'manual pass approved', 'mock fixture verified']) {
    const badResults = makeAll16PassingResults();
    badResults[2] = { ...badResults[2], detail: badDetail };
    const res = validateHostedAcceptanceEvidence(
      makeValidEvidence({ testResults: badResults }),
      PROD_API_URL,
      COMMIT_SHA,
      opts,
    );
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /MISSING_EXECUTION_EVIDENCE/);
  }

  // 9. Unrelated release metadata (commit, frontendVersion, backendVersion, placeholder backendVersion, candidate endpoint) MUST FAIL
  assert.equal(
    validateHostedAcceptanceEvidence(
      makeValidEvidence({ sourceCommit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }),
      PROD_API_URL,
      COMMIT_SHA,
      opts,
    ).ok,
    false,
  );
  assert.equal(
    validateHostedAcceptanceEvidence(
      makeValidEvidence({ frontendVersion: 'v4.5.0' }),
      PROD_API_URL,
      COMMIT_SHA,
      opts,
    ).ok,
    false,
  );
  assert.equal(
    validateHostedAcceptanceEvidence(
      makeValidEvidence({ backendVersion: 'owbd-api-r28-old' }),
      PROD_API_URL,
      COMMIT_SHA,
      opts,
    ).ok,
    false,
  );
  assert.equal(
    validateHostedAcceptanceEvidence(
      makeValidEvidence({ backendVersion: 'UNCONFIRMED_BACKEND_VERSION' }),
      PROD_API_URL,
      COMMIT_SHA,
    ).ok,
    false,
  );
  assert.equal(
    validateHostedAcceptanceEvidence(
      makeValidEvidence({
        approvedEndpoint: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api-candidate',
      }),
      PROD_API_URL,
      COMMIT_SHA,
      opts,
    ).ok,
    false,
  );

  // 10. Non-existent OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH file MUST FAIL explicitly in runReleaseGate
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v46-missing-ev-'));
  try {
    fs.writeFileSync(path.join(tmpRoot, 'bun.lock'), '# mock lock\n', 'utf8');
    fs.mkdirSync(path.join(tmpRoot, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'dist', 'index.html'), '<html></html>', 'utf8');
    fs.writeFileSync(
      path.join(tmpRoot, 'dist', 'version.json'),
      JSON.stringify({ sha: COMMIT_SHA, build: '49271530368' }),
      'utf8',
    );
    const gateRes = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH: 'non-existent-evidence.json',
        EXPECTED_SOURCE_COMMIT: COMMIT_SHA,
        EXPECTED_RUN_ID: '49271530368',
      },
      requireHostedAcceptance: true,
      fetchImpl: async () =>
        new Response(JSON.stringify(makeEnvelope({ status: 'ok' })), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    assert.equal(gateRes.passed, false);
    assert.ok(gateRes.failures.some((f: string) => f.includes('HOSTED_ACCEPTANCE_FILE_MISSING')));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('V4.6 F03: Hosted acceptance runner validates authoritative envelopes/actor scopes and never emits passing file until all 16 journeys genuinely pass', async () => {
  const futureExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const baseEnv = {
    VITE_OWBD_DATA_MODE: 'connected',
    VITE_OWBD_API_BASE_URL: PROD_API_URL,
    VITE_OWBD_SUPABASE_URL: PROD_SUPABASE_URL,
    VITE_OWBD_SUPABASE_ANON_KEY: ANON_KEY,
    EXPECTED_SOURCE_COMMIT: COMMIT_SHA,
    OWBD_FRONTEND_VERSION: 'v4.6.0',
    OWBD_BACKEND_VERSION: 'owbd-api-r29-live',
    OWBD_TEST_BD_EMAIL: 'bd-synth@test.invalid',
    OWBD_TEST_BD_PASSWORD: 'synth-bd-password',
    OWBD_TEST_RS_EMAIL: 'rs-synth@test.invalid',
    OWBD_TEST_RS_PASSWORD: 'synth-rs-password',
    OWBD_TEST_ADMIN_EMAIL: 'admin-synth@test.invalid',
    OWBD_TEST_ADMIN_PASSWORD: 'synth-admin-password',
  };

  // 1. Bare HTTP 200 with non-canonical body / wrong actor scope MUST FAIL J01 (not treat HTTP 200 as PASS)
  const bare200Run = await runHostedAcceptanceHandoff({
    env: baseEnv,
    fetchImpl: async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/v1/token')) {
        return new Response(
          JSON.stringify({ access_token: 'tok-x', user: { id: 'sub-x' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  assert.equal(bare200Run.passed, false);
  const j01Bare = bare200Run.evidence?.testResults.find(
    (r: { id: string }) => r.id === 'J01_MANAGED_STAFF_SIGN_IN',
  );
  assert.equal(j01Bare?.status, 'FAIL');

  // Helper simulating valid live responses for the 7 runner-executed journeys
  let bdRevoked = false;
  const validLiveFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const auth = headers.get('authorization') ?? '';
    if (url.includes('/auth/v1/token')) {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (body.email.startsWith('bd-')) {
        bdRevoked = false;
        return new Response(JSON.stringify({ access_token: 'jwt-bd', user: { id: 'sub-bd' } }), { status: 200 });
      }
      if (body.email.startsWith('rs-')) {
        return new Response(JSON.stringify({ access_token: 'jwt-rs', user: { id: 'sub-rs' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ access_token: 'jwt-admin', user: { id: 'sub-admin' } }), { status: 200 });
    }
    if (url.endsWith('/session/access')) {
      if (auth === 'Bearer jwt-bd') {
        if (bdRevoked) {
          return new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Revoked' } }), { status: 401 });
        }
        return new Response(
          JSON.stringify(
            makeEnvelope({
              status: 'ACTIVE',
              office: 'BD',
              activeRole: 'BD_LEAD',
              authorizedWorkspaces: ['bangladesh'],
              expiresAt: futureExpiry,
            }),
          ),
          { status: 200 },
        );
      }
      if (auth === 'Bearer jwt-rs') {
        return new Response(
          JSON.stringify(
            makeEnvelope({
              status: 'ACTIVE',
              office: 'RS',
              activeRole: 'RS_LEAD',
              authorizedWorkspaces: ['serbia'],
              expiresAt: futureExpiry,
            }),
          ),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify(
          makeEnvelope({
            status: 'ACTIVE',
            office: 'GLOBAL',
            activeRole: 'SUPER_ADMIN',
            authorizedWorkspaces: ['administration'],
            expiresAt: futureExpiry,
          }),
        ),
        { status: 200 },
      );
    }
    if (url.endsWith('/bd/queue')) {
      if (auth !== 'Bearer jwt-bd') {
        return new Response(JSON.stringify({ error: { code: 'FORBIDDEN', message: 'Denied' } }), { status: 403 });
      }
      return new Response(JSON.stringify(makeEnvelope({ items: [] })), { status: 200 });
    }
    if (url.endsWith('/rs/queue')) {
      if (auth !== 'Bearer jwt-rs') {
        return new Response(JSON.stringify({ error: { code: 'FORBIDDEN', message: 'Denied' } }), { status: 403 });
      }
      return new Response(JSON.stringify(makeEnvelope({ items: [] })), { status: 200 });
    }
    if (url.endsWith('/admin/config/overview')) {
      if (auth !== 'Bearer jwt-admin') {
        return new Response(JSON.stringify({ error: { code: 'FORBIDDEN', message: 'Denied' } }), { status: 403 });
      }
      return new Response(JSON.stringify(makeEnvelope({ totalCases: 0 })), { status: 200 });
    }
    if (url.endsWith('/session/revoke-file-grants')) {
      bdRevoked = true;
      return new Response(JSON.stringify(makeEnvelope({ accepted: true })), { status: 200 });
    }
    if (url.includes('/auth/v1/logout?scope=local')) {
      bdRevoked = true;
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ error: { code: 'NOT_FOUND' } }), { status: 404 });
  };

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v46-handoff-'));
  try {
    const outFile = path.join(tmpDir, 'evidence.json');

    // 2. Only the 7 runner journeys pass (9 non-runner journeys unexecuted) -> MUST remain BLOCKED and NOT write outFile
    const partialRun = await runHostedAcceptanceHandoff({
      env: baseEnv,
      outputPath: outFile,
      fetchImpl: validLiveFetch,
    });
    assert.equal(partialRun.passed, false);
    assert.equal(partialRun.blocked, true);
    assert.equal(fs.existsSync(outFile), false);
    const passedCount = partialRun.evidence?.testResults.filter(
      (r: { status: string }) => r.status === 'PASS',
    ).length;
    assert.equal(passedCount, 7);

    // 3. Fabricated/placeholder supplemental evidence for the 9 non-runner journeys MUST be rejected
    const fakeSupplemental = MANDATORY_HOSTED_JOURNEYS.filter(
      (j: { automatedByRunner: boolean }) => !j.automatedByRunner,
    ).map((j: { id: string }) => ({
      id: j.id,
      status: 'PASS',
      detail: 'manual pass placeholder',
      executedAt: new Date().toISOString(),
    }));
    const fakeRun = await runHostedAcceptanceHandoff({
      env: baseEnv,
      outputPath: outFile,
      supplementalJourneyResults: fakeSupplemental,
      fetchImpl: validLiveFetch,
    });
    assert.equal(fakeRun.passed, false);
    assert.equal(fs.existsSync(outFile), false);

    // 4. All 7 runner checks + all 9 separately verified non-runner supplemental journeys PASS -> writes valid release-gate evidence
    const realSupplemental = MANDATORY_HOSTED_JOURNEYS.filter(
      (j: { automatedByRunner: boolean }) => !j.automatedByRunner,
    ).map((j: { id: string }) => ({
      id: j.id,
      status: 'PASS',
      detail: `Live hosted backend verification passed for ${j.id} with SQL persistence check.`,
      executedAt: new Date().toISOString(),
    }));
    const fullRun = await runHostedAcceptanceHandoff({
      env: baseEnv,
      outputPath: outFile,
      supplementalJourneyResults: realSupplemental,
      fetchImpl: validLiveFetch,
    });
    assert.equal(fullRun.passed, true, fullRun.errors.join('; '));
    assert.equal(fs.existsSync(outFile), true);
    const written = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    assert.equal(
      validateHostedAcceptanceEvidence(written, PROD_API_URL, COMMIT_SHA, {
        expectedFrontendVersion: 'v4.6.0',
        expectedBackendVersion: 'owbd-api-r29-live',
      }).ok,
      true,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('V4.6 F01: A76 resolves via authoritative A78 GET /session/access projection without inventing a gateway and fails closed on scope mismatch', async () => {
  const originalFetch = globalThis.fetch;
  const requestedPaths: string[] = [];
  const futureExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedPaths.push(url);
    assert.doesNotMatch(
      url,
      /\/auth\/staff\/session$/,
      'A76 must NOT invent or assume an unconfirmed /auth/staff/session gateway route',
    );
    return new Response(
      JSON.stringify(
        makeEnvelope({
          staffId: 'staff-bd-01',
          sessionId: 'sess-a76-01',
          fullName: 'Nadia Rahman',
          email: 'nadia.lead@oneworldbd.org',
          status: 'ACTIVE',
          office: 'BD',
          activeRole: 'BD_LEAD',
          authorizedRoles: ['BD_LEAD'],
          authorizedWorkspaces: ['bangladesh'],
          expiresAt: futureExpiry,
        }),
      ),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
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
    setAuthTokenProvider(() => 'valid-a76-bearer');

    // Authorized matching scope PASSES via GET /session/access
    const okScope = await adminApi.validateStaffSessionScope({
      accessToken: 'valid-a76-bearer',
      workspace: 'bangladesh',
      role: 'BD_LEAD',
    });
    assert.equal(okScope.ok, true);
    assert.equal(okScope.operationId, 'A76');
    assert.equal(okScope.data?.activeRole, 'BD_LEAD');
    assert.ok(requestedPaths.every((u) => u.endsWith('/session/access')));

    // Unauthorized role or wrong workspace FAILS CLOSED with 403 FORBIDDEN
    await assert.rejects(
      () =>
        adminApi.validateStaffSessionScope({
          accessToken: 'valid-a76-bearer',
          workspace: 'serbia',
          role: 'RS_LEAD',
        }),
      (err: unknown) => err instanceof OwbdApiError && err.status === 403 && err.code === 'FORBIDDEN',
    );
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    setAuthTokenProvider(() => null);
  }
});

test('V4.6 F04/F05/F06: 68-op API-SQL handoff honesty, D10 reproducible evidence handoff, asset hygiene, and ADM-121 honesty', () => {
  // F04: Every operation explicitly records unverified backend DTO/SQL/live-acceptance dependencies
  assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68);
  const a76 = ADMIN_OPERATIONS_REGISTRY.find((op) => op.operationId === 'A76');
  assert.match(a76?.providerEndpoint ?? '', /GET \/session\/access/);
  assert.match(a76?.backendHandoffDependency ?? '', /backend owner/i);
  for (const op of ADMIN_OPERATIONS_REGISTRY) {
    assert.equal(op.requestDtoVerifiedAgainstBackend, false);
    assert.equal(op.responseDtoVerifiedAgainstBackend, false);
    assert.equal(op.sqlDependency, 'UNRESOLVED_BACKEND_SOURCE_UNAVAILABLE');
    assert.equal(op.connectedAcceptanceEvidence, 'UNVERIFIED_PENDING_LIVE_OWBD_API');
    assert.equal(op.hostedVerification, 'BLOCKED_BACKEND_404');
    assert.ok(op.backendHandoffDependency && op.backendHandoffDependency.length > 20);
  }

  // F05: Workflow preserves D10 protection and supports reproducible hosted evidence + version handoff
  const workflow = readRepoFile('.github/workflows/admin-pages.yml');
  assert.match(workflow, /hosted_acceptance_evidence_path:/);
  assert.match(workflow, /EXPECTED_FRONTEND_VERSION:/);
  assert.match(workflow, /EXPECTED_BACKEND_VERSION:/);
  assert.match(workflow, /actions\/download-artifact@v4/);
  assert.doesNotMatch(workflow, /continue-on-error:\s*true/);
  assert.doesNotMatch(workflow, /--skip-live-probe|--connectivity-only/);

  // F06: pages.mjs blocks unneeded export artifacts and acceptance JSON from public dist/ assets
  const pagesScript = readRepoFile('scripts/pages.mjs');
  assert.match(pagesScript, /package-lock\\\.json/);
  assert.match(pagesScript, /zip\|bundle\|bak\|log/);
  assert.equal(fs.existsSync(path.join(ROOT, 'bun.lock')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'package-lock.json')), false);

  // Honest register preservation: 121/122 frontend verified, ADM-121 PARTIAL/BLOCKED, 0/122 hosted
  assert.equal(ADM_ACCEPTANCE_MATRIX.length, 122);
  assert.equal(
    ADM_ACCEPTANCE_MATRIX.filter((item) => item.frontendStatus === 'VERIFIED FRONTEND').length,
    121,
  );
  assert.equal(
    ADM_ACCEPTANCE_MATRIX.filter((item) => item.connectedApiStatus === 'VERIFIED CONNECTED').length,
    0,
  );
  const adm121 = ADM_ACCEPTANCE_MATRIX.find((item) => item.itemId === 'ADM-121');
  assert.equal(adm121?.frontendStatus, 'PARTIAL');
  assert.equal(adm121?.hostedAcceptanceStatus, 'BLOCKED');
});

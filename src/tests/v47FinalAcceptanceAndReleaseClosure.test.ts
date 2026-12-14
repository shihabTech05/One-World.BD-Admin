import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MANDATORY_HOSTED_JOURNEYS } from '../../scripts/hosted-acceptance-registry.mjs';
import {
  runReleaseGate,
  validateHostedAcceptanceEvidence,
} from '../../scripts/release-gate.mjs';
import { runHostedAcceptanceHandoff } from '../../scripts/hosted-acceptance-handoff.mjs';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';

const ROOT = process.cwd();
const PROD_API_URL = 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api';
const PROD_SUPABASE_URL = 'https://kxnwyeqyutuedowmrjll.supabase.co';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.sig';
const FULL_COMMIT_SHA = '1f30eac64ed8022a20d4cf0e451c730906b0e942';

function makeEnvelope(data: unknown, backendVersion?: string) {
  return {
    data,
    meta: {
      requestId: '88888888-8888-4888-8888-888888888888',
      serverTime: new Date().toISOString(),
      contractVersion: '1.1',
      ...(backendVersion ? { backendVersion } : {}),
    },
  };
}

function makeAll16Results() {
  const executedAt = new Date().toISOString();
  return MANDATORY_HOSTED_JOURNEYS.map((j: { id: string; name: string }) => ({
    id: j.id,
    name: j.name,
    status: 'PASS',
    detail: `Verified canonical response envelope and actor authorization for ${j.id}.`,
    executedAt,
  }));
}

function makeEvidence(overrides: Record<string, unknown> = {}) {
  return {
    authVerified: true,
    functionalPassed: true,
    sourceCommit: FULL_COMMIT_SHA,
    frontendVersion: 'v4.7.0',
    backendVersion: 'owbd-api-r30-live',
    approvedEndpoint: PROD_API_URL,
    executionId: 'adm121-v47-run-001',
    executedAt: new Date().toISOString(),
    testResults: makeAll16Results(),
    ...overrides,
  };
}

test('V4.7 Batch B #1 & #2: Release gate enforces exact full-commit match and mandatory executedAt timestamps on every journey', () => {
  const opts = { expectedFrontendVersion: 'v4.7.0', expectedBackendVersion: 'owbd-api-r30-live' };

  // 1. Exact 40-char commit match PASSES
  assert.equal(
    validateHostedAcceptanceEvidence(makeEvidence(), PROD_API_URL, FULL_COMMIT_SHA, opts).ok,
    true,
  );

  // 2. Truncated short commit prefix MUST FAIL against full 40-char release SHA (no startsWith shortcut!)
  const shortCommitRes = validateHostedAcceptanceEvidence(
    makeEvidence({ sourceCommit: FULL_COMMIT_SHA.slice(0, 7) }),
    PROD_API_URL,
    FULL_COMMIT_SHA,
    opts,
  );
  assert.equal(shortCommitRes.ok, false);
  assert.match(shortCommitRes.reason ?? '', /does not exactly match/);

  // 3. Missing executedAt timestamp on even one of 16 journeys MUST FAIL closed
  const missingTsResults = makeAll16Results().map((entry, idx) =>
    idx === 5 ? { id: entry.id, name: entry.name, status: entry.status, detail: entry.detail } : entry,
  );
  const missingTsRes = validateHostedAcceptanceEvidence(
    makeEvidence({ testResults: missingTsResults }),
    PROD_API_URL,
    FULL_COMMIT_SHA,
    opts,
  );
  assert.equal(missingTsRes.ok, false);
  assert.match(missingTsRes.reason ?? '', /MISSING_JOURNEY_TIMESTAMP/);

  // 4. Invalid executedAt timestamp MUST FAIL closed
  const invalidTsResults = makeAll16Results();
  invalidTsResults[2] = { ...invalidTsResults[2], executedAt: 'not-a-valid-date' };
  const invalidTsRes = validateHostedAcceptanceEvidence(
    makeEvidence({ testResults: invalidTsResults }),
    PROD_API_URL,
    FULL_COMMIT_SHA,
    opts,
  );
  assert.equal(invalidTsRes.ok, false);
  assert.match(invalidTsRes.reason ?? '', /INVALID_JOURNEY_TIMESTAMP/);
});

test('V4.7 Batch B #5 & #6: Release gate binds artifact frontendVersion and live probe backendVersion, and workflow verifies evidence transport', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v47-version-'));
  try {
    fs.writeFileSync(path.join(tmpRoot, 'bun.lock'), '# mock lock\n', 'utf8');
    fs.mkdirSync(path.join(tmpRoot, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'dist', 'index.html'), '<html></html>', 'utf8');
    fs.writeFileSync(
      path.join(tmpRoot, 'dist', 'version.json'),
      JSON.stringify({
        sha: FULL_COMMIT_SHA,
        build: '49273964760',
        frontendVersion: 'v4.7.0',
      }),
      'utf8',
    );

    const liveFetch = async () =>
      new Response(JSON.stringify(makeEnvelope({ status: 'ok' }, 'owbd-api-r30-live')), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    // Mismatched artifact frontendVersion vs evidence frontendVersion -> FAIL
    const mismatchedFrontend = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        EXPECTED_SOURCE_COMMIT: FULL_COMMIT_SHA,
        EXPECTED_RUN_ID: '49273964760',
      },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: makeEvidence({ frontendVersion: 'v4.6.0' }),
      fetchImpl: liveFetch,
    });
    assert.equal(mismatchedFrontend.passed, false);
    assert.ok(mismatchedFrontend.failures.some((f: string) => f.includes('frontendVersion')));

    // Mismatched live backendVersion vs evidence backendVersion -> FAIL
    const mismatchedBackend = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        EXPECTED_SOURCE_COMMIT: FULL_COMMIT_SHA,
        EXPECTED_RUN_ID: '49273964760',
      },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: makeEvidence({ backendVersion: 'owbd-api-r29-stale' }),
      fetchImpl: liveFetch,
    });
    assert.equal(mismatchedBackend.passed, false);
    assert.ok(mismatchedBackend.failures.some((f: string) => f.includes('backendVersion')));

    // Matching dist/version.json frontendVersion + live backendVersion + evidence -> PASS
    const aligned = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        EXPECTED_SOURCE_COMMIT: FULL_COMMIT_SHA,
        EXPECTED_RUN_ID: '49273964760',
      },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: makeEvidence(),
      fetchImpl: liveFetch,
    });
    assert.equal(aligned.passed, true, aligned.failures.join('; '));

    // scripts/pages.mjs & .github/workflows/admin-pages.yml checks
    const pagesSrc = fs.readFileSync(path.join(ROOT, 'scripts/pages.mjs'), 'utf8');
    assert.match(pagesSrc, /frontendVersion:\s*rawFrontendVersion/);

    const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/admin-pages.yml'), 'utf8');
    assert.match(workflow, /Verify hosted acceptance evidence file transport/);
    assert.match(workflow, /frontendVersion \| type == "string"/);
    assert.match(workflow, /sourceCommit == env\.GITHUB_SHA/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('V4.7 Batch B #3/#4 & Batch D: Handoff runner binds supplemental bundles, rejects duplicates/missing files, and enforces J15 post-revocation denial', async () => {
  const futureExpiry = new Date(Date.now() + 3600_000).toISOString();
  const baseEnv = {
    VITE_OWBD_DATA_MODE: 'connected',
    VITE_OWBD_API_BASE_URL: PROD_API_URL,
    VITE_OWBD_SUPABASE_URL: PROD_SUPABASE_URL,
    VITE_OWBD_SUPABASE_ANON_KEY: ANON_KEY,
    EXPECTED_SOURCE_COMMIT: FULL_COMMIT_SHA,
    OWBD_FRONTEND_VERSION: 'v4.7.0',
    OWBD_BACKEND_VERSION: 'owbd-api-r30-live',
    OWBD_TEST_BD_EMAIL: 'bd-synth@test.invalid',
    OWBD_TEST_BD_PASSWORD: 'synth-bd-password',
    OWBD_TEST_RS_EMAIL: 'rs-synth@test.invalid',
    OWBD_TEST_RS_PASSWORD: 'synth-rs-password',
    OWBD_TEST_ADMIN_EMAIL: 'admin-synth@test.invalid',
    OWBD_TEST_ADMIN_PASSWORD: 'synth-admin-password',
  };

  const nonRunnerPassList = MANDATORY_HOSTED_JOURNEYS.filter(
    (j: { automatedByRunner: boolean }) => !j.automatedByRunner,
  ).map((j: { id: string }) => ({
    id: j.id,
    status: 'PASS',
    detail: `Hosted verification passed for ${j.id} with SQL check.`,
    executedAt: new Date().toISOString(),
  }));

  function createLiveFetchMock(opts: { denyAfterRevoke: boolean; grantStillWorks?: boolean }) {
    let bdRevoked = false;
    let grantIssued = false;
    return async (input: RequestInfo | URL, init?: RequestInit) => {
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
          if (bdRevoked && opts.denyAfterRevoke) {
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
        return auth === 'Bearer jwt-bd'
          ? new Response(JSON.stringify(makeEnvelope({ items: [] })), { status: 200 })
          : new Response(JSON.stringify({ error: { code: 'FORBIDDEN' } }), { status: 403 });
      }
      if (url.endsWith('/rs/queue')) {
        return auth === 'Bearer jwt-rs'
          ? new Response(JSON.stringify(makeEnvelope({ items: [] })), { status: 200 })
          : new Response(JSON.stringify({ error: { code: 'FORBIDDEN' } }), { status: 403 });
      }
      if (url.endsWith('/admin/config/overview')) {
        return auth === 'Bearer jwt-admin'
          ? new Response(JSON.stringify(makeEnvelope({ totalCases: 0 })), { status: 200 })
          : new Response(JSON.stringify({ error: { code: 'FORBIDDEN' } }), { status: 403 });
      }
      if (url.includes('/files/') && url.endsWith('/grant')) {
        grantIssued = true;
        return new Response(
          JSON.stringify(makeEnvelope({ grantId: 'grt-1', opaqueToken: 'tok-rev-test', expiresAt: futureExpiry })),
          { status: 200 },
        );
      }
      if (url.includes('/files/grants/tok-rev-test')) {
        if (grantIssued && bdRevoked && !opts.grantStillWorks) {
          return new Response(JSON.stringify({ error: { code: 'GRANT_REVOKED' } }), { status: 403 });
        }
        return new Response('leaked-file-bytes', { status: 200 });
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
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v47-handoff-'));
  try {
    // 1. Missing configured OWBD_SUPPLEMENTAL_JOURNEY_EVIDENCE_PATH MUST FAIL closed
    const missingSupp = await runHostedAcceptanceHandoff({
      env: { ...baseEnv, OWBD_SUPPLEMENTAL_JOURNEY_EVIDENCE_PATH: path.join(tmpDir, 'missing.json') },
      fetchImpl: createLiveFetchMock({ denyAfterRevoke: true }),
    });
    assert.equal(missingSupp.passed, false);
    assert.match(missingSupp.errors.join(' '), /SUPPLEMENTAL_EVIDENCE_FILE_MISSING/);

    // 2. Supplemental bundle bound to wrong sourceCommit MUST FAIL closed
    const wrongCommitBundle = await runHostedAcceptanceHandoff({
      env: baseEnv,
      supplementalEvidenceBundle: {
        sourceCommit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        approvedEndpoint: PROD_API_URL,
        backendVersion: 'owbd-api-r30-live',
        executionId: 'supp-exec-01',
        executedAt: new Date().toISOString(),
        testResults: nonRunnerPassList,
      },
      fetchImpl: createLiveFetchMock({ denyAfterRevoke: true }),
    });
    assert.equal(wrongCommitBundle.passed, false);
    assert.match(wrongCommitBundle.errors.join(' '), /SUPPLEMENTAL_COMMIT_MISMATCH/);

    // 3. Duplicate IDs inside supplemental results MUST FAIL closed
    const duplicateSupp = await runHostedAcceptanceHandoff({
      env: baseEnv,
      supplementalJourneyResults: [...nonRunnerPassList, nonRunnerPassList[0]],
      fetchImpl: createLiveFetchMock({ denyAfterRevoke: true }),
    });
    assert.equal(duplicateSupp.passed, false);
    assert.match(duplicateSupp.errors.join(' '), /SUPPLEMENTAL_DUPLICATE_JOURNEY_ID/);

    // 4. J15 MUST FAIL if post-revocation /session/access still returns HTTP 200!
    const staleSessionRes = await runHostedAcceptanceHandoff({
      env: baseEnv,
      supplementalJourneyResults: nonRunnerPassList,
      fetchImpl: createLiveFetchMock({ denyAfterRevoke: false }),
    });
    assert.equal(staleSessionRes.passed, false);
    const j15Stale = staleSessionRes.evidence?.testResults.find(
      (r: { id: string }) => r.id === 'J15_LOGOUT_AND_GRANT_REVOCATION',
    );
    assert.equal(j15Stale?.status, 'FAIL');

    // 5. J15 MUST FAIL if OWBD_TEST_FILE_ID grant still streams HTTP 200 after A77 revocation!
    const staleGrantRes = await runHostedAcceptanceHandoff({
      env: { ...baseEnv, OWBD_TEST_FILE_ID: 'fil-test-01' },
      supplementalJourneyResults: nonRunnerPassList,
      fetchImpl: createLiveFetchMock({ denyAfterRevoke: true, grantStillWorks: true }),
    });
    assert.equal(staleGrantRes.passed, false);
    const j15GrantLeak = staleGrantRes.evidence?.testResults.find(
      (r: { id: string }) => r.id === 'J15_LOGOUT_AND_GRANT_REVOCATION',
    );
    assert.equal(j15GrantLeak?.status, 'FAIL');

    // 6. Valid bound supplemental bundle on disk + real post-revocation session & grant denial -> PASSES and writes file!
    const suppFile = path.join(tmpDir, 'supplemental-bundle.json');
    const outFile = path.join(tmpDir, 'out-evidence.json');
    fs.writeFileSync(
      suppFile,
      JSON.stringify({
        sourceCommit: FULL_COMMIT_SHA,
        approvedEndpoint: PROD_API_URL,
        backendVersion: 'owbd-api-r30-live',
        executionId: 'supp-exec-valid-001',
        executedAt: new Date().toISOString(),
        testResults: nonRunnerPassList,
      }),
      'utf8',
    );
    const validRes = await runHostedAcceptanceHandoff({
      env: {
        ...baseEnv,
        OWBD_TEST_FILE_ID: 'fil-test-01',
        OWBD_SUPPLEMENTAL_JOURNEY_EVIDENCE_PATH: suppFile,
      },
      outputPath: outFile,
      fetchImpl: createLiveFetchMock({ denyAfterRevoke: true, grantStillWorks: false }),
    });
    assert.equal(validRes.passed, true, validRes.errors.join('; '));
    assert.equal(fs.existsSync(outFile), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Honest register preservation: ADM-121 remains PARTIAL / BLOCKED offline
  const adm121 = ADM_ACCEPTANCE_MATRIX.find((item) => item.itemId === 'ADM-121');
  assert.equal(adm121?.frontendStatus, 'PARTIAL');
  assert.equal(adm121?.hostedAcceptanceStatus, 'BLOCKED');
});

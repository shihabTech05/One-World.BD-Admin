import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  containsForbiddenEvidenceSecrets,
  resolveHostedAcceptanceEvidenceTransport,
  validateArtifactDownloadInputs,
} from '../../scripts/hosted-acceptance-transport.mjs';
import {
  MANDATORY_HOSTED_JOURNEY_IDS,
  runReleaseGate,
  validateHostedAcceptanceEvidence,
} from '../../scripts/release-gate.mjs';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { TRANSLATIONS } from '../localization/translations';

const ROOT = process.cwd();
const PROD_API_URL = 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api';
const FULL_COMMIT_SHA = '9f1e2d3c4b5a69788796a5b4c3d2e1f001234567';

function buildFullPassEvidence(overrides: Record<string, unknown> = {}) {
  const executedAt = new Date().toISOString();
  return {
    sourceCommit: FULL_COMMIT_SHA,
    frontendVersion: 'v4.8.0',
    backendVersion: 'owbd-api-r31-live',
    approvedEndpoint: PROD_API_URL,
    executionId: 'adm121-live-20261214-01',
    executedAt,
    authVerified: true,
    functionalPassed: true,
    testResults: MANDATORY_HOSTED_JOURNEY_IDS.map((id: string) => ({
      id,
      status: 'PASS',
      detail: `Hosted live API execution passed for ${id} against ${PROD_API_URL}.`,
      executedAt,
    })),
    ...overrides,
  };
}

function createTempReleaseWorkspace(frontendVersion = 'v4.8.0') {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v48-transport-'));
  fs.writeFileSync(path.join(tmpRoot, 'bun.lock'), '# reproducible lockfile\n');
  fs.mkdirSync(path.join(tmpRoot, 'dist/assets'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, 'dist/index.html'), '<html><body>Admin</body></html>');
  fs.writeFileSync(path.join(tmpRoot, 'dist/assets/index.js'), 'console.log("ok");');
  fs.writeFileSync(
    path.join(tmpRoot, 'dist/version.json'),
    JSON.stringify({
      sha: FULL_COMMIT_SHA,
      build: '48001',
      runId: '48001',
      frontendVersion,
      workflow: 'Admin Pages',
      builtAt: new Date().toISOString(),
    }),
  );
  return tmpRoot;
}

const canonicalLiveFetch = (async () =>
  new Response(
    JSON.stringify({
      data: { status: 'READY', backendVersion: 'owbd-api-r31-live' },
      meta: {
        contractVersion: '1.1',
        requestId: '11111111-2222-4333-8444-555555555555',
        serverTime: new Date().toISOString(),
        backendVersion: 'owbd-api-r31-live',
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )) as typeof fetch;

test('V4.8 Transport: Out-of-repo artifact transport resolves single commit-bound JSON and certifies release gate end-to-end', async () => {
  const tmpRoot = createTempReleaseWorkspace('v4.8.0');
  const artifactDir = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v48-artifact-'));
  try {
    const evidenceFile = path.join(artifactDir, 'hosted-acceptance-evidence.json');
    fs.writeFileSync(evidenceFile, JSON.stringify(buildFullPassEvidence(), null, 2), 'utf8');

    const resolved = resolveHostedAcceptanceEvidenceTransport({
      rootDir: tmpRoot,
      artifactDir,
      expectedSourceCommit: FULL_COMMIT_SHA,
    });
    assert.equal(resolved.ok, true, resolved.reason);
    assert.equal(resolved.resolvedPath, fs.realpathSync(evidenceFile));

    const gate = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH: resolved.resolvedPath,
        EXPECTED_SOURCE_COMMIT: FULL_COMMIT_SHA,
        EXPECTED_RUN_ID: '48001',
        EXPECTED_FRONTEND_VERSION: 'v4.8.0',
        EXPECTED_BACKEND_VERSION: 'owbd-api-r31-live',
      },
      requireHostedAcceptance: true,
      fetchImpl: canonicalLiveFetch,
    });
    assert.equal(gate.passed, true, gate.failures.join('; '));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test('V4.8 Transport: Fails closed on empty/ambiguous artifacts, symlinks, traversal, dist/ placement, leaked secrets, and commit mismatch', async () => {
  const tmpRoot = createTempReleaseWorkspace('v4.8.0');
  const artifactDir = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v48-bad-artifact-'));
  try {
    // 1. Validate artifact download inputs
    assert.equal(validateArtifactDownloadInputs({ runId: '123456789', artifactName: 'hosted-acceptance-evidence' }).ok, true);
    assert.equal(validateArtifactDownloadInputs({ runId: 'not-numeric', artifactName: 'hosted-acceptance-evidence' }).ok, false);
    assert.equal(validateArtifactDownloadInputs({ runId: '12345', artifactName: '../escape' }).ok, false);

    // 2. Empty artifact dir -> EVIDENCE_ARTIFACT_EMPTY
    const emptyRes = resolveHostedAcceptanceEvidenceTransport({
      rootDir: tmpRoot,
      artifactDir,
      expectedSourceCommit: FULL_COMMIT_SHA,
    });
    assert.equal(emptyRes.ok, false);
    assert.equal(emptyRes.code, 'EVIDENCE_ARTIFACT_EMPTY');

    // 3. Ambiguous multi-JSON artifact dir -> EVIDENCE_ARTIFACT_AMBIGUOUS
    fs.writeFileSync(path.join(artifactDir, 'a.json'), JSON.stringify(buildFullPassEvidence()));
    fs.writeFileSync(path.join(artifactDir, 'b.json'), JSON.stringify(buildFullPassEvidence()));
    const ambRes = resolveHostedAcceptanceEvidenceTransport({
      rootDir: tmpRoot,
      artifactDir,
      expectedSourceCommit: FULL_COMMIT_SHA,
    });
    assert.equal(ambRes.ok, false);
    assert.equal(ambRes.code, 'EVIDENCE_ARTIFACT_AMBIGUOUS');

    // 4. Relative path traversal out of artifact dir -> EVIDENCE_PATH_TRAVERSAL
    const travRes = resolveHostedAcceptanceEvidenceTransport({
      rootDir: tmpRoot,
      artifactDir,
      evidencePath: '../outside.json',
      expectedSourceCommit: FULL_COMMIT_SHA,
    });
    assert.equal(travRes.ok, false);
    assert.equal(travRes.code, 'EVIDENCE_PATH_TRAVERSAL');

    // 5. Evidence inside dist/ -> EVIDENCE_IN_DIST_FORBIDDEN (both transport & release-gate)
    const distEvidencePath = path.join(tmpRoot, 'dist', 'hosted-acceptance-evidence.json');
    fs.writeFileSync(distEvidencePath, JSON.stringify(buildFullPassEvidence()));
    const distRes = resolveHostedAcceptanceEvidenceTransport({
      rootDir: tmpRoot,
      evidencePath: distEvidencePath,
      expectedSourceCommit: FULL_COMMIT_SHA,
    });
    assert.equal(distRes.ok, false);
    assert.equal(distRes.code, 'EVIDENCE_IN_DIST_FORBIDDEN');

    const gateWithDistEvidence = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH: distEvidencePath,
        EXPECTED_SOURCE_COMMIT: FULL_COMMIT_SHA,
        EXPECTED_RUN_ID: '48001',
      },
      requireHostedAcceptance: true,
      fetchImpl: canonicalLiveFetch,
    });
    assert.equal(gateWithDistEvidence.passed, false);
    assert.ok(gateWithDistEvidence.failures.some((f: string) => f.includes('EVIDENCE_IN_DIST_FORBIDDEN')));
    fs.unlinkSync(distEvidencePath);

    // 6. Symlink -> EVIDENCE_SYMLINK_FORBIDDEN
    const targetFile = path.join(artifactDir, 'a.json');
    const symlinkFile = path.join(tmpRoot, 'symlink-evidence.json');
    fs.symlinkSync(targetFile, symlinkFile);
    const symRes = resolveHostedAcceptanceEvidenceTransport({
      rootDir: tmpRoot,
      evidencePath: symlinkFile,
      expectedSourceCommit: FULL_COMMIT_SHA,
    });
    assert.equal(symRes.ok, false);
    assert.equal(symRes.code, 'EVIDENCE_SYMLINK_FORBIDDEN');

    const gateWithSymlink = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        OWBD_HOSTED_ACCEPTANCE_EVIDENCE_PATH: symlinkFile,
        EXPECTED_SOURCE_COMMIT: FULL_COMMIT_SHA,
        EXPECTED_RUN_ID: '48001',
      },
      requireHostedAcceptance: true,
      fetchImpl: canonicalLiveFetch,
    });
    assert.equal(gateWithSymlink.passed, false);
    assert.ok(gateWithSymlink.failures.some((f: string) => f.includes('EVIDENCE_SYMLINK_FORBIDDEN')));
    fs.unlinkSync(symlinkFile);

    // 7. Leaked bearer token / secret inside evidence -> EVIDENCE_CONTAINS_SECRET
    const secretEvidence = buildFullPassEvidence({
      notes: 'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secretpayload',
    });
    assert.ok(containsForbiddenEvidenceSecrets(JSON.stringify(secretEvidence)));
    const secretCheck = validateHostedAcceptanceEvidence(secretEvidence, PROD_API_URL, FULL_COMMIT_SHA);
    assert.equal(secretCheck.ok, false);
    assert.match(secretCheck.reason ?? '', /EVIDENCE_CONTAINS_SECRET/);

    // 8. Commit mismatch -> EVIDENCE_COMMIT_MISMATCH
    const mismatchFile = path.join(tmpRoot, 'stale-evidence.json');
    fs.writeFileSync(
      mismatchFile,
      JSON.stringify(buildFullPassEvidence({ sourceCommit: '1111111111111111111111111111111111111111' })),
    );
    const mismatchRes = resolveHostedAcceptanceEvidenceTransport({
      rootDir: tmpRoot,
      evidencePath: mismatchFile,
      expectedSourceCommit: FULL_COMMIT_SHA,
    });
    assert.equal(mismatchRes.ok, false);
    assert.equal(mismatchRes.code, 'EVIDENCE_COMMIT_MISMATCH');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test('V4.8 Public Asset Hygiene & Release Workflow: Zero leaked aistudio/Paste_ assets and CI out-of-repo evidence transport wired', async () => {
  // 1. Public directory must not contain leaked AI Studio prompt pastes
  assert.equal(fs.existsSync(path.join(ROOT, 'public/assets/aistudio')), false);
  const publicFiles = fs.readdirSync(path.join(ROOT, 'public'), { recursive: true }) as string[];
  assert.equal(
    publicFiles.some((f) => /aistudio|Paste_/i.test(String(f))),
    false,
    `Unexpected internal paste artifact found in public/: ${publicFiles.join(', ')}`,
  );

  // 2. pages.mjs and release-gate.mjs both block leaked aistudio/Paste_ artifacts in dist/
  const pagesSrc = fs.readFileSync(path.join(ROOT, 'scripts/pages.mjs'), 'utf8');
  assert.match(pagesSrc, /aistudio/);
  assert.match(pagesSrc, /Paste_/);

  const tmpRoot = createTempReleaseWorkspace('v4.8.0');
  try {
    fs.mkdirSync(path.join(tmpRoot, 'dist/assets/aistudio'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'dist/assets/aistudio/Paste_leaked'), 'internal prompt');
    const leakedGate = await runReleaseGate({
      rootDir: tmpRoot,
      env: {
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        EXPECTED_SOURCE_COMMIT: FULL_COMMIT_SHA,
        EXPECTED_RUN_ID: '48001',
      },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: buildFullPassEvidence(),
      fetchImpl: canonicalLiveFetch,
    });
    assert.equal(leakedGate.passed, false);
    assert.ok(leakedGate.failures.some((f: string) => f.includes('FORBIDDEN_PUBLIC_ARTIFACT')));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  // 3. Workflow executes hosted acceptance and transports its same-run evidence to D10
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/admin-pages.yml'), 'utf8');
  assert.match(workflow, /hosted-acceptance:/);
  assert.match(workflow, /name:\s*hosted-acceptance-evidence/);
  assert.match(workflow, /actions\/download-artifact@v4/);
  assert.match(workflow, /actions\/upload-artifact@v4/);
  assert.match(workflow, /secrets\.OWBD_TEST_BD_EMAIL/);
  assert.match(workflow, /secrets\.OWBD_TEST_RS_EMAIL/);
  assert.match(workflow, /secrets\.OWBD_TEST_ADMIN_EMAIL/);
  assert.match(workflow, /scripts\/hosted-acceptance-transport\.mjs --write-github-env/);
  assert.match(workflow, /Verify hosted acceptance evidence file transport/);
  assert.doesNotMatch(workflow, /hosted_acceptance_artifact_run_id|gh run download/);
  assert.doesNotMatch(workflow, /continue-on-error:\s*true/);
  assert.doesNotMatch(workflow, /--skip-live-probe|--connectivity-only/);
});

test('V4.8 Frontend Closure: 100% mutation error handling, 3-language parity, 68-op registry, and honest 121/122 ADM matrix', () => {
  // 1. Every useMutation across src/features must define an explicit onError handler
  const featureFiles: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (full.endsWith('.tsx') || full.endsWith('.ts')) featureFiles.push(full);
    }
  };
  walk(path.join(ROOT, 'src/features'));
  const missingOnError: string[] = [];
  for (const file of featureFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const re = /const\s+(\w+)\s*=\s*useMutation\(\{([\s\S]*?)\n  \}\);/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
      if (!/\bonError\s*:/.test(m[2])) {
        missingOnError.push(`${path.relative(ROOT, file)}:${m[1]}`);
      }
    }
  }
  assert.deepEqual(missingOnError, [], `Mutations missing onError: ${missingOnError.join(', ')}`);

  // 2. Complete 3-language parity (EN, bn-BD, sr-Cyrl-RS) with zero missing or empty values
  const enKeys = Object.keys(TRANSLATIONS.en);
  const bnKeys = Object.keys(TRANSLATIONS['bn-BD']);
  const srKeys = Object.keys(TRANSLATIONS['sr-Cyrl-RS']);
  assert.equal(enKeys.length, bnKeys.length);
  assert.equal(enKeys.length, srKeys.length);
  for (const key of enKeys) {
    assert.ok(String(TRANSLATIONS.en[key as keyof typeof TRANSLATIONS.en]).trim().length > 0, `Empty en.${key}`);
    assert.ok(String(TRANSLATIONS['bn-BD'][key as keyof typeof TRANSLATIONS.en]).trim().length > 0, `Empty bn.${key}`);
    assert.ok(String(TRANSLATIONS['sr-Cyrl-RS'][key as keyof typeof TRANSLATIONS.en]).trim().length > 0, `Empty sr.${key}`);
  }

  // 3. 68 registered operations & honest ADM-01–ADM-122 register preserved
  assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68);
  assert.equal(ADM_ACCEPTANCE_MATRIX.length, 122);
  assert.equal(
    ADM_ACCEPTANCE_MATRIX.filter((i) => i.frontendStatus === 'VERIFIED FRONTEND').length,
    121,
  );
  const adm121 = ADM_ACCEPTANCE_MATRIX.find((i) => i.itemId === 'ADM-121');
  assert.equal(adm121?.frontendStatus, 'PARTIAL');
  assert.equal(adm121?.hostedAcceptanceStatus, 'BLOCKED');
});

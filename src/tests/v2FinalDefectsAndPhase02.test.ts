import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  APPROVED_SUPABASE_HOST,
  isApprovedEndpointOrigin,
  resolveAppEnvironment,
  setRuntimeEnvironmentOverrideForTests,
} from '../app/configuration/env';
import {
  executeConnectedBinaryFetch,
  executeConnectedRequest,
  OwbdApiError,
  resetApiClientRuntimeStateForTests,
  setAuthTokenProvider,
} from '../api/client/apiClient';
import {
  validateCaseRecordPayload,
  validateDocumentRemovePayload,
  validateFileGrantPayload,
  validatePaymentInitiationPayload,
  validatePaymentReceiptPayload,
  validateReferenceDatasetPayload,
  validateStaffSessionPayload,
  validateUploadedFileSlotPayload,
  validateUploadStagePayload,
} from '../api/client/runtimeValidation';
import { createScopedQueryKey, createScopedQueryPrefix } from '../api/client/queryKeys';
import { adminApi } from '../api/endpoints/adminApi';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';
import {
  computeCompleteSha256Hex,
  computeSha256HexSync,
  createTrackedObjectUrl,
  getTrackedObjectUrlCount,
  isValidSha256Hex,
  revokeAllTrackedObjectUrls,
  verifyDocumentBytesIntegrity,
} from '../utilities/documentCrypto';
import { runReleaseGate } from '../../scripts/release-gate.mjs';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('D01: validateStaffSessionPayload accepts flat camelCase, snake_case, and nested A78 staff DTOs while failing closed on citizen/malformed records', () => {
  const futureIso = new Date(Date.now() + 3600_000).toISOString();

  const flatSnake = validateStaffSessionPayload(
    {
      session_id: 'sess-snake-1',
      staff_id: 'stf-bd-01',
      employee_id: 'EMP-BD-01',
      full_name: 'Nadia Rahman',
      email: 'nadia@oneworldbd.org',
      office: 'BD',
      active_role: 'BD_LEAD',
      authorized_roles: ['BD_LEAD'],
      authorized_workspaces: ['bangladesh'],
      status: 'ACTIVE',
      expires_at: futureIso,
    },
    { allowFallbackToken: true },
  );
  assert.equal(flatSnake.valid, true);
  assert.equal(flatSnake.data?.staffId, 'stf-bd-01');
  assert.equal(flatSnake.data?.activeRole, 'BD_LEAD');
  assert.deepEqual(flatSnake.data?.authorizedWorkspaces, ['bangladesh']);

  const nestedA78 = validateStaffSessionPayload(
    {
      staff: {
        staff_id: 'stf-rs-01',
        employee_id: 'EMP-RS-01',
        full_name: 'Marko Petrovic',
        email: 'marko@oneworldbd.org',
        office: 'RS',
        status: 'ACTIVE',
      },
      session: {
        session_id: 'sess-nested-1',
        expires_at: futureIso,
      },
      access: {
        active_role: 'RS_LEAD',
        authorized_roles: ['RS_LEAD'],
        authorized_workspaces: ['serbia'],
      },
    },
    { allowFallbackToken: true },
  );
  assert.equal(nestedA78.valid, true);
  assert.equal(nestedA78.data?.office, 'RS');
  assert.equal(nestedA78.data?.activeRole, 'RS_LEAD');

  const citizenAttempt = validateStaffSessionPayload(
    {
      sessionId: 'sess-cit-1',
      staffId: 'cit-99',
      employeeId: 'CIT-99',
      fullName: 'Applicant User',
      email: 'citizen@example.com',
      office: 'CITIZEN',
      activeRole: 'APPLICANT',
      authorizedWorkspaces: ['bangladesh'],
      expiresAt: futureIso,
    },
    { allowFallbackToken: true },
  );
  assert.equal(citizenAttempt.valid, false);
});

test('D04: executeConnectedRequest sends x-client-info and supports CORS-safe header mode without unapproved custom headers', async () => {
  const originalFetch = globalThis.fetch;
  const captured: Array<{ url: string; headers: Record<string, string>; body?: string }> = [];

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: false,
        VITE_OWBD_DATA_MODE: 'connected',
        VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
        VITE_OWBD_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.anon.payload',
        VITE_OWBD_CORS_SAFE_HEADERS: 'true',
      }),
    );
    setAuthTokenProvider(() => 'managed-jwt-token-v2');

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headersRecord: Record<string, string> = {};
      if (init?.headers && typeof init.headers === 'object') {
        for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
          headersRecord[k.toLowerCase()] = v;
        }
      }
      captured.push({
        url: String(input),
        headers: headersRecord,
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      return new Response(
        JSON.stringify({
          ok: true,
          operationId: 'A22',
          requestId: 'req-d04-01',
          timestamp: new Date().toISOString(),
          data: { caseId: 'BD-1', revision: 4 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    await executeConnectedRequest({
      operationId: 'A22',
      method: 'POST',
      path: '/bd/reviews/rev-1/assign',
      expectedRevision: 3,
      idempotencyKey: 'idem-d04-1',
      body: { assigneeId: 'stf-2', reason: 'Balanced queue load' },
    });

    assert.equal(captured.length, 1);
    const hdrs = captured[0].headers;
    assert.equal(hdrs['x-client-info'], 'owbd-admin-web/2.0');
    assert.equal(hdrs['authorization'], 'Bearer managed-jwt-token-v2');
    assert.ok(hdrs['apikey']);
    // Must NOT send unapproved non-CORS-allowlisted headers in corsSafeHeaders mode
    assert.equal(hdrs['x-owbd-operation-id'], undefined);
    assert.equal(hdrs['x-owbd-expected-revision'], undefined);
    assert.equal(hdrs['idempotency-key'], undefined);
    const parsedBody = JSON.parse(captured[0].body ?? '{}') as { _meta?: Record<string, unknown> };
    assert.equal(parsedBody._meta?.operationId, 'A22');
    assert.equal(parsedBody._meta?.expectedRevision, 3);
    assert.equal(parsedBody._meta?.idempotencyKey, 'idem-d04-1');
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

test('D05: env origin allowlist rejects unapproved production origins and apiClient enforces redirect:error + response.url origin check', async () => {
  assert.equal(
    isApprovedEndpointOrigin(`https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`, true),
    true,
  );
  assert.equal(isApprovedEndpointOrigin('https://api.oneworldbd.org/v1', true), true);
  assert.equal(isApprovedEndpointOrigin('https://evil-attacker.example.com/v1', true), false);

  const badApiEnv = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: 'https://evil-attacker.example.com/v1',
  });
  assert.equal(badApiEnv.configurationErrorCode, 'UNAPPROVED_API_ORIGIN');

  const badAuthEnv = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
    VITE_OWBD_SUPABASE_URL: 'https://phish-auth.example.net',
  });
  assert.equal(badAuthEnv.configurationErrorCode, 'UNAPPROVED_AUTH_ORIGIN');

  // Verify redirect: 'error' and cross-origin response.url rejection
  const originalFetch = globalThis.fetch;
  let observedRedirect: RequestRedirect | undefined;
  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: true,
        VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
      }),
    );
    setAuthTokenProvider(() => 'managed-jwt-token-d05');

    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      observedRedirect = init?.redirect;
      const fakeResponse = new Response(
        JSON.stringify({ ok: true, operationId: 'A21', data: { items: [], total: 0 } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
      Object.defineProperty(fakeResponse, 'url', {
        value: 'https://rogue-redirect.example.com/steal',
        configurable: true,
      });
      return fakeResponse;
    }) as typeof fetch;

    await assert.rejects(
      () =>
        executeConnectedRequest({
          operationId: 'A21',
          method: 'GET',
          path: '/bd/queue',
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'UNAPPROVED_REDIRECT_ORIGIN',
    );
    assert.equal(observedRedirect, 'error');
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

test('D06 & D07 & D09: complete FIPS 180-4 SHA-256 verification and real uploadUrl binary PUT failing closed before A05', async () => {
  // Official NIST FIPS 180-4 vector: SHA-256("abc")
  const abcBytes = new TextEncoder().encode('abc');
  const expectedAbcHash = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  const syncHash = computeSha256HexSync(abcBytes);
  assert.equal(syncHash, expectedAbcHash);
  assert.equal(isValidSha256Hex(syncHash), true);
  assert.equal(isValidSha256Hex('abc123'), false);

  const pdfBlob = new Blob([abcBytes], { type: 'application/pdf' });
  const asyncHash = await computeCompleteSha256Hex(pdfBlob);
  assert.equal(asyncHash, expectedAbcHash);

  // Stage validator must reject expired or non-HTTPS upload URLs
  const expiredStage = validateUploadStagePayload({
    stageId: 'stg-1',
    uploadUrl: `https://${APPROVED_SUPABASE_HOST}/storage/v1/upload/sign/private/doc`,
    expiresAt: new Date(Date.now() - 60_000).toISOString(),
  });
  assert.equal(expiredStage.valid, false);

  // Connected upload flow: A04 returns approved uploadUrl -> PUT binary fails -> A05 MUST NOT execute
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: false,
        VITE_OWBD_DATA_MODE: 'connected',
        VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
      }),
    );
    setAuthTokenProvider(() => 'managed-jwt-token-upload');

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calledUrls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/uploads/stage')) {
        return new Response(
          JSON.stringify({
            ok: true,
            operationId: 'A04',
            requestId: 'req-d07-01',
            timestamp: new Date().toISOString(),
            data: {
              stageId: 'stg-live-01',
              uploadUrl: `https://${APPROVED_SUPABASE_HOST}/storage/v1/object/upload/sign/docs/stg-live-01`,
              uploadMethod: 'PUT',
              expiresAt: new Date(Date.now() + 180_000).toISOString(),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/storage/v1/object/upload/sign/')) {
        return new Response('Storage write denied', { status: 503 });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 500 });
    }) as typeof fetch;

    const testActor = {
      sessionId: 'sess-upload-test',
      staffId: 'stf-bd-intake',
      fullName: 'Intake Officer',
      email: 'intake@oneworldbd.org',
      activeRole: 'BD_INTAKE' as const,
      authorizedRoles: ['BD_INTAKE' as const],
      office: 'BD' as const,
      authorizedWorkspaces: ['bangladesh' as const],
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      status: 'ACTIVE' as const,
    };

    const fakeFile = new File([abcBytes], 'passport.pdf', { type: 'application/pdf' });
    await assert.rejects(
      () =>
        adminApi.stageAndAttachFile({
          caseId: 'BD-CASE-1',
          fieldId: 'F-0260',
          labelEn: 'Applicant Passport',
          labelBn: 'পাসপোর্ট',
          file: fakeFile,
          fileName: 'passport.pdf',
          mimeType: 'application/pdf',
          sizeBytes: abcBytes.byteLength,
          sha256: expectedAbcHash,
          actor: testActor,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'UPLOAD_BYTES_FAILED',
    );
    assert.equal(calledUrls.length, 2, 'Must call A04 stage then binary PUT, and NEVER call A05 after PUT fails');
    assert.ok(calledUrls[0].includes('/uploads/stage'));
    assert.ok(calledUrls[1].startsWith('PUT https://'));
    assert.equal(
      calledUrls.some((u) => u.includes('/attach')),
      false,
      'A05 attach must not be invoked when binary upload failed',
    );

    // Also verify forged/truncated digest is rejected before any network call
    await assert.rejects(
      () =>
        adminApi.stageAndAttachFile({
          caseId: 'BD-CASE-1',
          fieldId: 'F-0260',
          labelEn: 'Applicant Passport',
          labelBn: 'পাসপোর্ট',
          file: fakeFile,
          fileName: 'passport.pdf',
          mimeType: 'application/pdf',
          sizeBytes: abcBytes.byteLength,
          sha256: 'short-fake-hash',
          actor: testActor,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_DOCUMENT_DIGEST',
    );
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

test('D03 & D08: real A50+A71 binary fetch verifies SHA-256, rejects tampered/HTML/expired responses, revokes tracked ObjectURLs, and has zero .txt fabrication', async () => {
  const previewSource = readRepoFile('src/shared/documents/OwDocumentPreview.tsx');
  assert.equal(
    previewSource.includes('text/plain'),
    false,
    'OwDocumentPreview must not fabricate text/plain downloads',
  );
  assert.equal(
    /['"`][^'"`]*\.txt['"`]/.test(previewSource),
    false,
    'OwDocumentPreview must not generate synthetic .txt download filenames',
  );

  // Tracked ObjectURL revocation on logout/cleanup (D03)
  const blob = new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: 'application/pdf' });
  const url = createTrackedObjectUrl(blob);
  assert.ok(url.startsWith('blob:'));
  assert.ok(getTrackedObjectUrlCount() >= 1);
  const revokedCount = revokeAllTrackedObjectUrls();
  assert.ok(revokedCount >= 1);
  assert.equal(getTrackedObjectUrlCount(), 0);

  // Integrity verification catches byte tampering
  const payloadBytes = new TextEncoder().encode('%PDF-1.4 real document bytes');
  const realHash = computeSha256HexSync(payloadBytes);
  const okCheck = await verifyDocumentBytesIntegrity({
    bytes: payloadBytes,
    expectedSha256: realHash,
    expectedSizeBytes: payloadBytes.byteLength,
  });
  assert.equal(okCheck.valid, true);

  const tamperedCheck = await verifyDocumentBytesIntegrity({
    bytes: new TextEncoder().encode('%PDF-1.4 tampered bytes'),
    expectedSha256: realHash,
  });
  assert.equal(tamperedCheck.valid, false);

  // Connected A71 binary fetch rejects HTML error masquerading as 200 OK
  const originalFetch = globalThis.fetch;
  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: false,
        VITE_OWBD_DATA_MODE: 'connected',
        VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
      }),
    );
    setAuthTokenProvider(() => 'managed-jwt-token-a71');

    globalThis.fetch = (async () =>
      new Response('<html><body>Error</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      })) as typeof fetch;

    await assert.rejects(
      () =>
        executeConnectedBinaryFetch({
          operationId: 'A71',
          pathOrUrl: '/files/grants/opaque-grant-token',
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'DOCUMENT_INTEGRITY_FAILED',
    );
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

test('D10: mandatory hosted release gate rejects missing/candidate/404 API and leaked secrets, and passes valid dist + deployed API', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-release-gate-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'bun.lock'), '# lockfile\n');
    fs.mkdirSync(path.join(tmpDir, 'dist'));
    fs.writeFileSync(path.join(tmpDir, 'dist', 'index.html'), '<!doctype html><html></html>');

    // Candidate URL blocked
    const candidateRes = await runReleaseGate({
      rootDir: tmpDir,
      skipLiveProbe: true,
      env: {
        VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api-candidate`,
      },
    });
    assert.equal(candidateRes.passed, false);

    // Live 404 probe blocked
    const notFoundRes = await runReleaseGate({
      rootDir: tmpDir,
      skipLiveProbe: false,
      env: {
        VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
      },
      fetchImpl: async () => new Response('Not Found', { status: 404 }),
    });
    assert.equal(notFoundRes.passed, false);
    assert.ok(notFoundRes.failures.some((f: string) => f.includes('HTTP 404')));

    // HTTP 401 MUST FAIL (never falsely pass on 401/403/429!)
    const unauthorizedRes = await runReleaseGate({
      rootDir: tmpDir,
      skipLiveProbe: false,
      env: {
        VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
      },
      fetchImpl: async () => new Response(JSON.stringify({ ok: false }), { status: 401 }),
    });
    assert.equal(unauthorizedRes.passed, false);

    // Deployed HTTP 200 canonical JSON envelope passes connectivity
    const validRes = await runReleaseGate({
      rootDir: tmpDir,
      skipLiveProbe: false,
      env: {
        VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
      },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: { healthy: true },
            meta: {
              contractVersion: '1.1',
              requestId: '11111111-1111-4111-8111-111111111111',
              serverTime: new Date().toISOString(),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    assert.equal(validRes.passed, true);

    // Secret leak in dist/ blocked
    fs.writeFileSync(path.join(tmpDir, 'dist', 'leak.js'), 'const k = "sb_secret_1234567890abcdef";');
    const leakRes = await runReleaseGate({
      rootDir: tmpDir,
      skipLiveProbe: true,
      env: {
        VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
      },
    });
    assert.equal(leakRes.passed, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('D12: operation-specific runtime validators accept valid DTOs and reject malformed payloads', () => {
  const validHash = 'a'.repeat(64);
  assert.equal(
    validateCaseRecordPayload({
      caseId: 'BD-01',
      reference: 'OWBD-2026-0001',
      status: 'DRAFT',
      revision: 1,
      applicantName: 'Rahim Uddin',
      employerDeclaredName: 'Belgrade Steel DOO',
      documents: [],
    }).valid,
    true,
  );
  assert.equal(validateCaseRecordPayload({ revision: 1 }).valid, false);

  assert.equal(
    validateUploadedFileSlotPayload({
      linkId: 'lnk-1',
      fileId: 'fil-1',
      fieldId: 'F-0260',
      fileName: 'passport.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1204,
      sha256: validHash,
    }).valid,
    true,
  );
  assert.equal(
    validateUploadedFileSlotPayload({
      linkId: 'lnk-1',
      fileId: 'fil-1',
      fieldId: 'F-0260',
      fileName: 'passport.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1204,
      sha256: 'not-64-hex',
    }).valid,
    false,
  );

  assert.equal(
    validateFileGrantPayload({
      opaqueToken: 'tok-abc-123456',
      expiresAt: new Date(Date.now() + 180_000).toISOString(),
    }).valid,
    true,
  );
  assert.equal(
    validateFileGrantPayload({
      opaqueToken: 'tok-abc-123456',
      expiresAt: new Date(Date.now() - 10_000).toISOString(),
    }).valid,
    false,
  );

  assert.equal(validatePaymentInitiationPayload({ orderId: 'ord-1' }).valid, true);
  assert.equal(validatePaymentInitiationPayload({}).valid, false);
  assert.equal(
    validatePaymentReceiptPayload({
      receiptId: 'rcpt-01',
      receiptNumber: 'RCP-2026-0001',
      caseId: 'BD-01',
      amountBdt: 15000,
      issuedAt: new Date().toISOString(),
    }).valid,
    true,
  );
  assert.equal(validatePaymentReceiptPayload({ receiptId: 'rcpt-01' }).valid, false);
  assert.equal(validateDocumentRemovePayload({ removed: true }).valid, true);
  assert.equal(validateDocumentRemovePayload({}).valid, false);
  assert.equal(
    validateReferenceDatasetPayload({ datasetKey: 'bd-intake-catalog', items: [] }).valid,
    true,
  );
  assert.equal(validateReferenceDatasetPayload({ items: [] }).valid, false);
});

test('D13 & D18: operations registry has 68 reconciled ops and acceptance matrix tracks defects honestly', () => {
  assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68);
  const integrated = ADMIN_OPERATIONS_REGISTRY.filter((op) => op.status === 'API_INTEGRATED');
  assert.ok(integrated.length >= 28, 'All B01 & B02 operations must be marked API_INTEGRATED');
  for (const op of integrated) {
    assert.equal(op.runtimeValidated, true, `${op.operationId} marked API_INTEGRATED must be runtimeValidated`);
    assert.equal(op.hostedVerification, op.connectedAcceptanceEvidence?.includes('Main run #210') ? 'PARTIAL' : 'UNVERIFIED');
  }
  assert.equal(ADM_ACCEPTANCE_MATRIX.length, 122);
  assert.equal(
    ADM_ACCEPTANCE_MATRIX.some((item) => item.connectedApiStatus === 'VERIFIED CONNECTED'),
    false,
    'Selected hosted paths remain PARTIAL until every linked operation branch is accepted',
  );
});

test('D14: refreshToken is kept volatile in memory only and never serialized to sessionStorage or localStorage', () => {
  const sessionSecuritySrc = readRepoFile('src/features/authentication/sessionSecurity.ts');
  const authContextSrc = readRepoFile('src/features/authentication/AuthContext.tsx');
  const descriptorMatch = sessionSecuritySrc.match(/export interface StoredSessionDescriptor\s*\{[\s\S]*?\}/);
  assert.ok(descriptorMatch, 'StoredSessionDescriptor interface must exist');
  assert.equal(
    descriptorMatch[0].includes('refreshToken'),
    false,
    'StoredSessionDescriptor in sessionSecurity.ts must not contain refreshToken',
  );
  assert.equal(
    /sessionStorage\.setItem[\s\S]{0,180}refreshToken/.test(authContextSrc),
    false,
    'AuthContext must never write refreshToken to sessionStorage',
  );
  assert.equal(
    /localStorage\.setItem[\s\S]{0,180}refreshToken/.test(authContextSrc),
    false,
    'AuthContext must never write refreshToken to localStorage',
  );
});

test('D15: TanStack Query keys are actor-, session-, and workspace-isolated with zero legacy unscoped keys', () => {
  const keyA = createScopedQueryKey(
    { staffId: 'stf-1', sessionId: 'sess-1', activeRole: 'BD_LEAD' },
    'bangladesh',
    'queue',
  );
  const keyB = createScopedQueryKey(
    { staffId: 'stf-2', sessionId: 'sess-2', activeRole: 'BD_REVIEWER' },
    'bangladesh',
    'queue',
  );
  assert.notDeepEqual(keyA, keyB);
  assert.deepEqual(
    createScopedQueryPrefix({ staffId: 'stf-1', sessionId: 'sess-1', activeRole: 'BD_LEAD' }, 'bangladesh', 'queue'),
    keyA,
  );

  // Verify every feature file uses createScopedQueryKey / createScopedQueryPrefix
  const featureDirs = ['bangladesh', 'serbia', 'administration'];
  for (const dir of featureDirs) {
    const absDir = path.join(ROOT, 'src/features', dir);
    for (const file of fs.readdirSync(absDir)) {
      if (!file.endsWith('.tsx')) continue;
      const src = fs.readFileSync(path.join(absDir, file), 'utf8');
      assert.equal(
        /queryKey:\s*\[/.test(src),
        false,
        `Unscoped legacy queryKey array found in src/features/${dir}/${file}`,
      );
    }
  }
});

test('D16: AssistedIntakePage has zero direct fixture imports and loads BD reference data via A62', async () => {
  const intakeSource = readRepoFile('src/features/bangladesh/AssistedIntakePage.tsx');
  assert.equal(
    intakeSource.includes('api/client/fixtures'),
    false,
    'AssistedIntakePage must not import BD_DIVISIONS_DISTRICTS or FM05_DOCUMENT_SLOTS directly from fixtures.ts',
  );
  assert.ok(
    intakeSource.includes('getBangladeshIntakeReferenceData'),
    'AssistedIntakePage must fetch divisions/districts and FM05 slots via A62 adminApi.getBangladeshIntakeReferenceData',
  );

  // Verify dev fixture mode returns structured A62 catalog
  setRuntimeEnvironmentOverrideForTests(
    resolveAppEnvironment({
      PROD: false,
      VITE_OWBD_DATA_MODE: 'fixtures',
    }),
  );
  try {
    const refRes = await adminApi.getBangladeshIntakeReferenceData();
    assert.equal(refRes.ok, true);
    assert.equal(refRes.operationId, 'A62');
    assert.ok(Object.keys(refRes.data?.divisionsDistricts ?? {}).length >= 8);
    assert.ok((refRes.data?.documentSlots ?? []).some((s) => s.fieldId === 'F-0260'));
  } finally {
    setRuntimeEnvironmentOverrideForTests(null);
  }
});

test('D17: system-wide Material UI standardization uses official TextField, Autocomplete, RadioGroup, and localized BD status filters', () => {
  const textFieldSrc = readRepoFile('src/shared/forms/OwTextField.tsx');
  const dataTableSrc = readRepoFile('src/shared/tables/OwDataTable.tsx');
  const autocompleteSrc = readRepoFile('src/shared/forms/OwAutocompleteField.tsx');
  const radioGroupSrc = readRepoFile('src/shared/forms/OwRadioGroupField.tsx');
  const bdDashSrc = readRepoFile('src/features/bangladesh/BangladeshDashboardPage.tsx');

  assert.ok(textFieldSrc.includes("from '@mui/material/TextField'"));
  assert.equal(textFieldSrc.includes("from '@mui/material/OutlinedInput'"), false);
  assert.ok(dataTableSrc.includes("from '@mui/material/TextField'"));
  assert.equal(dataTableSrc.includes("from '@mui/material/OutlinedInput'"), false);
  assert.ok(autocompleteSrc.includes("from '@mui/material/Autocomplete'"));
  assert.ok(radioGroupSrc.includes("from '@mui/material/RadioGroup'"));
  assert.equal(
    bdDashSrc.includes("label: 'Submitted — Paid'"),
    false,
    'BangladeshDashboardPage status filter labels must be localized via formatStatusLabel',
  );
});

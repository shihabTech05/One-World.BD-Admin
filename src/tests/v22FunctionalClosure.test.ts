import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  APPROVED_SUPABASE_HOST,
  isApprovedEndpointOrigin,
  isApprovedProductionApiUrl,
  resolveAppEnvironment,
  setRuntimeEnvironmentOverrideForTests,
} from '../app/configuration/env';
import {
  OwbdApiError,
  resetApiClientRuntimeStateForTests,
  setAuthTokenProvider,
} from '../api/client/apiClient';
import { validateFileGrantPayload } from '../api/client/runtimeValidation';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';
import type {
  ApplicationIntakeSnapshot,
  BangladeshApplicationRecord,
  StaffSession,
} from '../api/contracts/types';
import { adminApi } from '../api/endpoints/adminApi';
import { computeSha256HexSync } from '../utilities/documentCrypto';
import { runReleaseGate, isApprovedProductionOrigin } from '../../scripts/release-gate.mjs';

const ROOT = process.cwd();
const VALID_API_URL = `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`;

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeTempDist(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-v22-gate-'));
  fs.writeFileSync(path.join(dir, 'bun.lock'), '# bun lock\n');
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.writeFileSync(path.join(dir, 'dist', 'index.html'), '<!doctype html><html></html>');
  return dir;
}

function makeEnvelope<T>(operationId: string, data: T): Response {
  return new Response(
    JSON.stringify({
      ok: true,
      operationId,
      requestId: `req-${operationId}-${Date.now()}`,
      timestamp: new Date().toISOString(),
      data,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

const BD_LEAD_ACTOR: StaffSession = {
  sessionId: 'sess-v22-bd',
  staffId: 'stf-bd-lead-1',
  fullName: 'Farhana Rahman',
  email: 'bd.lead@oneworldbd.org',
  activeRole: 'BD_LEAD',
  authorizedRoles: ['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD'],
  office: 'BD',
  authorizedWorkspaces: ['bangladesh'],
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  status: 'ACTIVE',
  accessToken: 'managed-jwt-token-v22',
};

const BASE_SNAPSHOT: ApplicationIntakeSnapshot = {
  destinationCountry: 'Serbia',
  serviceType: 'STANDARD_EMPLOYMENT_VERIFICATION',
  employmentBasis: 'DIRECT_CONTRACT',
  givenNames: 'Karim',
  surname: 'Hossain',
  surnameAtBirth: 'Hossain',
  nameInBangla: 'করিম হোসেন',
  dateOfBirth: '1993-04-18',
  placeOfBirth: 'Cumilla',
  countryOfBirth: 'Bangladesh',
  currentNationalities: 'Bangladeshi',
  nationalityAtBirth: 'Bangladeshi',
  passportType: 'ORDINARY',
  otherPassportType: '',
  passportNumber: 'B09876543',
  passportIssuingCountry: 'Bangladesh',
  passportIssuingAuthority: 'DIP Dhaka',
  placeOfPassportIssue: 'Dhaka',
  passportIssueDate: '2022-03-10',
  passportExpiryDate: '2032-03-09',
  contactRoute: 'EMAIL',
  applicantMobile: '+8801711009988',
  applicantEmail: 'karim@example.com',
  addressType: 'PRESENT',
  addressCountry: 'Bangladesh',
  division: 'Chattogram',
  district: 'Cumilla',
  postalCode: '3500',
  addressLine: 'Kandirpar, Cumilla',
  employerLegalName: 'Danube Logistics DOO',
  employerRegistrationNumber: 'RS-APR-77210',
  employerTaxIdentifier: '108441221',
  employerRegisteredAddress: 'Novi Beograd 22, Belgrade',
  employerContactPerson: 'Jelena Markovic',
  employerContactPhone: '+381115551122',
  employerContactEmail: 'hr@danubelogistics.rs',
  jobTitle: 'Forklift Operator',
  monthlySalary: '880',
  salaryCurrency: 'EUR',
  representativeActing: false,
  applicationComments: '',
};

test('V2.2 D19: validateFileGrantPayload rejects missing opaqueToken+grantId even with grantUrl and removes Date.now fabrication', () => {
  const runtimeValidationSrc = readRepoFile('src/api/client/runtimeValidation.ts');
  assert.equal(
    /grant-\$\{Date\.now\(\)/.test(runtimeValidationSrc),
    false,
    'D19: runtimeValidation.ts must never fabricate grant tokens using Date.now()',
  );

  // Valid grant with authoritative opaqueToken
  assert.equal(
    validateFileGrantPayload({
      opaqueToken: 'auth-tok-999',
      expiresAt: new Date(Date.now() + 180_000).toISOString(),
    }).valid,
    true,
  );

  // Valid grant with grantId + valid grantUrl (falls back to server-supplied grantId, never Date.now)
  const grantIdRes = validateFileGrantPayload({
    grantId: 'srv-grant-id-42',
    grantUrl: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api/files/grants/srv-grant-id-42`,
    expiresAt: new Date(Date.now() + 180_000).toISOString(),
  });
  assert.equal(grantIdRes.valid, true);
  assert.equal(grantIdRes.data?.opaqueToken, 'srv-grant-id-42');

  // Missing BOTH opaqueToken AND grantId must FAIL closed even when grantUrl is supplied
  const forged = validateFileGrantPayload({
    grantUrl: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api/files/grants/unknown`,
    expiresAt: new Date(Date.now() + 180_000).toISOString(),
  });
  assert.equal(forged.valid, false);
});

test('V2.2 D20 & D21: zero automatic batch PASS in acceptanceMatrix and zero inferred SQL dependencies in operationsRegistry', () => {
  const matrixSrc = readRepoFile('src/api/contracts/acceptanceMatrix.ts');
  assert.equal(
    matrixSrc.includes('isScopedBatch'),
    false,
    'D20: acceptanceMatrix.ts must not auto-assign PASS by batch membership',
  );

  for (const row of ADM_ACCEPTANCE_MATRIX) {
    assert.ok(
      typeof row.evidenceRef === 'string' && row.evidenceRef.trim().length > 0,
      `${row.itemId} must specify an explicit evidenceRef`,
    );
  }

  // Verified operation-backed items PASS; pending/fixture items remain PARTIAL; UI-only items NOT_APPLICABLE; ADM-121 hosted PASS with API contract PARTIAL
  const findItem = (id: string) => ADM_ACCEPTANCE_MATRIX.find((i) => i.itemId === id)!;
  assert.equal(findItem('ADM-05').contractReconciliationStatus, 'PASS');
  assert.equal(findItem('ADM-06').contractReconciliationStatus, 'PARTIAL');
  assert.equal(findItem('ADM-09').contractReconciliationStatus, 'PARTIAL');
  assert.equal(findItem('ADM-11').contractReconciliationStatus, 'PASS');
  assert.equal(findItem('ADM-34').contractReconciliationStatus, 'PASS');
  assert.equal(findItem('ADM-69').contractReconciliationStatus, 'PASS');
  assert.equal(findItem('ADM-87').contractReconciliationStatus, 'NOT_APPLICABLE');
  assert.equal(findItem('ADM-121').contractReconciliationStatus, 'PARTIAL');
  assert.equal(findItem('ADM-121').hostedAcceptanceStatus, 'PASS');

  // D21: No inferSqlDependency heuristics
  const opsSrc = readRepoFile('src/api/contracts/operationsRegistry.ts');
  assert.equal(
    opsSrc.includes('inferSqlDependency'),
    false,
    'D21: operationsRegistry.ts must not infer fake SQL table/RPC dependencies',
  );
  for (const op of ADMIN_OPERATIONS_REGISTRY) {
    assert.equal(op.sqlDependency, 'UNRESOLVED_BACKEND_SOURCE_UNAVAILABLE');
    assert.equal(op.responseSchema?.startsWith('ApiEnvelope:'), false);
  }
});

test('V2.2 D22, D23 & D24: release-gate rejects unrelated function paths, null/ok responses, skipped probes, and unbound boolean acceptance', async () => {
  const tmpDir = makeTempDist();
  try {
    // D24: Unrelated Supabase function slug on approved host MUST be rejected
    assert.equal(
      isApprovedEndpointOrigin(`https://${APPROVED_SUPABASE_HOST}/functions/v1/unrelated-fn`, true),
      false,
    );
    assert.equal(
      isApprovedProductionApiUrl(`https://${APPROVED_SUPABASE_HOST}/functions/v1/unrelated-fn`, true),
      false,
    );
    assert.equal(isApprovedProductionApiUrl(VALID_API_URL, true), true);
    assert.equal(isApprovedProductionApiUrl('https://api.oneworldbd.org/v1/', true), true);

    assert.equal(
      isApprovedProductionOrigin(`https://${APPROVED_SUPABASE_HOST}/functions/v1/unrelated-fn`).ok,
      false,
    );
    const gateUnrelatedFn = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/unrelated-fn` },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: { status: 'healthy' },
            meta: { contractVersion: '1.1', requestId: 'r1', serverTime: new Date().toISOString() },
          }),
          { status: 200 },
        ),
    });
    assert.equal(gateUnrelatedFn.passed, false);

    // D24: resolveAppEnvironment rejects unrelated function path in production
    const prodUnrelated = resolveAppEnvironment({
      PROD: true,
      VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/unrelated-fn`,
    });
    assert.equal(prodUnrelated.configurationErrorCode, 'UNAPPROVED_API_ORIGIN');

    // D22: Reject HTTP 200 JSON null
    const gateNullBody = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => new Response('null', { status: 200 }),
    });
    assert.equal(gateNullBody.passed, false);

    // D22: Reject HTTP 200 { data: null, meta }
    const gateDataNull = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: null,
            meta: { contractVersion: '1.1', requestId: 'r2', serverTime: new Date().toISOString() },
          }),
          { status: 200 },
        ),
    });
    assert.equal(gateDataNull.passed, false);

    // D22: Reject unsupported bare { ok: true } without canonical FINAL R3 meta
    const gateBareOk = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    });
    assert.equal(gateBareOk.passed, false);

    // D22: Probe the canonical public A61 route, not an invented /health or bare function root
    let probedUrl = '';
    const gateDefaultProbe = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      fetchImpl: async (url: RequestInfo | URL) => {
        probedUrl = String(url);
        return new Response(
          JSON.stringify({
            data: { status: 'healthy' },
            meta: { contractVersion: '1.1', requestId: 'r3', serverTime: new Date().toISOString() },
          }),
          { status: 200 },
        );
      },
    });
    assert.equal(gateDefaultProbe.passed, true);
    assert.equal(probedUrl, `${VALID_API_URL}/help?locale=EN`, 'Release gate must probe the approved A61 route');

    // D22: Skipped probe must NEVER return passed: true
    const gateSkipped = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      skipLiveProbe: true,
    });
    assert.equal(gateSkipped.passed, false);
    assert.ok(gateSkipped.failures.some((f: string) => f.includes('LIVE_PROBE_SKIPPED')));

    // D23: Bare boolean hosted acceptance flags MUST FAIL
    const gateBareBooleans = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: { authVerified: true, functionalPassed: true },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: { healthy: true },
            meta: { contractVersion: '1.1', requestId: 'r4', serverTime: new Date().toISOString() },
          }),
          { status: 200 },
        ),
    });
    assert.equal(gateBareBooleans.passed, false);
    assert.ok(gateBareBooleans.failures.some((f: string) => f.includes('UNVERIFIED_ACCEPTANCE_EVIDENCE')));

    // D23: Endpoint mismatch in hosted acceptance MUST FAIL
    const gateWrongEndpoint = await runReleaseGate({
      rootDir: tmpDir,
      env: { VITE_OWBD_API_BASE_URL: VALID_API_URL },
      requireHostedAcceptance: true,
      hostedAcceptanceEvidence: {
        authVerified: true,
        functionalPassed: true,
        sourceCommit: '387aa89',
        frontendVersion: '2.2.0',
        backendVersion: 'rev29',
        approvedEndpoint: 'https://api.oneworldbd.org/v1',
        executionId: 'exec-mismatch',
        executedAt: new Date().toISOString(),
        testResults: [{ id: 'AUTH-01', status: 'PASS' }],
      },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: { healthy: true },
            meta: { contractVersion: '1.1', requestId: 'r5', serverTime: new Date().toISOString() },
          }),
          { status: 200 },
        ),
    });
    assert.equal(gateWrongEndpoint.passed, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('V2.2 F04 & F06–F07 Connected Intake Journey: A62 catalog -> A01/A02 draft -> Rev29 A04/binary PUT/A05/A06 docs -> A08 finalize -> A09/A10/A12/A14/A83 payment & receipt -> A50/A71 download', async () => {
  const originalFetch = globalThis.fetch;
  const trace: Array<{ method: string; url: string; body?: Record<string, unknown>; idempotencyKey?: string; expectedRevision?: string }> = [];
  let draftRevision = 1;
  const sampleBytes = new TextEncoder().encode('%PDF-1.4 intake-doc-v22');
  const sampleSha = computeSha256HexSync(sampleBytes);
  const sampleFile = new File([sampleBytes], 'passport.pdf', { type: 'application/pdf' });

  const makeCase = (overrides: Partial<BangladeshApplicationRecord> = {}): BangladeshApplicationRecord => ({
    caseId: 'case-v22-100',
    reviewId: 'rev-v22-100',
    reference: 'OWBD-2026-099100',
    applicantName: 'Karim Hossain',
    passportNumber: 'B09876543',
    serviceType: 'STANDARD_EMPLOYMENT_VERIFICATION',
    accountType: 'INDIVIDUAL',
    source: 'BD_ASSISTED',
    submittingCompanyId: null,
    submittingCompanyName: null,
    employerDeclaredName: 'Danube Logistics DOO',
    submittedAt: '2026-12-13T10:00:00Z',
    paidStatus: 'UNPAID',
    amountBdt: 5500,
    routing: 'DIRECT_DEFAULT',
    reviewStatus: 'DRAFT',
    assigneeId: BD_LEAD_ACTOR.staffId,
    assigneeName: BD_LEAD_ACTOR.fullName,
    applicationVersion: 1,
    revision: 1,
    locked: false,
    transferId: null,
    transferReference: null,
    transferCommittedAt: null,
    serbiaAcknowledged: false,
    identityCheckPassed: false,
    employerDocCheckPassed: false,
    reviewSummaryNote: '',
    intakeSnapshot: BASE_SNAPSHOT,
    documents: [],
    documentReviews: [],
    identityCheck: { kind: 'MRZ', source: 'Intake', result: 'UNVERIFIED', reason: '' },
    employerCheck: {
      checkId: 'ec-1',
      registryName: 'APR',
      registryUrl: 'https://www.apr.gov.rs',
      registryReference: 'RS-APR-77210',
      result: 'UNVERIFIED',
      findings: '',
    },
    paymentHistory: [],
    evidenceRequests: [],
    releasedReport: null,
    allowedActions: ['CASE_VIEW', 'BD_ASSIGN_REVIEWER'],
    ...overrides,
  });

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: false,
        VITE_OWBD_DATA_MODE: 'connected',
        VITE_OWBD_API_BASE_URL: VALID_API_URL,
      }),
    );
    setAuthTokenProvider(() => 'managed-jwt-token-v22');

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      let parsedBody: Record<string, unknown> | undefined;
      if (typeof init?.body === 'string') {
        parsedBody = JSON.parse(init.body) as Record<string, unknown>;
      }
      trace.push({
        method,
        url,
        body: parsedBody,
        idempotencyKey: headers.get('Idempotency-Key') ?? undefined,
        expectedRevision: headers.get('X-OWBD-Expected-Revision') ?? undefined,
      });

      if (url.endsWith('/reference/bd-intake-catalog')) {
        return makeEnvelope('A62', {
          divisionsDistricts: { Chattogram: ['Cumilla', 'Noakhali'], Dhaka: ['Dhaka', 'Gazipur'] },
          documentSlots: [
            { fieldId: 'F-0260', labelEn: 'Passport Bio-Page', labelBn: 'পাসপোর্ট', required: true },
            { fieldId: 'F-0263', labelEn: 'Offer Letter', labelBn: 'অফার লেটার', required: true },
          ],
          sourceVersion: 'rev29-a62-v1',
        });
      }
      if (method === 'POST' && url.endsWith('/cases')) {
        return makeEnvelope('A01', makeCase({ revision: 1 }));
      }
      if (method === 'PATCH' && url.endsWith('/cases/case-v22-100/draft')) {
        assert.equal(parsedBody?.expectedVersion, draftRevision);
        draftRevision += 1;
        return makeEnvelope('A02', makeCase({ revision: draftRevision }));
      }
      if (method === 'GET' && url.endsWith('/cases/case-v22-100')) {
        return makeEnvelope('A17', makeCase({ revision: draftRevision }));
      }
      if (method === 'POST' && url.endsWith('/uploads/stage')) {
        return makeEnvelope('A04', {
          stageId: 'stg-v22-01',
          uploadUrl: `https://${APPROVED_SUPABASE_HOST}/storage/v1/upload/sign/private/passport.pdf`,
          uploadMethod: 'PUT',
          requiredHeaders: { 'x-upsert': 'false' },
          maxBytes: 10_485_760,
          allowedMimeTypes: ['application/pdf'],
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
        });
      }
      if (method === 'PUT' && url.includes('/storage/v1/upload/sign/')) {
        return new Response(null, { status: 200 });
      }
      if (method === 'POST' && url.endsWith('/uploads/stg-v22-01/attach')) {
        return makeEnvelope('A05', {
          linkId: 'lnk-v22-01',
          fileId: 'fil-v22-01',
          fieldId: 'F-0260',
          labelEn: 'Passport Bio-Page',
          labelBn: 'পাসপোর্ট',
          fileName: 'passport.pdf',
          mimeType: 'application/pdf',
          sizeBytes: sampleBytes.byteLength,
          sha256: sampleSha,
          uploadedAt: new Date().toISOString(),
          uploadedBy: BD_LEAD_ACTOR.fullName,
          status: 'ATTACHED',
        });
      }
      if (method === 'DELETE' && url.endsWith('/uploads/lnk-v22-01')) {
        return makeEnvelope('A06', { removed: true });
      }
      if (method === 'POST' && url.endsWith('/cases/case-v22-100/finalize')) {
        return makeEnvelope('A08', makeCase({ locked: true, reviewStatus: 'AWAITING_PAYMENT', revision: draftRevision + 1 }));
      }
      if (method === 'POST' && url.endsWith('/payments/case-v22-100/order')) {
        return makeEnvelope('A09', { orderId: 'ord-v22-1', amountBdt: 5500, status: 'INITIATED' });
      }
      if (method === 'POST' && url.endsWith('/orders/ord-v22-1/simulate')) {
        return makeEnvelope(
          'A10',
          makeCase({
            locked: true,
            paidStatus: 'PAID',
            reviewStatus: 'PENDING_REVIEW',
            revision: draftRevision + 2,
            paymentHistory: [
              {
                paymentOrderId: 'ord-v22-1',
                attemptId: 'att-v22-1',
                receiptReference: 'RCPT-V22-1',
                amountBdt: 5500,
                status: 'PAID',
                recordedAt: new Date().toISOString(),
                channelLabel: 'ONLINE',
                methodGroup: 'MOBILE_BANKING',
                selectedMethod: 'bKash',
                feePolicyVersion: 'FEE-v2.1',
              },
            ],
          }),
        );
      }
      if (method === 'GET' && url.endsWith('/orders/ord-v22-1/status')) {
        return makeEnvelope('A12', { orderId: 'ord-v22-1', status: 'PAID' });
      }
      if (method === 'GET' && url.endsWith('/cases/case-v22-100/receipt')) {
        return makeEnvelope('A14', {
          receiptId: 'rcpt-v22-1',
          receiptNumber: 'RCPT-V22-1',
          receiptReference: 'RCPT-V22-1',
          caseId: 'case-v22-100',
          amountBdt: 5500,
          issuedAt: new Date().toISOString(),
        });
      }
      if (method === 'GET' && url.endsWith('/bd/cases/case-v22-100/payments')) {
        return makeEnvelope('A83', [
          {
            paymentOrderId: 'ord-v22-1',
            attemptId: 'att-v22-1',
            receiptReference: 'RCPT-V22-1',
            amountBdt: 5500,
            status: 'PAID',
            recordedAt: new Date().toISOString(),
            channelLabel: 'ONLINE',
            methodGroup: 'MOBILE_BANKING',
            selectedMethod: 'bKash',
            feePolicyVersion: 'FEE-v2.1',
          },
        ]);
      }
      if (method === 'POST' && url.endsWith('/files/fil-v22-01/grant')) {
        return makeEnvelope('A50', {
          grantId: 'grt-v22-01',
          opaqueToken: 'tok-v22-01',
          fileId: 'fil-v22-01',
          expiresAt: new Date(Date.now() + 180_000).toISOString(),
          grantUrl: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api/files/grants/tok-v22-01`,
        });
      }
      if (method === 'GET' && url.endsWith('/files/grants/tok-v22-01')) {
        return new Response(sampleBytes, {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        });
      }

      return new Response(null, { status: 404 });
    }) as typeof fetch;

    // 1. A62 reference catalog
    const refData = await adminApi.getBangladeshIntakeReferenceData();
    assert.equal(refData.data?.divisionsDistricts.Chattogram.includes('Cumilla'), true);

    // 2. A01 create + A02 update + A17 reopen
    const created = await adminApi.saveAssistedDraft({
      snapshot: BASE_SNAPSHOT,
      documents: [],
      actor: BD_LEAD_ACTOR,
    });
    assert.equal(created.data?.caseId, 'case-v22-100');
    const createReq = trace.find((entry) => entry.method === 'POST' && entry.url.endsWith('/cases'));
    assert.equal(createReq?.body?.source, 'BD_ASSISTED');
    assert.deepEqual(createReq?.body?.snapshot, BASE_SNAPSHOT);
    assert.equal((createReq?.body?.snapshot as ApplicationIntakeSnapshot | undefined)?.destinationCountry, 'Serbia');
    assert.equal((createReq?.body?.snapshot as ApplicationIntakeSnapshot | undefined)?.serviceType, 'STANDARD_EMPLOYMENT_VERIFICATION');
    assert.equal((createReq?.body?.snapshot as ApplicationIntakeSnapshot | undefined)?.employmentBasis, 'DIRECT_CONTRACT');

    const updated = await adminApi.saveAssistedDraft({
      caseId: 'case-v22-100',
      expectedRevision: 1,
      snapshot: BASE_SNAPSHOT,
      documents: [],
      actor: BD_LEAD_ACTOR,
    });
    assert.equal(updated.data?.revision, 4);
    const draftWrites = trace.filter((entry) => entry.method === 'PATCH' && entry.url.endsWith('/cases/case-v22-100/draft'));
    assert.equal(draftWrites.length, 3);
    assert.deepEqual(draftWrites.map((entry) => entry.body?.formId), ['FM03', 'FM04', 'FM05']);
    assert.deepEqual(draftWrites.map((entry) => entry.expectedRevision), ['1', '2', '3']);
    assert.ok(draftWrites.every((entry) => !JSON.stringify(entry.body).includes('R7X01')));

    const reopened = await adminApi.getBangladeshCase('case-v22-100');
    assert.equal(reopened.data?.caseId, 'case-v22-100');

    // 3. F04 Rev29 A04 -> PUT bytes -> A05 attach -> A06 remove
    const attached = await adminApi.stageAndAttachFile({
      parentType: 'CASE',
      parentId: 'case-v22-100',
      caseId: 'case-v22-100',
      fieldId: 'F-0260',
      labelEn: 'Passport Bio-Page',
      labelBn: 'পাসপোর্ট',
      file: sampleFile,
      fileName: 'passport.pdf',
      mimeType: 'application/pdf',
      sizeBytes: sampleBytes.byteLength,
      sha256: sampleSha,
      expectedVersion: updated.data!.revision,
      requestKey: 'req-v22-stage-01',
      actor: BD_LEAD_ACTOR,
    });
    assert.equal(attached.data?.fileId, 'fil-v22-01');

    const stageReq = trace.find((t) => t.url.endsWith('/uploads/stage'));
    assert.equal(stageReq?.body?.parentType, 'CASE');
    assert.equal(stageReq?.body?.parentId, 'case-v22-100');
    assert.equal(stageReq?.body?.filename, 'passport.pdf');
    assert.equal(stageReq?.body?.expectedVersion, updated.data!.revision);
    assert.equal(stageReq?.body?.requestKey, 'req-v22-stage-01');

    const attachReq = trace.find((t) => t.url.endsWith('/uploads/stg-v22-01/attach'));
    assert.equal(attachReq?.body?.stageId, 'stg-v22-01');
    assert.equal(attachReq?.body?.parentId, 'case-v22-100');
    assert.equal(attachReq?.body?.expectedVersion, updated.data!.revision);
    assert.ok(typeof attachReq?.body?.requestKey === 'string');

    // 4. A08 Finalize -> A09/A10 Payment -> A12 Status -> A14 Receipt -> A83 Payments -> A50/A71 Download -> A06 Remove
    const locked = await adminApi.finalizeAssistedApplication({
      caseId: 'case-v22-100',
      expectedRevision: updated.data!.revision,
      snapshot: BASE_SNAPSHOT,
      documents: [attached.data!],
      consentAccepted: true,
      actor: BD_LEAD_ACTOR,
    });
    assert.equal(locked.data?.locked, true);

    const paid = await adminApi.createAndSimulatePayment({
      caseId: 'case-v22-100',
      channel: 'ONLINE',
      methodGroup: 'MOBILE_BANKING',
      selectedMethod: 'bKash',
      outcome: 'PAID',
      actor: BD_LEAD_ACTOR,
    });
    assert.equal(paid.data?.paidStatus, 'PAID');

    const payStatus = await adminApi.getPaymentOrderStatus('ord-v22-1');
    assert.equal(payStatus.data?.status, 'PAID');

    const receipt = await adminApi.getCasePaymentReceipt('case-v22-100');
    assert.equal(receipt.data?.receiptReference, 'RCPT-V22-1');

    const ledger = await adminApi.getBangladeshCasePayments('case-v22-100');
    assert.equal(ledger.data?.length, 1);

    const downloaded = await adminApi.fetchAuthorizedDocumentBytes({
      fileId: 'fil-v22-01',
      fileName: 'passport.pdf',
      expectedMimeType: 'application/pdf',
      expectedSizeBytes: sampleBytes.byteLength,
      expectedSha256: sampleSha,
    });
    assert.equal(downloaded.sha256, sampleSha);
    assert.equal(downloaded.sizeBytes, sampleBytes.byteLength);

    const removed = await adminApi.removeFileLink('lnk-v22-01', {
      expectedVersion: 4,
      requestKey: 'req-v22-remove-01',
    });
    assert.equal(removed.data?.removed, true);
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

test('V2.2 F05 & F08–F11 Connected Bangladesh Officer Journey: A21 queue -> A22 assign -> A24 checks -> A26/A28 evidence -> A25 state -> A29 transfer -> A80 report', async () => {
  const originalFetch = globalThis.fetch;

  const baseCase: BangladeshApplicationRecord = {
    caseId: 'case-bd-900',
    reviewId: 'rev-bd-900',
    reference: 'OWBD-2026-090900',
    applicantName: 'Nadia Islam',
    passportNumber: 'A55667788',
    serviceType: 'STANDARD_EMPLOYMENT_VERIFICATION',
    accountType: 'COMPANY',
    source: 'COMPANY_ASSISTED',
    submittingCompanyId: 'comp-9',
    submittingCompanyName: 'Bengal Global Staffing',
    employerDeclaredName: 'Sava Construction DOO',
    submittedAt: '2026-12-10T09:00:00Z',
    paidStatus: 'PAID',
    amountBdt: 5500,
    routing: 'OPTIONAL_REVIEW',
    reviewStatus: 'PENDING_REVIEW',
    assigneeId: null,
    assigneeName: null,
    applicationVersion: 1,
    revision: 3,
    locked: true,
    transferId: null,
    transferReference: null,
    transferCommittedAt: null,
    serbiaAcknowledged: false,
    identityCheckPassed: false,
    employerDocCheckPassed: false,
    reviewSummaryNote: '',
    documents: [],
    documentReviews: [],
    identityCheck: { kind: 'MRZ', source: 'BD Review', result: 'UNVERIFIED', reason: '' },
    employerCheck: {
      checkId: 'ec-900',
      registryName: 'APR',
      registryUrl: 'https://www.apr.gov.rs',
      registryReference: 'RS-APR-900',
      result: 'UNVERIFIED',
      findings: '',
    },
    paymentHistory: [],
    evidenceRequests: [],
    releasedReport: null,
    allowedActions: ['CASE_VIEW', 'BD_ASSIGN_REVIEWER', 'BD_SAVE_REVIEW', 'BD_ISSUE_EVIDENCE_REQUEST', 'BD_COMPLETE_REVIEW', 'BD_TRANSFER_TO_SERBIA'],
  };

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: false,
        VITE_OWBD_DATA_MODE: 'connected',
        VITE_OWBD_API_BASE_URL: VALID_API_URL,
      }),
    );
    setAuthTokenProvider(() => 'managed-jwt-token-v22-officer');

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (method === 'GET' && url.includes('/bd/queue')) {
        return makeEnvelope('A21', {
          metrics: { draftUnpaid: 1, paidReview: 2, readyTransferred: 1 },
          queue: { items: [baseCase], total: 1, page: 0, pageSize: 10 },
          companies: [{ id: 'comp-9', name: 'Bengal Global Staffing', count: 1 }],
        });
      }
      if (method === 'POST' && url.endsWith('/bd/reviews/rev-bd-900/assign')) {
        return makeEnvelope('A22', {
          ...baseCase,
          assigneeId: BD_LEAD_ACTOR.staffId,
          assigneeName: BD_LEAD_ACTOR.fullName,
          reviewStatus: 'IN_REVIEW',
          revision: 4,
        });
      }
      if (method === 'POST' && url.endsWith('/reviews/rev-bd-900/checks')) {
        return makeEnvelope('A24', {
          ...baseCase,
          assigneeId: BD_LEAD_ACTOR.staffId,
          assigneeName: BD_LEAD_ACTOR.fullName,
          reviewStatus: 'IN_REVIEW',
          identityCheckPassed: true,
          employerDocCheckPassed: true,
          reviewSummaryNote: 'Identity and APR declaration match.',
          revision: 5,
        });
      }
      if (method === 'POST' && url.endsWith('/reviews/rev-bd-900/requests')) {
        return makeEnvelope('A26', {
          ...baseCase,
          reviewStatus: 'EVIDENCE_REQUESTED',
          revision: 6,
          evidenceRequests: [
            {
              requestId: 'evr-900',
              requestType: 'DOCUMENT_CLARIFICATION',
              category: 'EMPLOYER_CONTRACT',
              requestedBy: BD_LEAD_ACTOR.fullName,
              requestedAt: new Date().toISOString(),
              note: 'Clarify monthly net EUR clause.',
              status: 'OPEN',
            },
          ],
        });
      }
      if (method === 'POST' && url.endsWith('/requests/evr-900/resolve')) {
        return makeEnvelope('A28', {
          ...baseCase,
          reviewStatus: 'IN_REVIEW',
          revision: 7,
          evidenceRequests: [
            {
              requestId: 'evr-900',
              requestType: 'DOCUMENT_CLARIFICATION',
              category: 'EMPLOYER_CONTRACT',
              requestedBy: BD_LEAD_ACTOR.fullName,
              requestedAt: new Date().toISOString(),
              note: 'Clarify monthly net EUR clause.',
              status: 'RESOLVED',
              resolutionDisposition: 'ACCEPTED',
              resolutionReason: 'Signed addendum accepted.',
            },
          ],
        });
      }
      if (method === 'POST' && url.endsWith('/bd/reviews/rev-bd-900/state')) {
        return makeEnvelope('A25', {
          ...baseCase,
          identityCheckPassed: true,
          employerDocCheckPassed: true,
          reviewStatus: 'READY_FOR_TRANSFER',
          revision: 8,
        });
      }
      if (method === 'POST' && url.endsWith('/handoff/case-bd-900')) {
        return makeEnvelope('A29', {
          ...baseCase,
          reviewStatus: 'TRANSFERRED',
          transferId: 'trf-900',
          transferReference: 'TRF-BD-RS-2026-900',
          transferCommittedAt: new Date().toISOString(),
          revision: 9,
        });
      }
      if (method === 'GET' && url.endsWith('/cases/case-bd-900/released-report')) {
        return makeEnvelope('A80', {
          reportId: 'rpt-bd-900',
          reportReference: 'RPT-OWBD-2026-900',
          version: 1,
          releasedAt: new Date().toISOString(),
          outcome: 'APPROVED',
          withdrawn: false,
          contentHash: 'b'.repeat(64),
          explanationEn: 'Verified.',
          explanationBn: 'যাচাই সম্পন্ন।',
        });
      }

      return new Response(null, { status: 404 });
    }) as typeof fetch;

    const queueRes = await adminApi.getBangladeshQueue({ page: 0, pageSize: 10 });
    assert.equal(queueRes.data?.queue.items[0].submittingCompanyName, 'Bengal Global Staffing');
    assert.equal(queueRes.data?.companies[0].count, 1);

    const assigned = await adminApi.assignBangladeshReviewer({
      caseId: 'case-bd-900',
      reviewId: 'rev-bd-900',
      assigneeId: BD_LEAD_ACTOR.staffId,
      assigneeName: BD_LEAD_ACTOR.fullName,
      expectedRevision: 3,
      note: 'Assigning to BD Lead queue.',
      actor: BD_LEAD_ACTOR,
    });
    assert.equal(assigned.data?.reviewStatus, 'IN_REVIEW');

    const checked = await adminApi.saveBangladeshReview({
      caseId: 'case-bd-900',
      reviewId: 'rev-bd-900',
      expectedRevision: 4,
      identityCheckPassed: true,
      employerDocCheckPassed: true,
      reviewSummaryNote: 'Identity and APR declaration match.',
      internalReviewNote: 'Staff-only check complete.',
      actor: BD_LEAD_ACTOR,
    });
    assert.equal(checked.data?.identityCheckPassed, true);

    const requested = await adminApi.issueEvidenceRequest({
      caseId: 'case-bd-900',
      reviewId: 'rev-bd-900',
      category: 'EMPLOYER_CONTRACT',
      note: 'Clarify monthly net EUR clause.',
      actor: BD_LEAD_ACTOR,
    });
    assert.equal((requested.data as BangladeshApplicationRecord).reviewStatus, 'EVIDENCE_REQUESTED');

    const resolved = await adminApi.resolveEvidenceRequest({
      caseId: 'case-bd-900',
      requestId: 'evr-900',
      disposition: 'ACCEPTED',
      reason: 'Signed addendum accepted.',
      actor: BD_LEAD_ACTOR,
    });
    assert.equal((resolved.data as BangladeshApplicationRecord).evidenceRequests[0].status, 'RESOLVED');

    const completed = await adminApi.transitionBangladeshReviewState({
      caseId: 'case-bd-900',
      reviewId: 'rev-bd-900',
      action: 'COMPLETE',
      reason: 'All checks verified and evidence accepted.',
      expectedRevision: 7,
      actor: BD_LEAD_ACTOR,
    });
    assert.equal(completed.data?.reviewStatus, 'READY_FOR_TRANSFER');

    const transferred = await adminApi.transferBangladeshCase({
      caseId: 'case-bd-900',
      expectedRevision: 8,
      reason: 'Handoff to Serbia Office.',
      actor: BD_LEAD_ACTOR,
    });
    assert.equal(transferred.data?.reviewStatus, 'TRANSFERRED');
    assert.equal(transferred.data?.transferReference, 'TRF-BD-RS-2026-900');

    const released = await adminApi.getReleasedReport('case-bd-900');
    assert.equal(released.data?.reportReference, 'RPT-OWBD-2026-900');
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  APPROVED_CANDIDATE_API_URL,
  APPROVED_SUPABASE_HOST,
  resolveAppEnvironment,
  resolveOfficeApiTarget,
  setRuntimeEnvironmentOverrideForTests,
} from '../app/configuration/env';
import {
  createOfficeApiClient,
  type OfficeView,
  type SimulatedReviewCategory,
} from '../api/office/office-client.mjs';
import { createAdminOfficeAdapter } from '../api/office/admin-office-adapter.mjs';
import {
  isOfficeSimulationMode,
  officeFailure,
} from '../api/office/officeWorkflow';
import { validateConnectedIntake } from '../features/bangladesh/connectedIntakeValidation';
import type { ApplicationIntakeSnapshot } from '../api/contracts/types';

const uuid = (n: number) => '550e8400-e29b-41d4-a716-' + String(n).padStart(12, '0');
const meta = () => ({
  contractVersion: '1.1',
  requestId: uuid(900),
  serverTime: '2026-12-22T10:00:00Z',
});
const ok = <T,>(data: T) => Response.json({ data, meta: meta() });
const err = (code: string, status: number) => Response.json({ error: { code }, meta: meta() }, { status });

const validSnapshot = (overrides: Partial<ApplicationIntakeSnapshot> = {}): ApplicationIntakeSnapshot => ({
  destinationCountry: 'RS',
  serviceType: 'EMPLOYMENT_VERIFICATION',
  employmentBasis: 'DIRECT_CONTRACT',
  givenNames: 'Tanvir',
  surname: 'Ahmed',
  surnameAtBirth: '',
  nameInBangla: '',
  dateOfBirth: '1994-05-12',
  placeOfBirth: 'Dhaka',
  countryOfBirth: 'BD',
  currentNationalities: 'BD',
  nationalityAtBirth: 'BD',
  passportType: 'ORDINARY',
  otherPassportType: '',
  passportNumber: 'A01234567',
  passportIssuingCountry: 'BD',
  passportIssuingAuthority: 'DIP',
  placeOfPassportIssue: 'Dhaka',
  passportIssueDate: '2022-01-10',
  passportExpiryDate: '2032-01-09',
  contactRoute: 'EMAIL',
  applicantMobile: '+8801711000001',
  applicantEmail: 'tanvir@example.test',
  addressType: 'RESIDENTIAL',
  addressCountry: 'BD',
  division: 'Dhaka',
  district: 'Dhaka',
  postalCode: '1213',
  addressLine: 'House 12, Road 4, Banani',
  employerLegalName: 'Danube Metalworks d.o.o.',
  employerRegistrationNumber: '20987654',
  employerTaxIdentifier: '109876543',
  employerRegisteredAddress: 'Bulevar Kralja Aleksandra 10, Beograd',
  employerContactPerson: 'Marko Petrovic',
  employerContactPhone: '+38111222333',
  employerContactEmail: 'hr@danube.example.test',
  jobTitle: 'Welder',
  monthlySalary: '1200',
  salaryCurrency: 'EUR',
  representativeActing: false,
  applicationComments: '',
  ...overrides,
});

const createClientWithLog = (
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
  slug: 'owbd-api' | 'owbd-api-candidate' = 'owbd-api-candidate',
) => {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body: unknown }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    let body: unknown = init?.body;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ url, method: init?.method ?? 'GET', headers, body });
    return handler(url, init);
  };
  const client = createOfficeApiClient({
    url: `https://${APPROVED_SUPABASE_HOST}`,
    slug,
    publicKey: 'anon-public-test-key',
    getAccessToken: async () => 'managed-bearer-token',
    fetchImpl,
  });
  return { client, calls };
};

test('resolveOfficeApiTarget isolates candidate simulation to non-production builds', () => {
  const prodCandidateUrl = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_DATA_MODE: 'connected',
    VITE_OWBD_OFFICE_CANDIDATE_MODE: 'true',
    VITE_OWBD_API_BASE_URL: APPROVED_CANDIDATE_API_URL,
    VITE_OWBD_SUPABASE_URL: `https://${APPROVED_SUPABASE_HOST}`,
    VITE_OWBD_SUPABASE_ANON_KEY: 'anon-public-key',
  });
  assert.equal(prodCandidateUrl.officeApiSlug, 'owbd-api');
  assert.equal(prodCandidateUrl.simulationMode, false);
  assert.equal(prodCandidateUrl.configurationErrorCode, 'CANDIDATE_ENDPOINT_FORBIDDEN');
  assert.equal(resolveOfficeApiTarget(prodCandidateUrl), null);

  const prodValidUrl = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_DATA_MODE: 'connected',
    VITE_OWBD_OFFICE_CANDIDATE_MODE: 'true',
    VITE_OWBD_API_BASE_URL: `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`,
    VITE_OWBD_SUPABASE_URL: `https://${APPROVED_SUPABASE_HOST}`,
    VITE_OWBD_SUPABASE_ANON_KEY: 'anon-public-key',
  });
  assert.equal(prodValidUrl.officeApiSlug, 'owbd-api');
  assert.equal(prodValidUrl.simulationMode, false);
  assert.deepEqual(resolveOfficeApiTarget(prodValidUrl), {
    url: `https://${APPROVED_SUPABASE_HOST}`,
    slug: 'owbd-api',
    simulationMode: false,
  });

  const devCandidate = resolveAppEnvironment({
    PROD: false,
    VITE_OWBD_DATA_MODE: 'connected',
    VITE_OWBD_OFFICE_CANDIDATE_MODE: 'true',
    VITE_OWBD_API_BASE_URL: APPROVED_CANDIDATE_API_URL,
    VITE_OWBD_SUPABASE_URL: `https://${APPROVED_SUPABASE_HOST}`,
    VITE_OWBD_SUPABASE_ANON_KEY: 'anon-public-key',
  });
  assert.equal(devCandidate.officeApiSlug, 'owbd-api-candidate');
  assert.equal(devCandidate.simulationMode, true);
  assert.deepEqual(resolveOfficeApiTarget(devCandidate), {
    url: `https://${APPROVED_SUPABASE_HOST}`,
    slug: 'owbd-api-candidate',
    simulationMode: true,
  });

  setRuntimeEnvironmentOverrideForTests(devCandidate);
  assert.equal(isOfficeSimulationMode(), true);
  setRuntimeEnvironmentOverrideForTests(prodValidUrl);
  assert.equal(isOfficeSimulationMode(), false);
  setRuntimeEnvironmentOverrideForTests(null);
});

test('office-client v50 strips accidental X-OWBD-Context and targets owbd-api-candidate', async () => {
  const caseId = uuid(10);
  const { client, calls } = createClientWithLog(() =>
    ok({ caseId, applicationVersionId: uuid(11), revision: 1 }),
  );
  await client.createIndividualIntake({ authorityAccepted: true, requestKey: uuid(12) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${APPROVED_CANDIDATE_API_URL}/office/individual/intake`);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers['authorization'], 'Bearer managed-bearer-token');
  assert.equal(calls[0].headers['x-owbd-context'], undefined);
  assert.deepEqual(calls[0].body, { authorityAccepted: true, requestKey: uuid(12) });

  await assert.rejects(
    async () => client.createIndividualIntake({ authorityAccepted: false as true, requestKey: uuid(12) }),
    /VALIDATION_FAILED/,
  );
});

test('office-client v50 intakeCommand covers all candidate intake operations', async () => {
  const caseId = uuid(20);
  const resourceId = uuid(21);
  const operations = ['A02', 'A03', 'A07', 'A08', 'A09', 'A10', 'A11', 'A12', 'A14', 'A17', 'A83'] as const;
  const { client, calls } = createClientWithLog(() => ok({ ok: true }));
  for (const operation of operations) {
    await client.intakeCommand(caseId, {
      operation,
      args: { expectedVersion: 2, requestKey: uuid(22) },
      ...(operation === 'A14' || operation === 'A83' ? { resourceId } : {}),
    });
  }
  assert.equal(calls.length, operations.length);
  assert.equal(calls[0].url, `${APPROVED_CANDIDATE_API_URL}/office/cases/${caseId}/intake-command`);
  assert.deepEqual(calls.find((c) => (c.body as { operation: string }).operation === 'A14')?.body, {
    operation: 'A14',
    args: { expectedVersion: 2, requestKey: uuid(22) },
    resourceId,
  });
  await assert.rejects(
    async () => client.intakeCommand(caseId, { operation: 'UNKNOWN' as never, args: {} }),
    /VALIDATION_FAILED/,
  );
});

test('office-client v50 simulated-reference supports ACCEPTED, REJECTED, and previousFileId replacement', async () => {
  const caseId = uuid(30);
  const rejectedFileId = uuid(31);
  const replacedFileId = uuid(32);
  let seq = 0;
  const { client, calls } = createClientWithLog((url) => {
    if (url.endsWith('/simulated-references')) {
      return ok({
        parentVersion: 5,
        references: [
          {
            fileId: rejectedFileId,
            fieldId: 'F-0260',
            reference: 'REF-PASS-01-BAD',
            result: 'REJECTED',
          },
          {
            fileId: replacedFileId,
            fieldId: 'F-0260',
            reference: 'REF-PASS-01-GOOD',
            result: 'ACCEPTED',
            previousFileId: rejectedFileId,
          },
        ],
      });
    }
    seq += 1;
    return ok({ fileId: seq === 1 ? rejectedFileId : replacedFileId, parentVersion: 3 + seq });
  });

  await client.recordSimulatedReference(caseId, {
    expectedVersion: 3,
    fieldId: 'F-0260',
    reference: 'REF-PASS-01-BAD',
    result: 'REJECTED',
    requestKey: uuid(33),
  });
  await client.recordSimulatedReference(caseId, {
    expectedVersion: 4,
    fieldId: 'F-0260',
    reference: 'REF-PASS-01-GOOD',
    result: 'ACCEPTED',
    requestKey: uuid(34),
    previousFileId: rejectedFileId,
  });
  const list = await client.simulatedReferences(caseId);
  assert.equal(list.data.parentVersion, 5);
  assert.equal(list.data.references.length, 2);
  assert.equal((calls[1].body as { previousFileId?: string }).previousFileId, rejectedFileId);

  const badClient = createClientWithLog(() => ok({ fileId: uuid(35), parentVersion: 2 })).client;
  await assert.rejects(
    async () =>
      badClient.recordSimulatedReference(caseId, {
        expectedVersion: 2,
        fieldId: 'F-0260',
        reference: 'REF-STALE',
        result: 'ACCEPTED',
        requestKey: uuid(36),
      }),
    /INVALID_RESPONSE/,
  );
});

test('office-client v50 issueSimulatedAccess validates caseId, 6-digit code, receipt, and expiry', async () => {
  const caseId = uuid(40);
  const { client } = createClientWithLog(() =>
    ok({
      caseId,
      loginCode: '482913',
      receipt: 'RCPT-2026-0001',
      expiresAt: '2026-12-23T10:00:00Z',
    }),
  );
  const issued = await client.issueSimulatedAccess(caseId, { requestKey: uuid(41) });
  assert.equal(issued.data.caseId, caseId);
  assert.equal(issued.data.loginCode, '482913');

  // Mismatched caseId rejected
  await assert.rejects(
    async () =>
      createClientWithLog(() =>
        ok({
          caseId: uuid(99),
          loginCode: '482913',
          receipt: 'RCPT-1',
          expiresAt: '2026-12-23T10:00:00Z',
        }),
      ).client.issueSimulatedAccess(caseId, { requestKey: uuid(42) }),
    /INVALID_RESPONSE/,
  );

  // Malformed code rejected
  await assert.rejects(
    async () =>
      createClientWithLog(() =>
        ok({
          caseId,
          loginCode: '12AB',
          receipt: 'RCPT-1',
          expiresAt: '2026-12-23T10:00:00Z',
        }),
      ).client.issueSimulatedAccess(caseId, { requestKey: uuid(43) }),
    /INVALID_RESPONSE/,
  );

  // Missing receipt rejected
  await assert.rejects(
    async () =>
      createClientWithLog(() =>
        ok({
          caseId,
          loginCode: '482913',
          receipt: '',
          expiresAt: '2026-12-23T10:00:00Z',
        }),
      ).client.issueSimulatedAccess(caseId, { requestKey: uuid(44) }),
    /INVALID_RESPONSE/,
  );
});

test('office-client v50 recordSimulatedReviewReference accepts all 36 categories and prepares simulated report', async () => {
  const caseId = uuid(50);
  const inspectionId = uuid(51);
  const categories: SimulatedReviewCategory[] = [
    'INSPECTION_REPORT',
    'WORKPLACE_PHOTO',
    'ACCOMMODATION_PHOTO',
    'LEGAL_EN',
    'LEGAL_SR',
    'TRANSLATION_BN',
    ...Array.from({ length: 10 }, (_, i) => `EM${String(i + 1).padStart(2, '0')}` as SimulatedReviewCategory),
    ...Array.from({ length: 10 }, (_, i) => `WO${String(i + 1).padStart(2, '0')}` as SimulatedReviewCategory),
    ...Array.from({ length: 10 }, (_, i) => `AC${String(i + 1).padStart(2, '0')}` as SimulatedReviewCategory),
  ];
  assert.equal(categories.length, 36);

  const { client, calls } = createClientWithLog((url) =>
    url.endsWith('/simulated-report/prepare')
      ? ok({ prepared: true, reportSnapshotId: uuid(59) })
      : ok({ fileId: uuid(52), simulatedReference: 'SIM-REV-REF-01' }),
  );

  for (const category of categories) {
    await client.recordSimulatedReviewReference(caseId, {
      inspectionId,
      expectedVersion: 6,
      category,
      reference: `SIM-${category}`,
      requestKey: uuid(53),
    });
  }
  await client.prepareSimulatedReport(caseId, {
    decisionId: uuid(54),
    expectedVersion: 8,
    requestKey: uuid(55),
  });

  assert.equal(calls.length, 37);
  assert.equal(
    calls[36].url,
    `${APPROVED_CANDIDATE_API_URL}/office/cases/${caseId}/simulated-report/prepare`,
  );
});

test('admin-office-adapter uses simulated review references when references are passed', async () => {
  const caseId = uuid(60);
  const view: OfficeView = {
    caseId,
    companyId: uuid(61),
    profileVersionId: uuid(62),
    applicationVersionId: uuid(63),
    inspectionId: uuid(64),
    stage: 'LEGAL',
    revision: 7,
    previewDigest: 'b'.repeat(64),
    allowedActions: ['N02', 'N03'],
  };
  const { client, calls } = createClientWithLog((url) =>
    url.endsWith('/simulated-review-reference')
      ? ok({ fileId: uuid(65), simulatedReference: 'SIM-LEGAL-EN' })
      : ok({ caseId, revision: 8 }),
  );
  const adapter = createAdminOfficeAdapter(client);
  await adapter.saveLegalDraft({
    caseId,
    view,
    requestKey: uuid(66),
    uploadKeys: { english: uuid(67) },
    references: { english: 'SIM-LEGAL-EN' },
    text: { enSummary: 'Simulated legal English summary' },
  });
  assert.equal(calls.length, 2);
  assert.equal(
    calls[0].url,
    `${APPROVED_CANDIDATE_API_URL}/office/cases/${caseId}/simulated-review-reference`,
  );
  assert.deepEqual(calls[1].body, {
    expectedVersion: 7,
    requestKey: uuid(66),
    fields: { enSummary: 'Simulated legal English summary', english: uuid(65) },
  });
});

test('office-client and officeFailure preserve HTTP 401/403/409/422/429/503 statuses', async () => {
  const caseId = uuid(70);
  const cases: Array<[string, number]> = [
    ['UNAUTHENTICATED', 401],
    ['FORBIDDEN', 403],
    ['VERSION_CONFLICT', 409],
    ['VALIDATION_FAILED', 422],
    ['RATE_LIMITED', 429],
    ['TEMPORARILY_UNAVAILABLE', 503],
  ];
  for (const [code, expectedStatus] of cases) {
    const { client } = createClientWithLog(() => err(code, expectedStatus));
    let caught: unknown;
    try {
      await client.simulatedReferences(caseId);
    } catch (e) {
      caught = e;
    }
    assert.ok(caught instanceof Error);
    assert.equal((caught as Error & { status?: number }).status, expectedStatus);
    assert.throws(
      () => officeFailure('SIM_REF', caught),
      (mapped: unknown) =>
        mapped instanceof Error &&
        (mapped as { status?: number; code?: string }).status === expectedStatus &&
        (mapped as { code?: string }).code === code,
    );
  }
});

test('connectedIntakeValidation relaxes representative/agency rules only for individual self-applications', () => {
  const verifiedDocs = ['F-0260', 'F-0261', 'F-0262', 'F-0263'].map((fieldId, i) => ({
    fileId: uuid(80 + i),
    linkId: uuid(180 + i),
    fieldId,
    filename: `${fieldId}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: 1200,
    sha256: 'c'.repeat(64),
    status: 'VERIFIED' as const,
    version: 1,
  }));

  const individualIssues = validateConnectedIntake(
    validSnapshot({ representativeActing: false }),
    'EMAIL',
    verifiedDocs,
    false,
    { isIndividual: true },
  );
  assert.deepEqual(individualIssues, []);

  const companyIssues = validateConnectedIntake(
    validSnapshot({ representativeActing: false }),
    'EMAIL',
    verifiedDocs,
    false,
    { isIndividual: false },
  );
  assert.ok(companyIssues.some((i) => i.field === 'representativeActing'));
  assert.ok(companyIssues.some((i) => i.field === 'F-0264'));
  assert.ok(!companyIssues.some((i) => i.field === 'OW14-F02'));
});

test('three-case synthetic story keeps self and company receipts, codes, and idempotency keys independent', async () => {
  const caseSelf = uuid(101);
  const caseCo1 = uuid(102);
  const caseCo2 = uuid(103);
  const paid = new Set([caseSelf, caseCo1]);
  const issuedCodes: Record<string, { loginCode: string; receipt: string; requestKey: string }> = {};
  const receiptMap: Record<string, string> = {
    [caseSelf]: 'RCPT-SELF-001',
    [caseCo1]: 'RCPT-CO1-001',
  };
  const codeMap: Record<string, string> = {
    [caseSelf]: '111222',
    [caseCo1]: '333444',
  };

  const { client } = createClientWithLog((url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const m = url.match(/\/office\/cases\/([^/]+)\/simulated-access$/);
    if (m) {
      const target = m[1];
      if (!paid.has(target)) return err('PAYMENT_REQUIRED', 409);
      const existing = issuedCodes[target];
      if (existing && existing.requestKey === body.requestKey) {
        return ok({
          caseId: target,
          loginCode: existing.loginCode,
          receipt: existing.receipt,
          expiresAt: '2026-12-23T12:00:00Z',
        });
      }
      issuedCodes[target] = {
        loginCode: codeMap[target],
        receipt: receiptMap[target],
        requestKey: body.requestKey,
      };
      return ok({
        caseId: target,
        loginCode: codeMap[target],
        receipt: receiptMap[target],
        expiresAt: '2026-12-23T12:00:00Z',
      });
    }
    return err('NOT_FOUND', 404);
  });

  const selfKey = uuid(201);
  const selfFirst = await client.issueSimulatedAccess(caseSelf, { requestKey: selfKey });
  const selfRetry = await client.issueSimulatedAccess(caseSelf, { requestKey: selfKey });
  const co1 = await client.issueSimulatedAccess(caseCo1, { requestKey: uuid(202) });

  assert.equal(selfFirst.data.loginCode, selfRetry.data.loginCode);
  assert.notEqual(selfFirst.data.loginCode, co1.data.loginCode);
  assert.notEqual(selfFirst.data.receipt, co1.data.receipt);

  // Unpaid second company applicant must be denied
  await assert.rejects(
    async () => client.issueSimulatedAccess(caseCo2, { requestKey: uuid(203) }),
    /PAYMENT_REQUIRED/,
  );
});

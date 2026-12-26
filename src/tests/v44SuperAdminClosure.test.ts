import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { adminApi } from '../api/endpoints/adminApi';
import { setAuthTokenProvider, OwbdApiError } from '../api/client/apiClient';
import { DEV_STAFF_PROFILES } from '../api/client/fixtures';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import { ADM_ACCEPTANCE_MATRIX } from '../api/contracts/acceptanceMatrix';
import { validateLogoutPayload } from '../api/client/runtimeValidation';
import { resolveAppEnvironment, setRuntimeEnvironmentOverrideForTests } from '../app/configuration/env';

const ROOT = process.cwd();
const PROD_API_URL = 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api';

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeEnvelope(data: unknown) {
  return {
    data,
    meta: {
      requestId: '55555555-5555-4555-8555-555555555555',
      serverTime: new Date().toISOString(),
      contractVersion: '1.1',
    },
  };
}

const superAdmin = DEV_STAFF_PROFILES.find((p) => p.activeRole === 'SUPER_ADMIN')!;

test('V4.4 Batch A & B04 Connected Contracts: A77 canonical revoke-file-grants and all 9 Super Admin operations validate DTOs and fail closed', async () => {
  // Direct unit check on canonical A77 logout / revoke-file-grants validator (P04-01)
  assert.equal(validateLogoutPayload({ accepted: true }).valid, true);
  assert.equal(validateLogoutPayload({ accepted: false }).valid, true);
  assert.equal(validateLogoutPayload({ signedOut: true }).valid, true);
  assert.equal(validateLogoutPayload({ revoked: true }).valid, false);
  assert.equal(validateLogoutPayload({ grantsRevoked: true }).valid, false);
  assert.equal(validateLogoutPayload({ revokedCount: 3 }).valid, false);
  assert.equal(validateLogoutPayload({}).valid, false);

  const originalFetch = globalThis.fetch;
  let captured: { url: string; method: string; headers: Record<string, string>; body: string } | null = null;
  const capturedCalls: Array<{ url: string; method: string; headers: Record<string, string>; body: string }> = [];
  let nextResponseData: unknown = null;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/auth/v1/logout?scope=local')) {
      return new Response(null, { status: 204 });
    }
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    captured = {
      url,
      method: String(init?.method ?? 'GET'),
      headers,
      body: typeof init?.body === 'string' ? init.body : '',
    };
    capturedCalls.push(captured);
    return new Response(JSON.stringify(makeEnvelope(nextResponseData)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: true,
        VITE_OWBD_API_BASE_URL: PROD_API_URL,
        VITE_OWBD_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.sig',
      }),
    );
    setAuthTokenProvider(() => 'valid-super-admin-bearer-token');

    // Batch A / P04-01: A77 canonical path POST /session/revoke-file-grants with { accepted: true } + provider logout
    nextResponseData = { accepted: true };
    const revokeRes = await adminApi.logoutStaff(superAdmin);
    assert.equal(revokeRes.ok, true);
    assert.equal(revokeRes.operationId, 'A77');
    assert.equal(revokeRes.data?.grantsRevoked, true);
    assert.equal(revokeRes.data?.providerLogoutConfirmed, true);
    assert.equal(revokeRes.data?.remoteSessionTerminated, true);
    assert.equal(captured!.method, 'POST');
    assert.match(captured!.url, /\/session\/revoke-file-grants$/);
    assert.equal(captured!.body, '{}');
    // R3 A77 accepts the exact empty body and CORS-safe managed bearer headers.
    assert.equal(captured!.headers['x-owbd-operation-id'], undefined);
    assert.equal(captured!.headers['x-owbd-context'], undefined);
    assert.equal(captured!.headers['x-owbd-expected-revision'], undefined);
    assert.equal(captured!.headers['idempotency-key'], undefined);
    assert.ok(captured!.headers['authorization']?.startsWith('Bearer '));

    nextResponseData = { unrelated: true };
    await assert.rejects(
      () => adminApi.logoutStaff(superAdmin),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_RESPONSE_SCHEMA',
    );

    type OpCase = {
      opId: string;
      method: string;
      pathPattern?: RegExp;
      expectRevision?: string;
      expectIdempotency?: boolean;
      expectedCallCount?: number;
      expectedRequestOperations?: string[];
      expectedFailureCode?: string;
      validData: unknown;
      malformedData: unknown;
      invoke: () => Promise<unknown>;
    };

    const cases: OpCase[] = [
      {
        opId: 'A67',
        method: 'GET',
        pathPattern: /\/(?:escalations\?|admin\/activity\?|admin\/config\/(?:fees|approval|settings|retention)\?)/,
        expectedCallCount: 6,
        expectedRequestOperations: ['A53', 'A60', 'A67'],
        validData: { items: [], total: 0 },
        malformedData: { invalid: true },
        invoke: () => adminApi.getSuperAdminOverview(),
      },
      {
        opId: 'A67',
        method: 'GET',
        pathPattern: /\/admin\/config\/staff\?locale=EN/,
        validData: { items: [], total: 0 },
        malformedData: { staff: 'not-array' },
        invoke: () => adminApi.getStaffAndCompanyAccess(),
      },
      {
        opId: 'A56',
        method: 'GET',
        expectedCallCount: 0,
        expectedFailureCode: 'UNAVAILABLE',
        validData: null,
        malformedData: null,
        invoke: () => adminApi.getCorrectionsWorkspace(),
      },
      {
        opId: 'A67',
        method: 'GET',
        pathPattern: /\/admin\/config\/(?:fees|approval|calendar|reference|content|retention|settings)\?locale=EN/,
        expectedCallCount: 7,
        validData: { items: [], total: 0 },
        malformedData: { invalid: true },
        invoke: () => adminApi.getGovernanceConfiguration(),
      },
      {
        opId: 'A58',
        method: 'POST',
        pathPattern: /\/admin\/access\/new$/,
        validData: {
          staffId: 'stf-99',
          employeeId: 'EMP-RS-299',
          fullName: 'Jelena Markovic',
          email: 'jelena@oneworldbd.test',
          office: 'RS',
          role: 'RS_INSPECTOR',
          status: 'PENDING',
          revision: 1,
          updatedAt: new Date().toISOString(),
        },
        malformedData: { staffId: 'stf-99', status: 'INVALID' },
        invoke: () =>
          adminApi.createStaffAccount({
            employeeId: 'EMP-RS-299',
            fullName: 'Jelena Markovic',
            email: 'jelena@oneworldbd.test',
            office: 'RS',
            role: 'RS_INSPECTOR',
            reason: 'New Serbia field inspection officer onboarding.',
            actor: superAdmin,
          }),
      },
      {
        opId: 'A58',
        method: 'POST',
        pathPattern: /\/admin\/access\/stf-99$/,
        expectRevision: '1',
        validData: {
          staffId: 'stf-99',
          employeeId: 'EMP-RS-299',
          fullName: 'Jelena Markovic',
          email: 'jelena@oneworldbd.test',
          office: 'RS',
          role: 'RS_INSPECTOR',
          status: 'ACTIVE',
          revision: 2,
          updatedAt: new Date().toISOString(),
        },
        malformedData: { ok: true },
        invoke: () =>
          adminApi.updateStaffAccess({
            staffId: 'stf-99',
            nextStatus: 'ACTIVE',
            expectedRevision: 1,
            reason: 'Completed onboarding verification.',
            actor: superAdmin,
          }),
      },
      {
        opId: 'OW13-A10',
        method: 'POST',
        pathPattern: /\/companies\/cmp-1\/membership\/action$/,
        expectRevision: '2',
        validData: {
          membershipId: 'mem-1',
          companyId: 'cmp-1',
          companyName: 'Dhaka Global Mobility',
          registrationCode: 'RL-1042',
          activeRepresentativeName: 'Tariq Ahmed',
          activeRepresentativeEmail: 'tariq@dgm.test',
          status: 'ACTIVE',
          revision: 3,
          updatedAt: new Date().toISOString(),
        },
        malformedData: { membershipId: '', status: 'BOGUS' },
        invoke: () =>
          adminApi.recoverCompanyRepresentative({
            membershipId: 'mem-1',
            companyId: 'cmp-1',
            action: 'RECOVER',
            newRepresentativeName: 'Tariq Ahmed',
            newRepresentativeEmail: 'tariq@dgm.test',
            authorityEvidenceRef: 'BOARD-RES-2026-09',
            reason: 'Verified board resolution authorizing representative recovery.',
            expectedRevision: 2,
            actor: superAdmin,
          }),
      },
      {
        opId: 'A56',
        method: 'POST',
        pathPattern: /\/admin\/corrections\/case-bd-401\/preview$/,
        validData: {
          recordId: 'case-bd-401',
          caseReference: 'OWBD-2026-00401',
          recordType: 'APPLICATION_SNAPSHOT',
          currentRevision: 3,
          previewDigest: 'sha256:abc12345',
          fieldId: 'passportNumber',
          fieldLabel: 'Passport Number (F-0018)',
          beforeValue: 'A01234567',
          afterValue: 'A07654321',
          impactClass: 'HIGH_REPORT_REISSUE',
          serverDerivedImpacts: ['Creates new immutable revision.'],
        },
        malformedData: { previewDigest: '' },
        invoke: () =>
          adminApi.previewCorrection({
            recordId: 'case-bd-401',
            caseReference: 'OWBD-2026-00401',
            fieldId: 'passportNumber',
            afterValue: 'A07654321',
          }),
      },
      {
        opId: 'A57',
        method: 'POST',
        pathPattern: /\/admin\/corrections\/case-bd-401\/revise$/,
        expectRevision: '3',
        expectIdempotency: true,
        validData: { committedRevision: 4, caseReference: 'OWBD-2026-00401' },
        malformedData: { committedRevision: 'four' },
        invoke: () =>
          adminApi.commitCorrection({
            recordId: 'case-bd-401',
            caseReference: 'OWBD-2026-00401',
            fieldId: 'passportNumber',
            afterValue: 'A07654321',
            expectedRevision: 3,
            previewDigest: 'sha256:abc12345',
            reason: 'Corrected passport typo verified against physical bio-page.',
            actor: superAdmin,
          }),
      },
      {
        opId: 'A59',
        method: 'POST',
        pathPattern: /\/admin\/policies\/cal-rs-2026\/version$/,
        expectRevision: '1',
        validData: {
          calendarId: 'cal-rs-2026',
          version: 'CAL-RS-2026.2',
          timezone: 'Europe/Belgrade',
          status: 'ACTIVE',
          publishedHolidayCount: 12,
          revision: 2,
          holidays: [],
        },
        malformedData: { calendarId: 'cal-rs-2026', holidays: 'bad' },
        invoke: () =>
          adminApi.manageWorkingCalendar({
            calendarId: 'cal-rs-2026',
            action: 'PUBLISH',
            expectedRevision: 1,
            actor: superAdmin,
          }),
      },
      {
        opId: 'A64',
        method: 'POST',
        pathPattern: /\/admin\/reference$/,
        validData: {
          datasetId: 'ref-1',
          code: 'SRB_MUNICIPALITIES',
          nameEn: 'Serbian Municipalities',
          nameBn: 'সার্বিয়ান মিউনিসিপ্যালিটি',
          version: 'v2.0',
          entryCount: 174,
          provenance: 'Statistical Office of the Republic of Serbia',
          effectiveDate: '2026-12-14',
          status: 'PUBLISHED',
          verified: true,
          revision: 2,
        },
        malformedData: { datasetId: 'ref-1', status: 'UNKNOWN' },
        invoke: () =>
          adminApi.manageReferenceDataset({
            code: 'SRB_MUNICIPALITIES',
            nameEn: 'Serbian Municipalities',
            provenance: 'Statistical Office of the Republic of Serbia',
            nextStatus: 'PUBLISHED',
            actor: superAdmin,
          }),
      },
      {
        opId: 'A63',
        method: 'POST',
        pathPattern: /\/admin\/content$/,
        validData: {
          contentId: 'cnt-1',
          slug: 'worker-rights-serbia',
          titleEn: 'Worker Rights in Serbia',
          titleBn: 'সার্বিয়ায় শ্রমিক অধিকার',
          bodyEn: 'Verified guidance.',
          bodyBn: 'যাচাইকৃত নির্দেশিকা।',
          category: 'Wellbeing & Rights',
          status: 'PUBLISHED',
          version: 1,
          updatedAt: new Date().toISOString(),
        },
        malformedData: { contentId: 'cnt-1', status: 'INVALID' },
        invoke: () =>
          adminApi.saveOrTransitionContent({
            slug: 'worker-rights-serbia',
            titleEn: 'Worker Rights in Serbia',
            titleBn: 'সার্বিয়ায় শ্রমিক অধিকার',
            bodyEn: 'Verified guidance.',
            bodyBn: 'যাচাইকৃত নির্দেশিকা।',
            nextStatus: 'PUBLISHED',
            actor: superAdmin,
          }),
      },
      {
        opId: 'A60',
        method: 'GET',
        pathPattern: /\/admin\/activity\?locale=EN.*category=FEE_POLICY/,
        validData: { items: [{
          eventId: 'aud-1',
          occurredAt: new Date().toISOString(),
          actorRef: 'staff-ref-1',
          action: 'PUBLISH',
          entityType: 'FEE_POLICY',
          entityRef: 'POL-1',
          result: 'SUCCESS',
          correlationId: 'corr-1',
        }], total: 1 },
        malformedData: { items: [{ eventId: '' }], total: 1 },
        invoke: () => adminApi.getAuditActivity({ category: 'FEE_POLICY', locale: 'en-US' }),
      },
    ];

    for (const op of cases) {
      captured = null;
      capturedCalls.length = 0;
      nextResponseData = op.validData;
      if (op.expectedFailureCode) {
        await assert.rejects(
          () => op.invoke(),
          (err: unknown) => err instanceof OwbdApiError && err.code === op.expectedFailureCode,
          `${op.opId} must fail closed when the authoritative operation is unavailable`,
        );
        assert.equal(capturedCalls.length, op.expectedCallCount ?? 0);
        continue;
      }
      const result = (await op.invoke()) as { ok: boolean; operationId: string };
      assert.equal(result.ok, true, `${op.opId} valid DTO must succeed`);
      assert.equal(result.operationId, op.opId);
      assert.equal(capturedCalls.length, op.expectedCallCount ?? 1);
      for (const call of capturedCalls) {
        assert.equal(call.method, op.method);
        if (op.pathPattern) assert.match(call.url, op.pathPattern);
        assert.ok((op.expectedRequestOperations ?? [op.opId]).includes(call.headers['x-owbd-operation-id']));
      }
      if (op.expectRevision) {
        assert.equal(captured!.headers['x-owbd-expected-revision'], op.expectRevision);
      }
      if (op.expectIdempotency) {
        assert.ok(captured!.headers['idempotency-key']);
      }

      nextResponseData = op.malformedData;
      capturedCalls.length = 0;
      await assert.rejects(
        () => op.invoke(),
        (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_RESPONSE_SCHEMA',
        `${op.opId} must fail closed on malformed response DTO`,
      );
    }
  } finally {
    setAuthTokenProvider(() => null);
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
  }
});

test('V4.4 B04 End-to-End Super Admin Business Journey (ADM-64 to ADM-86): overview, staff lifecycle & no self-escalation, company rep recovery/revoke, corrections preview/commit, policies/calendar/reference/CMS, read-only audit', async () => {
  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({ PROD: false, VITE_OWBD_DATA_MODE: 'fixtures' }),
    );

    // 1. A67 Super Admin overview
    const overview = await adminApi.getSuperAdminOverview();
    assert.equal(overview.ok, true);
    assert.ok((overview.data!.metrics.activeCases ?? 0) > 0);

    // 2. A58 Create staff starting PENDING, activate, and block self-escalation
    const createdStaff = await adminApi.createStaffAccount({
      employeeId: 'EMP-RS-305',
      fullName: 'Stefan Jovanovic',
      email: 'stefan.jovanovic@oneworldbd.test',
      office: 'RS',
      role: 'RS_INTAKE',
      reason: 'Authorized new Serbia intake officer assignment.',
      actor: superAdmin,
    });
    assert.equal(createdStaff.data?.status, 'PENDING');
    const activated = await adminApi.updateStaffAccess({
      staffId: createdStaff.data!.staffId,
      nextStatus: 'ACTIVE',
      expectedRevision: createdStaff.data!.revision,
      reason: 'Identity and HR authorization verified.',
      actor: superAdmin,
    });
    assert.equal(activated.data?.status, 'ACTIVE');

    await assert.rejects(
      () =>
        adminApi.updateStaffAccess({
          staffId: superAdmin.staffId,
          nextStatus: 'ACTIVE',
          expectedRevision: 1,
          reason: 'Attempting self-modification.',
          actor: superAdmin,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'SELF_ESCALATION_DENIED',
    );

    // 3. OW13-A10 Company representative recovery and revocation
    const accessData = await adminApi.getStaffAndCompanyAccess();
    assert.ok(accessData.data!.companyReps);
    const rep = accessData.data!.companyReps![0];
    const recovered = await adminApi.recoverCompanyRepresentative({
      membershipId: rep.membershipId,
      companyId: rep.companyId,
      action: 'RECOVER',
      newRepresentativeName: 'Kamrul Islam',
      newRepresentativeEmail: 'kamrul@agency.test',
      authorityEvidenceRef: 'AUTH-DOC-2026-88',
      reason: 'Notarized power of attorney verified by Dhaka office.',
      expectedRevision: rep.revision,
      actor: superAdmin,
    });
    assert.equal(recovered.data?.status, 'ACTIVE');
    assert.equal(recovered.data?.activeRepresentativeName, 'Kamrul Islam');
    const revoked = await adminApi.recoverCompanyRepresentative({
      membershipId: rep.membershipId,
      companyId: rep.companyId,
      action: 'REVOKE',
      newRepresentativeName: 'Kamrul Islam',
      newRepresentativeEmail: 'kamrul@agency.test',
      authorityEvidenceRef: 'AUTH-REV-2026-89',
      reason: 'Revoking access per verified agency directive.',
      expectedRevision: recovered.data!.revision,
      actor: superAdmin,
    });
    assert.equal(revoked.data?.status, 'REVOKED');

    // 4. A56/A57 Allowlisted correction preview + stale revision block + commit + history ledger
    const corWs = await adminApi.getCorrectionsWorkspace();
    assert.ok(corWs.data!.lockedCases.length > 0);
    const lockedCase = corWs.data!.lockedCases[0];
    const preview = await adminApi.previewCorrection({
      recordId: lockedCase.caseId,
      caseReference: lockedCase.reference,
      fieldId: 'employerDeclaredName',
      afterValue: `${lockedCase.employerDeclaredName} DOO`,
    });
    assert.ok(preview.data!.previewDigest.startsWith('sha256:'));
    await assert.rejects(
      () =>
        adminApi.commitCorrection({
          recordId: lockedCase.caseId,
          caseReference: lockedCase.reference,
          fieldId: 'employerDeclaredName',
          afterValue: `${lockedCase.employerDeclaredName} DOO`,
          expectedRevision: lockedCase.revision + 77,
          previewDigest: preview.data!.previewDigest,
          reason: 'Stale revision check must fail closed.',
          actor: superAdmin,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'STALE_REVISION',
    );
    const committed = await adminApi.commitCorrection({
      recordId: lockedCase.caseId,
      caseReference: lockedCase.reference,
      fieldId: 'employerDeclaredName',
      afterValue: `${lockedCase.employerDeclaredName} DOO`,
      expectedRevision: lockedCase.revision,
      previewDigest: preview.data!.previewDigest,
      reason: 'Aligning employer suffix with Serbian APR extract.',
      actor: superAdmin,
    });
    assert.equal(committed.data?.committedRevision, lockedCase.revision + 1);

    // 5. A59 Policies (FM23/FM24/FM30/FM31) & Serbia working calendar (FM25) with stale revision check
    const gov = await adminApi.getGovernanceConfiguration();
    const cal = gov.data!.calendars[0];
    await assert.rejects(
      () =>
        adminApi.manageWorkingCalendar({
          calendarId: cal.calendarId,
          action: 'PUBLISH',
          expectedRevision: cal.revision + 55,
          actor: superAdmin,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'STALE_REVISION',
    );
    const calHoliday = await adminApi.manageWorkingCalendar({
      calendarId: cal.calendarId,
      action: 'ADD_HOLIDAY',
      expectedRevision: cal.revision,
      holiday: {
        date: '2026-11-11',
        labelEn: 'Armistice Day',
        labelBn: 'যুদ্ধবিরতি দিবস',
        closureType: 'PUBLIC',
        sourceReference: 'Official Gazette of RS 2026',
        active: true,
      },
      actor: superAdmin,
    });
    assert.equal(calHoliday.data?.revision, cal.revision + 1);
    const calPub = await adminApi.manageWorkingCalendar({
      calendarId: cal.calendarId,
      action: 'PUBLISH',
      expectedRevision: calHoliday.data!.revision,
      actor: superAdmin,
    });
    assert.equal(calPub.data?.status, 'ACTIVE');

    // 6. A64 Reference dataset provenance enforcement & lifecycle
    await assert.rejects(
      () =>
        adminApi.manageReferenceDataset({
          code: 'NO_PROV',
          nameEn: 'Missing Provenance',
          provenance: '',
          nextStatus: 'STAGED',
          actor: superAdmin,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'VALIDATION_ERROR',
    );
    const stagedRef = await adminApi.manageReferenceDataset({
      code: 'RS_POSTAL_CODES',
      nameEn: 'Serbia Postal Codes',
      nameBn: 'সার্বিয়া পোস্টাল কোড',
      version: 'v1.1',
      entryCount: 1500,
      provenance: 'Post of Serbia Official Directory',
      nextStatus: 'STAGED',
      actor: superAdmin,
    });
    const publishedRef = await adminApi.manageReferenceDataset({
      datasetId: stagedRef.data!.datasetId,
      nextStatus: 'PUBLISHED',
      actor: superAdmin,
    });
    assert.equal(publishedRef.data?.status, 'PUBLISHED');

    // 7. A63 Bilingual CMS enforces complete EN+BN on publish (create & update) + archive/restore
    await assert.rejects(
      () =>
        adminApi.saveOrTransitionContent({
          slug: 'incomplete-guide',
          titleEn: 'Safety Guide',
          titleBn: 'নিরাপত্তা নির্দেশিকা',
          bodyEn: 'English body only',
          bodyBn: '',
          nextStatus: 'PUBLISHED',
          actor: superAdmin,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'BILINGUAL_REQUIRED',
    );
    const createdCms = await adminApi.saveOrTransitionContent({
      slug: 'workplace-safety-2026',
      titleEn: 'Workplace Safety Handbook',
      titleBn: 'কর্মস্থলের নিরাপত্তা নির্দেশিকা',
      bodyEn: 'Official pre-departure safety guidelines for Serbia.',
      bodyBn: 'সার্বিয়ার জন্য সরকারি প্রাক-বহির্গমন নিরাপত্তা নির্দেশিকা।',
      nextStatus: 'PUBLISHED',
      actor: superAdmin,
    });
    assert.equal(createdCms.data?.status, 'PUBLISHED');
    const archivedCms = await adminApi.saveOrTransitionContent({
      contentId: createdCms.data!.contentId,
      nextStatus: 'ARCHIVED',
      actor: superAdmin,
    });
    assert.equal(archivedCms.data?.status, 'ARCHIVED');

    // 8. A60 Purpose-scoped read-only audit stream & UI read-only verification
    const auditRes = await adminApi.getAuditActivity({ category: 'GOVERNANCE' });
    assert.ok((auditRes.data?.length ?? 0) > 0);
    const auditPageSrc = readRepoFile('src/features/administration/ActivityAuditPage.tsx');
    assert.equal(/deleteAudit|clearAudit|purgeAudit/i.test(auditPageSrc), false);
  } finally {
    setRuntimeEnvironmentOverrideForTests(null);
  }
});

test('V4.4 Register & Release Honesty Gate: 68/68 API integrated, 121/122 frontend verified, 0/122 hosted verified, and smoke.cjs handles unconfigured prod submit cleanly', () => {
  // 1. 68/68 API operations integrated & runtime-validated, with honest unresolved SQL & blocked hosted status
  assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68);
  const integrated = ADMIN_OPERATIONS_REGISTRY.filter((op) => op.status === 'API_INTEGRATED');
  const validated = ADMIN_OPERATIONS_REGISTRY.filter((op) => op.runtimeValidated);
  assert.equal(integrated.length, 68, 'All 68/68 Admin API operations must be API_INTEGRATED');
  assert.equal(validated.length, 68, 'All 68/68 Admin API operations must have runtime DTO validation');

  const a77 = ADMIN_OPERATIONS_REGISTRY.find((op) => op.operationId === 'A77')!;
  assert.equal(a77.route, '/session/revoke-file-grants');
  assert.equal(a77.method, 'POST');

  for (const op of ADMIN_OPERATIONS_REGISTRY) {
    assert.equal(op.sqlDependency, 'UNRESOLVED_BACKEND_SOURCE_UNAVAILABLE');
    assert.equal(op.hostedVerification, op.connectedAcceptanceEvidence?.includes('Main run #210') ? 'PARTIAL' : 'UNVERIFIED');
  }

  // 2. 122-item acceptance matrix honesty: 121/122 VERIFIED FRONTEND, 0/122 VERIFIED CONNECTED, ADM-121 16-journey hosted PASS / connected API PARTIAL
  assert.equal(ADM_ACCEPTANCE_MATRIX.length, 122);
  const frontendVerified = ADM_ACCEPTANCE_MATRIX.filter(
    (item) => item.frontendStatus === 'VERIFIED FRONTEND',
  ).length;
  const connectedVerified = ADM_ACCEPTANCE_MATRIX.filter(
    (item) => item.connectedApiStatus === 'VERIFIED CONNECTED',
  ).length;
  const b03Items = ADM_ACCEPTANCE_MATRIX.filter((item) => item.batch === 'B03');
  const b04Items = ADM_ACCEPTANCE_MATRIX.filter((item) => item.batch === 'B04');
  assert.equal(frontendVerified, 121);
  assert.equal(connectedVerified, 0);
  assert.equal(b03Items.length, 33);
  assert.equal(b03Items.filter((i) => i.frontendStatus === 'VERIFIED FRONTEND').length, 33);
  assert.equal(b04Items.length, 23);
  assert.equal(b04Items.filter((i) => i.frontendStatus === 'VERIFIED FRONTEND').length, 23);

  const adm121 = ADM_ACCEPTANCE_MATRIX.find((item) => item.itemId === 'ADM-121')!;
  assert.equal(adm121.frontendStatus, 'PARTIAL');
  assert.equal(adm121.connectedApiStatus, 'PARTIAL');
  assert.equal(adm121.contractReconciliationStatus, 'PARTIAL');
  assert.equal(adm121.productionReleaseStatus, 'PASS');

  // 3. Batch A: scripts/smoke.cjs handles unconfigured production disabled submit without forcing click
  const smokeSrc = readRepoFile('scripts/smoke.cjs');
  assert.ok(
    smokeSrc.includes('await submitBtn.isDisabled()'),
    'scripts/smoke.cjs must check submitBtn.isDisabled() for unconfigured production builds',
  );
  assert.ok(
    smokeSrc.includes('Unconfigured production build must show a configuration alert'),
    'scripts/smoke.cjs must assert the unconfigured production configuration alert when submit is disabled',
  );
});

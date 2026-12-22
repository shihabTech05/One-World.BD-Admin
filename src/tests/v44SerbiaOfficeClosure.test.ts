import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { adminApi } from '../api/endpoints/adminApi';
import { setAuthTokenProvider, OwbdApiError } from '../api/client/apiClient';
import { DEV_STAFF_PROFILES, build30Criteria } from '../api/client/fixtures';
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
      requestId: '44444444-4444-4444-8444-444444444444',
      serverTime: new Date().toISOString(),
      contractVersion: '1.1',
    },
  };
}

function makeMinimalSerbiaCase(overrides: Record<string, unknown> = {}) {
  return {
    caseId: 'case-rs-conn-1',
    clientReference: 'OWBD-2026-00999',
    transferReference: 'TRF-BD-RS-2026-999',
    applicantName: 'Connected Test Applicant',
    passportNumber: 'A09999999',
    verifiedEmployerId: 'emp-rs-01',
    verifiedEmployerName: 'Danube Logistics DOO',
    status: 'IN_PROCESSING',
    revision: 3,
    inspectionAttempt: 1,
    inspectionAttemptId: 'att-case-rs-conn-1-1',
    inspectionLocked: false,
    sites: [],
    inspectionCriteria: [],
    inspectionAccessEvents: [],
    inspectionHistory: [],
    evidenceRequests: [],
    distributions: [],
    allowedActions: ['CASE_VIEW'],
    ...overrides,
  };
}

const serbiaOfficer = DEV_STAFF_PROFILES.find((p) => p.activeRole === 'RS_INSPECTOR')!;
const multiLead = DEV_STAFF_PROFILES.find((p) => p.activeRole === 'BD_LEAD')!;

test('V4.4 B03 Connected Contracts: all 26 Serbia operations validate canonical DTOs, send required headers, and fail closed on malformed payloads', async () => {
  const originalFetch = globalThis.fetch;
  const capturedCalls: Array<{ url: string; method: string; headers: Record<string, string>; body: string }> = [];
  let nextResponseData: unknown = null;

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
      }),
    );
    setAuthTokenProvider(() => 'valid-serbia-bearer-token');

    type OpCase = {
      opId: string;
      method: string;
      pathPattern: RegExp;
      expectRevision?: string;
      expectIdempotency?: boolean;
      validData: unknown;
      malformedData: unknown;
      invoke: () => Promise<unknown>;
    };

    const validCase = makeMinimalSerbiaCase();
    const cases: OpCase[] = [
      {
        opId: 'A30',
        method: 'POST',
        pathPattern: /\/handoff\/trf-30\/receive$/,
        expectRevision: '2',
        expectIdempotency: true,
        validData: validCase,
        malformedData: { unexpected: true },
        invoke: () =>
          adminApi.receiveSerbiaTransfer({
            caseId: 'case-rs-conn-1',
            transferId: 'trf-30',
            expectedRevision: 2,
            actor: serbiaOfficer,
          }),
      },
      {
        opId: 'A31',
        method: 'GET',
        pathPattern: /\/rs\/queue\?/,
        validData: {
          metrics: { pending: 1, processing: 2, escalations: 1, unlinkedEmployers: 0 },
          queue: { items: [validCase], total: 1, page: 0, pageSize: 20 },
          employers: [{ employerId: 'emp-1', legalName: 'Danube Logistics DOO' }],
          companies: [{ id: 'co-1', name: 'Dhaka Mobility', count: 1 }],
        },
        malformedData: { metrics: {}, queue: 'bad' },
        invoke: () => adminApi.getSerbiaQueue({ page: 0, pageSize: 20 }),
      },
      {
        opId: 'A79',
        method: 'GET',
        pathPattern: /\/cases\/case-rs-conn-1\/inspection$/,
        validData: validCase,
        malformedData: { caseId: '', revision: -1 },
        invoke: () => adminApi.getSerbiaCase('case-rs-conn-1'),
      },
      {
        opId: 'A32',
        method: 'POST',
        pathPattern: /\/rs\/cases\/case-rs-conn-1\/link-employer$/,
        expectRevision: '3',
        validData: validCase,
        malformedData: [],
        invoke: () =>
          adminApi.linkVerifiedEmployer({
            caseId: 'case-rs-conn-1',
            employerId: 'emp-rs-01',
            expectedRevision: 3,
            registryCode: 'APR-2119044',
            actor: serbiaOfficer,
          }),
      },
      {
        opId: 'A33',
        method: 'POST',
        pathPattern: /\/rs\/cases\/case-rs-conn-1\/assign$/,
        expectRevision: '3',
        validData: validCase,
        malformedData: { missingIds: true },
        invoke: () =>
          adminApi.assignSerbiaDuty({
            caseId: 'case-rs-conn-1',
            duty: 'RS_INSPECTOR',
            staffId: serbiaOfficer.staffId,
            staffName: serbiaOfficer.fullName,
            reason: 'Assigned inspector for Novi Sad facility inspection.',
            expectedRevision: 3,
            actor: multiLead,
          }),
      },
      {
        opId: 'A34',
        method: 'POST',
        pathPattern: /\/rs\/cases\/case-rs-conn-1\/start$/,
        expectRevision: '3',
        validData: validCase,
        malformedData: { caseId: 'case-rs-conn-1' },
        invoke: () =>
          adminApi.startSerbiaProcessing({
            caseId: 'case-rs-conn-1',
            expectedRevision: 3,
            actor: serbiaOfficer,
          }),
      },
      {
        opId: 'A35',
        method: 'POST',
        pathPattern: /\/rs\/cases\/case-rs-conn-1\/sites$/,
        expectRevision: '3',
        validData: validCase,
        malformedData: 'not-an-object',
        invoke: () =>
          adminApi.addSerbiaSiteRecord({
            caseId: 'case-rs-conn-1',
            expectedRevision: 3,
            siteType: 'WORKPLACE',
            address: 'Industrijska Zona 14',
            municipality: 'Novi Sad',
            capacityCount: 45,
            accessStatus: 'CONFIRMED',
            actor: serbiaOfficer,
          }),
      },
      {
        opId: 'A36',
        method: 'GET',
        pathPattern: /\/rs\/cases\/case-rs-conn-1\/sites$/,
        validData: [
          {
            siteId: 'site-1',
            siteType: 'WORKPLACE',
            version: 1,
            address: 'Industrijska Zona 14',
            municipality: 'Novi Sad',
            capacityCount: 45,
            accessStatus: 'CONFIRMED',
          },
        ],
        malformedData: [{ siteId: 'site-1', siteType: 'INVALID_TYPE' }],
        invoke: () => adminApi.listSerbiaCaseSites('case-rs-conn-1'),
      },
      {
        opId: 'A84',
        method: 'POST',
        pathPattern: /\/rs\/cases\/case-rs-conn-1\/sites\/site-1\/revise$/,
        expectRevision: '4',
        validData: validCase,
        malformedData: { ok: true },
        invoke: () =>
          adminApi.reviseSerbiaSiteRecord({
            caseId: 'case-rs-conn-1',
            siteId: 'site-1',
            address: 'Industrijska Zona 14B',
            municipality: 'Novi Sad',
            capacityCount: 50,
            provenance: 'Updated municipal registry extract',
            accessStatus: 'CONFIRMED',
            expectedRevision: 4,
            actor: serbiaOfficer,
          }),
      },
      {
        opId: 'A37',
        method: 'PATCH',
        pathPattern: /\/inspections\/att-1$/,
        expectRevision: '4',
        validData: validCase,
        malformedData: {},
        invoke: () =>
          adminApi.saveInspectionCriteria({
            caseId: 'case-rs-conn-1',
            attemptId: 'att-1',
            expectedRevision: 4,
            criteria: build30Criteria(30),
            actor: serbiaOfficer,
          }),
      },
      {
        opId: 'A38',
        method: 'POST',
        pathPattern: /\/inspections\/att-1\/access$/,
        expectRevision: '4',
        validData: validCase,
        malformedData: { invalid: 1 },
        invoke: () =>
          adminApi.recordInspectionAccess({
            caseId: 'case-rs-conn-1',
            attemptId: 'att-1',
            area: 'WORKPLACE',
            result: 'GRANTED',
            actualVisitAt: '2026-12-10T10:30',
            note: 'Access granted by plant manager.',
            expectedRevision: 4,
            actor: serbiaOfficer,
          }),
      },
      {
        opId: 'A39',
        method: 'GET',
        pathPattern: /\/inspections\/att-1\/preview$/,
        validData: { attemptId: 'att-1', canLock: true },
        malformedData: { attemptId: 'att-1', canLock: 'yes' },
        invoke: () => adminApi.getInspectionPreview('att-1'),
      },
      {
        opId: 'A40',
        method: 'POST',
        pathPattern: /\/inspections\/att-1\/lock$/,
        expectRevision: '5',
        expectIdempotency: true,
        validData: makeMinimalSerbiaCase({ inspectionLocked: true, status: 'DECISION_PENDING' }),
        malformedData: { locked: true },
        invoke: () =>
          adminApi.lockInspection({
            caseId: 'case-rs-conn-1',
            attemptId: 'att-1',
            expectedRevision: 5,
            actor: serbiaOfficer,
          }),
      },
      {
        opId: 'A41',
        method: 'POST',
        pathPattern: /\/inspections\/att-1\/reinspect$/,
        expectRevision: '6',
        validData: makeMinimalSerbiaCase({ inspectionAttempt: 2, inspectionLocked: false }),
        malformedData: { attempt: 2 },
        invoke: () =>
          adminApi.initiateReinspection({
            caseId: 'case-rs-conn-1',
            attemptId: 'att-1',
            expectedRevision: 6,
            reason: 'Reinspection authorized after employer relocated dormitory.',
            actor: multiLead,
          }),
      },
      {
        opId: 'A69',
        method: 'GET',
        pathPattern: /\/cases\/case-rs-conn-1\/decision$/,
        validData: { autoApprovalEligible: true, ruleVersion: 'AUTO-v2.1' },
        malformedData: { autoApprovalEligible: 'true' },
        invoke: () => adminApi.getDecisionContext('case-rs-conn-1'),
      },
      {
        opId: 'A42',
        method: 'POST',
        pathPattern: /\/decisions$/,
        expectRevision: '6',
        expectIdempotency: true,
        validData: makeMinimalSerbiaCase({ status: 'DECIDED', decisionOutcome: 'APPROVED' }),
        malformedData: { outcome: 'APPROVED' },
        invoke: () =>
          adminApi.submitSerbiaDecision({
            caseId: 'case-rs-conn-1',
            expectedRevision: 6,
            outcome: 'APPROVED',
            reason: 'All 30 criteria verified satisfactory during site visit.',
            explanationEn: 'All inspection criteria passed verification.',
            explanationBn: 'সকল পরিদর্শন মানদণ্ড সন্তোষজনকভাবে যাচাই করা হয়েছে।',
            actor: multiLead,
          }),
      },
      {
        opId: 'A44',
        method: 'POST',
        pathPattern: /\/decisions\/case-rs-conn-1\/veto$/,
        expectRevision: '6',
        validData: makeMinimalSerbiaCase({ autoApprovalVetoed: true }),
        malformedData: { vetoed: true },
        invoke: () =>
          adminApi.vetoAutoApproval({
            caseId: 'case-rs-conn-1',
            expectedRevision: 6,
            reason: 'Manual supervisor review required due to recent registry update.',
            actor: multiLead,
          }),
      },
      {
        opId: 'A45',
        method: 'POST',
        pathPattern: /\/reports\/render$/,
        expectRevision: '7',
        expectIdempotency: true,
        validData: makeMinimalSerbiaCase({ reportRendered: true, reportId: 'rpt-1' }),
        malformedData: { rendered: true },
        invoke: () =>
          adminApi.renderSerbiaReport({
            caseId: 'case-rs-conn-1',
            expectedRevision: 7,
            actor: multiLead,
          }),
      },
      {
        opId: 'A46',
        method: 'GET',
        pathPattern: /\/reports\/rpt-1\/preview$/,
        validData: { reportId: 'rpt-1', reportReference: 'RPT-RS-0999-V1' },
        malformedData: { reportId: '' },
        invoke: () => adminApi.getReportPreview('rpt-1'),
      },
      {
        opId: 'A86',
        method: 'GET',
        pathPattern: /\/cases\/case-rs-conn-1\/report-preview-context$/,
        validData: {
          explanationEn: 'Verified bilingual English explanation.',
          explanationBn: 'যাচাইকৃত দ্বিভাষিক বাংলা ব্যাখ্যা।',
        },
        malformedData: { explanationEn: 123 },
        invoke: () => adminApi.getReportPreviewContext('case-rs-conn-1'),
      },
      {
        opId: 'A47',
        method: 'POST',
        pathPattern: /\/reports\/rpt-1\/release$/,
        expectRevision: '8',
        expectIdempotency: true,
        validData: makeMinimalSerbiaCase({ reportReleased: true, status: 'REPORT_RELEASED' }),
        malformedData: { released: true },
        invoke: () =>
          adminApi.setReportReleaseState({
            caseId: 'case-rs-conn-1',
            reportId: 'rpt-1',
            expectedRevision: 8,
            release: true,
            reason: 'Canonical EN/BN verification report approved for release.',
            actor: multiLead,
          }),
      },
      {
        opId: 'A48',
        method: 'POST',
        pathPattern: /\/reports\/rpt-1\/withdraw$/,
        expectRevision: '9',
        validData: makeMinimalSerbiaCase({ reportReleased: false, reportWithdrawn: true }),
        malformedData: { withdrawn: true },
        invoke: () =>
          adminApi.setReportReleaseState({
            caseId: 'case-rs-conn-1',
            reportId: 'rpt-1',
            expectedRevision: 9,
            release: false,
            reason: 'Withdrawing report pending employer capacity amendment verification.',
            actor: multiLead,
          }),
      },
      {
        opId: 'A51',
        method: 'GET',
        pathPattern: /\/cases\/case-rs-conn-1\/distribution\?locale=EN&limit=50$/,
        validData: [
          {
            deliveryId: 'dlv-1',
            recipientCategory: 'CLIENT',
            reportVersion: 1,
            status: 'DELIVERED_SIMULATED',
            updatedAt: new Date().toISOString(),
            simulatedChannel: false,
          },
        ],
        malformedData: [{ deliveryId: '', recipientCategory: '' }],
        invoke: () => adminApi.getCaseDistribution('case-rs-conn-1'),
      },
      {
        opId: 'A52',
        method: 'POST',
        pathPattern: /\/distribution\/dlv-failed-1\/retry$/,
        expectIdempotency: true,
        validData: { deliveryId: 'dlv-failed-1', recipient: 'BD_MINISTRY', status: 'QUEUED', revision: 2 },
        malformedData: { retried: true },
        invoke: () =>
          adminApi.retryReportDistribution({
            caseId: 'case-rs-conn-1',
            deliveryId: 'dlv-failed-1',
            expectedRevision: 1,
            actor: multiLead,
          }),
      },
      {
        opId: 'A53',
        method: 'GET',
        pathPattern: /\/escalations\?locale=EN.*ageBand=ORANGE.*acknowledged=false/,
        validData: {
          items: [{
            taskId: 'esc-1',
            caseId: 'case-rs-conn-1',
            caseRef: 'OWBD-2026-00999',
            revision: 1,
            firstReceivedAt: new Date().toISOString(),
            ageDays: 14,
            officeId: 'RS',
            dueAt: new Date(Date.now() + 86_400_000).toISOString(),
            status: 'OPEN',
            allowedActions: ['A54'],
          }],
          total: 1,
        },
        malformedData: { items: [{ taskId: '' }], total: 1 },
        invoke: () => adminApi.getEscalations({ agingBand: 'ORANGE_10_14', acknowledged: 'OPEN', locale: 'en-US' }),
      },
      {
        opId: 'A54',
        method: 'POST',
        pathPattern: /\/escalations\/esc-1\/ack$/,
        expectRevision: '1',
        validData: {
          taskId: 'esc-1',
          caseId: 'case-rs-conn-1',
          clientReference: 'OWBD-2026-00999',
          ageDays: 14,
          agingBand: 'OVERDUE_CRITICAL',
          acknowledged: true,
          revision: 2,
        },
        malformedData: { acknowledged: 'maybe' },
        invoke: () =>
          adminApi.acknowledgeEscalation({
            taskId: 'esc-1',
            expectedRevision: 1,
            note: 'Inspector dispatched to site.',
            actor: multiLead,
          }),
      },
    ];

    assert.equal(cases.length, 26, 'All 26 Serbia B03 operations must be verified in connected mode');

    for (const op of cases) {
      // Positive path: valid DTO accepted & canonical headers sent
      capturedCalls.length = 0;
      nextResponseData = op.validData;
      const result = (await op.invoke()) as { ok: boolean; operationId: string };
      assert.equal(result.ok, true, `${op.opId} valid DTO must succeed`);
      assert.equal(result.operationId, op.opId, `${op.opId} operationId must match`);
      assert.equal(capturedCalls.length, 1, `${op.opId} must execute fetch`);
      const lastCall = capturedCalls[0];
      assert.equal(lastCall.method, op.method, `${op.opId} HTTP method`);
      assert.match(lastCall.url, op.pathPattern, `${op.opId} canonical path`);
      if (op.opId === 'A51' || op.opId === 'A52') {
        assert.equal(lastCall.headers['x-owbd-operation-id'], undefined);
      } else {
        assert.equal(lastCall.headers['x-owbd-operation-id'], op.opId, `${op.opId} X-OWBD-Operation-Id`);
      }
      if (op.expectRevision) {
        assert.equal(
          lastCall.headers['x-owbd-expected-revision'],
          op.expectRevision,
          `${op.opId} X-OWBD-Expected-Revision`,
        );
      }
      if (op.expectIdempotency) {
        if (op.opId === 'A52') {
          const body = JSON.parse(lastCall.body);
          assert.equal(body.expectedVersion, 1);
          assert.match(body.requestKey, /^[0-9a-f-]{36}$/);
        } else {
          assert.ok(lastCall.headers['idempotency-key'], `${op.opId} Idempotency-Key`);
        }
      }

      // Negative path: malformed DTO fails closed with INVALID_RESPONSE_SCHEMA
      nextResponseData = op.malformedData;
      await assert.rejects(
        () => op.invoke(),
        (err: unknown) =>
          err instanceof OwbdApiError && err.code === 'INVALID_RESPONSE_SCHEMA',
        `${op.opId} must fail closed on malformed response DTO`,
      );
    }
  } finally {
    setAuthTokenProvider(() => null);
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
  }
});

test('V4.4 B03 End-to-End Serbia Office Business Journey (ADM-31 to ADM-63): receive -> employer link -> sites -> 30 criteria -> lock -> reinspect -> decision -> render/preview/release/withdraw -> distribution -> escalations', async () => {
  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({ PROD: false, VITE_OWBD_DATA_MODE: 'fixtures' }),
    );

    const queueRes = await adminApi.getSerbiaQueue({ page: 0, pageSize: 50 });
    assert.equal(queueRes.ok, true);
    const items = queueRes.data!.queue.items;
    const employers = queueRes.data!.employers;
    assert.ok(items.length > 0 && employers.length > 0);

    // Find an unreceived or unlinked case to walk the full lifecycle
    const targetCase =
      items.find((c) => !c.transferReceived) ??
      items.find((c) => !c.verifiedEmployerId) ??
      items[0];
    const caseId = targetCase.caseId;

    // 1. A30 receive transfer
    const received = await adminApi.receiveSerbiaTransfer({
      caseId,
      transferId: targetCase.transferId,
      expectedRevision: targetCase.revision,
      actor: serbiaOfficer,
    });
    assert.equal(received.data?.transferReceived, true);
    let current = received.data!;

    // 2. A34 blocked if employer is unlinked
    if (!current.verifiedEmployerId) {
      await assert.rejects(
        () =>
          adminApi.startSerbiaProcessing({
            caseId,
            expectedRevision: current.revision,
            actor: serbiaOfficer,
          }),
        (err: unknown) => err instanceof OwbdApiError && err.code === 'EMPLOYER_UNLINKED',
      );
    }

    // 3. A32 link verified Serbian employer
    const linked = await adminApi.linkVerifiedEmployer({
      caseId,
      employerId: employers[0].employerId,
      expectedRevision: current.revision,
      actor: serbiaOfficer,
    });
    assert.equal(linked.data?.verifiedEmployerId, employers[0].employerId);
    current = linked.data!;

    // 4. A33 duty assignment rejects short reason and succeeds with valid reason
    await assert.rejects(
      () =>
        adminApi.assignSerbiaDuty({
          caseId,
          duty: 'RS_INSPECTOR',
          staffId: serbiaOfficer.staffId,
          staffName: serbiaOfficer.fullName,
          reason: 'short',
          expectedRevision: current.revision,
          actor: multiLead,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'VALIDATION_ERROR',
    );
    const assigned = await adminApi.assignSerbiaDuty({
      caseId,
      duty: 'RS_INSPECTOR',
      staffId: serbiaOfficer.staffId,
      staffName: serbiaOfficer.fullName,
      reason: 'Field inspection duty assigned for Belgrade facility.',
      expectedRevision: current.revision,
      actor: multiLead,
    });
    assert.equal(assigned.data?.dutyAssignments.RS_INSPECTOR?.staffId, serbiaOfficer.staffId);
    current = assigned.data!;

    // 5. A34 start processing & initialize inspection attempt
    const started = await adminApi.startSerbiaProcessing({
      caseId,
      expectedRevision: current.revision,
      actor: serbiaOfficer,
    });
    assert.equal(started.data?.status, 'INSPECTION_IN_PROGRESS');
    assert.ok((started.data?.inspectionAttempt ?? 0) >= 1);
    current = started.data!;

    // 6. A35 create separate workplace & accommodation sites + A84 successor version preserving prior + A36 list sites
    const withWork = await adminApi.addSerbiaSiteRecord({
      caseId,
      expectedRevision: current.revision,
      siteType: 'WORKPLACE',
      address: 'Bulevar Mihajla Pupina 115',
      municipality: 'Novi Beograd',
      capacityCount: 60,
      accessStatus: 'CONFIRMED',
      actor: serbiaOfficer,
    });
    current = withWork.data!;
    const addedWorkSite = current.sites[current.sites.length - 1];

    const withAccom = await adminApi.addSerbiaSiteRecord({
      caseId,
      expectedRevision: current.revision,
      siteType: 'ACCOMMODATION',
      address: 'Zemunska 42',
      municipality: 'Zemun',
      capacityCount: 30,
      accessStatus: 'CONFIRMED',
      actor: serbiaOfficer,
    });
    current = withAccom.data!;
    const countBeforeRevise = current.sites.length;

    const revised = await adminApi.reviseSerbiaSiteRecord({
      caseId,
      siteId: addedWorkSite.siteId,
      address: 'Bulevar Mihajla Pupina 115, Hall B',
      municipality: 'Novi Beograd',
      capacityCount: 75,
      provenance: 'Employer lease addendum verified on site',
      accessStatus: 'CONFIRMED',
      expectedRevision: current.revision,
      actor: serbiaOfficer,
    });
    current = revised.data!;
    assert.equal(current.sites.length, countBeforeRevise + 1, 'A84 must append successor without overwriting prior');
    const siteList = await adminApi.listSerbiaCaseSites(caseId);
    assert.equal(siteList.data?.length, current.sites.length);

    // 7. A26 + A28 Serbia evidence request lifecycle
    const issuedReq = await adminApi.issueEvidenceRequest({
      caseId,
      category: 'EMPLOYER_DOCUMENTS',
      note: 'Provide updated Serbian APR corporate registry extract.',
      office: 'RS',
      actor: serbiaOfficer,
    });
    const rsAfterReq = issuedReq.data as typeof current;
    const reqId = rsAfterReq.evidenceRequests[0].requestId;
    const resolvedReq = await adminApi.resolveEvidenceRequest({
      caseId,
      requestId: reqId,
      disposition: 'ACCEPTED',
      reason: 'Updated APR extract verified against official registry.',
      office: 'RS',
      actor: serbiaOfficer,
    });
    current = resolvedReq.data as typeof current;
    assert.equal(current.evidenceRequests[0].status, 'RESOLVED');

    // 8. A38 FM19 site access obstacle enforcement & granting all 3 areas
    await assert.rejects(
      () =>
        adminApi.recordInspectionAccess({
          caseId,
          attemptId: current.inspectionAttemptId,
          area: 'EMPLOYER',
          result: 'DENIED',
          actualVisitAt: '2026-12-10T09:00',
          note: 'short',
          expectedRevision: current.revision,
          actor: serbiaOfficer,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'VALIDATION_ERROR',
    );
    for (const area of ['EMPLOYER', 'WORKPLACE', 'ACCOMMODATION'] as const) {
      const acc = await adminApi.recordInspectionAccess({
        caseId,
        attemptId: current.inspectionAttemptId,
        area,
        result: 'GRANTED',
        actualVisitAt: '2026-12-10T10:00',
        note: `Access granted for ${area} verification (Europe/Belgrade).`,
        expectedRevision: current.revision,
        actor: serbiaOfficer,
      });
      current = acc.data!;
    }

    // 9. A37 save incomplete 30 criteria -> A39 preview false -> A40 lock blocked
    const incompleteCriteria = build30Criteria(29);
    const savedIncomplete = await adminApi.saveInspectionCriteria({
      caseId,
      attemptId: current.inspectionAttemptId,
      expectedRevision: current.revision,
      criteria: incompleteCriteria,
      actor: serbiaOfficer,
    });
    current = savedIncomplete.data!;
    const previewBlocked = await adminApi.getInspectionPreview(current.inspectionAttemptId);
    assert.equal(previewBlocked.data?.canLock, false);
    await assert.rejects(
      () =>
        adminApi.lockInspection({
          caseId,
          attemptId: current.inspectionAttemptId,
          expectedRevision: current.revision,
          actor: serbiaOfficer,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INCOMPLETE_INSPECTION',
    );

    // 10. A42 decision blocked before inspection lock
    await assert.rejects(
      () =>
        adminApi.submitSerbiaDecision({
          caseId,
          expectedRevision: current.revision,
          outcome: 'APPROVED',
          reason: 'Attempting premature decision before lock.',
          explanationEn: 'Premature',
          explanationBn: 'অসময়ে সিদ্ধান্ত',
          actor: multiLead,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INSPECTION_NOT_LOCKED',
    );

    // 11. Complete all 30 criteria -> A39 canLock true -> A40 lock succeeds
    const completeCriteria = build30Criteria(30);
    const savedComplete = await adminApi.saveInspectionCriteria({
      caseId,
      attemptId: current.inspectionAttemptId,
      expectedRevision: current.revision,
      criteria: completeCriteria,
      actor: serbiaOfficer,
    });
    current = savedComplete.data!;
    const previewReady = await adminApi.getInspectionPreview(current.inspectionAttemptId);
    assert.equal(previewReady.data?.canLock, true);

    const locked = await adminApi.lockInspection({
      caseId,
      attemptId: current.inspectionAttemptId,
      expectedRevision: current.revision,
      actor: serbiaOfficer,
    });
    current = locked.data!;
    assert.equal(current.inspectionLocked, true);
    assert.equal(current.status, 'DECISION_PENDING');
    assert.ok(current.inspectionHistory.length >= 1);

    // 12. A41 reinspection preserves locked predecessor history & increments attempt, then re-lock
    const historyLenBefore = current.inspectionHistory.length;
    const reinspected = await adminApi.initiateReinspection({
      caseId,
      attemptId: current.inspectionAttemptId,
      expectedRevision: current.revision,
      reason: 'Follow-up safety check requested before final decision.',
      actor: multiLead,
    });
    current = reinspected.data!;
    assert.equal(current.inspectionLocked, false);
    assert.equal(current.inspectionHistory.length, historyLenBefore);
    const relocked = await adminApi.lockInspection({
      caseId,
      attemptId: current.inspectionAttemptId,
      expectedRevision: current.revision,
      actor: serbiaOfficer,
    });
    current = relocked.data!;
    assert.equal(current.inspectionLocked, true);

    // 13. A69 decision context + A44 positive-only auto-approval veto
    const decCtx = await adminApi.getDecisionContext(caseId);
    assert.equal(typeof decCtx.data?.autoApprovalEligible, 'boolean');
    const vetoed = await adminApi.vetoAutoApproval({
      caseId,
      expectedRevision: current.revision,
      reason: 'Senior supervisor opted for explicit manual approval commit.',
      actor: multiLead,
    });
    current = vetoed.data!;
    assert.equal(current.autoApprovalVetoed, true);

    // 14. A42 negative outcome requires bilingual EN+BN explanations; valid APPROVED commits
    await assert.rejects(
      () =>
        adminApi.submitSerbiaDecision({
          caseId,
          expectedRevision: current.revision,
          outcome: 'NOT_APPROVED',
          reason: 'Material discrepancy noted in accommodation fire safety.',
          explanationEn: 'Accommodation fire exit blocked.',
          explanationBn: 'সংক্ষিপ্ত',
          actor: multiLead,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'BILINGUAL_EXPLANATION_REQUIRED',
    );
    const decided = await adminApi.submitSerbiaDecision({
      caseId,
      expectedRevision: current.revision,
      outcome: 'APPROVED',
      reason: 'All 30 criteria verified satisfactory across employer, workplace, and accommodation.',
      explanationEn: 'All employer, workplace, and accommodation verification criteria passed.',
      explanationBn: 'নিয়োগকর্তা, কর্মস্থল এবং আবাসনের সকল যাচাইকরণ মানদণ্ড উত্তীর্ণ হয়েছে।',
      actor: multiLead,
    });
    current = decided.data!;
    assert.equal(current.status, 'DECIDED');

    // 15. A45 render + A46 preview + A86 preview context + A47 release -> 6 categories + A51 ledger + A48 withdraw
    const rendered = await adminApi.renderSerbiaReport({
      caseId,
      expectedRevision: current.revision,
      actor: multiLead,
    });
    current = rendered.data!;
    assert.equal(current.reportRendered, true);
    const rptPrev = await adminApi.getReportPreview(current.reportId!);
    assert.equal(rptPrev.data?.reportReference, current.reportReference);
    const rptCtx = await adminApi.getReportPreviewContext(caseId);
    assert.ok(rptCtx.data!.explanationEn.length > 0 && rptCtx.data!.explanationBn.length > 0);

    const released = await adminApi.setReportReleaseState({
      caseId,
      reportId: current.reportId ?? undefined,
      expectedRevision: current.revision,
      release: true,
      reason: 'Verified report approved for distribution.',
      actor: multiLead,
    });
    current = released.data!;
    assert.equal(current.reportReleased, true);
    // Superseded by OW14 Execution Master: 5-destination distribution order (OWBD, BD_MINISTRY, BMET, RS_OFFICE, ARCHIVE).
    assert.equal(current.distributions.length, 5, 'Release must fan out to all 5 OW14 destinations');
    assert.deepEqual(
      current.distributions.map((d) => d.recipientCategory),
      ['OWBD', 'BD_MINISTRY', 'BMET', 'RS_OFFICE', 'ARCHIVE'],
    );
    const distLedger = await adminApi.getCaseDistribution(caseId);
    assert.equal(distLedger.data?.length, 5);

    // A52 retry blocked on non-FAILED delivery
    await assert.rejects(
      () =>
        adminApi.retryReportDistribution({
          caseId,
          deliveryId: current.distributions[0].deliveryId,
          actor: multiLead,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'NOT_ELIGIBLE',
    );

    const withdrawn = await adminApi.setReportReleaseState({
      caseId,
      reportId: current.reportId ?? undefined,
      expectedRevision: current.revision,
      release: false,
      reason: 'Withdrawing report to attach updated site capacity clarification.',
      actor: multiLead,
    });
    current = withdrawn.data!;
    assert.equal(current.reportWithdrawn, true);

    // 16. A53 escalations & A54 optimistic revision acknowledgement
    const escList = await adminApi.getEscalations({ acknowledged: 'OPEN' });
    assert.ok((escList.data?.length ?? 0) > 0);
    const openEsc = escList.data![0];
    await assert.rejects(
      () =>
        adminApi.acknowledgeEscalation({
          taskId: openEsc.taskId,
          expectedRevision: openEsc.revision + 99,
          note: 'Stale test',
          actor: multiLead,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'STALE_REVISION',
    );
    const acked = await adminApi.acknowledgeEscalation({
      taskId: openEsc.taskId,
      expectedRevision: openEsc.revision,
      note: 'Reviewed escalation and scheduled follow-up.',
      actor: multiLead,
    });
    assert.equal(acked.data?.acknowledged, true);

    // 17. Verify metadata-only report preview in SerbiaCaseDetailPage disables fake download
    const detailSrc = readRepoFile('src/features/serbia/SerbiaCaseDetailPage.tsx');
    assert.ok(
      detailSrc.includes('canDownload: false'),
      'Metadata-only report preview must not claim downloadable binary bytes without A50+A71 grant',
    );
    assert.ok(
      detailSrc.includes('adminApi.listSerbiaCaseSites') &&
        detailSrc.includes('adminApi.getDecisionContext') &&
        detailSrc.includes('adminApi.getCaseDistribution') &&
        detailSrc.includes('adminApi.getReportPreview') &&
        detailSrc.includes('adminApi.getReportPreviewContext'),
      'SerbiaCaseDetailPage must wire A36, A69, A51, A46, and A86',
    );
  } finally {
    setRuntimeEnvironmentOverrideForTests(null);
  }
});

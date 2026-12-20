// Local-only HTTP transport for runner wire-contract regression tests.
// This fake service is never persisted as hosted acceptance evidence.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const TEST_FILE_ID = '550e8400-e29b-41d4-a716-446655440009';
export const TEST_EMPLOYER_ID = '550e8400-e29b-41d4-a716-446655440019';
export const TEST_SUBJECTS = {
  bd: '550e8400-e29b-41d4-a716-446655440001',
  rs: '550e8400-e29b-41d4-a716-446655440002',
  admin: '550e8400-e29b-41d4-a716-446655440003',
};
const OFFICES = {
  bd: '550e8400-e29b-41d4-a716-446655440011',
  rs: '550e8400-e29b-41d4-a716-446655440012',
  admin: '550e8400-e29b-41d4-a716-446655440013',
};
const CASE_ID = '550e8400-e29b-41d4-a716-446655440020';
const GRANT_TOKEN = 'd'.repeat(64);

function sha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function createHostedAcceptanceMock(apiBase: string, opts: {
  backendVersion?: string;
  denyAfterLogout?: boolean;
  grantStillWorks?: boolean;
  grantPrecheckFails?: boolean;
  wrongSubject?: boolean;
  wrongScope?: boolean;
  wrongDenialCode?: boolean;
  foreignGrant?: boolean;
  omitCriterion?: boolean;
} = {}) {
  let revoked = false;
  let loggedOut = false;
  let nextFile = 0;
  let nextStage = 0;
  let nextRequest = 0;
  let bdRecord: Record<string, any> | null = null;
  let rsRecord: Record<string, any> | null = null;
  let paymentOrderId = '';
  let requestId = '';
  let receiptId = '';
  let reportId = '';
  let transferId = '';
  let withdrawn = false;
  const stages = new Map<string, Record<string, any>>();
  const uploadedBytes = new Map<string, Uint8Array>();
  const files = new Map<string, Record<string, any>>();
  const grants = new Map<string, string>();
  const events: Array<Record<string, string>> = [];
  const distributions = ['CLIENT', 'MINISTRY', 'BMET', 'EMBASSY_ROME', 'BANGLADESH_OFFICE', 'SERBIA_OFFICE']
    .map((recipientCategory, index) => ({
      deliveryId: `delivery-${index + 1}`, recipientCategory, reportVersion: 1,
      status: 'DELIVERED_SIMULATED', updatedAt: new Date().toISOString(), simulatedChannel: true,
    }));
  const calls: Array<{route:string;method:string;phase:string;operationId:string;workspace:string;expectedRevision:string;idempotencyKey:string;body:any}> = [];
  const env = (data: unknown) => Response.json({
    data,
    meta: { contractVersion: '1.1', requestId: `local-${nextRequest++}`, serverTime: new Date().toISOString() },
  });
  const error = (status: number, code: string) => Response.json({
    error: { code },
    meta: { contractVersion: '1.1', requestId: `local-error-${nextRequest++}`, serverTime: new Date().toISOString() },
  }, { status });
  const audit = (action: string) => {
    if (!bdRecord) return;
    events.unshift({
      eventId: `evt-${events.length + 1}`,
      occurredAt: new Date().toISOString(), actorRef: 'synthetic-staff', action,
      entityType: 'CASE', entityRef: bdRecord.caseId, result: 'SUCCESS',
      correlationId: `correlation-${events.length + 1}`,
    });
  };
  const fail = (status: number, code: string) => error(status, code);

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const parsed = new URL(url);
    const api = new URL(apiBase);
    const headers = new Headers(init?.headers);
    const body = init?.body && headers.get('content-type')?.includes('application/json')
      ? JSON.parse(String(init.body))
      : undefined;
    const auth = headers.get('authorization');
    const actor = auth === 'Bearer jwt-bd' ? 'bd' : auth === 'Bearer jwt-rs' ? 'rs' : auth === 'Bearer jwt-admin' ? 'admin' : null;
    const operationId = headers.get('x-owbd-operation-id') ?? body?._meta?.operationId ?? parsed.searchParams.get('_op') ?? '';
    const workspace = headers.get('x-owbd-context') ?? '';
    const expectedRevision = headers.get('x-owbd-expected-revision') ?? String(body?._meta?.expectedRevision ?? parsed.searchParams.get('_rev') ?? '');
    const idempotencyKey = headers.get('idempotency-key') ?? String(body?._meta?.idempotencyKey ?? parsed.searchParams.get('_idem') ?? '');
    const route = parsed.pathname.startsWith(api.pathname)
      ? parsed.pathname.slice(api.pathname.length) + parsed.search
      : parsed.pathname + parsed.search;
    const routePath = parsed.pathname.startsWith(api.pathname)
      ? parsed.pathname.slice(api.pathname.length)
      : parsed.pathname;
    const safeRoute = route.replace(/\/files\/grants\/[a-f0-9]{64}/i, '/files/grants/[opaque]');
    calls.push({ route: safeRoute, method: init?.method ?? 'GET', phase: loggedOut ? 'logged-out' : revoked ? 'revoked' : 'active', operationId, workspace, expectedRevision, idempotencyKey, body });

    if (parsed.origin !== api.origin) throw new Error('unexpected origin');
    if (parsed.pathname === api.pathname + '/help') {
      return Response.json({ data: { status: 'READY' }, meta: { backendVersion: opts.backendVersion ?? 'r42-unit' } });
    }
    if (parsed.pathname === '/auth/v1/token' && parsed.searchParams.get('grant_type') === 'password') {
      const email = String(body?.email ?? '');
      const role = email.startsWith('bd-') ? 'bd' : email.startsWith('rs-') ? 'rs' : 'admin';
      if (role === 'bd') { revoked = false; loggedOut = false; }
      return Response.json({ access_token: `jwt-${role}`, user: { id: TEST_SUBJECTS[role] } });
    }
    if (parsed.pathname === '/auth/v1/logout' && parsed.searchParams.get('scope') === 'local') {
      assert.equal(actor, 'bd'); loggedOut = true; return new Response(null, { status: 204 });
    }
    const unsignedUploadMatch = route.match(/^\/uploads\/([^/]+)\/bytes$/);
    if (!actor && unsignedUploadMatch && init?.method === 'PUT') {
      const bytes = new Uint8Array(await new Response(init.body).arrayBuffer());
      uploadedBytes.set(unsignedUploadMatch[1], bytes);
      return new Response(null, { status: 200 });
    }
    if (!actor) return fail(401, 'UNAUTHENTICATED');
    if (route === '/session/access') {
      if (actor === 'bd' && loggedOut && opts.denyAfterLogout !== false) return fail(401, 'UNAUTHENTICATED');
      const role = actor === 'bd' ? 'BD_LEAD' : actor === 'rs' ? 'RS_LEAD' : 'SUPER_ADMIN';
      const targetWorkspace = actor === 'bd' ? 'BD' : actor === 'rs' ? 'RS' : 'ADMIN';
      return env({ subjectId: opts.wrongSubject && actor === 'bd' ? TEST_SUBJECTS.rs : TEST_SUBJECTS[actor],
        activeRoles: [opts.wrongScope && actor === 'bd' ? 'CITIZEN' : role], officeIds: [OFFICES[actor]],
        allowedWorkspaces: [targetWorkspace], assurance: 'AAL1', deviceVerified: false, networkVerified: false,
        allowedActions: ['A77', 'A78'], allowedContexts: ['INDIVIDUAL'], effectiveContext: 'INDIVIDUAL' });
    }
    if (route === '/bd/queue?locale=EN' || route === '/rs/queue?locale=EN' || route === '/admin/config/settings?locale=EN') {
      const expected = route.startsWith('/bd') ? 'bd' : route.startsWith('/rs') ? 'rs' : 'admin';
      return actor === expected ? env({ items: [], nextCursor: null }) : fail(403, opts.wrongDenialCode ? 'VALIDATION_FAILED' : 'FORBIDDEN');
    }
    if (route.startsWith('/rs/queue?')) {
      if (actor !== 'rs') return fail(403, 'FORBIDDEN');
      return env({ metrics: {}, queue: { items: [], total: 0, page: 0, pageSize: 100 }, employers: [{
        employerId: TEST_EMPLOYER_ID, legalName: 'Synthetic Registered Test Employer', registryAuthority: 'Synthetic Test Registry',
        registryCode: 'SYNTH-APR-0001', municipality: 'Belgrade', linkedCaseCount: 0, verifiedAt: '2026-12-14T12:00:00Z',
      }], companies: [] });
    }

    const grantMatch = routePath.match(/^\/files\/([^/]+)\/grant$/);
    if (grantMatch && operationId === 'A50') {
      const file = files.get(decodeURIComponent(grantMatch[1]));
      if (actor !== 'bd' || !file) return fail(404, 'NOT_FOUND');
      const target = opts.foreignGrant ? 'https://invalid.example/files/grants/' : `${apiBase}/files/grants/`;
      grants.set(GRANT_TOKEN, file.fileId);
      return env({ opaqueToken: GRANT_TOKEN, grantUrl: `${target}${GRANT_TOKEN}`, fileId: file.fileId,
        expiresAt: new Date(Date.now() + 300_000).toISOString(), mimeType: file.mimeType,
        sizeBytes: file.sizeBytes, sha256: file.sha256 });
    }
    const grantPath = api.pathname.replace(/\/+$/, '') + '/files/grants/' + GRANT_TOKEN;
    if (parsed.pathname === grantPath) {
      if (!grants.has(GRANT_TOKEN) || opts.grantPrecheckFails) return fail(404, 'UNAVAILABLE');
      if (loggedOut && opts.denyAfterLogout !== false) return fail(401, 'UNAUTHENTICATED');
      if (revoked && !opts.grantStillWorks) return fail(404, 'UNAVAILABLE');
      const file = files.get(grants.get(GRANT_TOKEN) ?? '');
      const bytes = file ? uploadedBytes.get(file.fileId) : null;
      if (!file || !bytes) return fail(404, 'UNAVAILABLE');
      return new Response(Buffer.from(bytes), { status: 200, headers: { 'content-type': file.mimeType } });
    }

    if (route === '/session/revoke-file-grants') {
      assert.equal(actor, 'bd'); assert.deepEqual(body, {}); revoked = true; return env({ accepted: true });
    }
    if (routePath === '/uploads/stage' && operationId === 'A04') {
      nextStage += 1;
      const stageId = `stage-${nextStage}`;
      stages.set(stageId, { ...body, stageId });
      return env({ stageId, uploadUrl: `${apiBase}/uploads/${stageId}/bytes`, uploadMethod: 'PUT',
        allowedMimeTypes: [body.mimeType], maxSizeBytes: 10 * 1024 * 1024 });
    }
    const uploadBytesMatch = routePath.match(/^\/uploads\/([^/]+)\/bytes$/);
    if (uploadBytesMatch && init?.method === 'PUT') {
      const bytes = new Uint8Array(await new Response(init.body).arrayBuffer());
      uploadedBytes.set(uploadBytesMatch[1], bytes);
      return new Response(null, { status: 200 });
    }
    const attachMatch = routePath.match(/^\/uploads\/([^/]+)\/attach$/);
    if (attachMatch && operationId === 'A05') {
      const staged = stages.get(attachMatch[1]);
      const bytes = uploadedBytes.get(attachMatch[1]);
      if (!staged || !bytes || sha256(bytes) !== staged.sha256 || body.sha256 !== staged.sha256 || body.sizeBytes !== bytes.byteLength) return fail(422, 'DOCUMENT_INTEGRITY_FAILED');
      nextFile += 1;
      const fileId = nextFile === 1 ? TEST_FILE_ID : `550e8400-e29b-41d4-a716-${String(446655440030 + nextFile).padStart(12, '0')}`;
      const file = { fileId, linkId: `link-${nextFile}`, fieldId: body.fieldId, fileName: staged.fileName,
        mimeType: staged.mimeType, sizeBytes: bytes.byteLength, sha256: staged.sha256, status: 'ATTACHED',
        uploadedAt: new Date().toISOString(), uploadedBy: actor };
      files.set(fileId, file); uploadedBytes.set(fileId, bytes);
      if (body.parentType === 'CASE' && bdRecord) { bdRecord.documents.push(file); bdRecord.revision += 1; }
      if (body.parentType === 'INSPECTION' && rsRecord) rsRecord.revision += 1;
      audit('Attached authorized synthetic acceptance file');
      return env(file);
    }

    if (routePath === '/cases' && operationId === 'A01') {
      bdRecord = { caseId: CASE_ID, reviewId: 'review-synthetic-1', reference: 'OWBD-SYNTHETIC-001',
        applicantName: `${body.snapshot.givenNames} ${body.snapshot.surname}`, passportNumber: body.snapshot.passportNumber,
        serviceType: body.snapshot.serviceType, accountType: 'INDIVIDUAL', source: 'BD_ASSISTED',
        submittingCompanyId: null, submittingCompanyName: null, employerDeclaredName: body.snapshot.employerLegalName,
        submittedAt: new Date().toISOString(), paidStatus: 'UNPAID', amountBdt: 5500, routing: 'DIRECT_DEFAULT',
        reviewStatus: 'DRAFT', assigneeId: null, assigneeName: null, applicationVersion: 1, revision: 1,
        locked: false, transferId: null, transferReference: null, transferCommittedAt: null, serbiaAcknowledged: false,
        identityCheckPassed: false, employerDocCheckPassed: false, reviewSummaryNote: 'Synthetic acceptance test record.',
        intakeSnapshot: body.snapshot, documents: [], documentReviews: [], paymentHistory: [], evidenceRequests: [], allowedActions: [] };
      audit('Created assisted application draft'); return env({ ...bdRecord });
    }
    if (routePath === `/cases/${CASE_ID}/draft` && operationId === 'A02') {
      if (actor !== 'bd' || body.expectedVersion !== bdRecord?.revision || Number(expectedRevision) !== bdRecord?.revision) return fail(409, 'STALE_REVISION');
      bdRecord.revision += 1; audit(`Saved ${body.formId} canonical intake fields`); return env({ ...bdRecord });
    }
    if ((routePath === `/cases/${CASE_ID}/preview` && operationId === 'A07') || (routePath === `/cases/${CASE_ID}` && operationId === 'A17')) {
      return bdRecord ? env({ ...bdRecord, documents: [...bdRecord.documents] }) : fail(404, 'NOT_FOUND');
    }
    if (routePath === `/cases/${CASE_ID}/finalize` && operationId === 'A08') {
      if (!bdRecord || Number(expectedRevision) !== bdRecord.revision || body.consentAccepted !== true) return fail(409, 'STALE_REVISION');
      bdRecord.locked = true; bdRecord.reviewStatus = 'AWAITING_PAYMENT'; bdRecord.revision += 1;
      audit('Finalized and locked assisted application'); return env({ ...bdRecord });
    }
    if (routePath === `/reviews/${CASE_ID}/requests` && operationId === 'A26') {
      requestId = 'request-synthetic-1';
      const request = { requestId, requestType: body.requestType, category: body.category, requestedBy: 'Synthetic BD staff',
        requestedAt: new Date().toISOString(), dueAt: body.dueAt, note: body.note, status: 'OPEN' };
      bdRecord!.evidenceRequests.push(request); bdRecord!.reviewStatus = 'EVIDENCE_REQUESTED'; bdRecord!.revision += 1;
      audit('Issued structured evidence request'); return env({ ...bdRecord });
    }
    if (routePath === `/requests/${requestId}/resolve` && operationId === 'A28') {
      const request = bdRecord?.evidenceRequests.find((item: any) => item.requestId === requestId);
      if (!request) return fail(404, 'NOT_FOUND');
      request.status = 'RESOLVED'; request.resolutionDisposition = body.disposition; request.resolutionReason = body.reason;
      bdRecord!.reviewStatus = 'IN_REVIEW'; bdRecord!.revision += 1; audit('Resolved evidence request'); return env({ ...bdRecord! });
    }
    if (routePath === `/cases/${CASE_ID}/requests` && operationId === 'A70') return env([...(bdRecord?.evidenceRequests ?? rsRecord?.evidenceRequests ?? [])]);

    if (routePath === `/payments/${CASE_ID}/order` && operationId === 'A09') {
      paymentOrderId = 'PAY-SYNTHETIC-001'; return env({ orderId: paymentOrderId, paymentId: paymentOrderId });
    }
    if (routePath === `/orders/${paymentOrderId}/simulate` && operationId === 'A10') {
      if (body.outcome !== 'PAID' || !String(body.selectedMethod).includes('Simulated')) return fail(422, 'INVALID_SIMULATION');
      bdRecord!.paidStatus = 'PAID'; bdRecord!.reviewStatus = 'READY_FOR_TRANSFER'; bdRecord!.revision += 1;
      bdRecord!.paymentHistory.push({ paymentOrderId, attemptId: 'attempt-synthetic-1', receiptReference: 'receipt-synthetic-1', amountBdt: 5500, status: 'PAID' });
      audit('Simulated payment PAID'); return env({ ...bdRecord! });
    }
    if (routePath === `/orders/${paymentOrderId}/status` && operationId === 'A12') return env({ orderId: paymentOrderId, status: 'PAID' });
    if (routePath === `/cases/${CASE_ID}/receipt` && operationId === 'A14') {
      receiptId = 'receipt-id-synthetic-1'; return env({ receiptId, receiptNumber: 'RCPT-SYNTHETIC-001', caseId: CASE_ID, amountBdt: 5500, issuedAt: new Date().toISOString() });
    }
    if (routePath === `/bd/cases/${CASE_ID}/payments` && operationId === 'A83') return env([...(bdRecord?.paymentHistory ?? [])]);

    if (routePath === `/handoff/${CASE_ID}` && operationId === 'A29') {
      if (Number(expectedRevision) !== bdRecord?.revision || bdRecord?.paidStatus !== 'PAID' || !bdRecord.locked) return fail(409, 'TRANSFER_BLOCKED');
      transferId = 'transfer-synthetic-001'; bdRecord!.transferId = transferId; bdRecord!.transferReference = 'TRF-SYNTHETIC-001';
      bdRecord!.reviewStatus = 'TRANSFERRED'; bdRecord!.revision += 1; audit('Committed case transfer to Serbia Office');
      return env({ ...bdRecord! });
    }
    if (routePath === `/handoff/${transferId}/receive` && operationId === 'A30') {
      if (!bdRecord || Number(expectedRevision) !== bdRecord.revision) return fail(409, 'STALE_REVISION');
      bdRecord.serbiaAcknowledged = true;
      rsRecord = { caseId: CASE_ID, transferId, transferReceived: true, clientReference: bdRecord.reference,
        applicantName: bdRecord.applicantName, source: 'BD_ASSISTED', submittingCompanyName: null,
        verifiedEmployerId: null, verifiedEmployerName: null, verifiedEmployerRegistryCode: null,
        verifiedEmployerRegistryAuthority: null, receivedAt: new Date().toISOString(), ageDays: 0, agingBand: 'NORMAL',
        calendarVersion: 'TEST-CALENDAR', status: 'UNLINKED_EMPLOYER', assigneeId: null, assigneeName: null,
        dutyAssignments: {}, applicationVersion: 1, revision: bdRecord.revision + 1, sites: [], evidenceRequests: [],
        inspectionAttemptId: '', inspectionAttempt: 0, inspectionLocked: false, inspectionHeader: {},
        inspectionAccessEvents: [], inspectionCriteria: [], inspectionEvidence: { workplacePhotos: [], accommodationPhotos: [], findingsSummary: '', reportFile: null, inspectionComments: '', attachment1: null, attachment2: null },
        inspectionHistory: [], autoApprovalEligible: false, autoApprovalRuleVersion: 'TEST', autoApprovalVetoed: false,
        decisionOutcome: null, decisionReason: '', decisionCommittedAt: null, reportVersion: 0, reportReference: null,
        reportRendered: false, reportReleased: false, reportWithdrawn: false, reportContentHash: null,
        reportPublishableExplanationEn: '', reportPublishableExplanationBn: '', distributions: [], allowedActions: [] };
      audit('Acknowledged transfer receipt in Serbia Office'); return env({ ...rsRecord });
    }

    const criteriaIds = [
      ...Array.from({ length: 10 }, (_, index) => [`EM${String(index + 1).padStart(2, '0')}`, 'EMPLOYER']),
      ...Array.from({ length: 10 }, (_, index) => [`WO${String(index + 1).padStart(2, '0')}`, 'WORKPLACE']),
      ...Array.from({ length: 10 }, (_, index) => [`AC${String(index + 1).padStart(2, '0')}`, 'ACCOMMODATION']),
    ];
    const initialCriteria = criteriaIds.slice(0, opts.omitCriterion ? 29 : 30).map(([criterionId, area], index) => ({
      criterionId, area, order: index % 10 + 1, labelEn: `Synthetic criterion ${criterionId}`, labelBn: `সিন্থেটিক মানদণ্ড ${criterionId}`,
      outcome: null, observation: '', reason: '', naTrigger: '', evidenceAttached: false,
    }));
    if (routePath.startsWith('/rs/cases/') && routePath.endsWith('/link-employer') && operationId === 'A32') {
      if (Number(expectedRevision) !== rsRecord?.revision || body.employerId !== TEST_EMPLOYER_ID) return fail(409, 'EMPLOYER_NOT_FOUND');
      rsRecord!.verifiedEmployerId = body.employerId; rsRecord!.verifiedEmployerName = 'Synthetic Registered Test Employer';
      rsRecord!.verifiedEmployerRegistryCode = body.registryCode; rsRecord!.verifiedEmployerRegistryAuthority = body.registryAuthority;
      rsRecord!.employerCheckId = body.employerCheckId; rsRecord!.revision += 1; audit('Linked verified Serbian employer identity'); return env({ ...rsRecord! });
    }
    if (routePath === `/rs/cases/${CASE_ID}/start` && operationId === 'A34') {
      rsRecord!.status = 'INSPECTION_IN_PROGRESS'; rsRecord!.inspectionAttempt = 1;
      rsRecord!.inspectionAttemptId = `att-${CASE_ID}-1`; rsRecord!.inspectionCriteria = initialCriteria;
      rsRecord!.revision += 1; audit('Started Serbia case processing'); return env({ ...rsRecord! });
    }
    if (routePath === `/rs/cases/${CASE_ID}/sites` && operationId === 'A35') {
      if (Number(expectedRevision) !== rsRecord?.revision) return fail(409, 'STALE_REVISION');
      const site = { siteId: `site-${rsRecord!.sites.length + 1}`, siteType: body.siteType, version: 1,
        lockedByInspection: false, address: body.address, municipality: body.municipality,
        capacityCount: body.capacityCount, provenance: body.provenance, accessStatus: body.accessStatus, updatedAt: new Date().toISOString() };
      rsRecord!.sites.push(site); rsRecord!.revision += 1; audit(`Added ${body.siteType} site version`); return env({ ...rsRecord!, sites: [...rsRecord!.sites] });
    }
    if (routePath === `/cases/${CASE_ID}/inspection` && operationId === 'A79') return env({ ...rsRecord! });
    if (routePath === `/inspections/${rsRecord?.inspectionAttemptId}/preview` && operationId === 'A39') return env({ attemptId: rsRecord!.inspectionAttemptId, canLock: true });
    if (routePath === `/inspections/${rsRecord?.inspectionAttemptId}` && operationId === 'A37') {
      if (Number(expectedRevision) !== rsRecord?.revision || body.criteria?.length !== 30) return fail(409, 'STALE_REVISION');
      rsRecord!.inspectionHeader = body.header; rsRecord!.inspectionCriteria = body.criteria; rsRecord!.inspectionEvidence = body.evidence;
      rsRecord!.revision += 1; audit('Saved inspection draft with 30 criteria and evidence'); return env({ ...rsRecord! });
    }
    if (routePath === `/inspections/${rsRecord?.inspectionAttemptId}/access` && operationId === 'A38') {
      if (Number(expectedRevision) !== rsRecord?.revision) return fail(409, 'STALE_REVISION');
      rsRecord!.inspectionAccessEvents.push({ ...body, recordedBy: 'Synthetic RS inspector', updatedAt: new Date().toISOString() });
      rsRecord!.revision += 1; audit(`Recorded ${body.area} synthetic access event`); return env({ ...rsRecord! });
    }
    if (routePath === `/inspections/${rsRecord?.inspectionAttemptId}/lock` && operationId === 'A40') {
      if (Number(expectedRevision) !== rsRecord?.revision || rsRecord!.inspectionCriteria.length !== 30 || rsRecord!.inspectionAccessEvents.length !== 3) return fail(409, 'INCOMPLETE_INSPECTION');
      rsRecord!.inspectionLocked = true; rsRecord!.revision += 1; audit('Locked validated inspection attempt'); return env({ ...rsRecord! });
    }
    if (routePath === '/decisions' && operationId === 'A42') {
      if (Number(expectedRevision) !== rsRecord?.revision || !rsRecord?.inspectionLocked) return fail(409, 'INSPECTION_NOT_LOCKED');
      rsRecord!.decisionOutcome = body.outcome; rsRecord!.decisionReason = body.reason;
      rsRecord!.decisionCommittedAt = new Date().toISOString(); rsRecord!.reportPublishableExplanationEn = body.explanationEn;
      rsRecord!.reportPublishableExplanationBn = body.explanationBn; rsRecord!.revision += 1;
      audit('Submitted individual case decision'); return env({ ...rsRecord! });
    }
    if (routePath === '/reports/render' && operationId === 'A45') {
      reportId = 'report-synthetic-001'; rsRecord!.reportId = reportId; rsRecord!.reportReference = 'RPT-SYNTHETIC-001';
      rsRecord!.reportVersion = 1; rsRecord!.reportRendered = true; rsRecord!.reportContentHash = `sha256:${'a'.repeat(64)}`;
      rsRecord!.revision += 1; audit('Rendered canonical EN/BN verification report'); return env({ ...rsRecord! });
    }
    if (routePath === `/reports/${reportId}/preview` && operationId === 'A46') return env({ reportId, reportReference: rsRecord?.reportReference ?? null });
    if (routePath === `/cases/${CASE_ID}/report-preview-context` && operationId === 'A86') return env({ explanationEn: rsRecord?.reportPublishableExplanationEn, explanationBn: rsRecord?.reportPublishableExplanationBn });
    if (routePath === `/reports/${reportId}/release` && operationId === 'A47') {
      if (Number(expectedRevision) !== rsRecord?.revision) return fail(409, 'STALE_REVISION');
      rsRecord!.reportReleased = true; rsRecord!.revision += 1;
      distributions.forEach((item) => { item.reportVersion = 1; item.status = 'DELIVERED_SIMULATED'; });
      rsRecord!.distributions = distributions; audit('Released canonical verification report'); return env({ ...rsRecord! });
    }
    if (routePath === `/cases/${CASE_ID}/distribution` && operationId === 'A51') return env(distributions.map((item) => ({ ...item })));
    if (routePath === `/cases/${CASE_ID}/released-report` && operationId === 'A80') {
      return env({ reportId, reportReference: rsRecord?.reportReference, version: 1,
        releasedAt: new Date().toISOString(), outcome: 'APPROVED', withdrawn,
        ...(withdrawn ? { withdrawalReason: rsRecord?.reportWithdrawalReason } : {}),
        contentHash: rsRecord?.reportContentHash, explanationEn: rsRecord?.reportPublishableExplanationEn,
        explanationBn: rsRecord?.reportPublishableExplanationBn });
    }
    if (routePath === `/reports/${reportId}/withdraw` && operationId === 'A48') {
      if (Number(expectedRevision) !== rsRecord?.revision) return fail(409, 'STALE_REVISION');
      withdrawn = true; rsRecord!.reportWithdrawn = true; rsRecord!.reportWithdrawalReason = body.reason;
      rsRecord!.reportReleased = false; rsRecord!.revision += 1; distributions.forEach((item) => { item.status = 'WITHDRAWN'; });
      audit('Withdrawn canonical verification report'); return env({ ...rsRecord! });
    }

    if (route.startsWith('/admin/activity?') && operationId === 'A60') {
      const q = parsed.searchParams.get('q') ?? '';
      return env({ items: events.filter((event) => q === bdRecord?.caseId || q === bdRecord?.reference), nextCursor: null });
    }
    if (route === '/session/revoke-file-grants' && operationId === 'A77') {
      assert.equal(actor, 'bd'); assert.deepEqual(body, {}); revoked = true; return env({ accepted: true });
    }
    if (opts.foreignGrant && route.includes('/files/grants/')) return fail(404, 'UNAVAILABLE');
    return fail(404, 'UNAVAILABLE');
  };

  return { fetchImpl, calls };
}

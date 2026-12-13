import { getAppEnvironment } from '../../app/configuration/env';
import {
  createFixtureEnvelope,
  executeConnectedRequest,
  OwbdApiError,
} from '../client/apiClient';
import {
  createInitialAuditActivities,
  createInitialBangladeshFixtures,
  createInitialCalendars,
  createInitialCompanyReps,
  createInitialContentArticles,
  createInitialPolicies,
  createInitialReferenceDatasets,
  createInitialSerbiaFixtures,
  createInitialStaffAccounts,
  createInitialVerifiedEmployers,
  DEV_STAFF_PROFILES,
} from '../client/fixtures';
import type {
  ApiEnvelope,
  AuditActivityRecord,
  BangladeshApplicationRecord,
  BangladeshDashboardMetrics,
  CompanyRepresentativeRecord,
  ContentArticleRecord,
  CorrectionPreviewResult,
  DecisionOutcome,
  InspectionCriterionRecord,
  PaginatedResult,
  PolicyLifecycleStatus,
  PolicyRecord,
  ReferenceDatasetRecord,
  SerbiaCaseRecord,
  SerbiaDashboardMetrics,
  SiteRecord,
  StaffAccountRecord,
  StaffRole,
  StaffSession,
  SuperAdminMetrics,
  VerifiedEmployerGroup,
  WorkingCalendarRecord,
} from '../contracts/types';
import {
  evaluateInspectionLockReadiness,
  validateAssistedIntake,
  validateMandatoryReason,
  validateTransferPrerequisites,
  type AssistedIntakeDraft,
} from '../../utilities/validation';
import { isSelfEscalationAttempt } from '../../features/authentication/permissions';

/**
 * In-memory synthetic fixture store used ONLY when VITE_OWBD_DATA_MODE !== 'connected' in dev mode.
 * No localStorage database substitute is created.
 */
interface DevFixtureStore {
  bangladeshApps: BangladeshApplicationRecord[];
  serbiaCases: SerbiaCaseRecord[];
  verifiedEmployers: VerifiedEmployerGroup[];
  staffAccounts: StaffAccountRecord[];
  companyReps: CompanyRepresentativeRecord[];
  policies: PolicyRecord[];
  calendars: WorkingCalendarRecord[];
  referenceDatasets: ReferenceDatasetRecord[];
  contentArticles: ContentArticleRecord[];
  auditActivities: AuditActivityRecord[];
}

const devStore: DevFixtureStore = {
  bangladeshApps: createInitialBangladeshFixtures(),
  serbiaCases: createInitialSerbiaFixtures(),
  verifiedEmployers: createInitialVerifiedEmployers(),
  staffAccounts: createInitialStaffAccounts(),
  companyReps: createInitialCompanyReps(),
  policies: createInitialPolicies(),
  calendars: createInitialCalendars(),
  referenceDatasets: createInitialReferenceDatasets(),
  contentArticles: createInitialContentArticles(),
  auditActivities: createInitialAuditActivities(),
};

function isFixtureMode(): boolean {
  const env = getAppEnvironment();
  return !env.isProductionBuild && env.dataMode === 'fixtures';
}

function appendAudit(entry: Omit<AuditActivityRecord, 'activityId' | 'timestamp'>): void {
  devStore.auditActivities.unshift({
    ...entry,
    activityId: `aud-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
  });
}

export interface BangladeshQueueQuery {
  search?: string;
  source?: string;
  reviewStatus?: string;
  submittingCompanyId?: string;
  metricFilter?: 'ALL' | 'DRAFT_UNPAID' | 'PAID_REVIEW' | 'READY_TRANSFERRED';
  page: number;
  pageSize: number;
}

export interface SerbiaQueueQuery {
  search?: string;
  status?: string;
  agingBand?: string;
  employerFilter?: 'ALL' | 'LINKED' | 'UNLINKED';
  page: number;
  pageSize: number;
}

export const adminApi = {
  /** A74 — Staff managed verified login */
  async loginStaff(email: string, password: string): Promise<ApiEnvelope<StaffSession>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest<StaffSession>({
        operationId: 'A74',
        method: 'POST',
        path: '/auth/staff/login',
        body: { email, password },
      });
    }

    if (!email.trim() || password.trim().length < 6) {
      throw new OwbdApiError({
        operationId: 'A74',
        code: 'INVALID_CREDENTIALS',
        message: 'Enter a valid staff email address and password (minimum 6 characters).',
      });
    }

    const matched =
      DEV_STAFF_PROFILES.find((p) => p.email.toLowerCase() === email.trim().toLowerCase()) ??
      DEV_STAFF_PROFILES[0];

    appendAudit({
      category: 'AUTH',
      actorName: matched.fullName,
      actorRole: matched.activeRole,
      action: 'Staff managed login verified (A74)',
      targetReference: matched.staffId,
      summary: `Authorized workspaces: ${matched.authorizedWorkspaces.join(', ')}.`,
    });

    return createFixtureEnvelope('A74', { ...matched });
  },

  /** A21 — Bangladesh Office queue & server-derived metrics */
  async getBangladeshQueue(
    query: BangladeshQueueQuery,
  ): Promise<
    ApiEnvelope<{
      metrics: BangladeshDashboardMetrics;
      queue: PaginatedResult<BangladeshApplicationRecord>;
      companies: Array<{ id: string; name: string }>;
    }>
  > {
    if (!isFixtureMode()) {
      const qs = new URLSearchParams({
        page: String(query.page),
        pageSize: String(query.pageSize),
        ...(query.search ? { search: query.search } : {}),
        ...(query.source ? { source: query.source } : {}),
        ...(query.reviewStatus ? { reviewStatus: query.reviewStatus } : {}),
        ...(query.submittingCompanyId ? { submittingCompanyId: query.submittingCompanyId } : {}),
      });
      return executeConnectedRequest({
        operationId: 'A21',
        method: 'GET',
        path: `/bangladesh/applications?${qs.toString()}`,
      });
    }

    const all = devStore.bangladeshApps;
    const metrics: BangladeshDashboardMetrics = {
      draftUnpaid: all.filter(
        (a) => a.paidStatus !== 'PAID' || a.reviewStatus === 'DRAFT' || a.reviewStatus === 'AWAITING_PAYMENT',
      ).length,
      paidReview: all.filter(
        (a) =>
          a.paidStatus === 'PAID' &&
          (a.reviewStatus === 'PENDING_REVIEW' ||
            a.reviewStatus === 'IN_REVIEW' ||
            a.reviewStatus === 'EVIDENCE_REQUESTED'),
      ).length,
      readyTransferred: all.filter(
        (a) => a.reviewStatus === 'READY_FOR_TRANSFER' || a.reviewStatus === 'TRANSFERRED',
      ).length,
    };

    const companyMap = new Map<string, string>();
    all.forEach((a) => {
      if (a.submittingCompanyId && a.submittingCompanyName) {
        companyMap.set(a.submittingCompanyId, a.submittingCompanyName);
      }
    });

    let filtered = [...all];
    if (query.metricFilter === 'DRAFT_UNPAID') {
      filtered = filtered.filter(
        (a) => a.paidStatus !== 'PAID' || a.reviewStatus === 'DRAFT' || a.reviewStatus === 'AWAITING_PAYMENT',
      );
    } else if (query.metricFilter === 'PAID_REVIEW') {
      filtered = filtered.filter(
        (a) =>
          a.paidStatus === 'PAID' &&
          (a.reviewStatus === 'PENDING_REVIEW' ||
            a.reviewStatus === 'IN_REVIEW' ||
            a.reviewStatus === 'EVIDENCE_REQUESTED'),
      );
    } else if (query.metricFilter === 'READY_TRANSFERRED') {
      filtered = filtered.filter(
        (a) => a.reviewStatus === 'READY_FOR_TRANSFER' || a.reviewStatus === 'TRANSFERRED',
      );
    }

    if (query.search?.trim()) {
      const needle = query.search.trim().toLowerCase();
      filtered = filtered.filter(
        (a) =>
          a.reference.toLowerCase().includes(needle) ||
          a.applicantName.toLowerCase().includes(needle) ||
          (a.submittingCompanyName ?? '').toLowerCase().includes(needle) ||
          a.employerDeclaredName.toLowerCase().includes(needle),
      );
    }
    if (query.source && query.source !== 'ALL') {
      filtered = filtered.filter((a) => a.source === query.source);
    }
    if (query.reviewStatus && query.reviewStatus !== 'ALL') {
      filtered = filtered.filter((a) => a.reviewStatus === query.reviewStatus);
    }
    if (query.submittingCompanyId && query.submittingCompanyId !== 'ALL') {
      filtered = filtered.filter((a) => a.submittingCompanyId === query.submittingCompanyId);
    }

    const start = query.page * query.pageSize;
    const items = filtered.slice(start, start + query.pageSize);

    return createFixtureEnvelope('A21', {
      metrics,
      queue: {
        items,
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      },
      companies: Array.from(companyMap.entries()).map(([id, name]) => ({ id, name })),
    });
  },

  /** SC22 — Fetch single Bangladesh case */
  async getBangladeshCase(caseId: string): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A68',
        method: 'GET',
        path: `/bangladesh/applications/${caseId}`,
      });
    }
    const found = devStore.bangladeshApps.find((item) => item.caseId === caseId);
    if (!found) {
      throw new OwbdApiError({
        operationId: 'A68',
        code: 'NOT_FOUND',
        message: 'Authorized Bangladesh application record was not found.',
      });
    }
    return createFixtureEnvelope('A68', { ...found });
  },

  /** A01-A12 — Create Bangladesh-assisted intake (identical Citizen schema FM02-FM06) */
  async createAssistedApplication(
    draft: AssistedIntakeDraft,
    actor: StaffSession,
  ): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A01',
        method: 'POST',
        path: '/bangladesh/assisted-applications',
        body: draft,
        idempotencyKey: `assisted-${Date.now()}`,
      });
    }

    const validation = validateAssistedIntake(draft);
    if (!validation.valid) {
      throw new OwbdApiError({
        operationId: 'A01',
        code: 'VALIDATION_ERROR',
        message: 'Please correct highlighted fields in the assisted intake form.',
      });
    }

    const nextSeq = 421 + devStore.bangladeshApps.length;
    const created: BangladeshApplicationRecord = {
      caseId: `case-bd-${nextSeq}`,
      reference: `OWBD-2026-00${nextSeq}`,
      applicantName: draft.applicantFullName.trim(),
      passportNumber: draft.passportNumber.trim().toUpperCase(),
      serviceType: draft.serviceType,
      accountType: 'INDIVIDUAL',
      source: 'BD_ASSISTED',
      submittingCompanyId: null,
      submittingCompanyName: null,
      employerDeclaredName: draft.employerName.trim(),
      submittedAt: new Date().toISOString(),
      paidStatus: 'UNPAID',
      amountBdt: 5500,
      routing: 'DIRECT_DEFAULT',
      reviewStatus: 'AWAITING_PAYMENT',
      assigneeId: actor.staffId,
      assigneeName: actor.fullName,
      applicationVersion: 1,
      revision: 1,
      locked: true,
      transferReference: null,
      transferCommittedAt: null,
      identityCheckPassed: false,
      employerDocCheckPassed: false,
      reviewSummaryNote: 'Created through Bangladesh-assisted intake desk (FM02-FM06).',
      paymentHistory: [
        {
          paymentOrderId: `PAY-2026-${nextSeq}`,
          receiptReference: null,
          amountBdt: 5500,
          status: 'UNPAID',
          recordedAt: new Date().toISOString(),
          channelLabel: 'Simulated payment gateway',
          feePolicyVersion: 'FEE-v2.1',
        },
      ],
      evidenceRequests: [],
      allowedActions: ['CASE_VIEW', 'BD_ASSIGN_REVIEWER'],
    };

    devStore.bangladeshApps.unshift(created);
    appendAudit({
      category: 'REVIEW',
      actorName: actor.fullName,
      actorRole: actor.activeRole,
      action: 'Created Bangladesh-assisted application (A01-A12)',
      targetReference: created.reference,
      summary: `Assisted intake submitted for ${created.applicantName} (${created.serviceType}).`,
      revisionLabel: 'Rev 1',
    });

    return createFixtureEnvelope('A01', { ...created });
  },

  /** A22 — Assign Bangladesh review officer (FM14) */
  async assignBangladeshReviewer(params: {
    caseId: string;
    assigneeId: string;
    assigneeName: string;
    expectedRevision: number;
    note?: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A22',
        method: 'POST',
        path: `/bangladesh/applications/${params.caseId}/assign`,
        expectedRevision: params.expectedRevision,
        body: {
          assigneeId: params.assigneeId,
          note: params.note,
        },
      });
    }

    const target = devStore.bangladeshApps.find((item) => item.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A22', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (target.revision !== params.expectedRevision) {
      throw new OwbdApiError({
        operationId: 'A22',
        code: 'STALE_REVISION',
        message: 'Case revision changed on the server. Reload before assigning.',
      });
    }

    target.assigneeId = params.assigneeId;
    target.assigneeName = params.assigneeName;
    if (target.reviewStatus === 'PENDING_REVIEW') {
      target.reviewStatus = 'IN_REVIEW';
    }
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Assigned Bangladesh review officer (A22 / FM14)',
      targetReference: target.reference,
      summary: `Assigned to ${params.assigneeName}.${params.note?.trim() ? ` Note: ${params.note.trim()}` : ''}`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A22', { ...target });
  },

  /** A24 — Save Bangladesh review checks (FM09-FM12) */
  async saveBangladeshReview(params: {
    caseId: string;
    expectedRevision: number;
    identityCheckPassed: boolean;
    employerDocCheckPassed: boolean;
    reviewSummaryNote: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A24',
        method: 'PATCH',
        path: `/bangladesh/applications/${params.caseId}/review`,
        expectedRevision: params.expectedRevision,
        body: params,
      });
    }

    const target = devStore.bangladeshApps.find((item) => item.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({
        operationId: 'A24',
        code: 'NOT_FOUND',
        message: 'Case not found.',
      });
    }
    if (target.revision !== params.expectedRevision) {
      throw new OwbdApiError({
        operationId: 'A24',
        code: 'STALE_REVISION',
        message: 'Case revision changed on the server. Refresh before saving.',
      });
    }

    target.identityCheckPassed = params.identityCheckPassed;
    target.employerDocCheckPassed = params.employerDocCheckPassed;
    target.reviewSummaryNote = params.reviewSummaryNote.trim();
    if (target.paidStatus === 'PAID' && target.identityCheckPassed && target.employerDocCheckPassed) {
      target.reviewStatus = 'READY_FOR_TRANSFER';
    }
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Saved Bangladesh evidence review checks (A24)',
      targetReference: target.reference,
      summary: target.reviewSummaryNote || 'Updated identity and employer document review flags.',
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A24', { ...target });
  },

  /** A26 — Issue Evidence Request (FM15) */
  async issueEvidenceRequest(params: {
    caseId: string;
    category: string;
    note: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A26',
        method: 'POST',
        path: `/cases/${params.caseId}/evidence-requests`,
        body: params,
      });
    }

    const reasonError = validateMandatoryReason(params.note, 10);
    if (reasonError) {
      throw new OwbdApiError({
        operationId: 'A26',
        code: 'VALIDATION_ERROR',
        message: reasonError,
      });
    }

    const target = devStore.bangladeshApps.find((item) => item.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({
        operationId: 'A26',
        code: 'NOT_FOUND',
        message: 'Case not found.',
      });
    }

    target.evidenceRequests.unshift({
      requestId: `EVR-${Date.now().toString(36).toUpperCase()}`,
      category: params.category,
      requestedBy: params.actor.fullName,
      requestedAt: new Date().toISOString(),
      note: params.note.trim(),
      status: 'OPEN',
    });
    target.reviewStatus = 'EVIDENCE_REQUESTED';
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Issued evidence request (A26 / FM15)',
      targetReference: target.reference,
      summary: `${params.category}: ${params.note.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A26', { ...target });
  },

  /** A29 — Transfer eligible paid locked case to Serbia Office (SC23 / FM13) */
  async transferBangladeshCase(params: {
    caseId: string;
    expectedRevision: number;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A29',
        method: 'POST',
        path: `/bangladesh/applications/${params.caseId}/transfer`,
        expectedRevision: params.expectedRevision,
        idempotencyKey: `transfer-${params.caseId}-rev-${params.expectedRevision}`,
        body: { reason: params.reason },
      });
    }

    const target = devStore.bangladeshApps.find((item) => item.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({
        operationId: 'A29',
        code: 'NOT_FOUND',
        message: 'Case not found.',
      });
    }
    if (target.revision !== params.expectedRevision) {
      throw new OwbdApiError({
        operationId: 'A29',
        code: 'STALE_REVISION',
        message: 'Revision mismatch detected. Reload the case before committing transfer.',
      });
    }

    const prereq = validateTransferPrerequisites(target, params.reason);
    if (!prereq.valid) {
      const firstError = Object.values(prereq.errors)[0] ?? 'Transfer prerequisites not satisfied.';
      throw new OwbdApiError({
        operationId: 'A29',
        code: 'TRANSFER_BLOCKED',
        message: firstError,
      });
    }

    target.transferReference = `TRF-BD-RS-2026-${Math.floor(200 + Math.random() * 700)}`;
    target.transferCommittedAt = new Date().toISOString();
    target.reviewStatus = 'TRANSFERRED';
    target.revision += 1;
    target.allowedActions = ['CASE_VIEW'];

    appendAudit({
      category: 'TRANSFER',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Committed case transfer to Serbia Office (A29)',
      targetReference: target.reference,
      summary: `Transfer ${target.transferReference} committed. ${params.reason ? `Reason: ${params.reason}` : 'Direct paid route.'}`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A29', { ...target });
  },

  /** A31 — Serbia Office queue & metrics */
  async getSerbiaQueue(
    query: SerbiaQueueQuery,
  ): Promise<
    ApiEnvelope<{
      metrics: SerbiaDashboardMetrics;
      queue: PaginatedResult<SerbiaCaseRecord>;
      employers: VerifiedEmployerGroup[];
    }>
  > {
    if (!isFixtureMode()) {
      const qs = new URLSearchParams({
        page: String(query.page),
        pageSize: String(query.pageSize),
        ...(query.search ? { search: query.search } : {}),
        ...(query.status ? { status: query.status } : {}),
      });
      return executeConnectedRequest({
        operationId: 'A31',
        method: 'GET',
        path: `/serbia/cases?${qs.toString()}`,
      });
    }

    const all = devStore.serbiaCases;
    const metrics: SerbiaDashboardMetrics = {
      pending: all.filter((c) => c.status === 'PENDING_RECEIPT' || c.status === 'UNLINKED_EMPLOYER')
        .length,
      processing: all.filter(
        (c) =>
          c.status === 'IN_PROCESSING' ||
          c.status === 'INSPECTION_IN_PROGRESS' ||
          c.status === 'INSPECTION_LOCKED' ||
          c.status === 'DECISION_PENDING',
      ).length,
      escalations: all.filter(
        (c) => c.agingBand === 'RED_15_30' || c.agingBand === 'ESCALATED_31_PLUS',
      ).length,
      unlinkedEmployers: all.filter((c) => !c.verifiedEmployerId).length,
    };

    let filtered = [...all];
    if (query.search?.trim()) {
      const needle = query.search.trim().toLowerCase();
      filtered = filtered.filter(
        (c) =>
          c.clientReference.toLowerCase().includes(needle) ||
          c.applicantName.toLowerCase().includes(needle) ||
          (c.verifiedEmployerName ?? '').toLowerCase().includes(needle) ||
          (c.submittingCompanyName ?? '').toLowerCase().includes(needle),
      );
    }
    if (query.status && query.status !== 'ALL') {
      filtered = filtered.filter((c) => c.status === query.status);
    }
    if (query.agingBand && query.agingBand !== 'ALL') {
      filtered = filtered.filter((c) => c.agingBand === query.agingBand);
    }
    if (query.employerFilter === 'UNLINKED') {
      filtered = filtered.filter((c) => !c.verifiedEmployerId);
    } else if (query.employerFilter === 'LINKED') {
      filtered = filtered.filter((c) => Boolean(c.verifiedEmployerId));
    }

    const start = query.page * query.pageSize;
    return createFixtureEnvelope('A31', {
      metrics,
      queue: {
        items: filtered.slice(start, start + query.pageSize),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      },
      employers: [...devStore.verifiedEmployers],
    });
  },

  /** SC27 — Get Serbia Case Detail */
  async getSerbiaCase(caseId: string): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A39',
        method: 'GET',
        path: `/serbia/cases/${caseId}`,
      });
    }
    const found = devStore.serbiaCases.find((c) => c.caseId === caseId);
    if (!found) {
      throw new OwbdApiError({
        operationId: 'A39',
        code: 'NOT_FOUND',
        message: 'Authorized Serbia case was not found.',
      });
    }
    return createFixtureEnvelope('A39', {
      ...found,
      inspectionCriteria: found.inspectionCriteria.map((item) => ({ ...item })),
      sites: found.sites.map((s) => ({ ...s })),
      distributions: found.distributions.map((d) => ({ ...d })),
    });
  },

  /** A32 — Link verified Serbian employer */
  async linkVerifiedEmployer(params: {
    caseId: string;
    employerId: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A32',
        method: 'POST',
        path: `/serbia/cases/${params.caseId}/link-employer`,
        body: { employerId: params.employerId },
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    const employer = devStore.verifiedEmployers.find((e) => e.employerId === params.employerId);
    if (!target || !employer) {
      throw new OwbdApiError({
        operationId: 'A32',
        code: 'NOT_FOUND',
        message: 'Case or verified employer group not found.',
      });
    }
    target.verifiedEmployerId = employer.employerId;
    target.verifiedEmployerName = employer.legalName;
    target.verifiedEmployerRegistryCode = employer.registryCode;
    target.verifiedEmployerRegistryAuthority = employer.registryAuthority;
    if (target.status === 'UNLINKED_EMPLOYER') {
      target.status = 'IN_PROCESSING';
    }
    target.revision += 1;
    employer.linkedCaseCount += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Linked verified Serbian employer identity (A32)',
      targetReference: target.clientReference,
      summary: `Linked to ${employer.legalName} (${employer.registryCode}).`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A32', { ...target });
  },

  /** A35 — Create separate versioned workplace or accommodation site record (SC28) */
  async addSerbiaSiteRecord(params: {
    caseId: string;
    expectedRevision: number;
    siteType: SiteRecord['siteType'];
    address: string;
    municipality: string;
    capacityCount: number;
    accessStatus: SiteRecord['accessStatus'];
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A35',
        method: 'POST',
        path: `/serbia/cases/${params.caseId}/sites`,
        expectedRevision: params.expectedRevision,
        body: params,
      });
    }

    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A35', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (target.inspectionLocked) {
      throw new OwbdApiError({
        operationId: 'A35',
        code: 'LOCKED_INSPECTION',
        message: 'Site records cannot be modified after inspection lock. Initiate reinspection (A41) first.',
      });
    }
    if (!params.address.trim() || !params.municipality.trim() || params.capacityCount <= 0) {
      throw new OwbdApiError({
        operationId: 'A35',
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid street address, municipality, and positive capacity.',
      });
    }

    const existingSameType = target.sites.filter((s) => s.siteType === params.siteType);
    const nextVersion = existingSameType.length + 1;
    const newSite: SiteRecord = {
      siteId: `site-${Date.now().toString(36)}`,
      siteType: params.siteType,
      version: nextVersion,
      lockedByInspection: false,
      address: params.address.trim(),
      municipality: params.municipality.trim(),
      capacityCount: params.capacityCount,
      accessStatus: params.accessStatus,
      updatedAt: new Date().toISOString(),
    };
    target.sites.push(newSite);
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Added separate ${params.siteType.toLowerCase()} site record (A35)`,
      targetReference: target.clientReference,
      summary: `${params.siteType} v${nextVersion} at ${newSite.address}, ${newSite.municipality}.`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A35', { ...target });
  },

  /** A38 — Save 30-criterion inspection draft */
  async saveInspectionCriteria(params: {
    caseId: string;
    expectedRevision: number;
    criteria: InspectionCriterionRecord[];
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A38',
        method: 'PATCH',
        path: `/serbia/cases/${params.caseId}/inspection`,
        expectedRevision: params.expectedRevision,
        body: { criteria: params.criteria },
      });
    }

    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A38', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (target.inspectionLocked) {
      throw new OwbdApiError({
        operationId: 'A38',
        code: 'LOCKED_INSPECTION',
        message: 'Locked inspections cannot be edited directly. Initiate an authorized reinspection (A41).',
      });
    }
    target.inspectionCriteria = params.criteria.map((c) => ({ ...c }));
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Saved inspection criteria draft (A38)',
      targetReference: target.clientReference,
      summary: `Updated inspection attempt #${target.inspectionAttempt}.`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A38', { ...target });
  },

  /** A40 — Lock validated inspection attempt */
  async lockInspection(params: {
    caseId: string;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A40',
        method: 'POST',
        path: `/serbia/cases/${params.caseId}/inspection/lock`,
        expectedRevision: params.expectedRevision,
      });
    }

    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A40', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    const readiness = evaluateInspectionLockReadiness(target.inspectionCriteria);
    if (!readiness.canLock) {
      throw new OwbdApiError({
        operationId: 'A40',
        code: 'INCOMPLETE_INSPECTION',
        message: `Cannot lock inspection: ${readiness.blockingCriteriaIds.length} criteria still require valid outcomes or supporting evidence.`,
      });
    }

    target.inspectionLocked = true;
    target.status = 'DECISION_PENDING';
    target.revision += 1;
    target.sites = target.sites.map((s) => ({ ...s, lockedByInspection: true }));

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Locked inspection attempt (A40)',
      targetReference: target.clientReference,
      summary: `Locked attempt #${target.inspectionAttempt} (30/30 criteria validated).`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A40', { ...target });
  },

  /** A41 — Initiate authorized reinspection attempt (SC34) */
  async initiateReinspection(params: {
    caseId: string;
    expectedRevision: number;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A41',
        method: 'POST',
        path: `/serbia/cases/${params.caseId}/inspection/reopen`,
        expectedRevision: params.expectedRevision,
        body: { reason: params.reason },
      });
    }

    const reasonErr = validateMandatoryReason(params.reason, 10);
    if (reasonErr) {
      throw new OwbdApiError({ operationId: 'A41', code: 'VALIDATION_ERROR', message: reasonErr });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A41', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (!target.inspectionLocked) {
      throw new OwbdApiError({
        operationId: 'A41',
        code: 'NOT_LOCKED',
        message: 'Reinspection can only be initiated after an attempt has been locked.',
      });
    }

    target.inspectionAttempt += 1;
    target.inspectionLocked = false;
    target.status = 'INSPECTION_IN_PROGRESS';
    target.sites = target.sites.map((s) => ({ ...s, lockedByInspection: false }));
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Initiated authorized reinspection (A41)',
      targetReference: target.clientReference,
      summary: `Opened inspection attempt #${target.inspectionAttempt}. Reason: ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A41', { ...target });
  },

  /** A42 — Submit individual case decision */
  async submitSerbiaDecision(params: {
    caseId: string;
    expectedRevision: number;
    outcome: DecisionOutcome;
    reason: string;
    explanationEn: string;
    explanationBn: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A42',
        method: 'POST',
        path: `/serbia/cases/${params.caseId}/decision`,
        expectedRevision: params.expectedRevision,
        body: params,
      });
    }

    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A42', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (!target.inspectionLocked) {
      throw new OwbdApiError({
        operationId: 'A42',
        code: 'INSPECTION_NOT_LOCKED',
        message: 'A locked inspection attempt is required before submitting a decision.',
      });
    }
    const reasonErr = validateMandatoryReason(params.reason, 10);
    if (reasonErr) {
      throw new OwbdApiError({ operationId: 'A42', code: 'VALIDATION_ERROR', message: reasonErr });
    }
    if (
      params.outcome === 'NOT_APPROVED' &&
      (params.explanationEn.trim().length < 10 || params.explanationBn.trim().length < 10)
    ) {
      throw new OwbdApiError({
        operationId: 'A42',
        code: 'BILINGUAL_EXPLANATION_REQUIRED',
        message: 'Negative outcomes require publishable explanations in both English and Bengali (FM21).',
      });
    }

    target.decisionOutcome = params.outcome;
    target.decisionReason = params.reason.trim();
    target.decisionCommittedAt = new Date().toISOString();
    target.reportPublishableExplanationEn = params.explanationEn.trim();
    target.reportPublishableExplanationBn = params.explanationBn.trim();
    target.reportReference = target.reportReference ?? `RPT-RS-${target.clientReference.slice(-4)}-V1`;
    target.reportContentHash = `sha256:${Math.random().toString(16).slice(2, 18)}`;
    target.status = 'DECIDED';
    target.revision += 1;

    appendAudit({
      category: 'DECISION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Submitted individual case decision (A42 / FM20)',
      targetReference: target.clientReference,
      summary: `Decision ${params.outcome} bound to locked inspection attempt #${target.inspectionAttempt}.`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A42', { ...target });
  },

  /** A44 — Veto automated positive-only evaluation (SC37) */
  async vetoAutoApproval(params: {
    caseId: string;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A44',
        method: 'POST',
        path: `/serbia/cases/${params.caseId}/evaluation/veto`,
        body: { reason: params.reason },
      });
    }

    const reasonErr = validateMandatoryReason(params.reason, 10);
    if (reasonErr) {
      throw new OwbdApiError({ operationId: 'A44', code: 'VALIDATION_ERROR', message: reasonErr });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A44', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    target.autoApprovalVetoed = true;
    target.autoApprovalVetoReason = params.reason.trim();
    target.revision += 1;

    appendAudit({
      category: 'DECISION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Vetoed automated approval evaluation (A44)',
      targetReference: target.clientReference,
      summary: params.reason.trim(),
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A44', { ...target });
  },

  /** A47 / A48 — Release or withdraw canonical verification report */
  async setReportReleaseState(params: {
    caseId: string;
    release: boolean;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    const operationId = params.release ? 'A47' : 'A48';
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId,
        method: 'POST',
        path: `/serbia/cases/${params.caseId}/report/${params.release ? 'release' : 'withdraw'}`,
        body: { reason: params.reason },
      });
    }

    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId, code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (!params.release) {
      const reasonErr = validateMandatoryReason(params.reason, 10);
      if (reasonErr) {
        throw new OwbdApiError({ operationId, code: 'VALIDATION_ERROR', message: reasonErr });
      }
    }

    target.reportReleased = params.release;
    target.status = params.release ? 'REPORT_RELEASED' : 'DECIDED';
    target.distributions = target.distributions.map((d) => ({
      ...d,
      status: params.release ? 'DELIVERED_SIMULATED' : 'WITHDRAWN',
      updatedAt: new Date().toISOString(),
    }));
    target.revision += 1;

    appendAudit({
      category: 'REPORT',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: params.release ? 'Released canonical report (A47)' : 'Withdrew released report (A48)',
      targetReference: target.clientReference,
      summary: params.release
        ? `Released ${target.reportReference} (${target.reportContentHash}) to six authorized recipient categories.`
        : `Report withdrawn. Reason: ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope(operationId, { ...target });
  },

  /** A52 — Retry eligible failed report delivery */
  async retryReportDistribution(params: {
    caseId: string;
    deliveryId: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A52',
        method: 'POST',
        path: `/serbia/cases/${params.caseId}/distribution/retry`,
        body: { deliveryId: params.deliveryId },
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A52', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    const delivery = target.distributions.find((d) => d.deliveryId === params.deliveryId);
    if (!delivery || delivery.status !== 'FAILED') {
      throw new OwbdApiError({
        operationId: 'A52',
        code: 'NOT_ELIGIBLE',
        message: 'Only failed deliveries are eligible for retry.',
      });
    }
    delivery.status = 'QUEUED';
    delivery.failureReason = undefined;
    delivery.updatedAt = new Date().toISOString();

    appendAudit({
      category: 'REPORT',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Queued eligible failed delivery retry (A52)',
      targetReference: target.clientReference,
      summary: `Re-queued simulated delivery for recipient ${delivery.recipientCategory}.`,
    });

    return createFixtureEnvelope('A52', { ...target });
  },

  /** SC44 — Super Admin Operations Overview */
  async getSuperAdminOverview(): Promise<
    ApiEnvelope<{
      metrics: SuperAdminMetrics;
      escalations: SerbiaCaseRecord[];
      recentAudit: AuditActivityRecord[];
    }>
  > {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A67',
        method: 'GET',
        path: '/admin/overview',
      });
    }

    const failedDeliveries = devStore.serbiaCases.reduce(
      (sum, c) => sum + c.distributions.filter((d) => d.status === 'FAILED').length,
      0,
    );
    const escalations = devStore.serbiaCases.filter(
      (c) => c.agingBand === 'ESCALATED_31_PLUS' || c.agingBand === 'RED_15_30',
    );
    const metrics: SuperAdminMetrics = {
      activeCases: devStore.bangladeshApps.length + devStore.serbiaCases.length,
      pendingTasks:
        devStore.bangladeshApps.filter((a) => a.reviewStatus !== 'TRANSFERRED').length +
        devStore.serbiaCases.filter((c) => c.status !== 'REPORT_RELEASED').length,
      escalations: devStore.serbiaCases.filter((c) => c.agingBand === 'ESCALATED_31_PLUS').length,
      failedDeliveries,
      activePolicyVersions: devStore.policies.filter((p) => p.status === 'ACTIVE').length,
    };

    return createFixtureEnvelope('A67', {
      metrics,
      escalations,
      recentAudit: devStore.auditActivities.slice(0, 5),
    });
  },

  /** SC42 — Staff and Company Representatives */
  async getStaffAndCompanyAccess(): Promise<
    ApiEnvelope<{
      staff: StaffAccountRecord[];
      companyReps: CompanyRepresentativeRecord[];
    }>
  > {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A67',
        method: 'GET',
        path: '/admin/staff',
      });
    }
    return createFixtureEnvelope('A67', {
      staff: [...devStore.staffAccounts],
      companyReps: [...devStore.companyReps],
    });
  },

  /** A58 — Update staff status or role with mandatory reason and no self-escalation */
  async updateStaffAccess(params: {
    staffId: string;
    nextStatus: StaffAccountRecord['status'];
    nextRole?: StaffRole;
    expectedRevision: number;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<StaffAccountRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A58',
        method: 'POST',
        path: '/admin/staff/access',
        expectedRevision: params.expectedRevision,
        body: params,
      });
    }

    if (isSelfEscalationAttempt(params.actor.staffId, params.staffId)) {
      throw new OwbdApiError({
        operationId: 'A58',
        code: 'SELF_ESCALATION_DENIED',
        message: 'Staff cannot modify or escalate their own authorization.',
      });
    }
    const reasonErr = validateMandatoryReason(params.reason, 10);
    if (reasonErr) {
      throw new OwbdApiError({ operationId: 'A58', code: 'VALIDATION_ERROR', message: reasonErr });
    }

    const target = devStore.staffAccounts.find((s) => s.staffId === params.staffId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A58', code: 'NOT_FOUND', message: 'Staff account not found.' });
    }
    target.status = params.nextStatus;
    if (params.nextRole) {
      target.role = params.nextRole;
    }
    target.lastActionReason = params.reason.trim();
    target.revision += 1;
    target.updatedAt = new Date().toISOString();

    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Updated staff access to ${params.nextStatus} (A58 / FM26)`,
      targetReference: target.staffId,
      summary: `${target.fullName} (${target.role}): ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('A58', { ...target });
  },

  /** OW13-A10 RECOVER — Authorized company representative recovery */
  async recoverCompanyRepresentative(params: {
    membershipId: string;
    newRepresentativeName: string;
    newRepresentativeEmail: string;
    authorityEvidenceRef: string;
    reason: string;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<CompanyRepresentativeRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'OW13-A10',
        method: 'POST',
        path: '/admin/companies/representative-recovery',
        expectedRevision: params.expectedRevision,
        body: params,
      });
    }

    const reasonErr = validateMandatoryReason(params.reason, 10);
    if (reasonErr || !params.authorityEvidenceRef.trim()) {
      throw new OwbdApiError({
        operationId: 'OW13-A10',
        code: 'VALIDATION_ERROR',
        message: 'Verified authority evidence reference and mandatory reason are required.',
      });
    }

    const target = devStore.companyReps.find((c) => c.membershipId === params.membershipId);
    if (!target) {
      throw new OwbdApiError({
        operationId: 'OW13-A10',
        code: 'NOT_FOUND',
        message: 'Company membership not found.',
      });
    }
    target.activeRepresentativeName = params.newRepresentativeName.trim();
    target.activeRepresentativeEmail = params.newRepresentativeEmail.trim();
    target.revision += 1;
    target.updatedAt = new Date().toISOString();

    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Recovered authorized company representative (OW13-A10)',
      targetReference: target.registrationCode,
      summary: `Authority evidence ${params.authorityEvidenceRef.trim()}: ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
    });

    return createFixtureEnvelope('OW13-A10', { ...target });
  },

  /** A56 — Preview allowlisted correction on locked record */
  async previewCorrection(params: {
    caseReference: string;
    fieldId: string;
    afterValue: string;
  }): Promise<ApiEnvelope<CorrectionPreviewResult>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A56',
        method: 'POST',
        path: '/admin/corrections/preview',
        body: params,
      });
    }

    const bdMatch = devStore.bangladeshApps.find((a) => a.reference === params.caseReference);
    if (!bdMatch) {
      throw new OwbdApiError({
        operationId: 'A56',
        code: 'NOT_FOUND',
        message: 'Locked case reference not found in authorized correction scope.',
      });
    }
    const beforeValue =
      params.fieldId === 'passportNumber'
        ? bdMatch.passportNumber
        : params.fieldId === 'employerDeclaredName'
          ? bdMatch.employerDeclaredName
          : bdMatch.applicantName;

    return createFixtureEnvelope('A56', {
      caseReference: bdMatch.reference,
      currentRevision: bdMatch.revision,
      previewDigest: `dig-${bdMatch.revision}-${Date.now().toString(36)}`,
      fieldId: params.fieldId,
      beforeValue,
      afterValue: params.afterValue.trim(),
      serverDerivedImpacts: [
        'Preserves immutable historical application version snapshot.',
        'Increments case revision and logs redacted correction activity.',
        'Flags downstream verification review if employer or identity field changed.',
      ],
    });
  },

  /** A57 — Commit authorized revision using preview digest */
  async commitCorrection(params: {
    preview: CorrectionPreviewResult;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<{ committedRevision: number }>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A57',
        method: 'POST',
        path: '/admin/corrections/commit',
        expectedRevision: params.preview.currentRevision,
        body: params,
      });
    }
    const reasonErr = validateMandatoryReason(params.reason, 10);
    if (reasonErr) {
      throw new OwbdApiError({ operationId: 'A57', code: 'VALIDATION_ERROR', message: reasonErr });
    }
    const bdMatch = devStore.bangladeshApps.find(
      (a) => a.reference === params.preview.caseReference,
    );
    if (!bdMatch) {
      throw new OwbdApiError({ operationId: 'A57', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (params.preview.fieldId === 'passportNumber') {
      bdMatch.passportNumber = params.preview.afterValue;
    } else if (params.preview.fieldId === 'employerDeclaredName') {
      bdMatch.employerDeclaredName = params.preview.afterValue;
    } else {
      bdMatch.applicantName = params.preview.afterValue;
    }
    bdMatch.revision += 1;

    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Committed allowlisted locked-record correction (A57 / FM22)',
      targetReference: bdMatch.reference,
      summary: `Digest ${params.preview.previewDigest}: ${params.preview.fieldId} changed from "${params.preview.beforeValue}" to "${params.preview.afterValue}". Reason: ${params.reason.trim()}`,
      revisionLabel: `Rev ${bdMatch.revision}`,
    });

    return createFixtureEnvelope('A57', { committedRevision: bdMatch.revision });
  },

  /** SC46-SC49 — Policies, Working Calendar, Reference Data, Content */
  async getGovernanceCatalogue(): Promise<
    ApiEnvelope<{
      policies: PolicyRecord[];
      calendars: WorkingCalendarRecord[];
      referenceDatasets: ReferenceDatasetRecord[];
      contentArticles: ContentArticleRecord[];
    }>
  > {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A67',
        method: 'GET',
        path: '/admin/governance',
      });
    }
    return createFixtureEnvelope('A67', {
      policies: [...devStore.policies],
      calendars: [...devStore.calendars],
      referenceDatasets: [...devStore.referenceDatasets],
      contentArticles: [...devStore.contentArticles],
    });
  },

  /** A59 — Advance policy lifecycle Stage -> Validate -> Activate -> Retire */
  async transitionPolicyStatus(params: {
    policyId: string;
    nextStatus: PolicyLifecycleStatus;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<PolicyRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A59',
        method: 'POST',
        path: `/admin/policies/${params.policyId}/transition`,
        body: params,
      });
    }
    const target = devStore.policies.find((p) => p.policyId === params.policyId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A59', code: 'NOT_FOUND', message: 'Policy not found.' });
    }
    target.status = params.nextStatus;
    target.revision += 1;
    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Policy transitioned to ${params.nextStatus} (A59 / ${target.formId})`,
      targetReference: target.version,
      summary: params.reason.trim(),
      revisionLabel: `Rev ${target.revision}`,
    });
    return createFixtureEnvelope('A59', { ...target });
  },

  /** A63 — Publish or archive Citizen wellbeing content */
  async transitionContentStatus(params: {
    contentId: string;
    nextStatus: ContentArticleRecord['status'];
    actor: StaffSession;
  }): Promise<ApiEnvelope<ContentArticleRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A63',
        method: 'POST',
        path: `/admin/content/${params.contentId}/status`,
        body: params,
      });
    }
    const target = devStore.contentArticles.find((c) => c.contentId === params.contentId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A63', code: 'NOT_FOUND', message: 'Article not found.' });
    }
    target.status = params.nextStatus;
    target.version += 1;
    target.updatedAt = new Date().toISOString();
    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Content set to ${params.nextStatus} (A63 / FM29)`,
      targetReference: target.slug,
      summary: `Bilingual article "${target.titleEn}" synchronized with Citizen read projection.`,
      revisionLabel: `v${target.version}`,
    });
    return createFixtureEnvelope('A63', { ...target });
  },

  /** A60 — Read-only redacted Audit & Activity register */
  async getAuditActivity(params: {
    search?: string;
    category?: string;
    page: number;
    pageSize: number;
  }): Promise<ApiEnvelope<PaginatedResult<AuditActivityRecord>>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A60',
        method: 'GET',
        path: `/admin/activity?page=${params.page}&pageSize=${params.pageSize}`,
      });
    }
    let items = [...devStore.auditActivities];
    if (params.category && params.category !== 'ALL') {
      items = items.filter((i) => i.category === params.category);
    }
    if (params.search?.trim()) {
      const needle = params.search.trim().toLowerCase();
      items = items.filter(
        (i) =>
          i.action.toLowerCase().includes(needle) ||
          i.targetReference.toLowerCase().includes(needle) ||
          i.actorName.toLowerCase().includes(needle) ||
          i.summary.toLowerCase().includes(needle),
      );
    }
    const start = params.page * params.pageSize;
    return createFixtureEnvelope('A60', {
      items: items.slice(start, start + params.pageSize),
      total: items.length,
      page: params.page,
      pageSize: params.pageSize,
    });
  },
};

import type { OfficeCommandResult, OfficeLocale, OfficeRole, OfficeView, OfficeQueueRole, OfficeQueueRow } from '../office/office-client.mjs';
import { readOfficeLegal, readOfficeTranslation, readOfficeReview, readOfficeQueue, saveOfficeLegal, saveOfficeTranslation, submitOfficeDraft, submitOfficeReview } from '../office/officeWorkflows';
import { officeEnvelope, runOffice } from '../office/officeWorkflow';
import { getAppEnvironment, isApprovedEndpointOrigin } from '../../app/configuration/env';
import { serializeAssistedIntakeSnapshot } from '../../features/bangladesh/assistedIntakeSerializer';
import {
  createFixtureEnvelope,
  executeConnectedBinaryFetch,
  executeConnectedRequest,
  generateRequestKey,
  OwbdApiError,
} from '../client/apiClient';
import {
  isValidQueueCaseItem,
  validateAdminConfigPagePayload,
  validateAuditActivityListPayload,
  validateCaseRecordPayload,
  validateCompanyRegistryListPayload,
  validateCompanyRepresentativePayload,
  validateContentArticlePayload,
  validateCorrectionCommitPayload,
  validateCorrectionPreviewPayload,
  validateDecisionContextPayload,
  validateDistributionLedgerPayload,
  validateDeliveryRetryPayload,
  validateDocumentRemovePayload,
  validateEscalationListPayload,
  validateEscalationTaskPayload,
  validateFileGrantPayload,
  validateGovernmentDecisionPayload,
  validateInspectionPreviewPayload,
  validateLegalAssessmentPayload,
  validateLogoutPayload,
  validatePaginatedPayload,
  validatePaymentInitiationPayload,
  validatePaymentReceiptPayload,
  validatePolicyRecordPayload,
  validateReferenceDatasetPayload,
  validateReferenceDatasetRecordPayload,
  validateReferralPayload,
  validateReleasedReportPayload,
  validateReportPreviewContextPayload,
  validateReportPreviewPayload,
  validateSerbiaCasePayload,
  validateSerbiaQueuePayload,
  validateSiteListPayload,
  validateStaffAccountPayload,
  validateStaffSessionPayload,
  validateTranslationPayload,
  validateUploadedFileSlotPayload,
  validateUploadStagePayload,
  validateWorkingCalendarPayload,
} from '../client/runtimeValidation';
import {
  computeCompleteSha256Hex,
  isValidSha256Hex,
  verifyDocumentBytesIntegrity,
} from '../../utilities/documentCrypto';
import {
  refreshSupabaseSession,
  readManagedProviderIdentity,
  type ManagedProviderTokenResult,
  revokeSupabaseProviderSession,
  signInWithSupabasePassword,
  verifyProviderIdentityBinding,
} from '../../features/authentication/managedAuthAdapter';
import {
  BD_DIVISIONS_DISTRICTS,
  createInitialAuditActivities,
  createInitialBangladeshFixtures,
  createInitialCalendars,
  createInitialCompanyRegistry,
  createInitialCompanyReps,
  createInitialContentArticles,
  createInitialCorrectionHistory,
  createInitialEscalations,
  createInitialPendingDurationOptions,
  createInitialPolicies,
  createInitialReferenceDatasets,
  createInitialSerbiaFixtures,
  createInitialStaffAccounts,
  createInitialVerifiedEmployers,
  DEV_STAFF_PROFILES,
  FM05_DOCUMENT_SLOTS,
  OW14_FIVE_DESTINATIONS,
} from '../client/fixtures';
import type {
  ApiEnvelope,
  AdminConfigKind,
  AdminConfigRecordView,
  ApplicationIntakeSnapshot,
  AuditActivityRecord,
  BangladeshApplicationRecord,
  BangladeshCompanyRosterItem,
  BangladeshDashboardMetrics,
  CalendarHolidayItem,
  CompanyRegistryRecord,
  CompanyRepresentativeRecord,
  ContentArticleRecord,
  CursorPage,
  ContentLifecycleStatus,
  CanonicalAuditActivityView,
  CanonicalEscalationTaskView,
  CorrectionHistoryRecord,
  CorrectionPreviewResult,
  DecisionOutcome,
  DocumentReviewItem,
  EmployerCheckRecord,
  EscalationTaskRecord,
  FinalCheckerAction,
  GovernmentDecisionOutcome,
  GovernmentDecisionRecord,
  IdentityCheckRecord,
  InspectionAccessEventRecord,
  InspectionAreaId,
  InspectionCriterionRecord,
  InspectionEvidenceBundle,
  InspectionHeaderRecord,
  LegalAssessmentRecord,
  OfficeCode,
  PaginatedResult,
  PendingDurationOption,
  PolicyLifecycleStatus,
  PolicyRecord,
  ReferenceDatasetRecord,
  ReferralRecord,
  ReleasedReportProjection,
  SerbiaCaseRecord,
  ReportDistributionRecord,
  SerbiaDashboardMetrics,
  SerbiaDutyCode,
  SiteAccessResult,
  SiteRecord,
  StaffAccountRecord,
  StaffRole,
  StaffSession,
  SuperAdminMetrics,
  TranslationRecord,
  UploadedFileSlotRecord,
  VerifiedEmployerGroup,
  WorkingCalendarRecord,
} from '../contracts/types';
import {
  evaluateInspectionLockReadiness,
  validateAssistedIntake,
  validateCompanyRegistryDraft,
  validateFinalCheckerDecision,
  validateFullApplicationIntake,
  validateGovernmentDecisionSubmission,
  validateLegalAssessmentSubmission,
  validateMandatoryReason,
  validateReferralSubmission,
  validateTransferPrerequisites,
  validateTranslationSubmission,
  type AssistedIntakeDraft,
} from '../../utilities/validation';
import { canPerformAction, getRoleOffice, getRoleWorkspace, isSelfEscalationAttempt } from '../../features/authentication/permissions';
import { validateAuthenticatedStaffSession } from '../../features/authentication/sessionSecurity';
import { isCanonicalStaffAccess, projectCanonicalStaffSession } from '../../features/authentication/canonicalStaffAccess';
import type { AdminWorkspaceId, SimulationCitizenAccessRecord, SubmissionMode } from '../contracts/types';
import {
  buildPerApplicantFeeBreakdown,
  buildSerbiaHandoffProjection,
  buildVersionHistoryEntry,
  deriveRosterNextAction,
  evaluatePaymentSettlementGuard,
  formatSyntheticDemoCode,
  getAuthorizedSimulationAccessForCase,
  issueSyntheticCitizenAccess,
  summarizeDocumentSlots,
} from '../../features/bangladesh/intakePaymentRules';

/**
 * In-memory synthetic fixture store used ONLY when VITE_OWBD_DATA_MODE !== 'connected' in dev mode.
 * Never used in production builds. No localStorage database substitute is created.
 */
interface DevFixtureStore {
  bangladeshApps: BangladeshApplicationRecord[];
  serbiaCases: SerbiaCaseRecord[];
  verifiedEmployers: VerifiedEmployerGroup[];
  escalations: EscalationTaskRecord[];
  staffAccounts: StaffAccountRecord[];
  companies: CompanyRegistryRecord[];
  companyReps: CompanyRepresentativeRecord[];
  pendingDurationOptions: PendingDurationOption[];
  policies: PolicyRecord[];
  calendars: WorkingCalendarRecord[];
  referenceDatasets: ReferenceDatasetRecord[];
  contentArticles: ContentArticleRecord[];
  correctionHistory: CorrectionHistoryRecord[];
  auditActivities: AuditActivityRecord[];
  syntheticSimulationCodeCounter: number;
  processedPaymentIdempotencyKeys: Set<string>;
}

const devStore: DevFixtureStore = {
  bangladeshApps: createInitialBangladeshFixtures(),
  serbiaCases: createInitialSerbiaFixtures(),
  verifiedEmployers: createInitialVerifiedEmployers(),
  escalations: createInitialEscalations(),
  staffAccounts: createInitialStaffAccounts(),
  companies: createInitialCompanyRegistry(),
  companyReps: createInitialCompanyReps(),
  pendingDurationOptions: createInitialPendingDurationOptions(),
  policies: createInitialPolicies(),
  calendars: createInitialCalendars(),
  referenceDatasets: createInitialReferenceDatasets(),
  contentArticles: createInitialContentArticles(),
  correctionHistory: createInitialCorrectionHistory(),
  auditActivities: createInitialAuditActivities(),
  syntheticSimulationCodeCounter: 0,
  processedPaymentIdempotencyKeys: new Set<string>(),
};

interface EphemeralDevDocumentEntry {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
  sha256: string;
  sizeBytes: number;
}

const devDocumentByteStore = new Map<string, EphemeralDevDocumentEntry>();
const devFileGrantStore = new Map<string, { fileId: string; expiresAt: string }>();

function buildMinimalDevPdfBytes(title: string, subtitle: string): Uint8Array {
  const safeTitle = title.replace(/[()\\]/g, '').slice(0, 80);
  const safeSubtitle = subtitle.replace(/[()\\]/g, '').slice(0, 80);
  const pdf = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${60 + safeTitle.length + safeSubtitle.length} >> stream`,
    `BT /F1 14 Tf 54 720 Td (${safeTitle}) Tj 0 -24 Td /F1 11 Tf (${safeSubtitle}) Tj ET`,
    'endstream endobj',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    'xref',
    '0 6',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    '0000000115 00000 n ',
    '0000000241 00000 n ',
    '0000000420 00000 n ',
    'trailer << /Size 6 /Root 1 0 R >>',
    'startxref',
    '490',
    '%%EOF',
  ].join('\n');
  return new TextEncoder().encode(pdf);
}

export interface BangladeshIntakeReferenceData {
  divisionsDistricts: Record<string, string[]>;
  documentSlots: Array<{
    fieldId: string;
    labelEn: string;
    labelBn: string;
    required: boolean;
    conditionalOnRepresentative?: boolean;
  }>;
  sourceVersion: string;
}

function isFixtureMode(): boolean {
  const env = getAppEnvironment();
  return env.dataMode === 'fixtures' && (!env.isProductionBuild || Boolean(env.enableStaffDirectory));
}

function stripActorPayload<T extends { actor?: unknown }>(params: T): Omit<T, 'actor'> {
  const { actor: _omittedActor, ...payload } = params;
  return payload;
}

function toApiLocale(locale: string | undefined): 'EN' | 'BN' {
  return locale?.toLowerCase().startsWith('bn') ? 'BN' : 'EN';
}

function requiredAdminField(record: AdminConfigRecordView, fieldId: string): string {
  const value = record.fields[fieldId];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new OwbdApiError({ operationId: 'A67', code: 'INVALID_RESPONSE_SCHEMA', message: `The service returned an invalid ${record.kind} field (${fieldId}).` });
  }
  return value;
}

async function collectCursorPages<T>(
  operationId: string,
  loadPage: (cursor?: string) => Promise<ApiEnvelope<CursorPage<T>>>,
): Promise<ApiEnvelope<CursorPage<T>>> {
  const items: T[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  let total: number | undefined;
  for (let pageNumber = 0; pageNumber < 100; pageNumber += 1) {
    const envelope = await loadPage(cursor);
    const page = envelope.data;
    if (!page) {
      throw new OwbdApiError({ operationId, code: 'INVALID_RESPONSE_SCHEMA', message: 'The service returned an empty page.' });
    }
    if (total !== undefined && page.total !== undefined && total !== page.total) {
      throw new OwbdApiError({ operationId, code: 'INCONSISTENT_PAGE_TOTAL', message: 'The register changed while it was being read. Refresh and try again.' });
    }
    total ??= page.total;
    items.push(...page.items);
    cursor = page.nextCursor;
    if (!cursor) {
      if (total !== undefined && total !== items.length) {
        throw new OwbdApiError({ operationId, code: 'INCOMPLETE_PAGE_SET', message: 'The register returned an incomplete page set. Refresh and try again.' });
      }
      return { ...envelope, data: { items, ...(total !== undefined ? { total } : {}) } };
    }
    if (seenCursors.has(cursor)) {
      throw new OwbdApiError({ operationId, code: 'INVALID_CURSOR_SEQUENCE', message: 'The register returned a repeated page cursor.' });
    }
    seenCursors.add(cursor);
  }
  throw new OwbdApiError({ operationId, code: 'PAGE_LIMIT_EXCEEDED', message: 'The register exceeded the safe page limit.' });
}

/** Fetches every authoritative page from the canonical A67 allowlisted register. */
async function getAdminConfigRecords(
  kind: AdminConfigKind,
  locale?: string,
): Promise<ApiEnvelope<CursorPage<AdminConfigRecordView>>> {
  return collectCursorPages('A67', async (cursor) => {
    const query = new URLSearchParams({
      locale: toApiLocale(locale),
      sort: 'REFERENCE',
      limit: '50',
    });
    if (cursor) query.set('cursor', cursor);
    return executeConnectedRequest<CursorPage<AdminConfigRecordView>>({
      operationId: 'A67',
      method: 'GET',
      path: `/admin/config/${kind}?${query.toString()}`,
      responseValidator: (raw) => validateAdminConfigPagePayload<CursorPage<AdminConfigRecordView>>(raw, kind),
    });
  });
}

function appendAudit(entry: Omit<AuditActivityRecord, 'activityId' | 'timestamp'>): void {
  devStore.auditActivities.unshift({
    ...entry,
    activityId: `aud-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
  });
}

function cloneBangladeshCase(item: BangladeshApplicationRecord, includeSimulationAccess = true): BangladeshApplicationRecord {
  return {
    ...item,
    intakeSnapshot: item.intakeSnapshot ? { ...item.intakeSnapshot } : undefined,
    feeBreakdown: item.feeBreakdown
      ? {
          ...item.feeBreakdown,
          lineItems: item.feeBreakdown.lineItems.map((li) => ({ ...li })),
        }
      : undefined,
    versionHistory: item.versionHistory
      ? item.versionHistory.map((v) => ({
          ...v,
          snapshotCopy: v.snapshotCopy ? { ...v.snapshotCopy } : undefined,
        }))
      : undefined,
    simulationCitizenAccess:
      includeSimulationAccess && item.simulationCitizenAccess
        ? {
            ...item.simulationCitizenAccess,
            notificationPreview: { ...item.simulationCitizenAccess.notificationPreview },
          }
        : null,
    documents: item.documents.map((d) => ({ ...d })),
    documentReviews: item.documentReviews.map((d) => ({ ...d })),
    identityCheck: { ...item.identityCheck },
    employerCheck: { ...item.employerCheck },
    paymentHistory: item.paymentHistory.map((p) => ({ ...p })),
    evidenceRequests: item.evidenceRequests.map((r) => ({ ...r })),
    releasedReport: item.releasedReport ? { ...item.releasedReport } : null,
    allowedActions: [...item.allowedActions],
  };
}

function cloneSerbiaCase(found: SerbiaCaseRecord): SerbiaCaseRecord {
  return {
    ...found,
    dutyAssignments: { ...found.dutyAssignments },
    sites: found.sites.map((s) => ({ ...s })),
    evidenceRequests: found.evidenceRequests.map((r) => ({ ...r })),
    inspectionHeader: { ...found.inspectionHeader },
    inspectionAccessEvents: found.inspectionAccessEvents.map((a) => ({ ...a })),
    inspectionCriteria: found.inspectionCriteria.map((item) => ({ ...item })),
    inspectionEvidence: {
      ...found.inspectionEvidence,
      workplacePhotos: found.inspectionEvidence.workplacePhotos.map((p) => ({ ...p })),
      accommodationPhotos: found.inspectionEvidence.accommodationPhotos.map((p) => ({ ...p })),
      reportFile: found.inspectionEvidence.reportFile ? { ...found.inspectionEvidence.reportFile } : null,
      attachment1: found.inspectionEvidence.attachment1 ? { ...found.inspectionEvidence.attachment1 } : null,
      attachment2: found.inspectionEvidence.attachment2 ? { ...found.inspectionEvidence.attachment2 } : null,
    },
    inspectionHistory: found.inspectionHistory.map((h) => ({ ...h })),
    legalAssessment: found.legalAssessment
      ? {
          ...found.legalAssessment,
          enFile: found.legalAssessment.enFile ? { ...found.legalAssessment.enFile } : null,
          srFile: found.legalAssessment.srFile ? { ...found.legalAssessment.srFile } : null,
          enHistory: found.legalAssessment.enHistory.map((v) => ({ ...v })),
          srHistory: found.legalAssessment.srHistory.map((v) => ({ ...v })),
        }
      : undefined,
    referralRecord: found.referralRecord ? { ...found.referralRecord } : null,
    translationRecord: found.translationRecord
      ? {
          ...found.translationRecord,
          banglaFile: found.translationRecord.banglaFile ? { ...found.translationRecord.banglaFile } : null,
          history: found.translationRecord.history.map((v) => ({ ...v })),
        }
      : undefined,
    governmentDecision: found.governmentDecision ? { ...found.governmentDecision } : null,
    distributions: found.distributions.map((d) => ({ ...d })),
    allowedActions: [...found.allowedActions],
  };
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
  verifiedEmployerId?: string;
  submittingCompanyId?: string;
  page: number;
  pageSize: number;
}

function buildLogoutDetails(
  grantsRevoked: boolean,
  providerLogoutConfirmed: boolean,
  providerConfigMissing = false,
) {
  const details = [
    {
      code: grantsRevoked ? 'GRANTS_REVOKED' : 'GRANTS_REVOCATION_UNCONFIRMED',
      message: grantsRevoked
        ? 'Server-side session file grants revoked (A77).'
        : 'Server-side session file-grant revocation was not confirmed (A77).',
    },
    {
      code: providerLogoutConfirmed ? 'PROVIDER_LOGOUT_CONFIRMED' : 'PROVIDER_LOGOUT_UNCONFIRMED',
      message: providerLogoutConfirmed
        ? 'Managed authentication provider logout confirmed.'
        : 'Managed authentication provider logout was not confirmed.',
    },
  ];
  if (providerConfigMissing) {
    details.push({
      code: 'PROVIDER_CONFIG_MISSING',
      message: 'Managed authentication provider URL or anon key is not configured; remote provider logout cannot be confirmed.',
    });
  }
  return details;
}

/** Adapt the actual A78 AccessView only after the authenticated server response. */
async function resolveStaffAccessPayload(
  raw: unknown, token: string, signal?: AbortSignal,
  provider?: ManagedProviderTokenResult, requestedRole?: StaffRole,
): Promise<StaffSession> {
  if (isCanonicalStaffAccess(raw)) {
    const env = getAppEnvironment();
    if (!env.supabaseUrl || !env.supabaseAnonKey) throw new OwbdApiError({ operationId: 'A78', status: 401, code: 'UNAUTHENTICATED', message: 'Managed identity provider is not configured.' });
    const identity = provider ?? await readManagedProviderIdentity({ supabaseUrl: env.supabaseUrl, supabaseAnonKey: env.supabaseAnonKey, accessToken: token, signal });
    return projectCanonicalStaffSession(raw, token, identity, requestedRole);
  }
  // Keep compatibility with previously approved richer staff DTOs, with their
  // original strict validation; never treat a malformed canonical view as legacy.
  const validated = validateStaffSessionPayload(raw, { allowFallbackToken: true });
  if (!validated.valid || !validated.data) throw new OwbdApiError({ operationId: 'A78', status: 401, code: 'INVALID_RESPONSE_SCHEMA', message: 'Invalid authoritative staff access projection.' });
  return validated.data;
}

export const adminApi = {
  isOfficeConnected: () => !isFixtureMode(),
  async getOfficeQueue(role: OfficeQueueRole): Promise<ApiEnvelope<OfficeQueueRow[]>> {
    if (!isFixtureMode()) return readOfficeQueue(role);
    const response = role === 'RS_LEGAL' ? await this.getLegalQueue() :
      role === 'BD_TRANSLATOR' ? await this.getTranslationQueue() : role === 'RS_DECIDER' || role === 'RS_FINAL' ?
        createFixtureEnvelope('A42', devStore.serbiaCases.filter(row => row.status === 'DECISION_PENDING' || row.status === 'PENDING_HOLD').map(cloneSerbiaCase)) :
        await this.getGovernmentReferralQueue();
    return { ...response, data: (response.data ?? []).map(row => ({
      caseId: row.caseId, clientReference: row.clientReference, applicantName: row.applicantName,
      submittingCompanyName: row.submittingCompanyName, verifiedEmployerName: row.verifiedEmployerName,
      employerDeclaredName: row.employerDeclaredName, receivedAt: row.receivedAt, stage: row.status,
      revision: row.revision, physicalReportFileName: row.inspectionEvidence.reportFile?.fileName ?? null,
      legalEnFileName: row.translationRecord?.sourceLegalEnFileName ?? null,
      legalSrFileName: row.translationRecord?.sourceLegalSrFileName ?? null,
      referralReason: row.referralRecord?.reason ?? null, legalStatus: row.legalAssessment?.status,
      translationStatus: row.translationRecord?.status, decisionOutcome: row.governmentDecision?.outcome,
    })) };
  },
  getOfficeReviewView: (caseId: string, role: OfficeRole) => readOfficeReview(caseId, role),
  // =========================================================================
  // B01 — Authentication & Managed Session (A74, A76, A77, A78)
  // =========================================================================

  /** A74 — Staff managed verified sign-in (with Supabase managed auth adapter + strict token & status validation) */
  async loginStaff(
    email: string,
    password: string,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<StaffSession>> {
    if (!isFixtureMode()) {
      const env = getAppEnvironment();
      let response: ApiEnvelope<StaffSession>;
      let providerRefreshToken: string | undefined;
      let providerAccessToken: string | undefined;

      if (env.supabaseUrl && env.supabaseAnonKey) {
        const providerAuth = await signInWithSupabasePassword({
          supabaseUrl: env.supabaseUrl,
          supabaseAnonKey: env.supabaseAnonKey,
          email,
          password,
          signal,
        });
        providerAccessToken = providerAuth.accessToken;
        providerRefreshToken = providerAuth.refreshToken;
        try {
          const rawProjection = await executeConnectedRequest<unknown>({
            operationId: 'A78',
            method: 'GET',
            path: '/session/access',
            accessToken: providerAuth.accessToken,
            signal,
            skipAuthFailureHandler: true,
          });
          const projection = { ...rawProjection, data: await resolveStaffAccessPayload(rawProjection.data, providerAuth.accessToken, signal, providerAuth) };
          if (!projection.data) {
            throw new OwbdApiError({
              operationId: 'A74',
              status: 403,
              code: 'UNAUTHORIZED_STAFF',
              message: 'No authoritative staff access projection was returned for this identity.',
            });
          }
          const binding = verifyProviderIdentityBinding(providerAuth, projection.data);
          if (!binding.valid) {
            throw new OwbdApiError({
              operationId: 'A74',
              status: 401,
              code: 'IDENTITY_MISMATCH',
              message: 'Provider identity did not match the authoritative staff session.',
            });
          }
          const earlierExpiry =
            Date.parse(providerAuth.expiresAt) < Date.parse(projection.data.expiresAt)
              ? providerAuth.expiresAt
              : projection.data.expiresAt;
          response = {
            ...projection,
            operationId: 'A74',
            data: {
              ...projection.data,
              authSubjectId: projection.data.authSubjectId ?? providerAuth.providerUserId,
              accessToken: projection.data.accessToken ?? providerAuth.accessToken,
              refreshToken: providerAuth.refreshToken,
              expiresAt: earlierExpiry,
            },
          };
        } catch (err) {
          // Ensure unauthorized/citizen/mismatched provider sessions are revoked immediately
          await revokeSupabaseProviderSession({
            supabaseUrl: env.supabaseUrl,
            supabaseAnonKey: env.supabaseAnonKey,
            accessToken: providerAuth.accessToken,
          });
          throw err;
        }
      } else {
        response = await executeConnectedRequest<StaffSession>({
          operationId: 'A74',
          method: 'POST',
          path: '/auth/staff/sign-in',
          body: { email: email.trim(), password },
          signal,
          requiresAuth: false,
          skipAuthFailureHandler: true,
          responseValidator: validateStaffSessionPayload,
        });
      }

      const validated = validateAuthenticatedStaffSession(response.data);
      if (!validated.valid || !validated.session) {
        if (providerAccessToken && env.supabaseUrl && env.supabaseAnonKey) {
          await revokeSupabaseProviderSession({
            supabaseUrl: env.supabaseUrl,
            supabaseAnonKey: env.supabaseAnonKey,
            accessToken: providerAccessToken,
          });
        }
        const status = response.data?.status;
        const code =
          validated.failureCode === 'CITIZEN_IDENTITY_FORBIDDEN'
            ? 'CITIZEN_IDENTITY_FORBIDDEN'
            : validated.failureCode === 'MISSING_TOKEN' ||
                validated.failureCode === 'TOKEN_IS_SESSION_ID'
              ? 'INVALID_TOKEN_RESPONSE'
              : validated.failureCode === 'SESSION_EXPIRED' ||
                  validated.failureCode === 'MISSING_EXPIRES_AT'
                ? 'SESSION_EXPIRED'
                : validated.failureCode === 'MISSING_SESSION_ID' ||
                    validated.failureCode === 'INVALID_ROLE' ||
                    validated.failureCode === 'INCONSISTENT_OFFICE_SCOPE' ||
                    validated.failureCode === 'WORKSPACE_NOT_AUTHORIZED'
                  ? 'SESSION_MALFORMED'
                  : status === 'SUSPENDED'
                    ? 'ACCOUNT_SUSPENDED'
                    : status === 'INACTIVE' || status === 'PENDING'
                      ? 'ACCOUNT_INACTIVE'
                      : validated.failureCode === 'NO_AUTHORIZED_ROLES' ||
                          validated.failureCode === 'NO_AUTHORIZED_WORKSPACES' ||
                          validated.failureCode === 'ROLE_NOT_AUTHORIZED'
                        ? 'UNAUTHORIZED_STAFF'
                        : 'SESSION_REVOKED';
        throw new OwbdApiError({
          operationId: 'A74',
          status:
            code === 'CITIZEN_IDENTITY_FORBIDDEN' ||
            code === 'ACCOUNT_SUSPENDED' ||
            code === 'ACCOUNT_INACTIVE' ||
            code === 'UNAUTHORIZED_STAFF'
              ? 403
              : 401,
          code,
          message:
            code === 'CITIZEN_IDENTITY_FORBIDDEN'
              ? 'Citizen accounts are not permitted to access Admin staff workspaces.'
              : code === 'INVALID_TOKEN_RESPONSE'
                ? 'Authentication response did not include a valid managed access token.'
                : code === 'SESSION_MALFORMED'
                  ? 'Session authorization data was missing or inconsistent.'
                  : code === 'ACCOUNT_SUSPENDED'
                    ? 'Staff account is suspended. Contact your Super Admin or Office Lead.'
                    : code === 'ACCOUNT_INACTIVE'
                      ? 'Staff account is inactive or pending activation.'
                      : code === 'UNAUTHORIZED_STAFF'
                        ? 'Staff account has no active authorized workspace or role.'
                        : 'Staff session is inactive, expired, or has been revoked.',
        });
      }
      return {
        ...response,
        data: {
          ...validated.session,
          refreshToken: validated.session.refreshToken ?? providerRefreshToken,
        },
      };
    }

    if (!email.trim() || password.trim().length < 6) {
      throw new OwbdApiError({
        operationId: 'A74',
        status: 400,
        code: 'INVALID_CREDENTIALS',
        message: 'Enter a valid staff email address and password (minimum 6 characters).',
      });
    }

    const matched = DEV_STAFF_PROFILES.find(
      (p) => p.email.toLowerCase() === email.trim().toLowerCase(),
    );
    let passwordMatches = Boolean(matched);
    if (
      matched &&
      (typeof import.meta.env !== 'object' ||
        !import.meta.env.PROD ||
        Boolean(getAppEnvironment().enableStaffDirectory))
    ) {
      const { DEV_STAFF_SYNTHETIC_PASSWORDS } = await import(
        '../../features/authentication/devLoginProfiles'
      );
      const expectedDevPassword = DEV_STAFF_SYNTHETIC_PASSWORDS[matched.staffId];
      if (expectedDevPassword && password !== expectedDevPassword) {
        passwordMatches = false;
      }
    }
    if (!matched || !passwordMatches) {
      throw new OwbdApiError({
        operationId: 'A74',
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid staff email address or password.',
      });
    }

    const accountState = devStore.staffAccounts.find(
      (acc) => acc.email.toLowerCase() === matched.email.toLowerCase(),
    );
    if (accountState && accountState.status !== 'ACTIVE') {
      const code =
        accountState.status === 'SUSPENDED'
          ? 'ACCOUNT_SUSPENDED'
          : accountState.status === 'INACTIVE' || accountState.status === 'PENDING'
            ? 'ACCOUNT_INACTIVE'
            : 'SESSION_REVOKED';
      throw new OwbdApiError({
        operationId: 'A74',
        status: 403,
        code,
        message:
          code === 'ACCOUNT_SUSPENDED'
            ? 'Staff account is suspended. Contact your Super Admin or Office Lead.'
            : 'Staff account is pending activation, inactive, or has been revoked.',
      });
    }

    const validated = validateAuthenticatedStaffSession({ ...matched });
    if (!validated.valid || !validated.session) {
      throw new OwbdApiError({
        operationId: 'A74',
        status: 401,
        code: 'INVALID_TOKEN_RESPONSE',
        message: 'Authentication did not produce an active authorized staff session.',
      });
    }

    appendAudit({
      category: 'AUTH',
      actorName: validated.session.fullName,
      actorRole: validated.session.activeRole,
      action: 'Staff managed sign-in verified',
      targetReference: validated.session.staffId,
      summary: `Authorized workspaces: ${validated.session.authorizedWorkspaces.join(', ')}.`,
      purposeScope: 'SESSION_ACCESS',
    });

    return createFixtureEnvelope('A74', validated.session);
  },

  /** A76 — Validate and reconcile active staff role, office, and workspace session scope */
  async validateStaffSessionScope(params: {
    accessToken: string;
    workspace: AdminWorkspaceId;
    role: StaffRole;
    actor?: StaffSession | null;
    signal?: AbortSignal;
  }): Promise<ApiEnvelope<StaffSession>> {
    if (!params.accessToken.trim()) {
      throw new OwbdApiError({
        operationId: 'A76',
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Managed bearer token is required.',
      });
    }

    if (!isFixtureMode()) {
      // F01: Resolve A76 strictly via authoritative GET /session/access projection;
      // do not assume or invent an unconfirmed POST /auth/staff/session gateway route.
      const rawResponse = await executeConnectedRequest<unknown>({
        operationId: 'A76',
        method: 'GET',
        path: '/session/access',
        accessToken: params.accessToken,
        signal: params.signal,
      });
      const response = { ...rawResponse, data: await resolveStaffAccessPayload(rawResponse.data, params.accessToken, params.signal, undefined, params.role) };
      const merged: StaffSession | undefined = response.data
        ? {
            ...response.data,
            accessToken: response.data.accessToken ?? params.accessToken,
          }
        : undefined;
      const validated = validateAuthenticatedStaffSession(merged, params.workspace);
      if (!validated.valid || !validated.session) {
        throw new OwbdApiError({
          operationId: 'A76',
          status: 403,
          code: 'FORBIDDEN',
          message: 'Workspace or role scope rejected by authoritative session projection.',
        });
      }
      if (
        getRoleWorkspace(validated.session.activeRole) !== params.workspace ||
        !validated.session.authorizedRoles.includes(params.role) ||
        validated.session.activeRole !== params.role ||
        validated.session.office !== getRoleOffice(params.role)
      ) {
        throw new OwbdApiError({
          operationId: 'A76',
          status: 403,
          code: 'FORBIDDEN',
          message: 'Authoritative session projection does not permit the requested role or workspace.',
        });
      }
      return { ...response, operationId: 'A76', data: validated.session };
    }

    const profile =
      DEV_STAFF_PROFILES.find((p) => p.accessToken === params.accessToken) ??
      (params.actor && params.actor.accessToken === params.accessToken ? params.actor : undefined);
    if (!profile) {
      throw new OwbdApiError({
        operationId: 'A76',
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Session token is no longer valid.',
      });
    }

    const accountState = devStore.staffAccounts.find(
      (acc) => acc.email.toLowerCase() === profile.email.toLowerCase(),
    );
    if (accountState && accountState.status !== 'ACTIVE') {
      throw new OwbdApiError({
        operationId: 'A76',
        status: 401,
        code: 'SESSION_REVOKED',
        message: 'Staff session was revoked.',
      });
    }

    if (
      !profile.authorizedWorkspaces.includes(params.workspace) ||
      !profile.authorizedRoles.includes(params.role) ||
      getRoleWorkspace(params.role) !== params.workspace
    ) {
      throw new OwbdApiError({
        operationId: 'A76',
        status: 403,
        code: 'FORBIDDEN',
        message: 'Requested workspace or role is outside staff authorization scope.',
      });
    }

    const nextSession: StaffSession = {
      ...profile,
      activeRole: params.role,
      office: getRoleOffice(params.role),
    };
    const validated = validateAuthenticatedStaffSession(nextSession, params.workspace);
    if (!validated.valid || !validated.session) {
      throw new OwbdApiError({
        operationId: 'A76',
        status: 403,
        code: 'FORBIDDEN',
        message: 'Session scope validation failed.',
      });
    }

    return createFixtureEnvelope('A76', validated.session);
  },

  /** A78 — Restore and verify active staff session on app boot / reload */
  async restoreStaffSession(
    accessToken: string,
    signal?: AbortSignal,
    provider?: ManagedProviderTokenResult,
  ): Promise<ApiEnvelope<StaffSession>> {
    if (!isFixtureMode()) {
      const rawResponse = await executeConnectedRequest<unknown>({
        operationId: 'A78',
        method: 'GET',
        path: '/session/access',
        accessToken,
        signal,
        skipAuthFailureHandler: true,
      });
      const response = { ...rawResponse, data: await resolveStaffAccessPayload(rawResponse.data, accessToken, signal, provider) };
      const merged: StaffSession | undefined = response.data
        ? {
            ...response.data,
            accessToken: response.data.accessToken ?? accessToken,
          }
        : undefined;
      const validated = validateAuthenticatedStaffSession(merged);
      if (!validated.valid || !validated.session) {
        throw new OwbdApiError({
          operationId: 'A78',
          status: 401,
          code: validated.failureCode === 'INACTIVE_STATUS' ? 'SESSION_REVOKED' : 'UNAUTHENTICATED',
          message: 'Session expired or invalid. Sign in again.',
        });
      }
      return { ...response, data: validated.session };
    }

    const matched = DEV_STAFF_PROFILES.find((p) => p.accessToken === accessToken);
    if (!matched) {
      throw new OwbdApiError({
        operationId: 'A78',
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Session expired or invalid. Sign in again.',
      });
    }
    const accountState = devStore.staffAccounts.find(
      (acc) => acc.email.toLowerCase() === matched.email.toLowerCase(),
    );
    if (accountState && accountState.status !== 'ACTIVE') {
      throw new OwbdApiError({
        operationId: 'A78',
        status: 401,
        code: 'SESSION_REVOKED',
        message: 'Your staff session or role authorization was revoked.',
      });
    }
    const validated = validateAuthenticatedStaffSession({ ...matched });
    if (!validated.valid || !validated.session) {
      throw new OwbdApiError({
        operationId: 'A78',
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Session expired or invalid. Sign in again.',
      });
    }
    return createFixtureEnvelope('A78', validated.session);
  },

  /** A78 + Provider Refresh — Refresh managed token and re-verify authoritative staff access projection */
  async refreshStaffSession(params: {
    accessToken?: string;
    refreshToken?: string;
    signal?: AbortSignal;
  }): Promise<ApiEnvelope<StaffSession>> {
    if (!isFixtureMode()) {
      const env = getAppEnvironment();
      if (params.refreshToken?.trim() && env.supabaseUrl && env.supabaseAnonKey) {
        const refreshed = await refreshSupabaseSession({
          supabaseUrl: env.supabaseUrl,
          supabaseAnonKey: env.supabaseAnonKey,
          refreshToken: params.refreshToken.trim(),
          signal: params.signal,
        });
        const projection = await this.restoreStaffSession(refreshed.accessToken, params.signal, refreshed);
        if (!projection.data) {
          throw new OwbdApiError({
            operationId: 'A78',
            status: 401,
            code: 'SESSION_REVOKED',
            message: 'Refreshed session no longer holds an authorized staff projection.',
          });
        }
        const binding = verifyProviderIdentityBinding(refreshed, projection.data);
        if (!binding.valid) {
          await revokeSupabaseProviderSession({
            supabaseUrl: env.supabaseUrl,
            supabaseAnonKey: env.supabaseAnonKey,
            accessToken: refreshed.accessToken,
          });
          throw new OwbdApiError({
            operationId: 'A78',
            status: 401,
            code: 'IDENTITY_MISMATCH',
            message: 'Refreshed provider identity did not match authoritative staff record.',
          });
        }
        const earlierExpiry =
          Date.parse(refreshed.expiresAt) < Date.parse(projection.data.expiresAt)
            ? refreshed.expiresAt
            : projection.data.expiresAt;
        return {
          ...projection,
          data: {
            ...projection.data,
            authSubjectId: projection.data.authSubjectId ?? refreshed.providerUserId,
            accessToken: refreshed.accessToken,
            refreshToken: refreshed.refreshToken ?? params.refreshToken.trim(),
            expiresAt: earlierExpiry,
          },
        };
      }
      if (!params.accessToken?.trim()) {
        throw new OwbdApiError({
          operationId: 'A78',
          status: 401,
          code: 'UNAUTHENTICATED',
          message: 'Active session token is required to refresh staff access.',
        });
      }
      return this.restoreStaffSession(params.accessToken.trim(), params.signal);
    }

    return this.restoreStaffSession(params.accessToken?.trim() ?? '', params.signal);
  },

  /** A77 — Authoritative managed sign-out (server file-grant revocation + managed provider logout) */
  async logoutStaff(actor?: StaffSession | null): Promise<
    ApiEnvelope<{ signedOut: boolean; grantsRevoked: boolean; providerLogoutConfirmed: boolean; remoteSessionTerminated: boolean }>
  > {
    if (!isFixtureMode()) {
      const unconfirmedCode = 'LOGOUT_REVOCATION_UNCONFIRMED';
      const token = actor?.accessToken?.trim() ?? '';
      if (!token) throw new OwbdApiError({ operationId: 'A77', status: 401, code: 'UNAUTHENTICATED', message: 'Bearer token required.' });
      const { supabaseUrl, supabaseAnonKey } = getAppEnvironment();
      let res: ApiEnvelope<{ signedOut: boolean; accepted?: boolean }> | null = null;
      let a77Err: unknown = null;
      try {
        res = await executeConnectedRequest<{ signedOut: boolean; accepted?: boolean }>({
          operationId: 'A77', method: 'POST', path: '/session/revoke-file-grants', accessToken: token,
          body: {}, skipAuthFailureHandler: true, responseValidator: validateLogoutPayload,
        });
      } catch (err) { a77Err = err; }
      const grantsOk = Boolean(!a77Err && res?.ok && (res.data?.accepted === true || res.data?.signedOut === true));
      const hasCfg = Boolean(supabaseUrl && supabaseAnonKey);
      const provOk = hasCfg ? (await revokeSupabaseProviderSession({ supabaseUrl: supabaseUrl!, supabaseAnonKey: supabaseAnonKey!, accessToken: token })).revoked : false;
      const details = buildLogoutDetails(grantsOk, provOk, !hasCfg);
      if (a77Err instanceof OwbdApiError) throw new OwbdApiError({ ...a77Err, details: [...(a77Err.details ?? []), ...details] });
      if (a77Err) throw a77Err;
      if (!grantsOk || !provOk) {
        const noCfg = !hasCfg && grantsOk;
        throw new OwbdApiError({
          operationId: 'A77', status: noCfg ? 503 : 500,
          code: noCfg ? 'PROVIDER_LOGOUT_UNCONFIGURED' : unconfirmedCode,
          message: noCfg ? 'Provider logout unconfigured.' : 'Logout revocation unconfirmed.', details,
        });
      }
      return { ...res!, data: { signedOut: true, grantsRevoked: true, providerLogoutConfirmed: true, remoteSessionTerminated: true } };
    }
    if (actor) {
      appendAudit({
        category: 'AUTH',
        actorName: actor.fullName,
        actorRole: actor.activeRole,
        action: 'Signed out of Admin session',
        targetReference: actor.staffId,
        summary: 'Session and active file grants revoked.',
        purposeScope: 'SESSION_ACCESS',
      });
    }
    return createFixtureEnvelope('A77', {
      signedOut: true,
      grantsRevoked: true,
      providerLogoutConfirmed: true,
      remoteSessionTerminated: true,
    });
  },

  // =========================================================================
  // Shared File Upload Staging, Real Byte Upload, Attachment, Removal &
  // Session-Bound Binary Grants (A04, A05, A06, A50, A71 — D06, D07, D08, D09)
  // =========================================================================

  /** A04 + Binary Upload + A05 — Stage real file, upload actual bytes, and attach to exact slot */
  async stageAndAttachFile(params: {
    parentType?: 'CASE' | 'REVIEW' | 'INSPECTION';
    parentId?: string;
    caseId?: string;
    attemptId?: string;
    fieldId: string;
    labelEn: string;
    labelBn: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    expectedVersion?: number;
    expectedRevision?: number;
    requestKey?: string;
    file?: File | Blob;
    actor: StaffSession;
    signal?: AbortSignal;
  }): Promise<ApiEnvelope<UploadedFileSlotRecord>> {
    const normalizedSha = params.sha256.trim().toLowerCase().replace(/^sha256:/, '');
    if (!isValidSha256Hex(normalizedSha)) {
      throw new OwbdApiError({
        operationId: 'A04',
        status: 422,
        code: 'INVALID_DOCUMENT_DIGEST',
        message: 'Document upload requires a complete 64-character SHA-256 hexadecimal digest.',
      });
    }
    const ALLOWED_DOCUMENT_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
    const normalizedMime = params.mimeType.trim().toLowerCase();
    if (!ALLOWED_DOCUMENT_MIMES.has(normalizedMime)) {
      throw new OwbdApiError({
        operationId: 'A04',
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Unsupported document file type. Only PDF, JPG, and PNG files are permitted.',
      });
    }
    if (!Number.isInteger(params.sizeBytes) || params.sizeBytes <= 0) {
      throw new OwbdApiError({
        operationId: 'A04',
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Document file must contain non-zero bytes.',
      });
    }
    if (params.sizeBytes > 10 * 1024 * 1024) {
      throw new OwbdApiError({
        operationId: 'A04',
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Document file exceeds the maximum 10 MiB limit.',
      });
    }

    let rawBytes: Uint8Array | null = null;
    if (params.file) {
      if (params.file.size !== params.sizeBytes) {
        throw new OwbdApiError({
          operationId: 'A04',
          status: 422,
          code: 'DOCUMENT_INTEGRITY_FAILED',
          message: 'Declared document size does not match actual file byte length.',
        });
      }
      rawBytes = new Uint8Array(await params.file.arrayBuffer());
      const verifiedSha = await computeCompleteSha256Hex(rawBytes);
      if (verifiedSha !== normalizedSha) {
        throw new OwbdApiError({
          operationId: 'A04',
          status: 422,
          code: 'DOCUMENT_INTEGRITY_FAILED',
          message: 'Document SHA-256 digest does not match actual file contents.',
        });
      }
    }

    if (!isFixtureMode()) {
      if (!params.file) {
        throw new OwbdApiError({
          operationId: 'A04',
          status: 422,
          code: 'UPLOAD_BYTES_FAILED',
          message: 'Actual binary File/Blob content is mandatory for connected document uploads.',
        });
      }
      const env = getAppEnvironment();
      const parentType = params.parentType ?? (params.attemptId ? 'INSPECTION' : 'CASE');
      const parentId = params.parentId ?? params.attemptId ?? params.caseId ?? undefined;
      const effectiveExpectedVersion = params.expectedVersion ?? params.expectedRevision;
      const stageRequestKey = params.requestKey ?? generateRequestKey('stage');
      const staged = await executeConnectedRequest({
        operationId: 'A04',
        method: 'POST',
        path: '/uploads/stage',
        expectedRevision: effectiveExpectedVersion,
        idempotencyKey: stageRequestKey,
        signal: params.signal,
        body: {
          parentType,
          ...(parentId ? { parentId } : {}),
          fieldId: params.fieldId,
          filename: params.fileName,
          fileName: params.fileName,
          mimeType: normalizedMime,
          sizeBytes: params.sizeBytes,
          sha256: normalizedSha,
          ...(typeof effectiveExpectedVersion === 'number'
            ? { expectedVersion: effectiveExpectedVersion }
            : {}),
          requestKey: stageRequestKey,
        },
        responseValidator: (raw) =>
          validateUploadStagePayload(raw, { requireUploadUrl: true }),
      });
      const stageData = staged.data;
      if (!stageData?.stageId || !stageData.uploadUrl) {
        throw new OwbdApiError({
          operationId: 'A04',
          code: 'UPLOAD_BYTES_FAILED',
          message: 'Upload staging did not return a verified stageId and authorized uploadUrl.',
        });
      }
      if (
        typeof stageData.maxSizeBytes === 'number' &&
        params.sizeBytes > stageData.maxSizeBytes
      ) {
        throw new OwbdApiError({
          operationId: 'A04',
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Selected file exceeds the backend maximum staged upload size.',
        });
      }
      if (
        stageData.allowedMimeTypes &&
        !stageData.allowedMimeTypes.includes(params.mimeType.trim().toLowerCase())
      ) {
        throw new OwbdApiError({
          operationId: 'A04',
          status: 422,
          code: 'VALIDATION_ERROR',
          message: 'Selected file MIME type is not permitted by the staging contract.',
        });
      }

      // D06: Mandatory binary byte-transfer gate before A05 attach.
      // Never allow proceeding to A05 if uploadUrl is unapproved or byte upload fails!
      const apiBase = env.apiBaseUrl.replace(/\/+$/, '');
      const resolvedUploadUrl = stageData.uploadUrl.startsWith('/')
        ? `${apiBase}${stageData.uploadUrl}`
        : stageData.uploadUrl;
      const apiOrigin = new URL(apiBase).origin;
      const uploadOrigin = new URL(resolvedUploadUrl).origin;
      if (
        uploadOrigin !== apiOrigin &&
        !isApprovedEndpointOrigin(resolvedUploadUrl, env.isProductionBuild)
      ) {
        throw new OwbdApiError({
          operationId: 'A04',
          status: 403,
          code: 'UNAPPROVED_API_ORIGIN',
          message: 'Staged upload URL does not belong to an approved storage origin.',
        });
      }

      const uploadHeaders: Record<string, string> = {
        'Content-Type': params.mimeType,
        ...(stageData.uploadHeaders ?? {}),
      };
      let uploadRes: Response;
      try {
        uploadRes = await fetch(resolvedUploadUrl, {
          method: stageData.uploadMethod ?? 'PUT',
          headers: uploadHeaders,
          body: params.file,
          redirect: 'error',
          signal: params.signal,
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw new OwbdApiError({
            operationId: 'A04',
            code: 'ABORTED',
            message: 'Document upload was cancelled.',
          });
        }
        throw new OwbdApiError({
          operationId: 'A04',
          code: 'UPLOAD_BYTES_FAILED',
          message: 'Uploading document bytes to private storage failed.',
        });
      }

      if (uploadRes.redirected) {
        throw new OwbdApiError({
          operationId: 'A04',
          status: 403,
          code: 'UNAPPROVED_REDIRECT_ORIGIN',
          message: 'Unexpected redirect rejected during private document byte upload.',
        });
      }

      if (!uploadRes.ok) {
        throw new OwbdApiError({
          operationId: 'A04',
          status: uploadRes.status,
          code: 'UPLOAD_BYTES_FAILED',
          message: 'Private storage rejected the uploaded document bytes.',
        });
      }

      const attachRequestKey = generateRequestKey('attach');
      return executeConnectedRequest<UploadedFileSlotRecord>({
        operationId: 'A05',
        method: 'POST',
        path: `/uploads/${stageData.stageId}/attach`,
        expectedRevision: effectiveExpectedVersion,
        idempotencyKey: attachRequestKey,
        signal: params.signal,
        body: {
          stageId: stageData.stageId,
          parentType,
          ...(parentId ? { parentId } : {}),
          caseId: params.caseId,
          attemptId: params.attemptId,
          fieldId: params.fieldId,
          sha256: normalizedSha,
          sizeBytes: params.sizeBytes,
          ...(typeof effectiveExpectedVersion === 'number'
            ? { expectedVersion: effectiveExpectedVersion }
            : {}),
          requestKey: attachRequestKey,
        },
        responseValidator: validateUploadedFileSlotPayload<UploadedFileSlotRecord>,
      });
    }

    const fileId = `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    if (rawBytes) {
      devDocumentByteStore.set(fileId, {
        bytes: rawBytes,
        mimeType: params.mimeType,
        fileName: params.fileName,
        sha256: normalizedSha,
        sizeBytes: rawBytes.byteLength,
      });
    }

    const record: UploadedFileSlotRecord = {
      fileId,
      linkId: `lnk-${Date.now().toString(36)}`,
      fieldId: params.fieldId,
      labelEn: params.labelEn,
      labelBn: params.labelBn,
      fileName: params.fileName,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
      sha256: normalizedSha,
      uploadedAt: new Date().toISOString(),
      uploadedBy: params.actor.fullName,
      status: 'ATTACHED',
    };
    return createFixtureEnvelope('A05', record);
  },

  /** A06 — Remove editable file link */
  async removeFileLink(
    linkId: string,
    options?: { expectedVersion?: number; expectedRevision?: number; requestKey?: string },
  ): Promise<ApiEnvelope<{ removed: boolean }>> {
    if (!isFixtureMode()) {
      const expectedVersion = options?.expectedVersion ?? options?.expectedRevision;
      const requestKey = options?.requestKey ?? generateRequestKey('remove-link');
      return executeConnectedRequest({
        operationId: 'A06',
        method: 'DELETE',
        path: `/uploads/${linkId}`,
        expectedRevision: expectedVersion,
        idempotencyKey: requestKey,
        ...(typeof expectedVersion === 'number' || options?.requestKey
          ? {
              body: {
                ...(typeof expectedVersion === 'number' ? { expectedVersion } : {}),
                requestKey,
              },
            }
          : {}),
        responseValidator: validateDocumentRemovePayload,
      });
    }
    return createFixtureEnvelope('A06', { removed: true });
  },

  /** A50 — Request short-lived session-bound file grant for preview/download */
  async requestFileGrant(fileId: string): Promise<
    ApiEnvelope<{
      opaqueToken: string;
      grantId?: string;
      fileId?: string;
      expiresAt: string;
      redeemPath: string;
      grantUrl?: string;
      redeemUrl?: string;
      mimeType?: string;
      sizeBytes?: number;
      sha256?: string;
    }>
  > {
    if (!isFixtureMode()) {
      const response = await executeConnectedRequest<{
        opaqueToken: string;
        grantId?: string;
        fileId?: string;
        expiresAt: string;
        redeemPath?: string;
        grantUrl?: string;
        redeemUrl?: string;
        mimeType?: string;
        sizeBytes?: number;
        sha256?: string;
      }>({
        operationId: 'A50',
        method: 'POST',
        path: `/files/${fileId}/grant`,
        responseValidator: (raw) => {
          const base = validateFileGrantPayload(raw);
          if (!base.valid || !base.data) return base;
          const rec = raw as Record<string, unknown>;
          const redeemPath =
            typeof rec.redeemPath === 'string' && rec.redeemPath.trim().startsWith('/')
              ? rec.redeemPath.trim()
              : `/files/grants/${base.data.opaqueToken}`;
          return {
            valid: true,
            data: { ...base.data, redeemPath },
          };
        },
      });
      return {
        ...response,
        data: response.data
          ? {
              opaqueToken: response.data.opaqueToken,
              grantId: response.data.grantId,
              fileId: response.data.fileId,
              expiresAt: response.data.expiresAt,
              redeemPath:
                response.data.redeemPath ?? `/files/grants/${response.data.opaqueToken}`,
              grantUrl: response.data.grantUrl ?? response.data.redeemUrl,
              redeemUrl: response.data.redeemUrl ?? response.data.grantUrl,
              mimeType: response.data.mimeType,
              sizeBytes: response.data.sizeBytes,
              sha256: response.data.sha256,
            }
          : undefined,
      };
    }
    const token = `grant-${fileId}-${Date.now().toString(36)}`;
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    devFileGrantStore.set(token, { fileId, expiresAt });
    return createFixtureEnvelope('A50', {
      opaqueToken: token,
      fileId,
      expiresAt,
      redeemPath: `/files/grants/${token}`,
    });
  },

  /**
   * A50 + A71 — Fetch and verify real authorized private document bytes (D08, D09).
   * - Requests an opaque session-bound grant via A50 and rejects expired grants.
   * - Streams real binary bytes via A71 (`GET /files/grants/{opaqueToken}`).
   * - Verifies byte length and SHA-256 integrity; NEVER synthesizes a .txt substitute.
   */
  async fetchAuthorizedDocumentBytes(params: {
    fileId: string;
    fileName: string;
    expectedMimeType?: string;
    expectedSizeBytes?: number;
    expectedSha256?: string;
    signal?: AbortSignal;
  }): Promise<{
    bytes: Uint8Array;
    blob: Blob;
    mimeType: string;
    fileName: string;
    sizeBytes: number;
    sha256: string;
    opaqueToken: string;
    expiresAt: string;
    redeemPath: string;
  }> {
    const grantRes = await adminApi.requestFileGrant(params.fileId);
    const grant = grantRes.data;
    if (!grant || !grant.opaqueToken || !grant.expiresAt) {
      throw new OwbdApiError({
        operationId: 'A50',
        code: 'INVALID_RESPONSE_SCHEMA',
        message: 'Backend did not return a valid session-bound file grant.',
      });
    }
    if (Date.parse(grant.expiresAt) <= Date.now()) {
      throw new OwbdApiError({
        operationId: 'A50',
        status: 403,
        code: 'GRANT_EXPIRED',
        message: 'Document access grant has already expired.',
      });
    }

    if (!isFixtureMode()) {
      const target = grant.grantUrl ?? grant.redeemUrl ?? grant.redeemPath;
      const fetched = await executeConnectedBinaryFetch({
        operationId: 'A71',
        pathOrUrl: target,
        accept: params.expectedMimeType
          ? `${params.expectedMimeType},application/octet-stream`
          : undefined,
        signal: params.signal,
      });

      const effectiveExpectedSha = params.expectedSha256 ?? grant.sha256;
      const effectiveExpectedSize = params.expectedSizeBytes ?? grant.sizeBytes;
      const integrity = await verifyDocumentBytesIntegrity({
        bytes: fetched.bytes,
        expectedSha256: effectiveExpectedSha,
        expectedSizeBytes: effectiveExpectedSize,
      });
      if (!integrity.valid) {
        throw new OwbdApiError({
          operationId: 'A71',
          code: 'DOCUMENT_INTEGRITY_FAILED',
          message: integrity.reason ?? 'Downloaded document failed integrity verification.',
        });
      }

      const mimeType =
        fetched.mimeType && fetched.mimeType !== 'application/octet-stream'
          ? fetched.mimeType
          : params.expectedMimeType ?? grant.mimeType ?? 'application/pdf';
      const blobCopy = new Uint8Array(fetched.bytes.byteLength);
      blobCopy.set(fetched.bytes);
      const blob = new Blob([blobCopy.buffer], { type: mimeType });
      return {
        bytes: fetched.bytes,
        blob,
        mimeType,
        fileName: params.fileName,
        sizeBytes: integrity.actualSizeBytes,
        sha256: integrity.actualSha256,
        opaqueToken: grant.opaqueToken,
        expiresAt: grant.expiresAt,
        redeemPath: grant.redeemPath,
      };
    }

    // Dev fixture mode: serve actual uploaded bytes from ephemeral in-memory map,
    // or a valid minimal PDF binary for pre-seeded fixture documents.
    const storedGrant = devFileGrantStore.get(grant.opaqueToken);
    if (!storedGrant || Date.parse(storedGrant.expiresAt) <= Date.now()) {
      throw new OwbdApiError({
        operationId: 'A71',
        status: 403,
        code: 'GRANT_EXPIRED',
        message: 'Development fixture file grant is expired or missing.',
      });
    }

    const storedDoc = devDocumentByteStore.get(params.fileId);
    const bytes = storedDoc
      ? storedDoc.bytes
      : buildMinimalDevPdfBytes(
          `One World.BD Development Document: ${params.fileName}`,
          `File ID: ${params.fileId} (Dev Fixture Mode)`,
        );
    const mimeType = storedDoc?.mimeType ?? params.expectedMimeType ?? 'application/pdf';
    const sha256 = storedDoc?.sha256 ?? (await computeCompleteSha256Hex(bytes));
    const blobCopy = new Uint8Array(bytes.byteLength);
    blobCopy.set(bytes);
    const blob = new Blob([blobCopy.buffer], { type: mimeType });
    return {
      bytes,
      blob,
      mimeType,
      fileName: storedDoc?.fileName ?? params.fileName,
      sizeBytes: bytes.byteLength,
      sha256,
      opaqueToken: grant.opaqueToken,
      expiresAt: grant.expiresAt,
      redeemPath: grant.redeemPath,
    };
  },

  // =========================================================================
  // B02 — Bangladesh Office & Citizen-Parity Assisted Intake
  // (A01–A12, A14, A17, A21–A29, A68, A70, A80, A83)
  // =========================================================================

  /** A21 — Bangladesh Office queue & server-derived metrics */
  async getBangladeshQueue(
    query: BangladeshQueueQuery,
  ): Promise<
    ApiEnvelope<{
      metrics: BangladeshDashboardMetrics;
      queue: PaginatedResult<BangladeshApplicationRecord>;
      companies: Array<{ id: string; name: string; count: number }>;
    }>
  > {
    if (!isFixtureMode()) {
      const qs = new URLSearchParams({
        page: String(query.page),
        pageSize: String(query.pageSize),
        ...(query.search ? { search: query.search } : {}),
        ...(query.source && query.source !== 'ALL' ? { source: query.source } : {}),
        ...(query.reviewStatus && query.reviewStatus !== 'ALL' ? { status: query.reviewStatus } : {}),
        ...(query.submittingCompanyId && query.submittingCompanyId !== 'ALL'
          ? { companyId: query.submittingCompanyId }
          : {}),
      });
      return executeConnectedRequest({
        operationId: 'A21',
        method: 'GET',
        path: `/bd/queue?${qs.toString()}`,
        responseValidator: (raw) => {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { valid: false, reason: 'Bangladesh queue response must be an object.' };
          }
          const rec = raw as Record<string, unknown>;
          const queueCheck = validatePaginatedPayload<BangladeshApplicationRecord>(
            rec.queue,
            (item) => {
              if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
              const row = item as Record<string, unknown>;
              return (
                isValidQueueCaseItem({
                  caseId: row.caseId,
                  referenceNumber: row.referenceNumber ?? row.reference,
                  revision: row.revision,
                })
              );
            },
          );
          if (!queueCheck.valid || !queueCheck.data) {
            return { valid: false, reason: queueCheck.reason };
          }
          if (!rec.metrics || typeof rec.metrics !== 'object' || !Array.isArray(rec.companies)) {
            return { valid: false, reason: 'Bangladesh queue response must contain metrics and companies.' };
          }
          return {
            valid: true,
            data: {
              metrics: rec.metrics as BangladeshDashboardMetrics,
              queue: queueCheck.data,
              companies: rec.companies as Array<{ id: string; name: string; count: number }>,
            },
          };
        },
      });
    }

    const all = devStore.bangladeshApps;
    const metrics: BangladeshDashboardMetrics = {
      draftUnpaid: all.filter(
        (a) =>
          a.reviewStatus !== 'CANCELLED_DRAFT' &&
          (a.paidStatus !== 'PAID' ||
            a.reviewStatus === 'DRAFT' ||
            a.reviewStatus === 'AWAITING_PAYMENT'),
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

    const companyMap = new Map<string, { name: string; count: number }>();
    all.forEach((a) => {
      if (a.submittingCompanyId && a.submittingCompanyName) {
        const prev = companyMap.get(a.submittingCompanyId);
        companyMap.set(a.submittingCompanyId, {
          name: a.submittingCompanyName,
          count: (prev?.count ?? 0) + 1,
        });
      }
    });

    let filtered = [...all];
    if (query.metricFilter === 'DRAFT_UNPAID') {
      filtered = filtered.filter(
        (a) =>
          a.reviewStatus !== 'CANCELLED_DRAFT' &&
          (a.paidStatus !== 'PAID' ||
            a.reviewStatus === 'DRAFT' ||
            a.reviewStatus === 'AWAITING_PAYMENT'),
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
          a.passportNumber.toLowerCase().includes(needle) ||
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
    // Queue/list projections must never expose simulation Citizen login codes across applicants
    const items = filtered.slice(start, start + query.pageSize).map((item) => cloneBangladeshCase(item, false));

    return createFixtureEnvelope('A21', {
      metrics,
      queue: {
        items,
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      },
      companies: Array.from(companyMap.entries()).map(([id, info]) => ({
        id,
        name: info.name,
        count: info.count,
      })),
    });
  },

  /** A17 / A68 — Fetch single Bangladesh case */
  async getBangladeshCase(caseId: string): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A17',
        method: 'GET',
        path: `/cases/${caseId}`,
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }
    const found = devStore.bangladeshApps.find((item) => item.caseId === caseId);
    if (!found) {
      throw new OwbdApiError({
        operationId: 'A17',
        code: 'NOT_FOUND',
        message: 'Authorized Bangladesh application record was not found.',
      });
    }
    return createFixtureEnvelope('A17', cloneBangladeshCase(found));
  },

  /** A01 / A02 — Save Bangladesh-assisted draft (create or patch) */
  async saveAssistedDraft(params: {
    caseId?: string;
    expectedRevision?: number;
    snapshot: ApplicationIntakeSnapshot;
    documents: UploadedFileSlotRecord[];
    submissionMode?: SubmissionMode;
    submittingCompanyId?: string | null;
    submittingCompanyName?: string | null;
    recruitingAgencyName?: string | null;
    recruitingAgencyLicenseNumber?: string | null;
    syntheticSimulationCase?: boolean;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (
      !canPerformAction({
        session: params.actor,
        action: 'BD_ASSISTED_CREATE',
        requiredOffice: 'BD',
      })
    ) {
      throw new OwbdApiError({
        operationId: params.caseId ? 'A02' : 'A01',
        code: 'FORBIDDEN',
        status: 403,
        message: 'Only authorized Bangladesh Data Entry / Intake operators may create or edit assisted drafts.',
      });
    }

    if (!isFixtureMode()) {
      if (!params.caseId) {
        return executeConnectedRequest({
          operationId: 'A01',
          method: 'POST',
          path: '/cases',
          idempotencyKey: generateRequestKey('draft-create'),
          body: { snapshot: params.snapshot, documents: params.documents, source: 'BD_ASSISTED' },
          responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
        });
      }
      if (
        typeof params.expectedRevision !== 'number' ||
        !Number.isInteger(params.expectedRevision) ||
        params.expectedRevision < 0
      ) {
        throw new OwbdApiError({
          operationId: 'A02',
          code: 'INVALID_REVISION',
          message: 'A current draft revision is required before saving.',
        });
      }

      let expectedVersion = params.expectedRevision;
      let latest: ApiEnvelope<BangladeshApplicationRecord> | undefined;
      for (const form of serializeAssistedIntakeSnapshot(params.snapshot)) {
        const requestKey = generateRequestKey(`assisted-draft-${form.formId.toLowerCase()}`);
        latest = await executeConnectedRequest({
          operationId: 'A02',
          method: 'PATCH',
          path: `/cases/${params.caseId}/draft`,
          expectedRevision: expectedVersion,
          idempotencyKey: requestKey,
          body: {
            expectedVersion,
            requestKey,
            formId: form.formId,
            fields: form.fields,
            ...(form.contactRoute ? { contactRoute: form.contactRoute } : {}),
          },
          responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
        });

        if (!latest.data || latest.data.revision <= expectedVersion) {
          throw new OwbdApiError({
            operationId: 'A02',
            code: 'INVALID_RESPONSE_SCHEMA',
            message: 'The draft save response did not advance the authoritative revision.',
          });
        }
        expectedVersion = latest.data.revision;
      }

      if (!latest) {
        throw new OwbdApiError({
          operationId: 'A02',
          code: 'INVALID_RESPONSE_SCHEMA',
          message: 'No canonical intake forms were available to save.',
        });
      }
      return latest;
    }

    const fullName = `${params.snapshot.givenNames} ${params.snapshot.surname}`.trim() || 'Draft Applicant';
    const inferredSubmissionMode: SubmissionMode =
      params.submissionMode ?? (params.submittingCompanyId ? 'COMPANY_REPRESENTATIVE' : 'INDIVIDUAL_WALK_IN');
    const isCompanySubmission = inferredSubmissionMode === 'COMPANY_REPRESENTATIVE' && Boolean(params.submittingCompanyId);
    const resolvedCompany = isCompanySubmission
      ? devStore.companies.find((c) => c.companyId === params.submittingCompanyId)
      : undefined;
    const resolvedCompanyId = isCompanySubmission ? (resolvedCompany?.companyId ?? params.submittingCompanyId ?? null) : null;
    const resolvedCompanyName = isCompanySubmission
      ? (resolvedCompany?.legalName ?? params.submittingCompanyName ?? null)
      : null;
    const resolvedAgencyName = params.recruitingAgencyName?.trim() || (resolvedCompany ? resolvedCompany.legalName : null);
    const resolvedAgencyLicense = params.recruitingAgencyLicenseNumber?.trim() || resolvedCompany?.recruitingLicenseNumber || null;

    if (params.caseId) {
      const target = devStore.bangladeshApps.find((a) => a.caseId === params.caseId);
      if (!target) {
        throw new OwbdApiError({ operationId: 'A02', code: 'NOT_FOUND', message: 'Draft case not found.' });
      }
      if (target.locked) {
        throw new OwbdApiError({
          operationId: 'A02',
          code: 'LOCKED_APPLICATION',
          message: 'Locked applications cannot be edited as drafts.',
        });
      }
      const nextRevision = target.revision + 1;
      const nextVersion = target.applicationVersion + 1;
      const existingHistory = target.versionHistory && target.versionHistory.length > 0
        ? target.versionHistory
        : [
            buildVersionHistoryEntry({
              versionNumber: target.applicationVersion,
              revision: target.revision,
              eventType: 'DRAFT_SAVED',
              actor: params.actor,
              summary: 'Initial draft snapshot preserved prior to revision update.',
              applicantName: target.applicantName,
              passportNumber: target.passportNumber,
              employerDeclaredName: target.employerDeclaredName,
              documentCount: target.documents.length,
              snapshotCopy: target.intakeSnapshot,
              recordedAt: target.submittedAt,
            }),
          ];

      target.applicantName = fullName;
      target.passportNumber = params.snapshot.passportNumber.trim().toUpperCase() || target.passportNumber;
      target.serviceType = params.snapshot.serviceType || target.serviceType;
      target.employerDeclaredName = params.snapshot.employerLegalName.trim() || target.employerDeclaredName;
      if (params.submissionMode !== undefined || params.submittingCompanyId !== undefined) {
        target.submissionMode = inferredSubmissionMode;
        target.accountType = isCompanySubmission ? 'COMPANY' : 'INDIVIDUAL';
        target.source = isCompanySubmission ? 'COMPANY_ASSISTED' : 'BD_ASSISTED';
        target.submittingCompanyId = resolvedCompanyId;
        target.submittingCompanyName = resolvedCompanyName;
      }
      if (params.recruitingAgencyName !== undefined) {
        target.recruitingAgencyName = resolvedAgencyName;
      }
      if (params.recruitingAgencyLicenseNumber !== undefined) {
        target.recruitingAgencyLicenseNumber = resolvedAgencyLicense;
      }
      target.intakeSnapshot = { ...params.snapshot };
      target.documents = params.documents.map((d) => ({ ...d }));
      target.applicationVersion = nextVersion;
      target.revision = nextRevision;
      target.versionHistory = [
        ...existingHistory,
        buildVersionHistoryEntry({
          versionNumber: nextVersion,
          revision: nextRevision,
          eventType: 'DRAFT_SAVED',
          actor: params.actor,
          summary: `Updated draft saved (v${nextVersion} · rev ${nextRevision}).`,
          applicantName: target.applicantName,
          passportNumber: target.passportNumber,
          employerDeclaredName: target.employerDeclaredName,
          documentCount: target.documents.length,
          snapshotCopy: target.intakeSnapshot,
        }),
      ];
      target.feeBreakdown = buildPerApplicantFeeBreakdown({
        caseId: target.caseId,
        reference: target.reference,
        applicantName: target.applicantName,
        submissionMode: target.submissionMode ?? 'INDIVIDUAL_WALK_IN',
        submittingCompanyName: target.submittingCompanyName,
        recruitingAgencyName: target.recruitingAgencyName ?? null,
        employerDeclaredName: target.employerDeclaredName,
        amountBdt: target.amountBdt,
      });
      return createFixtureEnvelope('A02', cloneBangladeshCase(target));
    }

    const nextSeq = 425 + devStore.bangladeshApps.length;
    const reference = `OWBD-2026-00${nextSeq}`;
    const caseId = `case-bd-${nextSeq}`;
    const now = new Date().toISOString();
    const created: BangladeshApplicationRecord = {
      caseId,
      reviewId: `rev-bd-${nextSeq}`,
      reference,
      applicantName: fullName,
      passportNumber: params.snapshot.passportNumber.trim().toUpperCase() || 'PENDING',
      serviceType: params.snapshot.serviceType || 'Serbia Employment Verification',
      accountType: isCompanySubmission ? 'COMPANY' : 'INDIVIDUAL',
      source: isCompanySubmission ? 'COMPANY_ASSISTED' : 'BD_ASSISTED',
      submissionMode: inferredSubmissionMode,
      submittingCompanyId: resolvedCompanyId,
      submittingCompanyName: resolvedCompanyName,
      recruitingAgencyName: resolvedAgencyName,
      recruitingAgencyLicenseNumber: resolvedAgencyLicense,
      employerDeclaredName: params.snapshot.employerLegalName.trim() || 'Pending Employer',
      submittedAt: now,
      paidStatus: 'UNPAID',
      amountBdt: 5500,
      feeBreakdown: buildPerApplicantFeeBreakdown({
        caseId,
        reference,
        applicantName: fullName,
        submissionMode: inferredSubmissionMode,
        submittingCompanyName: resolvedCompanyName,
        recruitingAgencyName: resolvedAgencyName,
        employerDeclaredName: params.snapshot.employerLegalName.trim() || 'Pending Employer',
        amountBdt: 5500,
      }),
      routing: 'DIRECT_DEFAULT',
      reviewStatus: 'DRAFT',
      assigneeId: params.actor.staffId,
      assigneeName: params.actor.fullName,
      applicationVersion: 1,
      revision: 1,
      locked: false,
      versionHistory: [
        buildVersionHistoryEntry({
          versionNumber: 1,
          revision: 1,
          eventType: 'DRAFT_SAVED',
          actor: params.actor,
          summary: isCompanySubmission
            ? `Initial company-grouped applicant draft created under ${resolvedCompanyName}.`
            : 'Initial individual walk-in applicant draft created at Bangladesh office.',
          applicantName: fullName,
          passportNumber: params.snapshot.passportNumber.trim().toUpperCase() || 'PENDING',
          employerDeclaredName: params.snapshot.employerLegalName.trim() || 'Pending Employer',
          documentCount: params.documents.length,
          snapshotCopy: { ...params.snapshot },
          recordedAt: now,
        }),
      ],
      transferId: null,
      transferReference: null,
      transferCommittedAt: null,
      serbiaAcknowledged: false,
      identityCheckPassed: false,
      employerDocCheckPassed: false,
      syntheticSimulationCase: params.syntheticSimulationCase ?? true,
      simulationCitizenAccess: null,
      reviewSummaryNote: isCompanySubmission
        ? `Independent applicant dossier grouped under ${resolvedCompanyName}.`
        : 'Bangladesh-assisted walk-in draft saved.',
      intakeSnapshot: { ...params.snapshot },
      documents: params.documents.map((d) => ({ ...d })),
      documentReviews: [],
      identityCheck: {
        kind: 'Passport MRZ & Bio-page Check',
        source: 'Assisted Intake Desk',
        result: 'UNVERIFIED',
        reason: '',
      },
      employerCheck: {
        checkId: `ec-bd-${nextSeq}`,
        registryName: 'Serbian Business Registers Agency (APR)',
        registryUrl: 'https://www.apr.gov.rs',
        registryReference: params.snapshot.employerRegistrationNumber,
        result: 'UNVERIFIED',
        findings: '',
      },
      paymentHistory: [],
      evidenceRequests: [],
      releasedReport: null,
      allowedActions: ['CASE_VIEW', 'BD_ASSISTED_CREATE', 'BD_ASSIGN_REVIEWER'],
    };
    devStore.bangladeshApps.unshift(created);
    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Created assisted application draft',
      targetReference: created.reference,
      summary: `Draft created for ${created.applicantName}${resolvedCompanyName ? ` under ${resolvedCompanyName}` : ''}.`,
      revisionLabel: 'Rev 1',
      purposeScope: 'ASSISTED_INTAKE',
    });
    return createFixtureEnvelope('A01', cloneBangladeshCase(created));
  },

  /** A03 — Cancel eligible assisted draft (FM32) */
  async cancelAssistedDraft(params: {
    caseId: string;
    expectedRevision?: number;
    reason?: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (
      !canPerformAction({
        session: params.actor,
        action: 'BD_ASSISTED_CREATE',
        requiredOffice: 'BD',
      })
    ) {
      throw new OwbdApiError({
        operationId: 'A03',
        code: 'FORBIDDEN',
        status: 403,
        message: 'Only authorized Bangladesh intake operators may cancel assisted drafts.',
      });
    }
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A03',
        method: 'POST',
        path: `/cases/${params.caseId}/cancel`,
        expectedRevision: params.expectedRevision,
        body: { reason: params.reason },
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }
    const target = devStore.bangladeshApps.find((a) => a.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A03', code: 'NOT_FOUND', message: 'Draft not found.' });
    }
    if (target.paidStatus === 'PAID' || target.transferReference) {
      throw new OwbdApiError({
        operationId: 'A03',
        code: 'CANCEL_NOT_ELIGIBLE',
        message: 'Paid or transferred applications cannot be cancelled as drafts.',
      });
    }
    target.reviewStatus = 'CANCELLED_DRAFT';
    target.locked = true;
    target.revision += 1;
    target.versionHistory = [
      ...(target.versionHistory ?? []),
      buildVersionHistoryEntry({
        versionNumber: target.applicationVersion,
        revision: target.revision,
        eventType: 'CANCELLED_DRAFT',
        actor: params.actor,
        summary: params.reason?.trim() || 'Draft cancelled prior to payment.',
        applicantName: target.applicantName,
        passportNumber: target.passportNumber,
        employerDeclaredName: target.employerDeclaredName,
        documentCount: target.documents.length,
        snapshotCopy: target.intakeSnapshot,
      }),
    ];
    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Cancelled assisted draft application',
      targetReference: target.reference,
      summary: params.reason?.trim() || 'Draft cancelled prior to payment.',
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'ASSISTED_INTAKE',
    });
    return createFixtureEnvelope('A03', cloneBangladeshCase(target));
  },

  /** A08 — Finalize and lock assisted application version (FM06 + K01 consent) */
  async finalizeAssistedApplication(params: {
    caseId?: string;
    expectedRevision?: number;
    snapshot: ApplicationIntakeSnapshot;
    documents: UploadedFileSlotRecord[];
    consentAccepted: boolean;
    submissionMode?: SubmissionMode;
    submittingCompanyId?: string | null;
    submittingCompanyName?: string | null;
    recruitingAgencyName?: string | null;
    recruitingAgencyLicenseNumber?: string | null;
    syntheticSimulationCase?: boolean;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (
      !canPerformAction({
        session: params.actor,
        action: 'BD_ASSISTED_CREATE',
        requiredOffice: 'BD',
      })
    ) {
      throw new OwbdApiError({
        operationId: 'A08',
        code: 'FORBIDDEN',
        status: 403,
        message: 'Only authorized Bangladesh intake operators may finalize assisted applications.',
      });
    }

    if (!isFixtureMode()) {
      let targetCaseId = params.caseId;
      if (!targetCaseId) {
        const created = await adminApi.saveAssistedDraft({
          snapshot: params.snapshot,
          documents: params.documents,
          actor: params.actor,
        });
        targetCaseId = created.data?.caseId;
      }
      return executeConnectedRequest({
        operationId: 'A08',
        method: 'POST',
        path: `/cases/${targetCaseId}/finalize`,
        expectedRevision: params.expectedRevision,
        idempotencyKey: generateRequestKey('finalize'),
        body: { consentAccepted: params.consentAccepted, snapshot: params.snapshot },
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }

    const validation = validateFullApplicationIntake(
      params.snapshot,
      params.documents,
      params.consentAccepted,
    );
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] ?? 'Complete all required fields before locking.';
      throw new OwbdApiError({
        operationId: 'A08',
        code: 'VALIDATION_ERROR',
        message: firstError,
      });
    }

    const saved = await adminApi.saveAssistedDraft({
      caseId: params.caseId,
      snapshot: params.snapshot,
      documents: params.documents,
      submissionMode: params.submissionMode,
      submittingCompanyId: params.submittingCompanyId,
      submittingCompanyName: params.submittingCompanyName,
      recruitingAgencyName: params.recruitingAgencyName,
      recruitingAgencyLicenseNumber: params.recruitingAgencyLicenseNumber,
      syntheticSimulationCase: params.syntheticSimulationCase,
      actor: params.actor,
    });
    const target = devStore.bangladeshApps.find((a) => a.caseId === saved.data?.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A08', code: 'NOT_FOUND', message: 'Application not found.' });
    }
    target.locked = true;
    target.reviewStatus = 'AWAITING_PAYMENT';
    // A resumed draft is a new submission when it is finalized. Show it at the top of the queue.
    target.submittedAt = new Date().toISOString();
    const queueIndex = devStore.bangladeshApps.indexOf(target);
    if (queueIndex > 0) {
      devStore.bangladeshApps.splice(queueIndex, 1);
      devStore.bangladeshApps.unshift(target);
    }
    target.documentReviews = target.documents.map((doc) => ({
      documentId: doc.fileId,
      fieldId: doc.fieldId,
      documentLabel: `${doc.labelEn} (${doc.fieldId})`,
      status: 'UNVERIFIED',
      reason: '',
    }));
    target.revision += 1;
    target.versionHistory = [
      ...(target.versionHistory ?? []),
      buildVersionHistoryEntry({
        versionNumber: target.applicationVersion,
        revision: target.revision,
        eventType: 'FINALIZED_LOCKED',
        actor: params.actor,
        summary: `Finalized and locked application version v${target.applicationVersion} with explicit consent (K01).`,
        applicantName: target.applicantName,
        passportNumber: target.passportNumber,
        employerDeclaredName: target.employerDeclaredName,
        documentCount: target.documents.length,
        snapshotCopy: target.intakeSnapshot,
      }),
    ];
    target.feeBreakdown = buildPerApplicantFeeBreakdown({
      caseId: target.caseId,
      reference: target.reference,
      applicantName: target.applicantName,
      submissionMode: target.submissionMode ?? 'INDIVIDUAL_WALK_IN',
      submittingCompanyName: target.submittingCompanyName,
      recruitingAgencyName: target.recruitingAgencyName ?? null,
      employerDeclaredName: target.employerDeclaredName,
      amountBdt: target.amountBdt,
    });

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Finalized and locked assisted application',
      targetReference: target.reference,
      summary: `Locked version v${target.applicationVersion} with consent acknowledgement (K01).`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'ASSISTED_INTAKE',
    });

    return createFixtureEnvelope('A08', cloneBangladeshCase(target));
  },

  /** A09 + A10 — Create payment order and execute approved simulated payment (FM07) */
  async createAndSimulatePayment(params: {
    caseId: string;
    channel: 'ONLINE' | 'BRANCH';
    methodGroup: 'MOBILE_BANKING' | 'CARD' | 'INTERNET_BANKING';
    selectedMethod: string;
    outcome: 'PAID' | 'FAILED' | 'PENDING';
    idempotencyKey?: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (
      !canPerformAction({
        session: params.actor,
        action: 'BD_ASSISTED_CREATE',
        requiredOffice: 'BD',
      })
    ) {
      throw new OwbdApiError({
        operationId: 'A10',
        code: 'FORBIDDEN',
        status: 403,
        message: 'Only authorized Bangladesh intake operators may initiate or settle simulated payments.',
      });
    }

    if (!isFixtureMode()) {
      const order = await executeConnectedRequest<{ orderId?: string; paymentId?: string }>({
        operationId: 'A09',
        method: 'POST',
        path: `/payments/${params.caseId}/order`,
        idempotencyKey: params.idempotencyKey ?? generateRequestKey('pay-order'),
        body: { channel: params.channel },
        responseValidator: validatePaymentInitiationPayload<{ orderId?: string; paymentId?: string }>,
      });
      const orderId = order.data?.orderId ?? order.data?.paymentId ?? params.caseId;
      return executeConnectedRequest({
        operationId: 'A10',
        method: 'POST',
        path: `/orders/${orderId}/simulate`,
        idempotencyKey: params.idempotencyKey ?? generateRequestKey('pay-sim'),
        body: {
          channel: params.channel,
          methodGroup: params.methodGroup,
          selectedMethod: params.selectedMethod,
          outcome: params.outcome,
        },
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }

    const target = devStore.bangladeshApps.find((a) => a.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A10', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (!target.locked) {
      throw new OwbdApiError({
        operationId: 'A09',
        code: 'NOT_LOCKED',
        message: 'Finalize and lock the application before creating a payment order.',
      });
    }

    const settlementGuard = evaluatePaymentSettlementGuard({
      paidStatus: target.paidStatus,
      paymentHistory: target.paymentHistory,
      processedIdempotencyKeys: devStore.processedPaymentIdempotencyKeys,
      idempotencyKey: params.idempotencyKey,
      outcome: params.outcome,
    });
    if (!settlementGuard.allowed) {
      if (settlementGuard.reason === 'IDEMPOTENT_REPLAY') {
        return createFixtureEnvelope('A10', cloneBangladeshCase(target));
      }
      throw new OwbdApiError({
        operationId: 'A10',
        code: 'PAYMENT_ALREADY_SETTLED',
        status: 409,
        message: 'Payment has already been settled for this case. Duplicate receipts cannot be created.',
      });
    }

    const attemptNumber = target.paymentHistory.length + 1;
    const seq = 4500 + devStore.bangladeshApps.reduce((sum, a) => sum + a.paymentHistory.length, 0) + attemptNumber;
    const attemptId = `ATT-${seq}-${attemptNumber}`;
    const paymentOrderId = `PAY-2026-${seq}`;
    const receiptReference = params.outcome === 'PAID' ? `RCPT-BD-2026-${seq}` : null;
    const recordedAt = new Date().toISOString();

    target.paymentHistory.unshift({
      paymentOrderId,
      attemptId,
      receiptReference,
      amountBdt: target.amountBdt,
      status: params.outcome,
      recordedAt,
      channelLabel: params.channel,
      methodGroup: params.methodGroup,
      selectedMethod: params.selectedMethod,
      feePolicyVersion: 'FEE-v2.1',
    });

    if (params.outcome === 'PAID') {
      if (params.idempotencyKey) {
        devStore.processedPaymentIdempotencyKeys.add(params.idempotencyKey);
      }
      target.paidStatus = 'PAID';
      target.reviewStatus =
        target.routing === 'DIRECT_DEFAULT' ? 'READY_FOR_TRANSFER' : 'PENDING_REVIEW';
      target.allowedActions = [
        'CASE_VIEW',
        'BD_ASSIGN_REVIEWER',
        'BD_SAVE_REVIEW',
        'BD_COMPLETE_REVIEW',
        'BD_ISSUE_EVIDENCE_REQUEST',
        'BD_TRANSFER_TO_SERBIA',
      ];
      if (target.syntheticSimulationCase ?? true) {
        devStore.syntheticSimulationCodeCounter += 1;
        const demoLoginCode = formatSyntheticDemoCode(devStore.syntheticSimulationCodeCounter);
        target.syntheticSimulationCase = true;
        target.simulationCitizenAccess = issueSyntheticCitizenAccess({
          caseId: target.caseId,
          caseReference: target.reference,
          applicantName: target.applicantName,
          contactRoute: target.intakeSnapshot?.contactRoute ?? 'PHONE',
          applicantMobile: target.intakeSnapshot?.applicantMobile,
          applicantEmail: target.intakeSnapshot?.applicantEmail,
          receiptReference: receiptReference!,
          demoLoginCode,
          issuedAt: recordedAt,
        });
      }
    } else if (params.outcome === 'PENDING') {
      target.paidStatus = 'PENDING';
      target.simulationCitizenAccess = null;
    } else {
      target.paidStatus = 'FAILED';
      target.simulationCitizenAccess = null;
    }
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Simulated payment ${params.outcome}`,
      targetReference: target.reference,
      summary: `${params.channel} / ${params.selectedMethod} — Order ${paymentOrderId}${receiptReference ? ` (Receipt ${receiptReference})` : ''}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'PAYMENT_SIMULATION',
    });

    return createFixtureEnvelope('A10', cloneBangladeshCase(target));
  },

  /** Returns simulation-only Citizen demo access + notification preview strictly scoped to a single settled case */
  async getSimulationCitizenAccess(
    caseId: string,
    actor: StaffSession | null,
  ): Promise<ApiEnvelope<SimulationCitizenAccessRecord | null>> {
    if (!isFixtureMode()) {
      return createFixtureEnvelope('A14', null);
    }
    const target = devStore.bangladeshApps.find((a) => a.caseId === caseId) ?? null;
    const scopedAccess = getAuthorizedSimulationAccessForCase({
      targetCaseId: caseId,
      viewingCaseId: caseId,
      caseRecord: target,
      actor,
    });
    return createFixtureEnvelope('A14', scopedAccess);
  },

  /** A11 — Cancel pending simulated payment attempt */
  async cancelPaymentAttempt(params: {
    caseId: string;
    attemptId: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (
      !canPerformAction({
        session: params.actor,
        action: 'BD_ASSISTED_CREATE',
        requiredOffice: 'BD',
      })
    ) {
      throw new OwbdApiError({
        operationId: 'A11',
        code: 'FORBIDDEN',
        status: 403,
        message: 'Only authorized Bangladesh intake operators may cancel pending payment attempts.',
      });
    }
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A11',
        method: 'POST',
        path: `/attempts/${params.attemptId}/cancel`,
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }
    const target = devStore.bangladeshApps.find((a) => a.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A11', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    const attempt = target.paymentHistory.find((p) => p.attemptId === params.attemptId);
    if (attempt && attempt.status === 'PENDING') {
      attempt.status = 'FAILED';
      target.paidStatus = 'UNPAID';
      target.simulationCitizenAccess = null;
      target.revision += 1;
    }
    return createFixtureEnvelope('A11', cloneBangladeshCase(target));
  },

  /** Legacy-compatible quick assisted create kept for tests */
  async createAssistedApplication(
    draft: AssistedIntakeDraft,
    actor: StaffSession,
  ): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    const validation = validateAssistedIntake(draft);
    if (!validation.valid) {
      throw new OwbdApiError({
        operationId: 'A01',
        code: 'VALIDATION_ERROR',
        message: 'Please correct highlighted fields in the assisted intake form.',
      });
    }
    const [givenNames, ...rest] = draft.applicantFullName.trim().split(' ');
    const snapshot: ApplicationIntakeSnapshot = {
      destinationCountry: 'Serbia',
      serviceType: draft.serviceType,
      employmentBasis: 'Direct Employer Contract',
      givenNames: givenNames || draft.applicantFullName.trim(),
      surname: rest.join(' ') || 'Applicant',
      surnameAtBirth: '',
      nameInBangla: '',
      dateOfBirth: draft.dateOfBirth,
      placeOfBirth: 'Dhaka',
      countryOfBirth: 'Bangladesh',
      currentNationalities: 'Bangladeshi',
      nationalityAtBirth: 'Bangladeshi',
      passportType: 'ORDINARY',
      otherPassportType: '',
      passportNumber: draft.passportNumber,
      passportIssuingCountry: 'Bangladesh',
      passportIssuingAuthority: 'DIP Dhaka',
      placeOfPassportIssue: 'Dhaka',
      passportIssueDate: '2023-01-01',
      passportExpiryDate: '2033-01-01',
      contactRoute: 'PHONE',
      applicantMobile: draft.phoneNumber,
      applicantEmail: '',
      addressType: 'PERMANENT',
      addressCountry: 'Bangladesh',
      division: 'Dhaka',
      district: 'Dhaka',
      postalCode: '1205',
      addressLine: 'Dhaka Assisted Desk',
      employerLegalName: draft.employerName,
      employerRegistrationNumber: '',
      employerTaxIdentifier: '',
      employerRegisteredAddress: 'Belgrade, Serbia',
      employerContactPerson: '',
      employerContactPhone: '',
      employerContactEmail: '',
      jobTitle: draft.jobRole,
      monthlySalary: draft.monthlySalaryEur,
      salaryCurrency: 'EUR',
      representativeActing: false,
      applicationComments: '',
    };
    const makeQuickSlot = (slotIdx: number, fileName: string): UploadedFileSlotRecord => ({
      fileId: `file-${slotIdx}-${Date.now()}`,
      linkId: `lnk-${slotIdx}-${Date.now()}`,
      fieldId: FM05_DOCUMENT_SLOTS[slotIdx].fieldId,
      labelEn: FM05_DOCUMENT_SLOTS[slotIdx].labelEn,
      labelBn: FM05_DOCUMENT_SLOTS[slotIdx].labelBn,
      fileName,
      mimeType: 'application/pdf',
      sizeBytes: 120000,
      sha256: `sha256:quick${slotIdx}`,
      uploadedAt: new Date().toISOString(),
      uploadedBy: actor.fullName,
      status: 'ATTACHED',
    });
    const docs: UploadedFileSlotRecord[] = [
      ...(draft.passportScanAttached ? [makeQuickSlot(0, 'passport-scan.pdf')] : []),
      makeQuickSlot(1, 'visa-scan.pdf'),
      makeQuickSlot(3, 'invitation-letter.pdf'),
      ...(draft.offerLetterAttached ? [makeQuickSlot(4, 'employment-contract.pdf')] : []),
      makeQuickSlot(5, 'power-of-attorney.pdf'),
      makeQuickSlot(6, 'agency-license.pdf'),
    ];
    return adminApi.finalizeAssistedApplication({
      snapshot,
      documents: docs,
      consentAccepted: true,
      actor,
    });
  },

  /** A22 — Assign Bangladesh review officer (FM14) */
  async assignBangladeshReviewer(params: {
    caseId: string;
    reviewId?: string;
    assigneeId: string;
    assigneeName: string;
    expectedRevision: number;
    note?: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    const reviewId = params.reviewId ?? params.caseId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A22',
        method: 'POST',
        path: `/bd/reviews/${reviewId}/assign`,
        expectedRevision: params.expectedRevision,
        body: {
          assigneeId: params.assigneeId,
          reason: params.note,
        },
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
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
      action: 'Assigned Bangladesh review officer',
      targetReference: target.reference,
      summary: `Assigned to ${params.assigneeName}.${params.note?.trim() ? ` Reason: ${params.note.trim()}` : ''}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'QUEUE_ASSIGNMENT',
    });

    return createFixtureEnvelope('A22', cloneBangladeshCase(target));
  },

  /** A24 — Save Bangladesh structured review checks (FM09–FM12) */
  async saveBangladeshReview(params: {
    caseId: string;
    reviewId?: string;
    expectedRevision: number;
    identityCheckPassed: boolean;
    employerDocCheckPassed: boolean;
    reviewSummaryNote: string;
    internalReviewNote?: string;
    documentReviews?: DocumentReviewItem[];
    identityCheck?: IdentityCheckRecord;
    employerCheck?: EmployerCheckRecord;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    const reviewId = params.reviewId ?? params.caseId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A24',
        method: 'POST',
        path: `/reviews/${reviewId}/checks`,
        expectedRevision: params.expectedRevision,
        body: stripActorPayload(params),
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }

    const target = devStore.bangladeshApps.find((item) => item.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A24', code: 'NOT_FOUND', message: 'Case not found.' });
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
    if (params.internalReviewNote !== undefined) {
      target.internalReviewNote = params.internalReviewNote.trim();
    }
    if (params.documentReviews) {
      target.documentReviews = params.documentReviews.map((d) => ({ ...d }));
    }
    if (params.identityCheck) {
      target.identityCheck = { ...params.identityCheck };
    }
    if (params.employerCheck) {
      target.employerCheck = { ...params.employerCheck };
    }
    if (
      target.paidStatus === 'PAID' &&
      target.identityCheckPassed &&
      target.employerDocCheckPassed &&
      target.reviewStatus === 'IN_REVIEW'
    ) {
      target.reviewStatus = 'READY_FOR_TRANSFER';
    }
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Saved Bangladesh evidence review checks',
      targetReference: target.reference,
      summary: target.reviewSummaryNote || 'Updated document, identity, and employer checks.',
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'CASE_REVIEW',
    });

    return createFixtureEnvelope('A24', cloneBangladeshCase(target));
  },

  /** A25 — Complete Bangladesh review or reopen before Serbia acknowledgement */
  async transitionBangladeshReviewState(params: {
    caseId: string;
    reviewId?: string;
    action: 'COMPLETE' | 'REOPEN';
    reason: string;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    const reviewId = params.reviewId ?? params.caseId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A25',
        method: 'POST',
        path: `/bd/reviews/${reviewId}/state`,
        expectedRevision: params.expectedRevision,
        body: { action: params.action, reason: params.reason },
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }
    const target = devStore.bangladeshApps.find((item) => item.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A25', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (params.action === 'REOPEN') {
      const reasonErr = validateMandatoryReason(params.reason, 10);
      if (reasonErr) {
        throw new OwbdApiError({ operationId: 'A25', code: 'VALIDATION_ERROR', message: reasonErr });
      }
      if (target.serbiaAcknowledged) {
        throw new OwbdApiError({
          operationId: 'A25',
          code: 'SERBIA_ALREADY_RECEIVED',
          message: 'Review cannot be reopened after Serbia Office has acknowledged transfer receipt.',
        });
      }
      target.reviewStatus = 'IN_REVIEW';
      if (!target.allowedActions.includes('BD_COMPLETE_REVIEW')) {
        target.allowedActions.push('BD_COMPLETE_REVIEW');
      }
    } else {
      target.reviewStatus = 'READY_FOR_TRANSFER';
      if (!target.allowedActions.includes('BD_REOPEN_REVIEW')) {
        target.allowedActions.push('BD_REOPEN_REVIEW');
      }
    }
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: params.action === 'COMPLETE' ? 'Completed Bangladesh review' : 'Reopened Bangladesh review',
      targetReference: target.reference,
      summary: params.reason.trim() || `Review state set to ${target.reviewStatus}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'CASE_REVIEW',
    });

    return createFixtureEnvelope('A25', cloneBangladeshCase(target));
  },

  /** A26 — Issue structured FM15 evidence request (BD or RS) */
  async issueEvidenceRequest(params: {
    caseId: string;
    reviewId?: string;
    requestType?: string;
    category: string;
    dueAt?: string;
    note: string;
    office?: 'BD' | 'RS';
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord | SerbiaCaseRecord>> {
    const reviewId = params.reviewId ?? params.caseId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A26',
        method: 'POST',
        path: `/reviews/${reviewId}/requests`,
        body: {
          requestType: params.requestType ?? 'DOCUMENT_CLARIFICATION',
          category: params.category,
          dueAt: params.dueAt,
          note: params.note,
        },
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord | SerbiaCaseRecord>,
      });
    }

    const reasonError = validateMandatoryReason(params.note, 10);
    if (reasonError) {
      throw new OwbdApiError({ operationId: 'A26', code: 'VALIDATION_ERROR', message: reasonError });
    }

    if (params.office === 'RS') {
      const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
      if (!target) {
        throw new OwbdApiError({ operationId: 'A26', code: 'NOT_FOUND', message: 'Serbia case not found.' });
      }
      target.evidenceRequests.unshift({
        requestId: `RS-EVR-${Date.now().toString(36).toUpperCase()}`,
        requestType: params.requestType ?? 'DOCUMENT_CLARIFICATION',
        category: params.category,
        requestedBy: params.actor.fullName,
        requestedAt: new Date().toISOString(),
        dueAt: params.dueAt,
        note: params.note.trim(),
        status: 'OPEN',
      });
      target.revision += 1;
      appendAudit({
        category: 'REVIEW',
        actorName: params.actor.fullName,
        actorRole: params.actor.activeRole,
        action: 'Issued Serbia evidence request',
        targetReference: target.clientReference,
        summary: `${params.category}: ${params.note.trim()}`,
        revisionLabel: `Rev ${target.revision}`,
        purposeScope: 'EVIDENCE_REQUEST',
      });
      return createFixtureEnvelope('A26', cloneSerbiaCase(target));
    }

    const target = devStore.bangladeshApps.find((item) => item.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A26', code: 'NOT_FOUND', message: 'Case not found.' });
    }

    target.evidenceRequests.unshift({
      requestId: `EVR-${Date.now().toString(36).toUpperCase()}`,
      requestType: params.requestType ?? 'DOCUMENT_CLARIFICATION',
      category: params.category,
      requestedBy: params.actor.fullName,
      requestedAt: new Date().toISOString(),
      dueAt: params.dueAt,
      note: params.note.trim(),
      status: 'OPEN',
    });
    target.reviewStatus = 'EVIDENCE_REQUESTED';
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Issued structured evidence request',
      targetReference: target.reference,
      summary: `${params.category}: ${params.note.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'EVIDENCE_REQUEST',
    });

    return createFixtureEnvelope('A26', cloneBangladeshCase(target));
  },

  /** A28 — Resolve applicant response to evidence request (BD or RS) */
  async resolveEvidenceRequest(params: {
    caseId: string;
    requestId: string;
    disposition: 'ACCEPTED' | 'FOLLOW_UP_REQUIRED';
    reason: string;
    office?: 'BD' | 'RS';
    actor: StaffSession;
  }): Promise<ApiEnvelope<BangladeshApplicationRecord | SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A28',
        method: 'POST',
        path: `/requests/${params.requestId}/resolve`,
        body: { disposition: params.disposition, reason: params.reason },
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord | SerbiaCaseRecord>,
      });
    }

    const reasonErr = validateMandatoryReason(params.reason, 8);
    if (reasonErr) {
      throw new OwbdApiError({ operationId: 'A28', code: 'VALIDATION_ERROR', message: reasonErr });
    }

    if (params.office === 'RS') {
      const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
      const req = target?.evidenceRequests.find((r) => r.requestId === params.requestId);
      if (!target || !req) {
        throw new OwbdApiError({ operationId: 'A28', code: 'NOT_FOUND', message: 'Request not found.' });
      }
      req.status = params.disposition === 'ACCEPTED' ? 'RESOLVED' : 'OPEN';
      req.resolutionDisposition = params.disposition;
      req.resolutionReason = params.reason.trim();
      target.revision += 1;
      appendAudit({
        category: 'REVIEW',
        actorName: params.actor.fullName,
        actorRole: params.actor.activeRole,
        action: `Resolved Serbia evidence request (${params.disposition})`,
        targetReference: target.clientReference,
        summary: `${req.requestId}: ${params.reason.trim()}`,
        revisionLabel: `Rev ${target.revision}`,
        purposeScope: 'EVIDENCE_REQUEST',
      });
      return createFixtureEnvelope('A28', cloneSerbiaCase(target));
    }

    const target = devStore.bangladeshApps.find((a) => a.caseId === params.caseId);
    const req = target?.evidenceRequests.find((r) => r.requestId === params.requestId);
    if (!target || !req) {
      throw new OwbdApiError({ operationId: 'A28', code: 'NOT_FOUND', message: 'Request not found.' });
    }
    req.status = params.disposition === 'ACCEPTED' ? 'RESOLVED' : 'OPEN';
    req.resolutionDisposition = params.disposition;
    req.resolutionReason = params.reason.trim();
    const stillOpen = target.evidenceRequests.some((r) => r.status !== 'RESOLVED');
    if (!stillOpen && target.reviewStatus === 'EVIDENCE_REQUESTED') {
      target.reviewStatus = 'IN_REVIEW';
    }
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Resolved evidence request (${params.disposition})`,
      targetReference: target.reference,
      summary: `${req.requestId}: ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'EVIDENCE_REQUEST',
    });

    return createFixtureEnvelope('A28', cloneBangladeshCase(target));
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
        path: `/handoff/${params.caseId}`,
        expectedRevision: params.expectedRevision,
        idempotencyKey: `transfer-${params.caseId}-rev-${params.expectedRevision}`,
        body: { reason: params.reason },
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }

    const target = devStore.bangladeshApps.find((item) => item.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A29', code: 'NOT_FOUND', message: 'Case not found.' });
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

    const trfNum = Math.floor(210 + Math.random() * 700);
    target.transferId = `trf-${trfNum}`;
    target.transferReference = `TRF-BD-RS-2026-${trfNum}`;
    target.transferCommittedAt = new Date().toISOString();
    target.reviewStatus = 'TRANSFERRED';
    target.revision += 1;
    target.allowedActions = ['CASE_VIEW'];

    appendAudit({
      category: 'TRANSFER',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Committed case transfer to Serbia Office',
      targetReference: target.reference,
      summary: `Transfer ${target.transferReference} committed. ${params.reason ? `Reason: ${params.reason}` : 'Direct paid route.'}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'HANDOFF_AUDIT',
    });

    return createFixtureEnvelope('A29', cloneBangladeshCase(target));
  },

  /** A80 — Read released verification report projection */
  async getReleasedReport(caseId: string): Promise<ApiEnvelope<ReleasedReportProjection | null>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A80',
        method: 'GET',
        path: `/cases/${caseId}/released-report`,
        allowNoContent: true,
        responseValidator: validateReleasedReportPayload<ReleasedReportProjection | null>,
      });
    }
    const bd = devStore.bangladeshApps.find((a) => a.caseId === caseId);
    if (bd) {
      return createFixtureEnvelope('A80', bd.releasedReport ? { ...bd.releasedReport } : null);
    }
    const rs = devStore.serbiaCases.find((c) => c.caseId === caseId);
    if (rs && rs.reportReleased && rs.reportReference) {
      return createFixtureEnvelope('A80', {
        reportId: rs.reportId ?? `rpt-${rs.caseId}`,
        reportReference: rs.reportReference,
        version: rs.reportVersion,
        releasedAt: rs.decisionCommittedAt ?? new Date().toISOString(),
        outcome: rs.decisionOutcome ?? 'APPROVED',
        withdrawn: rs.reportWithdrawn,
        withdrawalReason: rs.reportWithdrawalReason,
        contentHash: rs.reportContentHash ?? '',
        explanationEn: rs.reportPublishableExplanationEn,
        explanationBn: rs.reportPublishableExplanationBn,
      });
    }
    return createFixtureEnvelope('A80', null);
  },

  // =========================================================================
  // B03 — Serbia Office (A30–A54, A69, A79, A80, A84, A86)
  // =========================================================================

  /** A30 — Acknowledge receipt of transferred Bangladesh case into Serbia queue */
  async receiveSerbiaTransfer(params: {
    caseId: string;
    transferId?: string;
    expectedRevision?: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    const transferId = params.transferId ?? params.caseId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A30',
        method: 'POST',
        path: `/handoff/${transferId}/receive`,
        expectedRevision: params.expectedRevision,
        idempotencyKey: generateRequestKey('receive'),
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A30', code: 'NOT_FOUND', message: 'Transfer record not found.' });
    }
    target.transferReceived = true;
    target.status = target.verifiedEmployerId ? 'IN_PROCESSING' : 'UNLINKED_EMPLOYER';
    target.allowedActions = ['CASE_VIEW', 'RS_LINK_EMPLOYER', 'RS_ASSIGN_OFFICER', 'RS_START_PROCESSING'];
    target.revision += 1;

    appendAudit({
      category: 'TRANSFER',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Acknowledged transfer receipt in Serbia Office',
      targetReference: target.clientReference,
      summary: `Transfer ${transferId} received into Serbia Office queue.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'HANDOFF_AUDIT',
    });

    return createFixtureEnvelope('A30', cloneSerbiaCase(target));
  },

  /** A31 — Serbia Office queue, verified employers, and separate submitting company list */
  async getSerbiaQueue(
    query: SerbiaQueueQuery,
  ): Promise<
    ApiEnvelope<{
      metrics: SerbiaDashboardMetrics;
      queue: PaginatedResult<SerbiaCaseRecord>;
      employers: VerifiedEmployerGroup[];
      companies: Array<{ id: string; name: string; count: number }>;
    }>
  > {
    if (!isFixtureMode()) {
      const qs = new URLSearchParams({
        page: String(query.page),
        pageSize: String(query.pageSize),
        ...(query.search ? { search: query.search } : {}),
        ...(query.status && query.status !== 'ALL' ? { status: query.status } : {}),
        ...(query.agingBand && query.agingBand !== 'ALL' ? { agingBand: query.agingBand } : {}),
        ...(query.verifiedEmployerId && query.verifiedEmployerId !== 'ALL'
          ? { employerId: query.verifiedEmployerId }
          : {}),
        ...(query.submittingCompanyId && query.submittingCompanyId !== 'ALL'
          ? { companyId: query.submittingCompanyId }
          : {}),
      });
      return executeConnectedRequest({
        operationId: 'A31',
        method: 'GET',
        path: `/rs/queue?${qs.toString()}`,
        responseValidator: validateSerbiaQueuePayload<{
          metrics: SerbiaDashboardMetrics;
          queue: PaginatedResult<SerbiaCaseRecord>;
          employers: VerifiedEmployerGroup[];
          companies: Array<{ id: string; name: string; count: number }>;
        }>,
      });
    }

    const all = devStore.serbiaCases;
    const metrics: SerbiaDashboardMetrics = {
      pending: all.filter((c) => c.status === 'PENDING_RECEIPT' || c.status === 'UNLINKED_EMPLOYER').length,
      processing: all.filter(
        (c) =>
          c.status === 'IN_PROCESSING' ||
          c.status === 'INSPECTION_IN_PROGRESS' ||
          c.status === 'INSPECTION_LOCKED' ||
          c.status === 'DECISION_PENDING',
      ).length,
      escalations: devStore.escalations.filter((e) => !e.acknowledged).length,
      unlinkedEmployers: all.filter((c) => !c.verifiedEmployerId).length,
    };

    const companyMap = new Map<string, { name: string; count: number }>();
    all.forEach((c) => {
      if (c.submittingCompanyId && c.submittingCompanyName) {
        const prev = companyMap.get(c.submittingCompanyId);
        companyMap.set(c.submittingCompanyId, {
          name: c.submittingCompanyName,
          count: (prev?.count ?? 0) + 1,
        });
      }
    });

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
    if (query.verifiedEmployerId && query.verifiedEmployerId !== 'ALL') {
      filtered = filtered.filter((c) => c.verifiedEmployerId === query.verifiedEmployerId);
    }
    if (query.submittingCompanyId && query.submittingCompanyId !== 'ALL') {
      filtered = filtered.filter((c) => c.submittingCompanyId === query.submittingCompanyId);
    }

    const start = query.page * query.pageSize;
    return createFixtureEnvelope('A31', {
      metrics,
      queue: {
        items: filtered.slice(start, start + query.pageSize).map(cloneSerbiaCase),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      },
      employers: devStore.verifiedEmployers.map((e) => ({
        ...e,
        linkedCaseCount: devStore.serbiaCases.filter((c) => c.verifiedEmployerId === e.employerId).length,
      })),
      companies: Array.from(companyMap.entries()).map(([id, info]) => ({
        id,
        name: info.name,
        count: info.count,
      })),
    });
  },

  /** A17 / A79 — Get Serbia Case Detail */
  async getSerbiaCase(caseId: string): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A79',
        method: 'GET',
        path: `/cases/${caseId}/inspection`,
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
      });
    }
    const found = devStore.serbiaCases.find((c) => c.caseId === caseId);
    if (!found) {
      throw new OwbdApiError({
        operationId: 'A79',
        code: 'NOT_FOUND',
        message: 'Authorized Serbia case was not found.',
      });
    }
    return createFixtureEnvelope('A79', cloneSerbiaCase(found));
  },

  /** A32 — Link verified Serbian employer backed by registry evidence */
  async linkVerifiedEmployer(params: {
    caseId: string;
    employerId: string;
    expectedRevision?: number;
    employerCheckId?: string;
    registryAuthority?: string;
    registryCode?: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A32',
        method: 'POST',
        path: `/rs/cases/${params.caseId}/link-employer`,
        expectedRevision: params.expectedRevision,
        body: {
          employerId: params.employerId,
          employerCheckId: params.employerCheckId,
          registryAuthority: params.registryAuthority,
          registryCode: params.registryCode,
        },
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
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
    target.verifiedEmployerRegistryCode = params.registryCode?.trim() || employer.registryCode;
    target.verifiedEmployerRegistryAuthority =
      params.registryAuthority?.trim() || employer.registryAuthority;
    target.employerCheckId = params.employerCheckId?.trim() || `ec-${Date.now().toString(36)}`;
    target.inspectionHeader.employerCheckId = target.employerCheckId;
    if (target.status === 'UNLINKED_EMPLOYER') {
      target.status = 'IN_PROCESSING';
    }
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Linked verified Serbian employer identity',
      targetReference: target.clientReference,
      summary: `Linked to ${employer.legalName} (${target.verifiedEmployerRegistryCode}) via check ${target.employerCheckId}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'EMPLOYER_VERIFICATION',
    });

    return createFixtureEnvelope('A32', cloneSerbiaCase(target));
  },

  /** A33 — Assign Serbia officer by duty (FM14 / K04) */
  async assignSerbiaDuty(params: {
    caseId: string;
    duty: SerbiaDutyCode;
    staffId: string;
    staffName: string;
    reason: string;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A33',
        method: 'POST',
        path: `/rs/cases/${params.caseId}/assign`,
        expectedRevision: params.expectedRevision,
        body: { duty: params.duty, staffId: params.staffId, reason: params.reason },
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A33', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    const reasonErr = validateMandatoryReason(params.reason, 8);
    if (reasonErr) {
      throw new OwbdApiError({ operationId: 'A33', code: 'VALIDATION_ERROR', message: reasonErr });
    }
    target.dutyAssignments[params.duty] = { staffId: params.staffId, staffName: params.staffName };
    if (params.duty === 'RS_INSPECTOR') {
      target.assigneeId = params.staffId;
      target.assigneeName = params.staffName;
    }
    target.revision += 1;

    appendAudit({
      category: 'REVIEW',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Assigned Serbia ${params.duty}`,
      targetReference: target.clientReference,
      summary: `Assigned ${params.staffName} (${params.duty}): ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'QUEUE_ASSIGNMENT',
    });

    return createFixtureEnvelope('A33', cloneSerbiaCase(target));
  },

  /** A34 — Start Serbia case processing & initialize inspection attempt */
  async startSerbiaProcessing(params: {
    caseId: string;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A34',
        method: 'POST',
        path: `/rs/cases/${params.caseId}/start`,
        expectedRevision: params.expectedRevision,
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A34', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (!target.verifiedEmployerId) {
      throw new OwbdApiError({
        operationId: 'A34',
        code: 'EMPLOYER_UNLINKED',
        message: 'Link a verified Serbian employer before starting inspection processing.',
      });
    }
    target.status = 'INSPECTION_IN_PROGRESS';
    if (target.inspectionAttempt === 0) {
      target.inspectionAttempt = 1;
      target.inspectionAttemptId = `att-${target.caseId}-1`;
    }
    target.allowedActions = [
      'CASE_VIEW',
      'RS_ASSIGN_OFFICER',
      'RS_MANAGE_SITE',
      'RS_REVISE_SITE',
      'BD_ISSUE_EVIDENCE_REQUEST',
      'RS_RESOLVE_REQUEST',
      'RS_EDIT_INSPECTION',
      'RS_LOCK_INSPECTION',
      'RS_SUBMIT_DECISION',
    ];
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Started Serbia case processing',
      targetReference: target.clientReference,
      summary: `Initialized inspection attempt #${target.inspectionAttempt}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'CASE_PROCESSING',
    });

    return createFixtureEnvelope('A34', cloneSerbiaCase(target));
  },

  /** A35 — Create separate versioned workplace or accommodation site record */
  async addSerbiaSiteRecord(params: {
    caseId: string;
    expectedRevision: number;
    siteType: SiteRecord['siteType'];
    address: string;
    municipality: string;
    capacityCount: number;
    provenance?: string;
    accessStatus: SiteRecord['accessStatus'];
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A35',
        method: 'POST',
        path: `/rs/cases/${params.caseId}/sites`,
        expectedRevision: params.expectedRevision,
        body: stripActorPayload(params),
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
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
        message: 'Site records cannot be modified after inspection lock. Initiate reinspection first.',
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
      provenance: params.provenance?.trim() || 'Field Officer Site Declaration',
      accessStatus: params.accessStatus,
      updatedAt: new Date().toISOString(),
    };
    target.sites.push(newSite);
    if (params.siteType === 'WORKPLACE' && !target.inspectionHeader.workplaceSiteId) {
      target.inspectionHeader.workplaceSiteId = newSite.siteId;
    }
    if (params.siteType === 'ACCOMMODATION' && !target.inspectionHeader.accommodationSiteId) {
      target.inspectionHeader.accommodationSiteId = newSite.siteId;
    }
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Added ${params.siteType.toLowerCase()} site version`,
      targetReference: target.clientReference,
      summary: `${params.siteType} v${nextVersion} at ${newSite.address}, ${newSite.municipality}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'SITE_MANAGEMENT',
    });

    return createFixtureEnvelope('A35', cloneSerbiaCase(target));
  },

  /** A84 — Create successor site version without overwriting prior versions */
  async reviseSerbiaSiteRecord(params: {
    caseId: string;
    siteId: string;
    address: string;
    municipality: string;
    capacityCount: number;
    provenance: string;
    accessStatus: SiteRecord['accessStatus'];
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A84',
        method: 'POST',
        path: `/rs/cases/${params.caseId}/sites/${params.siteId}/revise`,
        expectedRevision: params.expectedRevision,
        body: stripActorPayload(params),
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    const source = target?.sites.find((s) => s.siteId === params.siteId);
    if (!target || !source) {
      throw new OwbdApiError({ operationId: 'A84', code: 'NOT_FOUND', message: 'Site record not found.' });
    }
    const maxVersion = Math.max(
      ...target.sites.filter((s) => s.siteType === source.siteType).map((s) => s.version),
    );
    const successor: SiteRecord = {
      siteId: `site-rev-${Date.now().toString(36)}`,
      siteType: source.siteType,
      version: maxVersion + 1,
      lockedByInspection: false,
      address: params.address.trim(),
      municipality: params.municipality.trim(),
      capacityCount: params.capacityCount,
      provenance: params.provenance.trim() || 'Authorized Site Revision',
      accessStatus: params.accessStatus,
      updatedAt: new Date().toISOString(),
    };
    target.sites.push(successor);
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Created successor ${source.siteType.toLowerCase()} site version`,
      targetReference: target.clientReference,
      summary: `Revised ${source.siteId} (v${source.version}) → ${successor.siteId} (v${successor.version}) preserving prior snapshot.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'SITE_MANAGEMENT',
    });

    return createFixtureEnvelope('A84', cloneSerbiaCase(target));
  },

  /** A37 — Save inspection header (FM16), 30 criteria (FM17), and evidence bundle (FM18) */
  async saveInspectionCriteria(params: {
    caseId: string;
    attemptId?: string;
    expectedRevision: number;
    criteria: InspectionCriterionRecord[];
    header?: InspectionHeaderRecord;
    evidence?: InspectionEvidenceBundle;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    const attemptId = params.attemptId ?? params.caseId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A37',
        method: 'PATCH',
        path: `/inspections/${attemptId}`,
        expectedRevision: params.expectedRevision,
        body: {
          header: params.header,
          criteria: params.criteria,
          evidence: params.evidence,
        },
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
      });
    }

    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A37', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (target.inspectionLocked) {
      throw new OwbdApiError({
        operationId: 'A37',
        code: 'LOCKED_INSPECTION',
        message: 'Locked inspections cannot be edited directly. Initiate an authorized reinspection.',
      });
    }
    target.inspectionCriteria = params.criteria.map((c) => ({ ...c }));
    if (params.header) {
      target.inspectionHeader = { ...params.header };
    }
    if (params.evidence) {
      target.inspectionEvidence = {
        ...params.evidence,
        workplacePhotos: params.evidence.workplacePhotos.map((p) => ({ ...p })),
        accommodationPhotos: params.evidence.accommodationPhotos.map((p) => ({ ...p })),
      };
    }
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Saved inspection draft (header, 30 criteria & evidence)',
      targetReference: target.clientReference,
      summary: `Updated inspection attempt #${target.inspectionAttempt}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'FIELD_INSPECTION',
    });

    return createFixtureEnvelope('A37', cloneSerbiaCase(target));
  },

  /** A38 — Record separate FM19 area site access event & actual Europe/Belgrade visit time */
  async recordInspectionAccess(params: {
    caseId: string;
    attemptId?: string;
    area: InspectionAreaId;
    result: SiteAccessResult;
    actualVisitAt: string;
    note: string;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    const attemptId = params.attemptId ?? params.caseId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A38',
        method: 'POST',
        path: `/inspections/${attemptId}/access`,
        expectedRevision: params.expectedRevision,
        body: {
          area: params.area,
          result: params.result,
          actualVisitAt: params.actualVisitAt,
          note: params.note,
        },
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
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
        message: 'Locked inspection access records cannot be modified directly.',
      });
    }
    if (!params.actualVisitAt.trim()) {
      throw new OwbdApiError({
        operationId: 'A38',
        code: 'VALIDATION_ERROR',
        message: 'Actual visit date/time (Europe/Belgrade) is required.',
      });
    }
    if (params.result !== 'GRANTED' && params.note.trim().length < 8) {
      throw new OwbdApiError({
        operationId: 'A38',
        code: 'VALIDATION_ERROR',
        message: 'Document the obstacle when site access is Denied or Unconfirmed.',
      });
    }

    const idx = target.inspectionAccessEvents.findIndex((e) => e.area === params.area);
    const updated: InspectionAccessEventRecord = {
      area: params.area,
      result: params.result,
      actualVisitAt: params.actualVisitAt,
      note: params.note.trim(),
      recordedBy: params.actor.fullName,
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) {
      target.inspectionAccessEvents[idx] = updated;
    } else {
      target.inspectionAccessEvents.push(updated);
    }
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Recorded ${params.area.toLowerCase()} site access (${params.result})`,
      targetReference: target.clientReference,
      summary: `Visit time (Europe/Belgrade): ${params.actualVisitAt}. ${params.note.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'FIELD_INSPECTION',
    });

    return createFixtureEnvelope('A38', cloneSerbiaCase(target));
  },

  /** A40 — Lock validated 30-criterion inspection attempt */
  async lockInspection(params: {
    caseId: string;
    attemptId?: string;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    const attemptId = params.attemptId ?? params.caseId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A40',
        method: 'POST',
        path: `/inspections/${attemptId}/lock`,
        expectedRevision: params.expectedRevision,
        idempotencyKey: generateRequestKey('lock-insp'),
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
      });
    }

    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A40', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    const readiness = evaluateInspectionLockReadiness(
      target.inspectionCriteria,
      target.inspectionAccessEvents,
    );
    if (!readiness.canLock) {
      const msg =
        readiness.blockingAccessAreas.length > 0
          ? `Site access must be GRANTED with recorded visit time for: ${readiness.blockingAccessAreas.join(', ')}.`
          : `Cannot lock inspection: ${readiness.blockingCriteriaIds.length} criteria still require valid outcomes or supporting evidence.`;
      throw new OwbdApiError({
        operationId: 'A40',
        code: 'INCOMPLETE_INSPECTION',
        message: msg,
      });
    }

    target.inspectionLocked = true;
    target.status = 'DECISION_PENDING';
    target.revision += 1;
    target.sites = target.sites.map((s) => ({ ...s, lockedByInspection: true }));
    const sat = target.inspectionCriteria.filter((c) => c.outcome === 'SATISFACTORY').length;
    const unsat = target.inspectionCriteria.filter((c) => c.outcome === 'UNSATISFACTORY').length;
    const na = target.inspectionCriteria.filter((c) => c.outcome === 'NOT_APPLICABLE').length;
    const utv = target.inspectionCriteria.filter((c) => c.outcome === 'UNABLE_TO_VERIFY').length;
    target.autoApprovalEligible = sat === 30 && target.evidenceRequests.every((r) => r.status === 'RESOLVED');
    target.inspectionHistory.unshift({
      attemptId: target.inspectionAttemptId,
      attemptNumber: target.inspectionAttempt,
      inspectorName: params.actor.fullName,
      lockedAt: new Date().toISOString(),
      satisfactoryCount: sat,
      unsatisfactoryCount: unsat,
      notApplicableCount: na,
      unableToVerifyCount: utv,
    });
    if (!target.allowedActions.includes('RS_START_REINSPECTION')) {
      target.allowedActions.push('RS_START_REINSPECTION');
    }

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Locked validated inspection attempt',
      targetReference: target.clientReference,
      summary: `Locked attempt #${target.inspectionAttempt} (${sat} satisfactory, ${unsat} unsatisfactory, ${na} N/A, ${utv} unable to verify).`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'FIELD_INSPECTION',
    });

    return createFixtureEnvelope('A40', cloneSerbiaCase(target));
  },

  /** A41 — Initiate authorized reinspection attempt preserving predecessor locked history */
  async initiateReinspection(params: {
    caseId: string;
    attemptId?: string;
    expectedRevision: number;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    const attemptId = params.attemptId ?? params.caseId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A41',
        method: 'POST',
        path: `/inspections/${attemptId}/reinspect`,
        expectedRevision: params.expectedRevision,
        body: { reason: params.reason },
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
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

    if (target.inspectionHistory[0]) {
      target.inspectionHistory[0].reopenReason = params.reason.trim();
    }
    target.inspectionAttempt += 1;
    target.inspectionAttemptId = `att-${target.caseId}-${target.inspectionAttempt}`;
    target.inspectionLocked = false;
    target.status = 'INSPECTION_IN_PROGRESS';
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Initiated authorized reinspection',
      targetReference: target.clientReference,
      summary: `Opened inspection attempt #${target.inspectionAttempt} preserving locked history. Reason: ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'FIELD_INSPECTION',
    });

    return createFixtureEnvelope('A41', cloneSerbiaCase(target));
  },

  /** A42 — Submit individual case decision (FM20 / FM21) */
  async submitSerbiaDecision(params: {
    caseId: string;
    expectedRevision: number;
    outcome: DecisionOutcome;
    verificationResultLabel?: string;
    reason: string;
    explanationEn: string;
    explanationBn: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A42',
        method: 'POST',
        path: '/decisions',
        expectedRevision: params.expectedRevision,
        idempotencyKey: generateRequestKey('decision'),
        body: stripActorPayload(params),
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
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
      params.outcome !== 'APPROVED' &&
      (params.explanationEn.trim().length < 10 || params.explanationBn.trim().length < 10)
    ) {
      throw new OwbdApiError({
        operationId: 'A42',
        code: 'BILINGUAL_EXPLANATION_REQUIRED',
        message: 'Negative or follow-up outcomes require publishable explanations in both English and Bengali.',
      });
    }

    target.decisionOutcome = params.outcome;
    target.verificationResultLabel =
      params.verificationResultLabel?.trim() ||
      (params.outcome === 'APPROVED' ? 'Verified Satisfactory' : 'Verification Not Approved');
    target.decisionReason = params.reason.trim();
    target.decisionCommittedAt = new Date().toISOString();
    target.reportPublishableExplanationEn = params.explanationEn.trim();
    target.reportPublishableExplanationBn = params.explanationBn.trim();
    target.reportId = target.reportId ?? `rpt-${target.caseId}-v${Math.max(1, target.reportVersion)}`;
    target.reportReference = target.reportReference ?? `RPT-RS-${target.clientReference.slice(-4)}-V1`;
    target.reportRendered = false;
    target.status = 'DECIDED';
    (['RS_RENDER_REPORT', 'RS_RELEASE_REPORT'] as const).forEach((code) => {
      if (!target.allowedActions.includes(code)) {
        target.allowedActions.push(code);
      }
    });
    target.revision += 1;

    appendAudit({
      category: 'DECISION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Submitted individual case decision',
      targetReference: target.clientReference,
      summary: `Decision ${params.outcome} bound to locked inspection attempt #${target.inspectionAttempt}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'CASE_DECISION',
    });

    return createFixtureEnvelope('A42', cloneSerbiaCase(target));
  },

  /** A44 — Veto positive-only automated approval evaluation */
  async vetoAutoApproval(params: {
    caseId: string;
    expectedRevision?: number;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A44',
        method: 'POST',
        path: `/decisions/${params.caseId}/veto`,
        expectedRevision: params.expectedRevision,
        body: { reason: params.reason },
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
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
      action: 'Vetoed automated approval evaluation',
      targetReference: target.clientReference,
      summary: params.reason.trim(),
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'CASE_DECISION',
    });

    return createFixtureEnvelope('A44', cloneSerbiaCase(target));
  },

  /** A45 — Trigger backend rendering of canonical EN/BN verification report */
  async renderSerbiaReport(params: {
    caseId: string;
    expectedRevision?: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A45',
        method: 'POST',
        path: '/reports/render',
        expectedRevision: params.expectedRevision,
        idempotencyKey: generateRequestKey('render-rpt'),
        body: { caseId: params.caseId },
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A45', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (!target.decisionOutcome) {
      throw new OwbdApiError({
        operationId: 'A45',
        code: 'DECISION_REQUIRED',
        message: 'Commit a case decision before rendering the verification report.',
      });
    }
    target.reportVersion = Math.max(1, target.reportVersion);
    target.reportId = target.reportId ?? `rpt-${target.caseId}-v${target.reportVersion}`;
    target.reportReference =
      target.reportReference ?? `RPT-RS-${target.clientReference.slice(-4)}-V${target.reportVersion}`;
    target.reportContentHash = `sha256:${Math.random().toString(16).slice(2, 18)}`;
    target.reportRendered = true;
    target.revision += 1;

    appendAudit({
      category: 'REPORT',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Rendered canonical EN/BN verification report',
      targetReference: target.clientReference,
      summary: `Rendered ${target.reportReference} (${target.reportContentHash}).`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'REPORT_RELEASE',
    });

    return createFixtureEnvelope('A45', cloneSerbiaCase(target));
  },

  /** A47 / A48 — Release (idempotent) or withdraw canonical verification report */
  async setReportReleaseState(params: {
    caseId: string;
    reportId?: string;
    expectedRevision?: number;
    release: boolean;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    const operationId = params.release ? 'A47' : 'A48';
    const reportId = params.reportId ?? params.caseId;
    if (!isFixtureMode()) {
      if (params.release) {
        return executeConnectedRequest({
          operationId: 'A47',
          method: 'POST',
          path: `/reports/${reportId}/release`,
          expectedRevision: params.expectedRevision,
          idempotencyKey: `release-${reportId}-rev-${params.expectedRevision ?? 0}`,
          body: { reason: params.reason },
          responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
        });
      }
      return executeConnectedRequest({
        operationId: 'A48',
        method: 'POST',
        path: `/reports/${reportId}/withdraw`,
        expectedRevision: params.expectedRevision,
        body: { reason: params.reason },
        responseValidator: validateSerbiaCasePayload<SerbiaCaseRecord>,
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
    target.reportWithdrawn = !params.release;
    target.reportWithdrawalReason = !params.release ? params.reason.trim() : undefined;
    target.status = params.release ? 'REPORT_RELEASED' : 'DECIDED';
    if (params.release) {
      (['RS_WITHDRAW_REPORT', 'RS_RETRY_DISTRIBUTION'] as const).forEach((code) => {
        if (!target.allowedActions.includes(code)) {
          target.allowedActions.push(code);
        }
      });
    } else if (!target.allowedActions.includes('RS_RELEASE_REPORT')) {
      target.allowedActions.push('RS_RELEASE_REPORT');
    }

    if (params.release && target.distributions.length === 0) {
      target.distributions = OW14_FIVE_DESTINATIONS.map((dest, idx) => ({
        deliveryId: `dlv-${Date.now().toString(36)}-${idx}`,
        recipientCategory: dest,
        reportVersion: Math.max(1, target.reportVersion),
        status: 'DELIVERED_SIMULATED',
        updatedAt: new Date().toISOString(),
        simulatedChannel: dest === 'BD_MINISTRY' || dest === 'BMET',
      }));
    } else {
      target.distributions = target.distributions.map((d) => ({
        ...d,
        status: params.release ? 'DELIVERED_SIMULATED' : 'WITHDRAWN',
        updatedAt: new Date().toISOString(),
      }));
    }
    target.revision += 1;

    appendAudit({
      category: 'REPORT',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: params.release ? 'Released canonical verification report' : 'Withdrew released verification report',
      targetReference: target.clientReference,
      summary: params.release
        ? `Released ${target.reportReference} (${target.reportContentHash}) to five authorized destinations.`
        : `Report withdrawn. Reason: ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'REPORT_RELEASE',
    });

    return createFixtureEnvelope(operationId, cloneSerbiaCase(target));
  },

  /** A52 — Retry eligible failed report delivery */
  async retryReportDistribution(params: {
    caseId: string;
    deliveryId: string;
    expectedRevision?: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<ReportDistributionRecord>> {
    if (!isFixtureMode()) {
      let revision = params.expectedRevision;
      if (revision === undefined) {
        const ledger = await adminApi.getCaseDistribution(params.caseId);
        const delivery = ledger.data?.find((entry) => entry.deliveryId === params.deliveryId);
        if (!delivery || delivery.status !== 'FAILED') {
          throw new OwbdApiError({ operationId: 'A52', code: 'NOT_ELIGIBLE', message: 'Only a current failed delivery can be retried.' });
        }
        revision = delivery.revision;
      }
      if (!Number.isSafeInteger(revision) || (revision as number) < 1) {
        throw new OwbdApiError({ operationId: 'A52', code: 'NOT_ELIGIBLE', message: 'A current delivery revision is required.' });
      }
      const requestKey = generateRequestKey('retry-dist');
      return executeConnectedRequest({
        operationId: 'A52',
        method: 'POST',
        path: `/distribution/${params.deliveryId}/retry`,
        body: { expectedVersion: revision, requestKey },
        idempotencyKey: requestKey,
        responseValidator: validateDeliveryRetryPayload,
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
      action: 'Queued eligible failed delivery retry',
      targetReference: target.clientReference,
      summary: `Re-queued simulated delivery for recipient ${delivery.recipientCategory}.`,
      purposeScope: 'DELIVERY_MONITORING',
    });

    return createFixtureEnvelope('A52', { ...delivery });
  },

  /** A53 — Dedicated Escalation & Aging Register */
  async getEscalations(params?: {
    agingBand?: string;
    acknowledged?: 'ALL' | 'OPEN' | 'ACKNOWLEDGED';
    locale?: string;
  }): Promise<ApiEnvelope<EscalationTaskRecord[]>> {
    if (!isFixtureMode()) {
      const baseQuery = new URLSearchParams({ locale: toApiLocale(params?.locale), sort: 'OLDEST', limit: '50' });
      if (params?.agingBand && params.agingBand !== 'ALL') {
        const ageCode = params.agingBand === 'RED_15_30' ? 'RED' : params.agingBand === 'ESCALATED_31_PLUS' ? 'ESCALATED' : params.agingBand;
        baseQuery.set('ageBand', ageCode);
      }
      if (params?.acknowledged && params.acknowledged !== 'ALL') baseQuery.set('acknowledged', String(params.acknowledged === 'ACKNOWLEDGED'));
      const response = await collectCursorPages('A53', (cursor) => {
        const qs = new URLSearchParams(baseQuery);
        if (cursor) qs.set('cursor', cursor);
        return executeConnectedRequest<CursorPage<CanonicalEscalationTaskView>>({
          operationId: 'A53',
          method: 'GET',
          path: `/escalations?${qs.toString()}`,
          responseValidator: validateEscalationListPayload<CursorPage<CanonicalEscalationTaskView>>,
        });
      });
      const items = (response.data?.items ?? []).map((row): EscalationTaskRecord => ({
        taskId: row.taskId,
        caseId: row.caseId,
        clientReference: row.caseRef,
        caseRef: row.caseRef,
        office: 'RS',
        firstReceiptAt: row.firstReceivedAt,
        ageDays: row.ageDays,
        agingBand: row.ageDays <= 9 ? 'YELLOW_1_9' : row.ageDays <= 14 ? 'ORANGE_10_14' : row.ageDays <= 30 ? 'RED_15_30' : 'ESCALATED_31_PLUS',
        dueAt: row.dueAt,
        officeId: row.officeId,
        status: row.status,
        acknowledged: row.status === 'ACKNOWLEDGED' || Boolean(row.acknowledgedAt),
        acknowledgedAt: row.acknowledgedAt,
        allowedActions: row.allowedActions,
        revision: row.revision,
      }));
      return { ...response, data: items };
    }
    let items = [...devStore.escalations];
    if (params?.agingBand && params.agingBand !== 'ALL') {
      items = items.filter((e) => e.agingBand === params.agingBand);
    }
    if (params?.acknowledged === 'OPEN') {
      items = items.filter((e) => !e.acknowledged);
    } else if (params?.acknowledged === 'ACKNOWLEDGED') {
      items = items.filter((e) => e.acknowledged);
    }
      return createFixtureEnvelope(
      'A53',
      items.map((e) => ({ ...e, allowedActions: e.acknowledged ? [] : ['A54'] })),
    );
  },

  /** A54 — Acknowledge escalation task with optimistic revision check */
  async acknowledgeEscalation(params: {
    taskId: string;
    expectedRevision: number;
    note?: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<EscalationTaskRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A54',
        method: 'POST',
        path: `/escalations/${params.taskId}/ack`,
        expectedRevision: params.expectedRevision,
        body: { note: params.note },
        responseValidator: validateEscalationTaskPayload<EscalationTaskRecord>,
      });
    }
    const target = devStore.escalations.find((e) => e.taskId === params.taskId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A54', code: 'NOT_FOUND', message: 'Escalation task not found.' });
    }
    if (target.revision !== params.expectedRevision) {
      throw new OwbdApiError({
        operationId: 'A54',
        code: 'STALE_REVISION',
        message: 'Escalation revision changed on the server. Refresh and try again.',
      });
    }
    target.acknowledged = true;
    target.acknowledgedBy = params.actor.fullName;
    target.acknowledgedAt = new Date().toISOString();
    target.revision += 1;

    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Acknowledged escalation task',
      targetReference: target.clientReference,
      summary: `Acknowledged ${target.taskId} (${target.agingBand}). ${params.note?.trim() ?? ''}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'ESCALATION_OVERSIGHT',
    });

    return createFixtureEnvelope('A54', { ...target });
  },

  // =========================================================================
  // B04 — Super Admin Governance, Corrections, Policies, Reference, CMS & Audit
  // (A56, A57, A58, OW13-A10, A59, A60, A62, A63, A64, A67)
  // =========================================================================

  /** SC44 — Super Admin Operations Overview */
  async getSuperAdminOverview(locale?: string): Promise<
    ApiEnvelope<{
      metrics: SuperAdminMetrics;
      escalations: EscalationTaskRecord[];
      recentAudit: AuditActivityRecord[];
      failedDeliveries: Array<{
        caseId: string;
        clientReference: string;
        deliveryId: string;
        recipientCategory: string;
        failureReason?: string;
      }> | null;
    }>
  > {
    if (!isFixtureMode()) {
      const [escalationResponse, auditResponse, policyRegisters, retentionRegister] = await Promise.all([
        adminApi.getEscalations({ acknowledged: 'ALL', locale }),
        adminApi.getAuditActivity({ purpose: 'SUPER_ADMIN_OVERVIEW', locale }),
        Promise.all((['fees', 'approval', 'settings'] as const).map((kind) => getAdminConfigRecords(kind, locale))),
        getAdminConfigRecords('retention', locale),
      ]);
      const escalations = escalationResponse.data ?? [];
      const recentAudit = auditResponse.data ?? [];
      const activePolicyVersions = [
        ...policyRegisters.flatMap((response) => response.data?.items ?? []),
        ...(retentionRegister.data?.items ?? []),
      ].filter((row) => row.status === 'ACTIVE').length;
      const retentionPendingReview = (retentionRegister.data?.items ?? []).filter((row) => row.status !== 'ACTIVE').length;
      return {
        ok: true,
        operationId: 'A67',
        requestId: auditResponse.requestId,
        timestamp: auditResponse.timestamp,
        data: {
          metrics: {
            activeCases: null,
            pendingTasks: null,
            escalations: escalations.length,
            failedDeliveries: null,
            activePolicyVersions,
            retentionPendingReview,
          },
          escalations,
          recentAudit,
          failedDeliveries: null,
        },
      };
    }

    const failedDeliveries: Array<{
      caseId: string;
      clientReference: string;
      deliveryId: string;
      recipientCategory: string;
      failureReason?: string;
    }> = [];
    devStore.serbiaCases.forEach((c) => {
      c.distributions
        .filter((d) => d.status === 'FAILED')
        .forEach((d) => {
          failedDeliveries.push({
            caseId: c.caseId,
            clientReference: c.clientReference,
            deliveryId: d.deliveryId,
            recipientCategory: d.recipientCategory,
            failureReason: d.failureReason,
          });
        });
    });

    const metrics: SuperAdminMetrics = {
      activeCases: devStore.bangladeshApps.length + devStore.serbiaCases.length,
      pendingTasks:
        devStore.bangladeshApps.filter(
          (a) => a.reviewStatus !== 'TRANSFERRED' && a.reviewStatus !== 'CANCELLED_DRAFT',
        ).length + devStore.serbiaCases.filter((c) => c.status !== 'REPORT_RELEASED').length,
      escalations: devStore.escalations.filter((e) => !e.acknowledged).length,
      failedDeliveries: failedDeliveries.length,
      activePolicyVersions: devStore.policies.filter((p) => p.status === 'ACTIVE').length,
      retentionPendingReview: devStore.policies.filter(
        (p) => p.category === 'RETENTION' && p.status !== 'ACTIVE',
      ).length,
    };

    return createFixtureEnvelope('A67', {
      metrics,
      escalations: devStore.escalations.map((e) => ({ ...e })),
      recentAudit: devStore.auditActivities.slice(0, 6),
      failedDeliveries,
    });
  },

  /** SC42 / A67 — Staff and Company Representatives */
  async getStaffAndCompanyAccess(): Promise<
    ApiEnvelope<{
      staff: StaffAccountRecord[];
      companyReps: CompanyRepresentativeRecord[] | null;
    }>
  > {
    if (!isFixtureMode()) {
      const response = await getAdminConfigRecords('staff');
      const staff = response.data!.items.map((record): StaffAccountRecord => {
        const office = requiredAdminField(record, 'F-0540');
        const role = requiredAdminField(record, 'F-0541');
        if (!['BD', 'RS', 'GLOBAL'].includes(office) || !['BD_INTAKE', 'BD_REVIEWER', 'BD_LEAD', 'RS_INTAKE', 'RS_INSPECTOR', 'RS_DECIDER', 'RS_FINAL', 'RS_RELEASER', 'RS_LEAD', 'SUPER_ADMIN'].includes(role)) {
          throw new OwbdApiError({ operationId: 'A67', code: 'INVALID_RESPONSE_SCHEMA', message: 'The service returned an unsupported staff office or role code.' });
        }
        if (!['ACTIVE', 'PENDING', 'REVOKED'].includes(record.status)) {
          throw new OwbdApiError({ operationId: 'A67', code: 'INVALID_RESPONSE_SCHEMA', message: 'The service returned an unsupported staff lifecycle status.' });
        }
        return {
          staffId: record.recordId,
          employeeId: requiredAdminField(record, 'F-0537'),
          fullName: requiredAdminField(record, 'F-0538'),
          email: requiredAdminField(record, 'F-0539'),
          office: office as OfficeCode,
          role: role as StaffRole,
          status: record.status as StaffAccountRecord['status'],
          revision: record.revision,
          allowedActions: record.allowedActions,
        };
      });
      return { ...response, data: { staff, companyReps: null } };
    }
    return createFixtureEnvelope('A67', {
      staff: devStore.staffAccounts.map((s) => ({ ...s, allowedActions: ['A58'] })),
      companyReps: devStore.companyReps.map((c) => ({ ...c })),
    });
  },

  /** A58 — Create new staff assignment (FM26) */
  async createStaffAccount(params: {
    employeeId: string;
    fullName: string;
    email: string;
    office: OfficeCode;
    role: StaffRole;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<StaffAccountRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A58',
        method: 'POST',
        path: '/admin/access/new',
        body: stripActorPayload(params),
        responseValidator: validateStaffAccountPayload<StaffAccountRecord>,
      });
    }
    const reasonErr = validateMandatoryReason(params.reason, 10);
    if (reasonErr || !params.employeeId.trim() || !params.fullName.trim() || !params.email.includes('@')) {
      throw new OwbdApiError({
        operationId: 'A58',
        code: 'VALIDATION_ERROR',
        message: reasonErr ?? 'Employee ID, full name, valid email, office, and role are required.',
      });
    }
    const created: StaffAccountRecord = {
      staffId: `stf-${Date.now().toString(36)}`,
      employeeId: params.employeeId.trim().toUpperCase(),
      fullName: params.fullName.trim(),
      email: params.email.trim().toLowerCase(),
      office: params.office,
      role: params.role,
      status: 'PENDING',
      revision: 1,
      updatedAt: new Date().toISOString(),
      lastActionReason: params.reason.trim(),
    };
    devStore.staffAccounts.unshift(created);
    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Created staff assignment',
      targetReference: created.staffId,
      summary: `${created.fullName} (${created.employeeId}) assigned ${created.role} in ${created.office}.`,
      revisionLabel: 'Rev 1',
      purposeScope: 'ACCESS_GOVERNANCE',
    });
    return createFixtureEnvelope('A58', { ...created });
  },

  /** A58 — Update staff status, office, or role with mandatory reason and no self-escalation */
  async updateStaffAccess(params: {
    staffId: string;
    nextStatus: StaffAccountRecord['status'];
    nextRole?: StaffRole;
    nextOffice?: OfficeCode;
    expectedRevision: number;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<StaffAccountRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A58',
        method: 'POST',
        path: `/admin/access/${params.staffId}`,
        expectedRevision: params.expectedRevision,
        body: stripActorPayload(params),
        responseValidator: validateStaffAccountPayload<StaffAccountRecord>,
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
    if (params.nextRole) target.role = params.nextRole;
    if (params.nextOffice) target.office = params.nextOffice;
    target.lastActionReason = params.reason.trim();
    target.revision += 1;
    target.updatedAt = new Date().toISOString();

    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Updated staff access to ${params.nextStatus}`,
      targetReference: target.staffId,
      summary: `${target.fullName} (${target.role} / ${target.office}): ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'ACCESS_GOVERNANCE',
    });

    return createFixtureEnvelope('A58', { ...target });
  },

  /** OW13-A10 — Authorized company representative recovery or revocation */
  async recoverCompanyRepresentative(params: {
    membershipId: string;
    companyId?: string;
    action?: 'RECOVER' | 'REVOKE';
    newRepresentativeName: string;
    newRepresentativeEmail: string;
    authorityEvidenceRef: string;
    reason: string;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<CompanyRepresentativeRecord>> {
    const companyId = params.companyId ?? params.membershipId;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'OW13-A10',
        method: 'POST',
        path: `/companies/${companyId}/membership/action`,
        expectedRevision: params.expectedRevision,
        body: stripActorPayload(params),
        responseValidator: validateCompanyRepresentativePayload<CompanyRepresentativeRecord>,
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
    if (params.action === 'REVOKE') {
      target.status = 'REVOKED';
    } else {
      target.status = 'ACTIVE';
      target.activeRepresentativeName = params.newRepresentativeName.trim();
      target.activeRepresentativeEmail = params.newRepresentativeEmail.trim();
    }
    target.revision += 1;
    target.updatedAt = new Date().toISOString();

    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action:
        params.action === 'REVOKE'
          ? 'Revoked company representative membership'
          : 'Recovered authorized company representative',
      targetReference: target.registrationCode,
      summary: `Authority evidence ${params.authorityEvidenceRef.trim()}: ${params.reason.trim()}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'COMPANY_MEMBERSHIP',
    });

    return createFixtureEnvelope('OW13-A10', { ...target });
  },

  /** Fetch locked cases eligible for allowlisted correction + correction revision history */
  async getCorrectionsWorkspace(): Promise<
    ApiEnvelope<{
      lockedCases: Array<{
        caseId: string;
        reference: string;
        applicantName: string;
        passportNumber: string;
        employerDeclaredName: string;
        revision: number;
      }>;
      history: CorrectionHistoryRecord[];
    }>
  > {
    if (!isFixtureMode()) {
      throw new OwbdApiError({
        operationId: 'A56',
        code: 'UNAVAILABLE',
        message: 'The current authoritative API does not expose a correction work queue or correction history register.',
      });
    }
    return createFixtureEnvelope('A67', {
      lockedCases: devStore.bangladeshApps
        .filter((a) => a.locked)
        .map((a) => ({
          caseId: a.caseId,
          reference: a.reference,
          applicantName: a.applicantName,
          passportNumber: a.passportNumber,
          employerDeclaredName: a.employerDeclaredName,
          revision: a.revision,
        })),
      history: devStore.correctionHistory.map((h) => ({ ...h })),
    });
  },

  /** A56 — Preview allowlisted correction on locked record (FM22) */
  async previewCorrection(params: {
    recordId?: string;
    caseReference: string;
    fieldId: string;
    afterValue: string;
  }): Promise<ApiEnvelope<CorrectionPreviewResult>> {
    const recordId = params.recordId ?? params.caseReference;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A56',
        method: 'POST',
        path: `/admin/corrections/${recordId}/preview`,
        body: params,
        responseValidator: validateCorrectionPreviewPayload<CorrectionPreviewResult>,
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

    const fieldLabel =
      params.fieldId === 'passportNumber'
        ? 'Passport Number (F-0018)'
        : params.fieldId === 'employerDeclaredName'
          ? 'Declared Employer Name (F-0091)'
          : 'Applicant Full Name (F-0005/F-0003)';

    const impactClass: CorrectionPreviewResult['impactClass'] =
      params.fieldId === 'passportNumber'
        ? 'HIGH_REPORT_REISSUE'
        : params.fieldId === 'employerDeclaredName'
          ? 'MODERATE_REVIEW_SYNC'
          : 'LOW_METADATA';

    const previewDigest = `sha256:${Math.abs(
      Array.from(`${bdMatch.reference}:${params.fieldId}:${params.afterValue}`).reduce(
        (acc, ch) => acc * 31 + ch.charCodeAt(0),
        7,
      ),
    ).toString(16)}`;

    return createFixtureEnvelope('A56', {
      recordId: bdMatch.caseId,
      caseReference: bdMatch.reference,
      recordType: 'APPLICATION_SNAPSHOT',
      currentRevision: bdMatch.revision,
      previewDigest,
      fieldId: params.fieldId,
      fieldLabel,
      beforeValue,
      afterValue: params.afterValue.trim(),
      impactClass,
      serverDerivedImpacts: [
        'Creates new immutable revision without mutating prior snapshot.',
        `Impact classification: ${impactClass}.`,
        'Preserves committed payment receipt and fee policy version.',
        bdMatch.transferReference
          ? 'Notifies Serbia Office of allowlisted metadata correction.'
          : 'Remains in Bangladesh Office scope prior to transfer.',
      ],
    });
  },

  /** A57 — Commit allowlisted correction bound to preview digest and mandatory reason */
  async commitCorrection(params: {
    recordId?: string;
    caseReference: string;
    fieldId: string;
    afterValue: string;
    expectedRevision: number;
    previewDigest: string;
    reason: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<{ committedRevision: number; caseReference: string }>> {
    const recordId = params.recordId ?? params.caseReference;
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A57',
        method: 'POST',
        path: `/admin/corrections/${recordId}/revise`,
        expectedRevision: params.expectedRevision,
        idempotencyKey: generateRequestKey('commit-cor'),
        body: stripActorPayload(params),
        responseValidator: validateCorrectionCommitPayload<{ committedRevision: number; caseReference: string }>,
      });
    }

    const reasonErr = validateMandatoryReason(params.reason, 12);
    if (reasonErr) {
      throw new OwbdApiError({ operationId: 'A57', code: 'VALIDATION_ERROR', message: reasonErr });
    }
    const bdMatch = devStore.bangladeshApps.find((a) => a.reference === params.caseReference);
    if (!bdMatch) {
      throw new OwbdApiError({ operationId: 'A57', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (bdMatch.revision !== params.expectedRevision) {
      throw new OwbdApiError({
        operationId: 'A57',
        code: 'STALE_REVISION',
        message: 'Record revision changed since preview. Generate a new preview before committing.',
      });
    }

    const beforeValue =
      params.fieldId === 'passportNumber'
        ? bdMatch.passportNumber
        : params.fieldId === 'employerDeclaredName'
          ? bdMatch.employerDeclaredName
          : bdMatch.applicantName;

    if (params.fieldId === 'passportNumber') {
      bdMatch.passportNumber = params.afterValue.trim().toUpperCase();
    } else if (params.fieldId === 'employerDeclaredName') {
      bdMatch.employerDeclaredName = params.afterValue.trim();
    } else {
      bdMatch.applicantName = params.afterValue.trim();
    }
    bdMatch.revision += 1;

    devStore.correctionHistory.unshift({
      correctionId: `cor-${Date.now().toString(36)}`,
      caseReference: bdMatch.reference,
      fieldId: params.fieldId,
      beforeValue,
      afterValue: params.afterValue.trim(),
      committedRevision: bdMatch.revision,
      previewDigest: params.previewDigest,
      reason: params.reason.trim(),
      actorName: params.actor.fullName,
      committedAt: new Date().toISOString(),
    });

    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Committed allowlisted locked-record correction',
      targetReference: bdMatch.reference,
      summary: `Revised ${params.fieldId} (${params.previewDigest}): ${params.reason.trim()}`,
      revisionLabel: `Rev ${bdMatch.revision}`,
      purposeScope: 'LOCKED_CORRECTION',
    });

    return createFixtureEnvelope('A57', {
      committedRevision: bdMatch.revision,
      caseReference: bdMatch.reference,
    });
  },

  /** SC46-SC49 / A67 — Governance Policies, Calendars, Reference Data & Bilingual CMS */
  async getGovernanceConfiguration(locale?: string): Promise<
    ApiEnvelope<{
      policies: PolicyRecord[];
      calendars: WorkingCalendarRecord[];
      referenceDatasets: ReferenceDatasetRecord[];
      contentArticles: ContentArticleRecord[];
      canonicalRegisters?: Partial<Record<AdminConfigKind, AdminConfigRecordView[]>>;
    }>
  > {
    if (!isFixtureMode()) {
      const kinds: AdminConfigKind[] = ['fees', 'approval', 'calendar', 'reference', 'content', 'retention', 'settings'];
      const pages = await Promise.all(kinds.map((kind) => getAdminConfigRecords(kind, locale)));
      const canonicalRegisters: Partial<Record<AdminConfigKind, AdminConfigRecordView[]>> = {};
      kinds.forEach((kind, index) => {
        canonicalRegisters[kind] = pages[index]?.data?.items ?? [];
      });
      return {
        ok: true,
        operationId: 'A67',
        requestId: pages.at(-1)?.requestId ?? generateRequestKey('a67'),
        timestamp: pages.at(-1)?.timestamp ?? new Date().toISOString(),
        data: {
          policies: [],
          calendars: [],
          referenceDatasets: [],
          contentArticles: [],
          canonicalRegisters,
        },
      };
    }
    return createFixtureEnvelope('A67', {
      policies: devStore.policies.map((p) => ({ ...p })),
      calendars: devStore.calendars.map((c) => ({
        ...c,
        holidays: c.holidays.map((h) => ({ ...h })),
      })),
      referenceDatasets: devStore.referenceDatasets.map((r) => ({ ...r })),
      contentArticles: devStore.contentArticles.map((a) => ({ ...a })),
    });
  },

  /** A59 — Stage new typed policy version (FM23/FM24/FM30/FM31) */
  async stagePolicyVersion(params: {
    formId: PolicyRecord['formId'];
    category: PolicyRecord['category'];
    nameEn: string;
    nameBn: string;
    version: string;
    effectiveDate: string;
    summary: string;
    configFields?: Record<string, string>;
    actor: StaffSession;
  }): Promise<ApiEnvelope<PolicyRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A59',
        method: 'POST',
        path: '/admin/policies/new/version',
        body: stripActorPayload(params),
        responseValidator: validatePolicyRecordPayload<PolicyRecord>,
      });
    }
    if (!params.nameEn.trim() || !params.version.trim() || !params.effectiveDate.trim()) {
      throw new OwbdApiError({
        operationId: 'A59',
        code: 'VALIDATION_ERROR',
        message: 'Policy name, version label, and effective date are required.',
      });
    }
    const created: PolicyRecord = {
      policyId: `pol-${Date.now().toString(36)}`,
      formId: params.formId,
      category: params.category,
      nameEn: params.nameEn.trim(),
      nameBn: params.nameBn.trim() || params.nameEn.trim(),
      version: params.version.trim(),
      status: 'STAGED',
      effectiveDate: params.effectiveDate,
      summary: params.summary.trim(),
      configFields: params.configFields,
      revision: 1,
    };
    devStore.policies.unshift(created);
    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Staged ${params.category} policy ${created.version}`,
      targetReference: created.policyId,
      summary: created.summary,
      revisionLabel: 'Rev 1',
      purposeScope: 'POLICY_GOVERNANCE',
    });
    return createFixtureEnvelope('A59', { ...created });
  },

  /** A59 — Transition typed policy lifecycle */
  async transitionPolicyStatus(params: {
    policyId: string;
    nextStatus: PolicyLifecycleStatus;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<PolicyRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A59',
        method: 'POST',
        path: `/admin/policies/${params.policyId}/version`,
        expectedRevision: params.expectedRevision,
        body: { nextStatus: params.nextStatus },
        responseValidator: validatePolicyRecordPayload<PolicyRecord>,
      });
    }

    const target = devStore.policies.find((p) => p.policyId === params.policyId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A59', code: 'NOT_FOUND', message: 'Policy record not found.' });
    }
    target.status = params.nextStatus;
    target.revision += 1;

    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Transitioned ${target.category} policy to ${params.nextStatus}`,
      targetReference: target.version,
      summary: `${target.nameEn} (${target.formId}) updated to ${params.nextStatus}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'POLICY_GOVERNANCE',
    });

    return createFixtureEnvelope('A59', { ...target });
  },

  /** A59 — Manage Serbia Working Calendar (FM25): add holiday or publish version */
  async manageWorkingCalendar(params: {
    calendarId: string;
    action: 'ADD_HOLIDAY' | 'PUBLISH';
    holiday?: Omit<CalendarHolidayItem, 'holidayId'>;
    expectedRevision?: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<WorkingCalendarRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A59',
        method: 'POST',
        path: `/admin/policies/${params.calendarId}/version`,
        expectedRevision: params.expectedRevision,
        body: stripActorPayload(params),
        responseValidator: validateWorkingCalendarPayload<WorkingCalendarRecord>,
      });
    }
    const target = devStore.calendars.find((c) => c.calendarId === params.calendarId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A59', code: 'NOT_FOUND', message: 'Calendar not found.' });
    }
    if (params.expectedRevision !== undefined && target.revision !== params.expectedRevision) {
      throw new OwbdApiError({
        operationId: 'A59',
        code: 'STALE_REVISION',
        message: 'Working calendar revision changed on the server. Refresh and try again.',
      });
    }
    if (params.action === 'ADD_HOLIDAY' && params.holiday) {
      if (!params.holiday.date || !params.holiday.labelEn.trim()) {
        throw new OwbdApiError({
          operationId: 'A59',
          code: 'VALIDATION_ERROR',
          message: 'Holiday date and English label are required.',
        });
      }
      target.holidays.push({
        ...params.holiday,
        holidayId: `hol-${Date.now().toString(36)}`,
      });
      target.publishedHolidayCount = target.holidays.filter((h) => h.active).length;
    } else if (params.action === 'PUBLISH') {
      target.status = 'ACTIVE';
    }
    target.revision += 1;
    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action:
        params.action === 'PUBLISH'
          ? `Published working calendar ${target.version}`
          : `Updated calendar holiday in ${target.version}`,
      targetReference: target.version,
      summary: `${target.timezone} — ${target.publishedHolidayCount} active closures.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'CALENDAR_GOVERNANCE',
    });
    return createFixtureEnvelope('A59', {
      ...target,
      holidays: target.holidays.map((h) => ({ ...h })),
    });
  },

  /** A64 — Stage, publish, or retire verified reference dataset (FM28) */
  async manageReferenceDataset(params: {
    datasetId?: string;
    code?: string;
    nameEn?: string;
    nameBn?: string;
    version?: string;
    entryCount?: number;
    provenance?: string;
    effectiveDate?: string;
    nextStatus: ReferenceDatasetRecord['status'];
    actor: StaffSession;
  }): Promise<ApiEnvelope<ReferenceDatasetRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A64',
        method: 'POST',
        path: '/admin/reference',
        body: stripActorPayload(params),
        responseValidator: validateReferenceDatasetRecordPayload<ReferenceDatasetRecord>,
      });
    }
    if (params.datasetId) {
      const target = devStore.referenceDatasets.find((r) => r.datasetId === params.datasetId);
      if (!target) {
        throw new OwbdApiError({ operationId: 'A64', code: 'NOT_FOUND', message: 'Dataset not found.' });
      }
      target.status = params.nextStatus;
      target.revision += 1;
      appendAudit({
        category: 'GOVERNANCE',
        actorName: params.actor.fullName,
        actorRole: params.actor.activeRole,
        action: `Transitioned reference dataset to ${params.nextStatus}`,
        targetReference: target.code,
        summary: `${target.nameEn} (${target.version}) marked ${params.nextStatus}.`,
        revisionLabel: `Rev ${target.revision}`,
        purposeScope: 'REFERENCE_DATA',
      });
      return createFixtureEnvelope('A64', { ...target });
    }
    if (!params.code?.trim() || !params.nameEn?.trim() || !params.provenance?.trim()) {
      throw new OwbdApiError({
        operationId: 'A64',
        code: 'VALIDATION_ERROR',
        message: 'Dataset code, English name, and verified provenance source are required.',
      });
    }
    const created: ReferenceDatasetRecord = {
      datasetId: `ref-${Date.now().toString(36)}`,
      code: (params.code ?? 'CUSTOM_SET').trim().toUpperCase(),
      nameEn: (params.nameEn ?? '').trim(),
      nameBn: (params.nameBn ?? params.nameEn ?? '').trim(),
      version: (params.version ?? 'v1.0').trim(),
      entryCount: params.entryCount ?? 1,
      provenance: (params.provenance ?? 'Verified Official Registry').trim(),
      effectiveDate: params.effectiveDate ?? new Date().toISOString().slice(0, 10),
      status: params.nextStatus,
      verified: true,
      revision: 1,
    };
    devStore.referenceDatasets.unshift(created);
    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Staged reference dataset ${created.code}`,
      targetReference: created.code,
      summary: `${created.nameEn} (${created.version}) — provenance: ${created.provenance}.`,
      revisionLabel: 'Rev 1',
      purposeScope: 'REFERENCE_DATA',
    });
    return createFixtureEnvelope('A64', { ...created });
  },

  /** A63 — Create, edit, publish, or archive bilingual CMS content (FM29) */
  async saveOrTransitionContent(params: {
    contentId?: string;
    slug?: string;
    titleEn?: string;
    titleBn?: string;
    bodyEn?: string;
    bodyBn?: string;
    category?: string;
    sourceUrl?: string;
    nextStatus: ContentLifecycleStatus;
    actor: StaffSession;
  }): Promise<ApiEnvelope<ContentArticleRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A63',
        method: 'POST',
        path: '/admin/content',
        body: stripActorPayload(params),
        responseValidator: validateContentArticlePayload<ContentArticleRecord>,
      });
    }

    if (params.contentId) {
      const target = devStore.contentArticles.find((c) => c.contentId === params.contentId);
      if (!target) {
        throw new OwbdApiError({ operationId: 'A63', code: 'NOT_FOUND', message: 'Content record not found.' });
      }
      if (params.titleEn !== undefined) target.titleEn = params.titleEn.trim();
      if (params.titleBn !== undefined) target.titleBn = params.titleBn.trim();
      if (params.bodyEn !== undefined) target.bodyEn = params.bodyEn.trim();
      if (params.bodyBn !== undefined) target.bodyBn = params.bodyBn.trim();
      if (params.category !== undefined) target.category = params.category.trim();
      if (params.sourceUrl !== undefined) target.sourceUrl = params.sourceUrl.trim();
      if (
        params.nextStatus === 'PUBLISHED' &&
        (!target.titleEn.trim() || !target.titleBn.trim() || !target.bodyEn.trim() || !target.bodyBn.trim())
      ) {
        throw new OwbdApiError({
          operationId: 'A63',
          code: 'BILINGUAL_REQUIRED',
          message: 'Both English and Bengali title and body content are required before publishing.',
        });
      }
      target.status = params.nextStatus;
      target.version += 1;
      target.updatedAt = new Date().toISOString();
      appendAudit({
        category: 'GOVERNANCE',
        actorName: params.actor.fullName,
        actorRole: params.actor.activeRole,
        action: `Updated bilingual CMS content (${params.nextStatus})`,
        targetReference: target.slug ?? target.contentId,
        summary: `${target.titleEn} (v${target.version})`,
        revisionLabel: `v${target.version}`,
        purposeScope: 'CMS_PUBLISHING',
      });
      return createFixtureEnvelope('A63', { ...target });
    }

    if (!params.slug?.trim() || !params.titleEn?.trim() || !params.titleBn?.trim()) {
      throw new OwbdApiError({
        operationId: 'A63',
        code: 'VALIDATION_ERROR',
        message: 'Slug, English title, and Bengali title are required.',
      });
    }
    if (
      params.nextStatus === 'PUBLISHED' &&
      (!(params.bodyEn ?? '').trim() || !(params.bodyBn ?? '').trim())
    ) {
      throw new OwbdApiError({
        operationId: 'A63',
        code: 'BILINGUAL_REQUIRED',
        message: 'Both English and Bengali title and body content are required before publishing.',
      });
    }
    const created: ContentArticleRecord = {
      contentId: `cnt-${Date.now().toString(36)}`,
      slug: params.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      titleEn: params.titleEn.trim(),
      titleBn: params.titleBn.trim(),
      bodyEn: (params.bodyEn ?? '').trim(),
      bodyBn: (params.bodyBn ?? '').trim(),
      sourceUrl: params.sourceUrl?.trim(),
      sourceDate: new Date().toISOString().slice(0, 10),
      category: params.category?.trim() || 'Wellbeing & Rights',
      status: params.nextStatus,
      version: 1,
      updatedAt: new Date().toISOString(),
    };
    devStore.contentArticles.unshift(created);
    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Created bilingual CMS article (${created.status})`,
      targetReference: created.slug ?? created.contentId,
      summary: created.titleEn,
      revisionLabel: 'v1',
      purposeScope: 'CMS_PUBLISHING',
    });
    return createFixtureEnvelope('A63', { ...created });
  },

  /** A60 — Purpose-limited read-only redacted audit activity stream */
  async getAuditActivity(params: {
    category?: string;
    search?: string;
    purpose?: string;
    locale?: string;
  }): Promise<ApiEnvelope<AuditActivityRecord[]>> {
    if (!isFixtureMode()) {
      const baseQuery = new URLSearchParams({
        locale: toApiLocale(params.locale),
        purpose: params.purpose && params.purpose !== 'ALL' ? params.purpose : 'ADMIN_ACTIVITY_REVIEW',
        sort: 'NEWEST',
        limit: '50',
      });
      if (params.category && params.category !== 'ALL') baseQuery.set('category', params.category);
      if (params.search?.trim()) baseQuery.set('q', params.search.trim());
      const loadAuditPage = (cursor?: string) => {
        const qs = new URLSearchParams(baseQuery);
        if (cursor) qs.set('cursor', cursor);
        return executeConnectedRequest<CursorPage<CanonicalAuditActivityView>>({
          operationId: 'A60',
          method: 'GET',
          path: `/admin/activity?${qs.toString()}`,
          responseValidator: validateAuditActivityListPayload<CursorPage<CanonicalAuditActivityView>>,
        });
      };
      // The overview is a recent-activity summary; fetching the entire audit history
      // delays the Super Admin landing page as the ledger grows. The audit screen
      // continues to collect all pages for its searchable register.
      const response = params.purpose === 'SUPER_ADMIN_OVERVIEW'
        ? await loadAuditPage()
        : await collectCursorPages('A60', loadAuditPage);
      const items = (response.data?.items ?? []).map((row): AuditActivityRecord => ({
        activityId: row.eventId,
        timestamp: row.occurredAt,
        category: row.entityType,
        actorRef: row.actorRef,
        action: row.action,
        targetReference: row.entityRef ?? '',
        result: row.result,
        correlationId: row.correlationId,
        summary: [row.result, row.entityType, row.entityRef].filter(Boolean).join(' · '),
      }));
      return { ...response, data: items };
    }
    let items = [...devStore.auditActivities];
    if (params.category && params.category !== 'ALL') {
      items = items.filter((a) => a.category === params.category);
    }
    if (params.purpose && params.purpose !== 'ALL') {
      items = items.filter((a) => a.purposeScope === params.purpose);
    }
    if (params.search?.trim()) {
      const needle = params.search.trim().toLowerCase();
      items = items.filter(
        (a) =>
          a.action.toLowerCase().includes(needle) ||
          a.targetReference.toLowerCase().includes(needle) ||
          (a.actorName ?? a.actorRef ?? '').toLowerCase().includes(needle) ||
          (a.summary ?? '').toLowerCase().includes(needle),
      );
    }
    return createFixtureEnvelope('A60', items);
  },

  // =========================================================================
  // Reconciled Granular Contract Operations (ADM-09 — 68/68 Coverage)
  // =========================================================================

  /** A07 — Load canonical read-only application snapshot preview before lock */
  async getApplicationPreview(caseId: string): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A07',
        method: 'GET',
        path: `/cases/${caseId}/preview`,
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }
    return adminApi.getBangladeshCase(caseId);
  },

  /** A12 — Retrieve authoritative payment order and settlement status */
  async getPaymentOrderStatus(orderId: string): Promise<ApiEnvelope<{ orderId: string; status: string }>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A12',
        method: 'GET',
        path: `/orders/${orderId}/status`,
        responseValidator: (raw) => {
          const check = validatePaymentInitiationPayload<{ orderId?: string; status?: string }>(raw);
          if (!check.valid || !check.data) {
            return { valid: false, reason: check.reason };
          }
          if (typeof check.data.status !== 'string' || check.data.status.trim().length === 0) {
            return { valid: false, reason: 'Payment status payload missing status field.' };
          }
          return {
            valid: true,
            data: { orderId: check.data.orderId ?? orderId, status: check.data.status },
          };
        },
      });
    }
    const found = devStore.bangladeshApps
      .flatMap((a) => a.paymentHistory)
      .find((p) => p.paymentOrderId === orderId);
    return createFixtureEnvelope('A12', {
      orderId,
      status: found?.status ?? 'PENDING',
    });
  },

  /** A14 — Retrieve committed read-only payment receipt artifact */
  async getCasePaymentReceipt(caseId: string): Promise<ApiEnvelope<{ receiptReference: string | null; amountBdt: number }>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A14',
        method: 'GET',
        path: `/cases/${caseId}/receipt`,
        responseValidator: validatePaymentReceiptPayload<{
          receiptReference: string | null;
          amountBdt: number;
        }>,
      });
    }
    const found = devStore.bangladeshApps.find((a) => a.caseId === caseId);
    const paid = found?.paymentHistory.find((p) => p.status === 'PAID');
    return createFixtureEnvelope('A14', {
      receiptReference: paid?.receiptReference ?? null,
      amountBdt: paid?.amountBdt ?? found?.amountBdt ?? 0,
    });
  },

  /** A23 — Record structured 10-category evidence review verification item */
  async recordEvidenceReviewItem(params: {
    reviewId: string;
    expectedRevision: number;
    item: DocumentReviewItem;
  }): Promise<ApiEnvelope<DocumentReviewItem>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A23',
        method: 'POST',
        path: `/reviews/${params.reviewId}/evidence`,
        expectedRevision: params.expectedRevision,
        body: params.item,
        responseValidator: (raw) => {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { valid: false, reason: 'A23 evidence review response must be an object.' };
          }
          return { valid: true, data: raw as DocumentReviewItem };
        },
      });
    }
    return createFixtureEnvelope('A23', params.item);
  },

  /** A68 — Fetch assigned office review details, evidence checks, and requests */
  async getOfficeReview(reviewId: string): Promise<ApiEnvelope<BangladeshApplicationRecord>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A68',
        method: 'GET',
        path: `/reviews/${reviewId}`,
        responseValidator: validateCaseRecordPayload<BangladeshApplicationRecord>,
      });
    }
    const found = devStore.bangladeshApps.find((a) => a.reviewId === reviewId);
    if (!found) {
      throw new OwbdApiError({ operationId: 'A68', code: 'NOT_FOUND', message: 'Review not found.' });
    }
    return createFixtureEnvelope('A68', cloneBangladeshCase(found));
  },

  /** A70 — List structured action requests and applicant responses for scoped case */
  async listCaseRequests(caseId: string): Promise<ApiEnvelope<BangladeshApplicationRecord['evidenceRequests']>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A70',
        method: 'GET',
        path: `/cases/${caseId}/requests`,
        responseValidator: (raw) => {
          if (Array.isArray(raw)) {
            return { valid: true, data: raw as BangladeshApplicationRecord['evidenceRequests'] };
          }
          if (raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).items)) {
            return {
              valid: true,
              data: (raw as Record<string, unknown>).items as BangladeshApplicationRecord['evidenceRequests'],
            };
          }
          return { valid: false, reason: 'A70 requests payload must be an array or { items: [] }.' };
        },
      });
    }
    const bd = devStore.bangladeshApps.find((a) => a.caseId === caseId);
    const rs = devStore.serbiaCases.find((c) => c.caseId === caseId);
    return createFixtureEnvelope('A70', [...(bd?.evidenceRequests ?? rs?.evidenceRequests ?? [])]);
  },

  /** A83 — Read-only committed payment attempts, orders, and receipts for Bangladesh case */
  async getBangladeshCasePayments(caseId: string): Promise<ApiEnvelope<BangladeshApplicationRecord['paymentHistory']>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A83',
        method: 'GET',
        path: `/bd/cases/${caseId}/payments`,
        responseValidator: (raw) => {
          if (Array.isArray(raw)) {
            return { valid: true, data: raw as BangladeshApplicationRecord['paymentHistory'] };
          }
          if (raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).items)) {
            return {
              valid: true,
              data: (raw as Record<string, unknown>).items as BangladeshApplicationRecord['paymentHistory'],
            };
          }
          return { valid: false, reason: 'A83 payments payload must be an array or { items: [] }.' };
        },
      });
    }
    const bd = devStore.bangladeshApps.find((a) => a.caseId === caseId);
    return createFixtureEnvelope('A83', [...(bd?.paymentHistory ?? [])]);
  },

  /** A36 — List versioned workplace and accommodation sites for case and verified employer */
  async listSerbiaCaseSites(caseId: string): Promise<ApiEnvelope<SiteRecord[]>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A36',
        method: 'GET',
        path: `/rs/cases/${caseId}/sites`,
        responseValidator: validateSiteListPayload<SiteRecord[]>,
      });
    }
    const rs = devStore.serbiaCases.find((c) => c.caseId === caseId);
    return createFixtureEnvelope('A36', [...(rs?.sites ?? [])]);
  },

  /** A39 — Retrieve authoritative inspection validation summary and historical attempt preview */
  async getInspectionPreview(attemptId: string): Promise<ApiEnvelope<{ attemptId: string; canLock: boolean }>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A39',
        method: 'GET',
        path: `/inspections/${attemptId}/preview`,
        responseValidator: validateInspectionPreviewPayload<{ attemptId: string; canLock: boolean }>,
      });
    }
    const rs = devStore.serbiaCases.find((c) => c.inspectionAttemptId === attemptId);
    const readiness = rs
      ? evaluateInspectionLockReadiness(rs.inspectionCriteria, rs.inspectionAccessEvents)
      : { canLock: false };
    return createFixtureEnvelope('A39', { attemptId, canLock: readiness.canLock });
  },

  /** A69 — Retrieve staff-only decision context and automated positive-only evaluation */
  async getDecisionContext(caseId: string): Promise<ApiEnvelope<{ autoApprovalEligible: boolean; ruleVersion: string }>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A69',
        method: 'GET',
        path: `/cases/${caseId}/decision`,
        responseValidator: validateDecisionContextPayload<{ autoApprovalEligible: boolean; ruleVersion: string }>,
      });
    }
    const rs = devStore.serbiaCases.find((c) => c.caseId === caseId);
    return createFixtureEnvelope('A69', {
      autoApprovalEligible: Boolean(rs?.autoApprovalEligible),
      ruleVersion: rs?.autoApprovalRuleVersion ?? 'AUTO-v1.0',
    });
  },

  /** A46 — Preview private backend-rendered report artifact before release */
  async getReportPreview(reportId: string): Promise<ApiEnvelope<{ reportId: string; reportReference: string | null }>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A46',
        method: 'GET',
        path: `/reports/${reportId}/preview`,
        responseValidator: validateReportPreviewPayload<{ reportId: string; reportReference: string | null }>,
      });
    }
    const rs = devStore.serbiaCases.find((c) => c.reportId === reportId || c.caseId === reportId);
    return createFixtureEnvelope('A46', {
      reportId,
      reportReference: rs?.reportReference ?? null,
    });
  },

  /** A86 — Retrieve draft EN/BN publishable explanation context for release verification */
  async getReportPreviewContext(caseId: string): Promise<ApiEnvelope<{ explanationEn: string; explanationBn: string }>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A86',
        method: 'GET',
        path: `/cases/${caseId}/report-preview-context`,
        responseValidator: validateReportPreviewContextPayload<{ explanationEn: string; explanationBn: string }>,
      });
    }
    const rs = devStore.serbiaCases.find((c) => c.caseId === caseId);
    return createFixtureEnvelope('A86', {
      explanationEn: rs?.reportPublishableExplanationEn ?? '',
      explanationBn: rs?.reportPublishableExplanationBn ?? '',
    });
  },

  /** A71 — Redeem session-bound opaque grant to stream authorized document or report bytes */
  async redeemFileGrant(opaqueToken: string): Promise<ApiEnvelope<{ redeemed: boolean }>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A71',
        method: 'GET',
        path: `/files/grants/${opaqueToken}`,
      });
    }
    return createFixtureEnvelope('A71', { redeemed: Boolean(opaqueToken) });
  },

  /** A51 — Read six-category report distribution ledger from authoritative delivery events */
  async getCaseDistribution(caseId: string): Promise<ApiEnvelope<SerbiaCaseRecord['distributions']>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A51',
        method: 'GET',
        path: `/cases/${caseId}/distribution?locale=EN&limit=50`,
        responseValidator: validateDistributionLedgerPayload<SerbiaCaseRecord['distributions']>,
      });
    }
    const rs = devStore.serbiaCases.find((c) => c.caseId === caseId);
    return createFixtureEnvelope('A51', [...(rs?.distributions ?? [])]);
  },

  /** A62 — Read published bilingual reference datasets */
  async getReferenceDataset(setName: string): Promise<ApiEnvelope<ReferenceDatasetRecord[]>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'A62',
        method: 'GET',
        path: `/reference/${setName}`,
        responseValidator: (raw) => {
          if (Array.isArray(raw)) {
            return { valid: true, data: raw as ReferenceDatasetRecord[] };
          }
          const wrapped = validateReferenceDatasetPayload<{ items: ReferenceDatasetRecord[] }>(raw);
          if (!wrapped.valid || !wrapped.data) return { valid: false, reason: wrapped.reason };
          return { valid: true, data: wrapped.data.items };
        },
      });
    }
    return createFixtureEnvelope('A62', devStore.referenceDatasets.filter((d) => d.status === 'PUBLISHED'));
  },

  /**
   * A62 — Read authoritative Bangladesh assisted intake reference catalog
   * (divisions/districts & FM05 document slots) without direct UI fixture imports (D16).
   * In connected mode, fails closed if backend A62 endpoint is unavailable or malformed.
   */
  async getBangladeshIntakeReferenceData(): Promise<ApiEnvelope<BangladeshIntakeReferenceData>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest<BangladeshIntakeReferenceData>({
        operationId: 'A62',
        method: 'GET',
        path: '/reference/bd-intake-catalog',
        responseValidator: (raw) => {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { valid: false, reason: 'Bangladesh intake reference catalog must be a JSON object.' };
          }
          const rec = raw as Record<string, unknown>;
          const divisions = rec.divisionsDistricts;
          const slots = rec.documentSlots;
          if (
            !divisions ||
            typeof divisions !== 'object' ||
            Array.isArray(divisions) ||
            Object.keys(divisions as Record<string, unknown>).length === 0
          ) {
            return { valid: false, reason: 'Reference catalog is missing divisionsDistricts mapping.' };
          }
          if (!Array.isArray(slots) || slots.length === 0) {
            return { valid: false, reason: 'Reference catalog is missing documentSlots entries.' };
          }
          return {
            valid: true,
            data: {
              divisionsDistricts: divisions as Record<string, string[]>,
              documentSlots: slots as BangladeshIntakeReferenceData['documentSlots'],
              sourceVersion:
                typeof rec.sourceVersion === 'string' && rec.sourceVersion.trim()
                  ? rec.sourceVersion.trim()
                  : 'published',
            },
          };
        },
      });
    }

    return createFixtureEnvelope('A62', {
      divisionsDistricts: Object.fromEntries(
        Object.entries(BD_DIVISIONS_DISTRICTS).map(([div, dists]) => [div, [...dists]]),
      ),
      documentSlots: FM05_DOCUMENT_SLOTS.map((slot) => ({ ...slot })),
      sourceVersion: 'DEV-FIXTURE-REF-v1',
    });
  },

  // -------------------------------------------------------------------------
  // OW14 Pending Backend Operations (N01–N09) & Workflow Controls
  // Connected mode fails closed with structured BACKEND_PENDING error.
  // Isolated development fixture mode exercises complete frontend workflows.
  // -------------------------------------------------------------------------

  /** Hand off a locked physical inspection (requiring F-0279 report) to Serbia Legal queue (SC54/SC55) */
  async handoffToLegalAssessment(params: {
    caseId: string;
    expectedRevision: number;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord>> {
    if (!isFixtureMode()) {
      throw new OwbdApiError({
        operationId: 'N02',
        code: 'BACKEND_PENDING',
        status: 501,
        message: 'Backend contract pending for Physical-to-Legal handoff (OW14 N01–N03).',
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'N02', code: 'NOT_FOUND', message: 'Case not found.' });
    }
    if (!target.inspectionLocked) {
      throw new OwbdApiError({
        operationId: 'N02',
        code: 'INSPECTION_NOT_LOCKED',
        message: 'Lock the 30-criterion physical inspection before handing off to Legal.',
      });
    }
    if (!target.inspectionEvidence.reportFile) {
      throw new OwbdApiError({
        operationId: 'N02',
        code: 'F0279_REQUIRED',
        message: 'Individual physical inspection report (F-0279) is required before handoff to Legal.',
      });
    }
    if (target.revision !== params.expectedRevision) {
      throw new OwbdApiError({ operationId: 'N02', code: 'REVISION_CONFLICT', status: 409, message: 'Case revision is stale. Reload and retry.' });
    }

    const rpt = target.inspectionEvidence.reportFile;
    target.status = 'LEGAL_REVIEW_PENDING';
    target.legalAssessment = {
      caseId: target.caseId,
      revision: (target.legalAssessment?.revision ?? 0) + 1,
      status: 'DRAFT',
      pinnedPhysicalReportFileId: rpt.fileId,
      pinnedPhysicalReportFileName: rpt.fileName,
      pinnedPhysicalReportDigest: rpt.sha256,
      sourceVersion: target.inspectionAttempt,
      enSummary: target.legalAssessment?.enSummary ?? '',
      srSummary: target.legalAssessment?.srSummary ?? '',
      enFile: target.legalAssessment?.enFile ?? null,
      srFile: target.legalAssessment?.srFile ?? null,
      enHistory: target.legalAssessment?.enHistory ?? [],
      srHistory: target.legalAssessment?.srHistory ?? [],
      submittedAt: null,
      submittedBy: null,
    };
    target.allowedActions = Array.from(new Set([...target.allowedActions, 'RS_LEGAL_EDIT', 'RS_LEGAL_SUBMIT']));
    target.revision += 1;

    appendAudit({
      category: 'INSPECTION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Handed off locked physical report to Serbia Legal',
      targetReference: target.clientReference,
      summary: `Pinned F-0279 report ${rpt.fileName} (${rpt.sha256}) for Legal review.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'OW14_LEGAL_HANDOFF',
    });

    return createFixtureEnvelope('N02', cloneSerbiaCase(target));
  },

  /** SC54 — List cases waiting for or in Legal review */
  async getLegalQueue(): Promise<ApiEnvelope<SerbiaCaseRecord[]>> {
    if (!isFixtureMode()) {
      throw new OwbdApiError({
        operationId: 'N01',
        code: 'BACKEND_PENDING',
        status: 501,
        message: 'Backend contract pending: GET /cases/:caseId/legal (OW14 N01).',
      });
    }
    const items = devStore.serbiaCases
      .filter((c) => c.status === 'LEGAL_REVIEW_PENDING' || c.status === 'LEGAL_IN_PROGRESS' || Boolean(c.legalAssessment))
      .map(cloneSerbiaCase);
    return createFixtureEnvelope('N01', items);
  },

  /** N01 — Get pinned physical report + EN/SR legal assessment state */
  async getLegalAssessment(caseId: string, locale: OfficeLocale = 'EN'): Promise<ApiEnvelope<LegalAssessmentRecord>> {
    if (!isFixtureMode()) {
      return readOfficeLegal(caseId, locale);
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === caseId);
    if (!target || !target.legalAssessment) {
      throw new OwbdApiError({
        operationId: 'N01',
        code: 'NOT_FOUND',
        status: 404,
        message: 'Legal assessment record not initialized for this case.',
      });
    }
    return createFixtureEnvelope('N01', {
      ...target.legalAssessment,
      enHistory: target.legalAssessment.enHistory.map((v) => ({ ...v })),
      srHistory: target.legalAssessment.srHistory.map((v) => ({ ...v })),
    });
  },

  /** N02 — Save partial EN and/or SR legal draft with revision guard and version history */
  async saveLegalDraft(params: {
    caseId: string;
    expectedRevision: number;
    enSummary: string;
    srSummary: string;
    view?: OfficeView;
    enFile?: File;
    srFile?: File;
    enFileName?: string;
    srFileName?: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<LegalAssessmentRecord>> {
    if (!isFixtureMode()) {
      await saveOfficeLegal({ ...params, sessionId: params.actor.sessionId });
      return readOfficeLegal(params.caseId, params.view?.locale ?? 'EN');
    }
    if (params.actor.activeRole === 'SUPER_ADMIN') {
      throw new OwbdApiError({ operationId: 'N02', code: 'FORBIDDEN', status: 403, message: 'Super Admin cannot edit legal assessments.' });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target || !target.legalAssessment) {
      throw new OwbdApiError({ operationId: 'N02', code: 'NOT_FOUND', status: 404, message: 'Legal assessment not found.' });
    }
    const legal = target.legalAssessment;
    if (legal.revision !== params.expectedRevision) {
      throw new OwbdApiError({
        operationId: 'N02',
        code: 'REVISION_CONFLICT',
        status: 409,
        message: 'Legal assessment revision conflict. Reload the latest version before saving.',
      });
    }
    const now = new Date().toISOString();
    legal.enSummary = params.enSummary;
    legal.srSummary = params.srSummary;
    if (params.enFileName?.trim()) {
      const nextV = legal.enHistory.length + 1;
      const digest = `sha256:leg-en-${target.caseId}-v${nextV}-${Date.now().toString(36)}`;
      legal.enFile = {
        fileId: `file-${target.caseId}-leg-en-v${nextV}`,
        linkId: `lnk-${target.caseId}-leg-en-v${nextV}`,
        fieldId: 'OW14-F05',
        labelEn: 'Legal report (English)',
        labelBn: 'আইনি প্রতিবেদন (ইংরেজি)',
        fileName: params.enFileName.trim(),
        mimeType: 'application/pdf',
        sizeBytes: 245760,
        sha256: digest,
        uploadedAt: now,
        uploadedBy: params.actor.fullName,
        status: 'ATTACHED',
      };
      legal.enHistory.unshift({
        version: nextV,
        language: 'EN',
        fileName: params.enFileName.trim(),
        digest,
        summaryText: params.enSummary.trim(),
        uploadedAt: now,
        uploadedBy: params.actor.fullName,
      });
    }
    if (params.srFileName?.trim()) {
      const nextV = legal.srHistory.length + 1;
      const digest = `sha256:leg-sr-${target.caseId}-v${nextV}-${Date.now().toString(36)}`;
      legal.srFile = {
        fileId: `file-${target.caseId}-leg-sr-v${nextV}`,
        linkId: `lnk-${target.caseId}-leg-sr-v${nextV}`,
        fieldId: 'OW14-F06',
        labelEn: 'Legal report (Serbian)',
        labelBn: 'আইনি প্রতিবেদন (সার্বিয়ান)',
        fileName: params.srFileName.trim(),
        mimeType: 'application/pdf',
        sizeBytes: 251904,
        sha256: digest,
        uploadedAt: now,
        uploadedBy: params.actor.fullName,
        status: 'ATTACHED',
      };
      legal.srHistory.unshift({
        version: nextV,
        language: 'SR',
        fileName: params.srFileName.trim(),
        digest,
        summaryText: params.srSummary.trim(),
        uploadedAt: now,
        uploadedBy: params.actor.fullName,
      });
    }
    legal.revision += 1;
    target.status = 'LEGAL_IN_PROGRESS';
    target.revision += 1;

    appendAudit({
      category: 'DECISION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Saved Legal assessment draft (EN/SR)',
      targetReference: target.clientReference,
      summary: `Saved legal draft revision ${legal.revision} pinned to ${legal.pinnedPhysicalReportFileName}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'OW14_LEGAL_DRAFT',
    });

    return createFixtureEnvelope('N02', {
      ...legal,
      enHistory: legal.enHistory.map((v) => ({ ...v })),
      srHistory: legal.srHistory.map((v) => ({ ...v })),
    });
  },

  /** N03 — Atomically submit both EN + SR legal reports and move case to Final Checker queue */
  async submitLegalAssessment(params: {
    caseId: string;
    expectedRevision: number;
    view?: OfficeView;
    actor: StaffSession;
  }): Promise<ApiEnvelope<LegalAssessmentRecord>> {
    if (!isFixtureMode()) {
      const result = await submitOfficeDraft({ ...params, sessionId: params.actor.sessionId }, 'N03');
      if (!params.view?.legalAssessment || result.data?.stage !== 'FINAL') throw new OwbdApiError({ operationId: 'N03', code: 'INVALID_OFFICE_RESPONSE', message: 'Reload the case.' });
      return officeEnvelope('N03', result, {
        ...params.view.legalAssessment, revision: result.data.revision, status: 'SUBMITTED',
      });
    }
    if (params.actor.activeRole === 'SUPER_ADMIN') {
      throw new OwbdApiError({ operationId: 'N03', code: 'FORBIDDEN', status: 403, message: 'Super Admin cannot submit legal assessments.' });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target || !target.legalAssessment) {
      throw new OwbdApiError({ operationId: 'N03', code: 'NOT_FOUND', status: 404, message: 'Legal assessment not found.' });
    }
    const legal = target.legalAssessment;
    if (legal.revision !== params.expectedRevision) {
      throw new OwbdApiError({ operationId: 'N03', code: 'REVISION_CONFLICT', status: 409, message: 'Legal assessment revision conflict. Reload before submitting.' });
    }
    const legalCheck = validateLegalAssessmentSubmission({
      pinnedPhysicalReportRef: legal.pinnedPhysicalReportFileId,
      englishReportPresent: Boolean(legal.enFile),
      serbianReportPresent: Boolean(legal.srFile),
      englishDigest: legal.enFile?.sha256 ?? null,
      serbianDigest: legal.srFile?.sha256 ?? null,
    });
    if (!legalCheck.valid) {
      throw new OwbdApiError({
        operationId: 'N03',
        code: 'VALIDATION_ERROR',
        status: 400,
        message: Object.values(legalCheck.errors).join(' '),
      });
    }
    if (!legal.enSummary.trim() || !legal.srSummary.trim()) {
      throw new OwbdApiError({
        operationId: 'N03',
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'Both English and Serbian legal summaries are required.',
      });
    }
    legal.status = 'SUBMITTED';
    legal.submittedAt = new Date().toISOString();
    legal.submittedBy = params.actor.fullName;
    legal.revision += 1;
    target.status = 'DECISION_PENDING';
    target.revision += 1;
    target.allowedActions = Array.from(new Set([...target.allowedActions, 'RS_FINAL_DECIDE', 'RS_REFER_TO_GOV']));

    appendAudit({
      category: 'DECISION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Submitted atomic EN+SR legal assessment',
      targetReference: target.clientReference,
      summary: `Both EN and SR legal reports submitted and pinned to ${legal.pinnedPhysicalReportFileName}; routed to Final Checker.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'OW14_LEGAL_SUBMIT',
    });

    return createFixtureEnvelope('N03', {
      ...legal,
      enHistory: legal.enHistory.map((v) => ({ ...v })),
      srHistory: legal.srHistory.map((v) => ({ ...v })),
    });
  },

  /** OW14 Final Checker decision: ACCEPT | REJECT (mandatory comment) | PENDING (published option only) */
  async submitFinalCheckerDecision(params: {
    caseId: string;
    expectedRevision: number;
    action: FinalCheckerAction;
    comment: string;
    pendingOptionId?: string;
    view?: OfficeView;
    actor: StaffSession;
  }): Promise<ApiEnvelope<SerbiaCaseRecord | OfficeCommandResult>> {
    if (!isFixtureMode()) {
      return submitOfficeReview({ ...params, sessionId: params.actor.sessionId, action: 'A42',
        decision: params.action, comment: params.comment, policy: params.pendingOptionId });
    }
    if (params.actor.activeRole !== 'RS_FINAL' && params.actor.activeRole !== 'RS_DECIDER') {
      throw new OwbdApiError({ operationId: 'A42', code: 'FORBIDDEN', status: 403, message: 'Only authorized Serbia Final Checker / Decider roles can perform final decisions.' });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'A42', code: 'NOT_FOUND', status: 404, message: 'Case not found.' });
    }
    if (target.revision !== params.expectedRevision) {
      throw new OwbdApiError({ operationId: 'A42', code: 'REVISION_CONFLICT', status: 409, message: 'Case revision is stale. Reload and retry.' });
    }
    const activePendingOptions = devStore.pendingDurationOptions.filter((o) => o.active);
    const valCheck = validateFinalCheckerDecision({
      action: params.action,
      legalSubmitted: target.legalAssessment?.status === 'SUBMITTED',
      comment: params.comment,
      pendingDurationOptionId: params.pendingOptionId ?? null,
      activeDurationOptionIds: activePendingOptions.map((o) => o.optionId),
    });
    if (!valCheck.valid) {
      throw new OwbdApiError({
        operationId: 'A42',
        code: 'VALIDATION_ERROR',
        status: 400,
        message: Object.values(valCheck.errors).join(' '),
      });
    }

    const now = new Date();
    target.finalCheckerAction = params.action;
    target.finalCheckerComment = params.comment.trim();
    if (params.action === 'ACCEPT') {
      target.decisionOutcome = 'APPROVED';
      target.decisionReason = params.comment.trim() || 'Accepted by Serbia Final Checker.';
      target.decisionCommittedAt = now.toISOString();
      target.status = 'TRANSLATION_PENDING';
      if (target.legalAssessment?.enFile && target.legalAssessment?.srFile) {
        target.translationRecord = {
          caseId: target.caseId,
          revision: 1,
          status: 'PENDING',
          sourceLegalEnDigest: target.legalAssessment.enFile.sha256,
          sourceLegalSrDigest: target.legalAssessment.srFile.sha256,
          sourceLegalEnFileName: target.legalAssessment.enFile.fileName,
          sourceLegalSrFileName: target.legalAssessment.srFile.fileName,
          sourceLegalEnSummary: target.legalAssessment.enSummary,
          sourceLegalSrSummary: target.legalAssessment.srSummary,
          banglaText: '',
          banglaFile: null,
          history: [],
          submittedAt: null,
          submittedBy: null,
          staleSourceDetected: false,
        };
      }
      target.allowedActions = Array.from(new Set([...target.allowedActions, 'BD_TRANSLATION_EDIT', 'BD_TRANSLATION_SUBMIT']));
    } else if (params.action === 'REJECT') {
      target.decisionOutcome = 'NOT_APPROVED';
      target.decisionReason = params.comment.trim();
      target.decisionCommittedAt = now.toISOString();
      target.status = 'DECIDED';
    } else {
      const selected = activePendingOptions.find((o) => o.optionId === params.pendingOptionId);
      if (!selected) {
        throw new OwbdApiError({ operationId: 'A42', code: 'VALIDATION_ERROR', status: 400, message: 'Selected Pending duration option is not active.' });
      }
      const due = new Date(now.getTime() + selected.durationDays * 86_400_000);
      target.pendingOptionId = selected.optionId;
      target.pendingDueAt = due.toISOString();
      target.status = 'PENDING_HOLD';
    }
    target.revision += 1;

    appendAudit({
      category: 'DECISION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Final Checker recorded ${params.action}`,
      targetReference: target.clientReference,
      summary:
        params.action === 'PENDING'
          ? `Placed on hold until ${target.pendingDueAt}. ${params.comment.trim()}`
          : params.comment.trim() || `Action: ${params.action}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'OW14_FINAL_DECISION',
    });

    return createFixtureEnvelope('A42', cloneSerbiaCase(target));
  },

  /** N04 — Separate explicit referral event to Bangladesh Ministry/Government queue */
  async submitCaseReferral(params: {
    caseId: string;
    expectedRevision: number;
    reason: string;
    view?: OfficeView;
    actor: StaffSession;
  }): Promise<ApiEnvelope<ReferralRecord | OfficeCommandResult>> {
    if (!isFixtureMode()) {
      return submitOfficeReview({ ...params, sessionId: params.actor.sessionId, action: 'N04', comment: params.reason });
    }
    if (params.actor.activeRole === 'SUPER_ADMIN' || !['RS_FINAL', 'RS_LEAD', 'RS_DECIDER'].includes(params.actor.activeRole)) {
      throw new OwbdApiError({
        operationId: 'N04',
        code: 'FORBIDDEN',
        status: 403,
        message: 'Only authorized Serbia Final Checker / Lead roles can refer cases to Government.',
      });
    }
    const reasonCheck = validateReferralSubmission(params.reason);
    if (!reasonCheck.valid) {
      throw new OwbdApiError({
        operationId: 'N04',
        code: 'VALIDATION_ERROR',
        status: 400,
        message: Object.values(reasonCheck.errors).join(' '),
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'N04', code: 'NOT_FOUND', status: 404, message: 'Case not found.' });
    }
    if (target.referralRecord) {
      throw new OwbdApiError({
        operationId: 'N04',
        code: 'DUPLICATE_REFERRAL',
        status: 409,
        message: 'Case has already been referred once.',
      });
    }
    if (target.revision !== params.expectedRevision) {
      throw new OwbdApiError({ operationId: 'N04', code: 'REVISION_CONFLICT', status: 409, message: 'Case revision is stale. Reload and retry.' });
    }
    const record: ReferralRecord = {
      referralId: `ref-${target.caseId}-${Date.now().toString(36)}`,
      caseId: target.caseId,
      reason: params.reason.trim(),
      referredAt: new Date().toISOString(),
      referredBy: params.actor.fullName,
      sourceVersion: target.legalAssessment?.revision ?? target.revision,
      status: 'OPEN',
    };
    target.referralRecord = record;
    target.status = target.translationRecord?.status === 'SUBMITTED' ? 'GOV_DECISION_PENDING' : 'REFERRED_TO_GOV';
    target.revision += 1;
    target.allowedActions = Array.from(new Set([...target.allowedActions, 'BD_RECORD_GOV_DECISION']));

    appendAudit({
      category: 'DECISION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Referred case to Bangladesh Government review queue',
      targetReference: target.clientReference,
      summary: record.reason,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'OW14_GOV_REFERRAL',
    });

    return createFixtureEnvelope('N04', { ...record });
  },

  /** SC56 — List cases awaiting Bangla translation */
  async getTranslationQueue(): Promise<ApiEnvelope<SerbiaCaseRecord[]>> {
    if (!isFixtureMode()) {
      throw new OwbdApiError({
        operationId: 'N05',
        code: 'BACKEND_PENDING',
        status: 501,
        message: 'Backend contract pending: GET /cases/:caseId/translation (OW14 N05).',
      });
    }
    const items = devStore.serbiaCases
      .filter((c) => Boolean(c.translationRecord) || c.status === 'TRANSLATION_PENDING' || c.status === 'REFERRED_TO_GOV')
      .map(cloneSerbiaCase);
    return createFixtureEnvelope('N05', items);
  },

  /** N05 — Get EN/SR legal source digests + Bangla translation drafts/history */
  async getTranslation(caseId: string, locale: OfficeLocale = 'EN'): Promise<ApiEnvelope<TranslationRecord>> {
    if (!isFixtureMode()) {
      return readOfficeTranslation(caseId, locale);
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === caseId);
    if (!target || !target.translationRecord) {
      throw new OwbdApiError({ operationId: 'N05', code: 'NOT_FOUND', status: 404, message: 'Translation task not found for this case.' });
    }
    return createFixtureEnvelope('N05', {
      ...target.translationRecord,
      history: target.translationRecord.history.map((v) => ({ ...v })),
    });
  },

  /** N06 — Save Bangla translation draft and optional file metadata with version history */
  async saveTranslationDraft(params: {
    caseId: string;
    expectedRevision: number;
    banglaText: string;
    view?: OfficeView;
    banglaFile?: File;
    banglaFileName?: string;
    actor: StaffSession;
  }): Promise<ApiEnvelope<TranslationRecord>> {
    if (!isFixtureMode()) {
      await saveOfficeTranslation({ ...params, sessionId: params.actor.sessionId });
      return readOfficeTranslation(params.caseId, params.view?.locale ?? 'EN');
    }
    if (params.actor.activeRole === 'SUPER_ADMIN') {
      throw new OwbdApiError({ operationId: 'N06', code: 'FORBIDDEN', status: 403, message: 'Super Admin cannot edit translations.' });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target || !target.translationRecord) {
      throw new OwbdApiError({ operationId: 'N06', code: 'NOT_FOUND', status: 404, message: 'Translation task not found.' });
    }
    const tr = target.translationRecord;
    if (tr.revision !== params.expectedRevision) {
      throw new OwbdApiError({ operationId: 'N06', code: 'REVISION_CONFLICT', status: 409, message: 'Translation revision conflict. Reload before saving.' });
    }
    const now = new Date().toISOString();
    tr.banglaText = params.banglaText;
    tr.status = 'DRAFT';
    if (params.banglaFileName?.trim()) {
      const nextV = tr.history.length + 1;
      const digest = `sha256:tr-bn-${target.caseId}-v${nextV}-${Date.now().toString(36)}`;
      tr.banglaFile = {
        fileId: `file-${target.caseId}-tr-bn-v${nextV}`,
        linkId: `lnk-${target.caseId}-tr-bn-v${nextV}`,
        fieldId: 'OW14-F11',
        labelEn: 'Bangla translation',
        labelBn: 'বাংলা অনুবাদ',
        fileName: params.banglaFileName.trim(),
        mimeType: 'application/pdf',
        sizeBytes: 218400,
        sha256: digest,
        uploadedAt: now,
        uploadedBy: params.actor.fullName,
        status: 'ATTACHED',
      };
      tr.history.unshift({
        version: nextV,
        fileName: params.banglaFileName.trim(),
        digest,
        textContent: params.banglaText.trim(),
        sourceLegalEnDigest: tr.sourceLegalEnDigest,
        sourceLegalSrDigest: tr.sourceLegalSrDigest,
        uploadedAt: now,
        uploadedBy: params.actor.fullName,
      });
    }
    tr.revision += 1;
    target.revision += 1;
    return createFixtureEnvelope('N06', { ...tr, history: tr.history.map((v) => ({ ...v })) });
  },

  /** N07 — Submit Bangla translation; blocks stale source digests */
  async submitTranslation(params: {
    caseId: string;
    expectedRevision: number;
    expectedSourceEnDigest: string;
    expectedSourceSrDigest: string;
    view?: OfficeView;
    actor: StaffSession;
  }): Promise<ApiEnvelope<TranslationRecord>> {
    if (!isFixtureMode()) {
      const result = await submitOfficeDraft({ ...params, sessionId: params.actor.sessionId }, 'N07');
      if (!params.view?.translationRecord || result.data?.stage !== 'GOVERNMENT') throw new OwbdApiError({ operationId: 'N07', code: 'INVALID_OFFICE_RESPONSE', message: 'Reload the case.' });
      return officeEnvelope('N07', result, {
        ...params.view.translationRecord, revision: result.data.revision, status: 'SUBMITTED',
      });
    }
    if (params.actor.activeRole === 'SUPER_ADMIN') {
      throw new OwbdApiError({ operationId: 'N07', code: 'FORBIDDEN', status: 403, message: 'Super Admin cannot submit translations.' });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target || !target.translationRecord) {
      throw new OwbdApiError({ operationId: 'N07', code: 'NOT_FOUND', status: 404, message: 'Translation task not found.' });
    }
    const tr = target.translationRecord;
    if (tr.revision !== params.expectedRevision) {
      throw new OwbdApiError({ operationId: 'N07', code: 'REVISION_CONFLICT', status: 409, message: 'Translation revision conflict.' });
    }
    const currentEnDigest = target.legalAssessment?.enFile?.sha256 ?? tr.sourceLegalEnDigest;
    const currentSrDigest = target.legalAssessment?.srFile?.sha256 ?? tr.sourceLegalSrDigest;
    const valCheck = validateTranslationSubmission({
      banglaReportPresent: Boolean(tr.banglaFile),
      pinnedEnDigest: params.expectedSourceEnDigest,
      currentEnDigest: currentEnDigest,
      pinnedSrDigest: params.expectedSourceSrDigest,
      currentSrDigest: currentSrDigest,
    });
    if (!valCheck.valid) {
      const isStale = Boolean(valCheck.errors.sourceStale);
      if (isStale) tr.staleSourceDetected = true;
      throw new OwbdApiError({
        operationId: 'N07',
        code: isStale ? 'STALE_SOURCE' : 'VALIDATION_ERROR',
        status: isStale ? 409 : 400,
        message: Object.values(valCheck.errors).join(' '),
      });
    }
    if (!tr.banglaText.trim()) {
      throw new OwbdApiError({
        operationId: 'N07',
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'Bangla translation text is required before submission.',
      });
    }
    tr.status = 'SUBMITTED';
    tr.staleSourceDetected = false;
    tr.submittedAt = new Date().toISOString();
    tr.submittedBy = params.actor.fullName;
    tr.revision += 1;
    target.reportPublishableExplanationBn = tr.banglaText.trim() || target.reportPublishableExplanationBn;
    target.status = target.referralRecord ? 'GOV_DECISION_PENDING' : 'DECIDED';
    target.revision += 1;

    appendAudit({
      category: 'REPORT',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Submitted Bangla translation package',
      targetReference: target.clientReference,
      summary: `Bangla translation bound to EN/SR digests submitted; routed to ${target.status}.`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'OW14_TRANSLATION_SUBMIT',
    });

    return createFixtureEnvelope('N07', { ...tr, history: tr.history.map((v) => ({ ...v })) });
  },

  /** SC58 — List cases referred to Ministry/Government review */
  async getGovernmentReferralQueue(): Promise<ApiEnvelope<SerbiaCaseRecord[]>> {
    if (!isFixtureMode()) {
      throw new OwbdApiError({
        operationId: 'N08',
        code: 'BACKEND_PENDING',
        status: 501,
        message: 'Backend contract pending: GET /bd/referrals queue (OW14 N08).',
      });
    }
    const items = devStore.serbiaCases
      .filter((c) => Boolean(c.referralRecord) || c.status === 'GOV_DECISION_PENDING' || c.status === 'REFERRED_TO_GOV')
      .map(cloneSerbiaCase);
    return createFixtureEnvelope('N08', items);
  },

  /** N08 — Record simulated Ministry/Government decision (single-winner guard + provenance) */
  async recordGovernmentDecision(params: {
    caseId: string;
    expectedRevision: number;
    outcome: GovernmentDecisionOutcome;
    provenanceReference: string;
    evidenceNote: string;
    evidenceFileName?: string;
    sourceDecisionDate?: string;
    view?: OfficeView;
    actor: StaffSession;
  }): Promise<ApiEnvelope<GovernmentDecisionRecord | OfficeCommandResult>> {
    if (!isFixtureMode()) {
      if (!['GOV_APPROVED', 'GOV_REJECTED'].includes(params.outcome)) throw new OwbdApiError({ operationId: 'N08', code: 'VALIDATION_FAILED', message: 'Choose a valid outcome.' });
      return submitOfficeReview({ ...params, sessionId: params.actor.sessionId, action: 'N08',
        outcome: params.outcome === 'GOV_APPROVED' ? 'APPROVE' : 'REJECT',
        provenance: params.provenanceReference, evidenceNote: params.evidenceNote, evidenceFileName: params.evidenceFileName,
        sourceDecisionDate: params.sourceDecisionDate });
    }
    if (params.actor.activeRole === 'SUPER_ADMIN' || !['BD_GOV_RECORDER', 'BD_LEAD'].includes(params.actor.activeRole)) {
      throw new OwbdApiError({
        operationId: 'N08',
        code: 'FORBIDDEN',
        status: 403,
        message: 'Only authorized Government Decision Recorder / BD Lead can record Ministry decisions.',
      });
    }
    const target = devStore.serbiaCases.find((c) => c.caseId === params.caseId);
    if (!target) {
      throw new OwbdApiError({ operationId: 'N08', code: 'NOT_FOUND', status: 404, message: 'Case not found.' });
    }
    if (target.governmentDecision) {
      throw new OwbdApiError({
        operationId: 'N08',
        code: 'ALREADY_RECORDED',
        status: 409,
        message: `A final Ministry outcome (${target.governmentDecision.outcome}) has already been recorded for this case.`,
      });
    }
    if (target.revision !== params.expectedRevision) {
      throw new OwbdApiError({ operationId: 'N08', code: 'REVISION_CONFLICT', status: 409, message: 'Case revision conflict. Reload before recording.' });
    }
    const valCheck = validateGovernmentDecisionSubmission({
      outcome: params.outcome === 'GOV_APPROVED' ? 'APPROVE' : params.outcome === 'GOV_REJECTED' ? 'REJECT' : '',
      provenanceReference: params.provenanceReference,
    });
    if (!valCheck.valid) {
      throw new OwbdApiError({
        operationId: 'N08',
        code: 'VALIDATION_ERROR',
        status: 400,
        message: Object.values(valCheck.errors).join(' '),
      });
    }
    if (!params.evidenceNote.trim()) {
      throw new OwbdApiError({
        operationId: 'N08',
        code: 'VALIDATION_ERROR',
        status: 400,
        message: 'Evidence summary note is required for simulated Ministry decisions.',
      });
    }
    const decision: GovernmentDecisionRecord = {
      decisionId: `gov-${target.caseId}-${Date.now().toString(36)}`,
      caseId: target.caseId,
      outcome: params.outcome,
      provenanceReference: params.provenanceReference.trim(),
      evidenceNote: params.evidenceNote.trim(),
      evidenceFileName: params.evidenceFileName?.trim() || undefined,
      simulated: true,
      recordedAt: new Date().toISOString(),
      recordedBy: params.actor.fullName,
      revision: target.revision + 1,
    };
    target.governmentDecision = decision;
    if (target.referralRecord) target.referralRecord.status = 'DECIDED';
    target.decisionOutcome = params.outcome === 'GOV_APPROVED' ? 'APPROVED' : 'NOT_APPROVED';
    target.decisionReason = `Simulated Ministry outcome (${decision.provenanceReference}): ${decision.evidenceNote}`;
    target.decisionCommittedAt = decision.recordedAt;
    target.status = 'DECIDED';
    target.revision += 1;

    appendAudit({
      category: 'DECISION',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: `Recorded simulated Ministry decision (${decision.outcome})`,
      targetReference: target.clientReference,
      summary: `Ref: ${decision.provenanceReference}. ${decision.evidenceNote}`,
      revisionLabel: `Rev ${target.revision}`,
      purposeScope: 'OW14_GOV_DECISION',
    });

    return createFixtureEnvelope('N08', { ...decision });
  },

  /** N09 — Staff-only Bangladesh company registry list */
  async listBangladeshCompanies(search?: string): Promise<ApiEnvelope<CompanyRegistryRecord[]>> {
    if (!isFixtureMode()) {
      return executeConnectedRequest({
        operationId: 'N09',
        method: 'GET',
        path: `/bd/companies${search?.trim() ? `?q=${encodeURIComponent(search.trim())}` : ''}`,
        responseValidator: validateCompanyRegistryListPayload<CompanyRegistryRecord[]>,
      }).catch(() => {
        throw new OwbdApiError({
          operationId: 'N09',
          code: 'BACKEND_PENDING',
          status: 501,
          message: 'Backend contract pending: GET /bd/companies (OW14 N09).',
        });
      });
    }
    const q = (search ?? '').trim().toLowerCase();
    const list = devStore.companies
      .filter((c) => {
        if (!q) return true;
        return (
          c.legalName.toLowerCase().includes(q) ||
          c.registrationCode.toLowerCase().includes(q) ||
          c.recruitingLicenseNumber.toLowerCase().includes(q)
        );
      })
      .map((c) => ({
        ...c,
        linkedApplicationCount: devStore.bangladeshApps.filter((a) => a.submittingCompanyId === c.companyId).length,
      }));
    return createFixtureEnvelope('N09', list);
  },

  /** Register or update a company in staff-only registry (OW13-S02..S05) */
  async saveBangladeshCompany(params: {
    companyId?: string;
    legalName: string;
    registrationCode: string;
    tradeLicenseNumber: string;
    recruitingLicenseNumber: string;
    contactPerson: string;
    contactEmail: string;
    contactPhone: string;
    address: string;
    district: string;
    status?: CompanyRegistryRecord['status'];
    actor: StaffSession;
  }): Promise<ApiEnvelope<CompanyRegistryRecord>> {
    if (
      !canPerformAction({
        session: params.actor,
        action: 'BD_MANAGE_COMPANIES',
        requiredOffice: 'BD',
      })
    ) {
      throw new OwbdApiError({
        operationId: 'N09',
        code: 'FORBIDDEN',
        status: 403,
        message: 'Only authorized Bangladesh office operators may register or update company records.',
      });
    }
    if (!isFixtureMode()) {
      throw new OwbdApiError({
        operationId: 'N09',
        code: 'BACKEND_PENDING',
        status: 501,
        message: 'Backend contract pending for company registration/update (OW14 N09 write contract missing).',
      });
    }
    const compCheck = validateCompanyRegistryDraft({
      legalName: params.legalName,
      registrationCountry: 'Bangladesh',
      registrationNumber: params.registrationCode,
      division: 'Dhaka',
      district: params.district,
      companyEmail: params.contactEmail,
      companyPhone: params.contactPhone,
      representativeName: params.contactPerson,
      representativeEmail: params.contactEmail,
      representativePhone: params.contactPhone,
      registrationDocAttached: Boolean(params.tradeLicenseNumber.trim()),
      representativeAuthAttached: Boolean(params.recruitingLicenseNumber.trim()),
    });
    if (!compCheck.valid) {
      throw new OwbdApiError({
        operationId: 'N09',
        code: 'VALIDATION_ERROR',
        status: 400,
        message: Object.values(compCheck.errors).join(' '),
      });
    }
    const now = new Date().toISOString();
    if (params.companyId) {
      const existing = devStore.companies.find((c) => c.companyId === params.companyId);
      if (!existing) {
        throw new OwbdApiError({ operationId: 'N09', code: 'NOT_FOUND', status: 404, message: 'Company not found.' });
      }
      existing.legalName = params.legalName.trim();
      existing.registrationCode = params.registrationCode.trim();
      existing.tradeLicenseNumber = params.tradeLicenseNumber.trim();
      existing.recruitingLicenseNumber = params.recruitingLicenseNumber.trim();
      existing.contactPerson = params.contactPerson.trim();
      existing.contactEmail = params.contactEmail.trim();
      existing.contactPhone = params.contactPhone.trim();
      existing.address = params.address.trim();
      existing.district = params.district.trim();
      existing.status = params.status ?? existing.status;
      existing.revision += 1;
      existing.updatedAt = now;
      return createFixtureEnvelope('N09', { ...existing });
    }
    const created: CompanyRegistryRecord = {
      companyId: `comp-${Date.now().toString(36)}`,
      legalName: params.legalName.trim(),
      registrationCode: params.registrationCode.trim(),
      tradeLicenseNumber: params.tradeLicenseNumber.trim(),
      recruitingLicenseNumber: params.recruitingLicenseNumber.trim(),
      contactPerson: params.contactPerson.trim(),
      contactEmail: params.contactEmail.trim(),
      contactPhone: params.contactPhone.trim(),
      address: params.address.trim(),
      district: params.district.trim(),
      status: params.status ?? 'ACTIVE',
      revision: 1,
      updatedAt: now,
      linkedApplicationCount: 0,
    };
    devStore.companies.unshift(created);
    return createFixtureEnvelope('N09', { ...created });
  },

  /** Unlimited applicant roster for a selected company (no 10–12 cap; never exposes demo login codes) */
  async getBangladeshCompanyRoster(companyId: string): Promise<ApiEnvelope<BangladeshCompanyRosterItem[]>> {
    if (!isFixtureMode()) {
      throw new OwbdApiError({
        operationId: 'N09',
        code: 'BACKEND_PENDING',
        status: 501,
        message: 'Backend contract pending for company applicant roster.',
      });
    }
    const rows: BangladeshCompanyRosterItem[] = devStore.bangladeshApps
      .filter((a) => a.submittingCompanyId === companyId)
      .map((a) => {
        const docs = summarizeDocumentSlots(a.documents);
        const serbia = buildSerbiaHandoffProjection(a);
        return {
          caseId: a.caseId,
          reference: a.reference,
          applicantName: a.applicantName,
          passportNumber: a.passportNumber,
          employerDeclaredName: a.employerDeclaredName,
          recruitingAgencyName: a.recruitingAgencyName ?? null,
          paidStatus: a.paidStatus,
          reviewStatus: a.reviewStatus,
          provisioningStatus: a.provisioningStatus,
          requiredDocumentsAttached: docs.requiredAttached,
          requiredDocumentsTotal: docs.requiredTotal,
          optionalDocumentsAttached: docs.optionalAttached,
          documentStatusSummary: docs.summaryText,
          nextAction: deriveRosterNextAction(a),
          serbiaQueueState: serbia.queueState,
          submittedAt: a.submittedAt,
        };
      });
    return createFixtureEnvelope('N09', rows);
  },

  /** Read published Pending duration policy options (returns empty list when none published) */
  async getPendingDurationPolicyOptions(): Promise<ApiEnvelope<PendingDurationOption[]>> {
    if (!isFixtureMode()) {
      throw new OwbdApiError({
        operationId: 'A58',
        code: 'BACKEND_PENDING',
        status: 501,
        message: 'Backend contract pending for OW14 Pending duration policy options.',
      });
    }
    return createFixtureEnvelope(
      'A58',
      devStore.pendingDurationOptions.map((o) => ({ ...o })),
    );
  },

  /** Publish or update configurable Pending duration policy options (Super Admin only) */
  async savePendingDurationPolicyOptions(params: {
    options: PendingDurationOption[];
    actor: StaffSession;
  }): Promise<ApiEnvelope<PendingDurationOption[]>> {
    if (!isFixtureMode()) {
      throw new OwbdApiError({
        operationId: 'A58',
        code: 'BACKEND_PENDING',
        status: 501,
        message: 'Backend contract pending for saving Pending duration policy options.',
      });
    }
    if (params.actor.activeRole !== 'SUPER_ADMIN') {
      throw new OwbdApiError({ operationId: 'A58', code: 'FORBIDDEN', status: 403, message: 'Only Super Admin can configure Pending duration policies.' });
    }
    devStore.pendingDurationOptions = params.options
      .filter((o) => o.label.trim().length > 0 && Number.isFinite(o.durationDays) && o.durationDays > 0)
      .map((o) => ({ ...o, label: o.label.trim(), durationDays: Math.floor(o.durationDays) }));
    appendAudit({
      category: 'GOVERNANCE',
      actorName: params.actor.fullName,
      actorRole: params.actor.activeRole,
      action: 'Updated Pending duration policy options',
      targetReference: 'OW14-PENDING-POLICY',
      summary: `Published ${devStore.pendingDurationOptions.filter((o) => o.active).length} active Pending duration option(s).`,
      revisionLabel: 'Policy update',
      purposeScope: 'POLICY_GOVERNANCE',
    });
    return createFixtureEnvelope(
      'A58',
      devStore.pendingDurationOptions.map((o) => ({ ...o })),
    );
  },
};

// The fixture store supports a transactional simulation of a company submission.
// Connected mode requires the separately versioned server contract described in
// docs/company-submission-contract.md. It must never fall back to case payments.
import type { CompanyApplicantSlot } from '../../features/bangladesh/companyBatchState';
import { reviewCompanySubmission } from '../../features/bangladesh/companySubmission';

const companySubmissionLocks = new Set<string>();
const companyPaymentRequests = new Map<string, string>();

function requireCompanyFixture(actor: StaffSession) {
  if (!isFixtureMode()) throw new OwbdApiError({
    operationId: 'A08', code: 'COMPANY_SUBMISSION_UNAVAILABLE', status: 409,
    message: 'Consolidated company payments require the company submission API.',
  });
  if (!canPerformAction({session: actor, action: 'BD_ASSISTED_CREATE', requiredOffice: 'BD'}))
    throw new OwbdApiError({operationId: 'A08', code: 'FORBIDDEN', status: 403, message: 'Access denied.'});
}

async function companyFixtureTransaction<T>(submissionId: string, work: () => Promise<T>): Promise<T> {
  if (companySubmissionLocks.size > 0) throw new Error('SUBMISSION_BUSY');
  companySubmissionLocks.add(submissionId);
  const backup = structuredClone({
    apps: devStore.bangladeshApps, audit: devStore.auditActivities,
    codes: devStore.syntheticSimulationCodeCounter,
    keys: devStore.processedPaymentIdempotencyKeys, requests: companyPaymentRequests,
  });
  try { return await work(); }
  catch (error) {
    devStore.bangladeshApps = backup.apps;
    devStore.auditActivities = backup.audit;
    devStore.syntheticSimulationCodeCounter = backup.codes;
    devStore.processedPaymentIdempotencyKeys = backup.keys;
    companyPaymentRequests.clear();
    for (const [key, value] of backup.requests) companyPaymentRequests.set(key, value);
    throw error;
  } finally { companySubmissionLocks.delete(submissionId); }
}

export const companySubmissionFixture = {
  read(submissionId: string, actor: StaffSession): BangladeshApplicationRecord[] {
    requireCompanyFixture(actor);
    return devStore.bangladeshApps.filter(c => c.companySubmissionId === submissionId).map(c => cloneBangladeshCase(c));
  },
  async save(input: {
    submissionId: string; companyId: string; companyName: string;
    slots: readonly CompanyApplicantSlot[]; actor: StaffSession;
  }): Promise<BangladeshApplicationRecord[]> {
    requireCompanyFixture(input.actor);
    const {submissionId,companyId,companyName,slots,actor}=input;
    if (!submissionId || !companyId || !slots.length || new Set(slots.map(s=>s.slotId)).size!==slots.length)
      throw new Error('VALIDATION_FAILED');
    return companyFixtureTransaction(submissionId,async()=>{
      const existing=devStore.bangladeshApps.filter(c=>c.companySubmissionId===submissionId);
      if (existing.some(c=>c.locked || c.submittingCompanyId!==companyId)) throw new Error('SUBMISSION_CONFLICT');
      for (const old of existing.filter(c=>!slots.some(s=>s.slotId===c.companyApplicantSlotId))) {
        await adminApi.cancelAssistedDraft({caseId:old.caseId,expectedRevision:old.revision,
          reason:'Applicant removed from company submission before finalization.',actor});
        delete old.companySubmissionId;
        delete old.companyApplicantSlotId;
        delete old.companyConsentAccepted;
      }
      const result:BangladeshApplicationRecord[]=[];
      for (const slot of slots) {
        const prior=existing.find(c=>c.companyApplicantSlotId===slot.slotId);
        const caseId=prior?.caseId ?? slot.draftCaseId;
        const stored=caseId ? devStore.bangladeshApps.find(c=>c.caseId===caseId) : undefined;
        if (caseId && (!stored || stored.locked || stored.submittingCompanyId!==companyId ||
          (stored.companySubmissionId && stored.companySubmissionId!==submissionId) ||
          (stored.companyApplicantSlotId && stored.companyApplicantSlotId!==slot.slotId) ||
          (slot.draftRecord && stored.revision!==slot.draftRecord.revision))) throw new Error('SUBMISSION_CONFLICT');
        const saved=await adminApi.saveAssistedDraft({caseId,expectedRevision:stored?.revision,
          snapshot:slot.snapshot,documents:slot.documents,submissionMode:'COMPANY_REPRESENTATIVE',
          submittingCompanyId:companyId,submittingCompanyName:companyName,
          recruitingAgencyName:slot.recruitingAgencyName,recruitingAgencyLicenseNumber:slot.recruitingAgencyLicenseNumber,
          syntheticSimulationCase:true,actor});
        const record=devStore.bangladeshApps.find(c=>c.caseId===saved.data?.caseId);
        if (!record) throw new Error('INVALID_RESPONSE');
        record.companySubmissionId=submissionId;
        record.companyApplicantSlotId=slot.slotId;
        record.companyConsentAccepted=slot.consentAccepted;
        result.push(cloneBangladeshCase(record));
      }
      return result;
    });
  },
  async finalize(input: {
    submissionId: string; companyId: string; companyName: string;
    slots: readonly CompanyApplicantSlot[]; actor: StaffSession;
  }): Promise<BangladeshApplicationRecord[]> {
    requireCompanyFixture(input.actor);
    const {submissionId, companyId, companyName, slots, actor} = input;
    const review = reviewCompanySubmission(slots, slot =>
      validateFullApplicationIntake(slot.snapshot, slot.documents, slot.consentAccepted).valid);
    if (!submissionId || !companyId || !review.canFinalize ||
        new Set(slots.map(s => s.slotId)).size !== slots.length)
      throw new Error('VALIDATION_FAILED');
    return companyFixtureTransaction(submissionId, async () => {
      const existing = devStore.bangladeshApps.filter(c => c.companySubmissionId === submissionId);
      if (existing.some(c => c.submittingCompanyId !== companyId)) throw new Error('SUBMISSION_CONFLICT');
      if (!existing.some(c => c.locked)) {
        for (const old of existing.filter(c => !slots.some(s => s.slotId === c.companyApplicantSlotId))) {
          await adminApi.cancelAssistedDraft({caseId:old.caseId,expectedRevision:old.revision,
            reason:'Applicant removed from company submission before finalization.',actor});
          delete old.companySubmissionId;
          delete old.companyApplicantSlotId;
          delete old.companyConsentAccepted;
        }
      }
      const retained = existing.filter(c => c.companySubmissionId === submissionId);
      if (retained.some(c => c.locked)) {
        if (retained.length !== slots.length || retained.some(c => !slots.some(s => s.slotId === c.companyApplicantSlotId)))
          throw new Error('SUBMISSION_CONFLICT');
        return retained.map(c => cloneBangladeshCase(c));
      }
      const result: BangladeshApplicationRecord[] = [];
      for (const slot of slots) {
        const prior = existing.find(c => c.companyApplicantSlotId === slot.slotId);
        const caseId = prior?.caseId ?? slot.draftCaseId;
        const stored = caseId ? devStore.bangladeshApps.find(c => c.caseId === caseId) : undefined;
        if (caseId && (!stored || stored.locked || stored.submittingCompanyId !== companyId ||
            (stored.companySubmissionId && stored.companySubmissionId !== submissionId) ||
            (stored.companyApplicantSlotId && stored.companyApplicantSlotId !== slot.slotId) ||
            (slot.draftRecord && stored.revision !== slot.draftRecord.revision)))
          throw new Error('SUBMISSION_CONFLICT');
        const saved = await adminApi.saveAssistedDraft({
          caseId, expectedRevision: stored?.revision, snapshot: slot.snapshot, documents: slot.documents,
          submissionMode: 'COMPANY_REPRESENTATIVE', submittingCompanyId: companyId,
          submittingCompanyName: companyName, recruitingAgencyName: slot.recruitingAgencyName,
          recruitingAgencyLicenseNumber: slot.recruitingAgencyLicenseNumber, syntheticSimulationCase: true, actor,
        });
        const record = devStore.bangladeshApps.find(c => c.caseId === saved.data?.caseId);
        if (!record) throw new Error('INVALID_RESPONSE');
        record.companySubmissionId = submissionId;
        record.companyApplicantSlotId = slot.slotId;
        record.companyConsentAccepted = true;
        const finalized = await adminApi.finalizeAssistedApplication({
          caseId: record.caseId, expectedRevision: record.revision, snapshot: slot.snapshot,
          documents: slot.documents, consentAccepted: true, submissionMode: 'COMPANY_REPRESENTATIVE',
          submittingCompanyId: companyId, submittingCompanyName: companyName,
          recruitingAgencyName: slot.recruitingAgencyName,
          recruitingAgencyLicenseNumber: slot.recruitingAgencyLicenseNumber, actor,
        });
        if (!finalized.data?.locked) throw new Error('INVALID_RESPONSE');
        result.push(finalized.data);
      }
      return result;
    });
  },
  async pay(input: {
    submissionId: string; requestKey: string; outcome: 'PAID' | 'PENDING' | 'FAILED';
    channel: 'ONLINE' | 'BRANCH'; methodGroup: 'MOBILE_BANKING' | 'CARD' | 'INTERNET_BANKING';
    selectedMethod: string; actor: StaffSession;
  }): Promise<BangladeshApplicationRecord[]> {
    requireCompanyFixture(input.actor);
    return companyFixtureTransaction(input.submissionId, async () => {
      const cases = devStore.bangladeshApps.filter(c => c.companySubmissionId === input.submissionId);
      if (!cases.length || cases.some(c => !c.locked || !c.companyApplicantSlotId ||
          c.submittingCompanyId !== cases[0].submittingCompanyId)) throw new Error('INVALID_STATE');
      const signature = JSON.stringify([input.submissionId,input.outcome,input.channel,input.methodGroup,input.selectedMethod]);
      const previous = companyPaymentRequests.get(input.requestKey);
      if (previous && previous !== signature) throw new Error('IDEMPOTENCY_CONFLICT');
      if (previous || cases.every(c => c.paidStatus === 'PAID')) return cases.map(c => cloneBangladeshCase(c));
      if (cases.some(c => c.paidStatus === 'PENDING')) throw new Error('PAYMENT_PENDING');
      for (const c of cases) {
        if (c.paidStatus === 'PAID') continue;
        await adminApi.createAndSimulatePayment({
          caseId: c.caseId, channel: input.channel, methodGroup: input.methodGroup,
          selectedMethod: input.selectedMethod, outcome: input.outcome,
          idempotencyKey: input.requestKey + ':' + c.caseId, actor: input.actor,
        });
      }
      companyPaymentRequests.set(input.requestKey, signature);
      return devStore.bangladeshApps.filter(c => c.companySubmissionId === input.submissionId).map(c => cloneBangladeshCase(c));
    });
  },
  async cancelPending(submissionId: string, actor: StaffSession): Promise<BangladeshApplicationRecord[]> {
    requireCompanyFixture(actor);
    return companyFixtureTransaction(submissionId, async () => {
      const cases = devStore.bangladeshApps.filter(c => c.companySubmissionId === submissionId);
      if (!cases.length || cases.some(c => c.paidStatus === 'PAID')) throw new Error('INVALID_STATE');
      for (const c of cases) {
        const pending = c.paymentHistory.find(p => p.status === 'PENDING');
        if (pending?.attemptId) await adminApi.cancelPaymentAttempt({caseId: c.caseId, attemptId: pending.attemptId, actor});
      }
      return devStore.bangladeshApps.filter(c => c.companySubmissionId === submissionId).map(c => cloneBangladeshCase(c));
    });
  },
};

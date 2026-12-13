/**
 * Authoritative One World.BD Admin Typed API Contracts (FINAL R3).
 * Shared DTO boundary compatible with the Citizen platform and owbd-api-candidate.
 */

export type AdminWorkspaceId = 'bangladesh' | 'serbia' | 'administration';

export type StaffRole =
  | 'BD_INTAKE'
  | 'BD_REVIEWER'
  | 'BD_LEAD'
  | 'RS_INTAKE'
  | 'RS_LEAD'
  | 'RS_INSPECTOR'
  | 'RS_DECIDER'
  | 'RS_RELEASER'
  | 'SUPER_ADMIN';

export type OfficeCode = 'BD' | 'RS' | 'GLOBAL';

export type ApplicationSource = 'SELF_SERVICE' | 'BD_ASSISTED' | 'COMPANY_ASSISTED';

export type ApplicantAccountType = 'INDIVIDUAL' | 'COMPANY';

export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'FAILED';

export type RoutingRoute = 'DIRECT_DEFAULT' | 'OPTIONAL_REVIEW';

export type BangladeshReviewStatus =
  | 'DRAFT'
  | 'AWAITING_PAYMENT'
  | 'PENDING_REVIEW'
  | 'IN_REVIEW'
  | 'EVIDENCE_REQUESTED'
  | 'READY_FOR_TRANSFER'
  | 'TRANSFERRED';

export type SerbiaCaseStatus =
  | 'PENDING_RECEIPT'
  | 'UNLINKED_EMPLOYER'
  | 'IN_PROCESSING'
  | 'INSPECTION_IN_PROGRESS'
  | 'INSPECTION_LOCKED'
  | 'DECISION_PENDING'
  | 'DECIDED'
  | 'REPORT_RELEASED';

export type AgingBand = 'NORMAL' | 'YELLOW_1_9' | 'ORANGE_10_14' | 'RED_15_30' | 'ESCALATED_31_PLUS';

export type InspectionAreaId = 'EMPLOYER' | 'WORKPLACE' | 'ACCOMMODATION';

export type InspectionOutcome =
  | 'SATISFACTORY'
  | 'UNSATISFACTORY'
  | 'NOT_APPLICABLE'
  | 'UNABLE_TO_VERIFY';

export type DecisionOutcome = 'APPROVED' | 'NOT_APPROVED' | 'ADDITIONAL_EVIDENCE_REQUIRED';

export type ReportRecipientCategory =
  | 'CLIENT'
  | 'MINISTRY'
  | 'BMET'
  | 'EMBASSY_ROME'
  | 'BANGLADESH_OFFICE'
  | 'SERBIA_OFFICE';

export type DeliveryStatus = 'QUEUED' | 'DELIVERED_SIMULATED' | 'FAILED' | 'WITHDRAWN';

export type StaffLifecycleStatus = 'PENDING' | 'ACTIVE' | 'REVOKED';

export type PolicyLifecycleStatus = 'STAGED' | 'VALIDATED' | 'ACTIVE' | 'RETIRED';

export type ContentLifecycleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type ServerActionCode =
  | 'CASE_VIEW'
  | 'BD_ASSISTED_CREATE'
  | 'BD_ASSIGN_REVIEWER'
  | 'BD_SAVE_REVIEW'
  | 'BD_ISSUE_EVIDENCE_REQUEST'
  | 'BD_TRANSFER_TO_SERBIA'
  | 'RS_LINK_EMPLOYER'
  | 'RS_ASSIGN_OFFICER'
  | 'RS_START_PROCESSING'
  | 'RS_MANAGE_SITE'
  | 'RS_EDIT_INSPECTION'
  | 'RS_LOCK_INSPECTION'
  | 'RS_START_REINSPECTION'
  | 'RS_SUBMIT_DECISION'
  | 'RS_VETO_AUTO_APPROVAL'
  | 'RS_RENDER_REPORT'
  | 'RS_RELEASE_REPORT'
  | 'RS_WITHDRAW_REPORT'
  | 'RS_RETRY_DISTRIBUTION'
  | 'ADMIN_MANAGE_STAFF'
  | 'ADMIN_RECOVER_COMPANY_REP'
  | 'ADMIN_PREVIEW_CORRECTION'
  | 'ADMIN_COMMIT_CORRECTION'
  | 'ADMIN_MANAGE_POLICY'
  | 'ADMIN_MANAGE_CALENDAR'
  | 'ADMIN_MANAGE_REFERENCE'
  | 'ADMIN_MANAGE_CONTENT'
  | 'ADMIN_VIEW_AUDIT';

export interface StaffSession {
  sessionId: string;
  staffId: string;
  fullName: string;
  email: string;
  activeRole: StaffRole;
  authorizedRoles: StaffRole[];
  office: OfficeCode;
  authorizedWorkspaces: AdminWorkspaceId[];
  expiresAt: string;
  status: StaffLifecycleStatus;
}

export interface ApiErrorDetail {
  field?: string;
  code: string;
  message: string;
}

export interface ApiEnvelope<T> {
  ok: boolean;
  operationId: string;
  requestId: string;
  timestamp: string;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PaymentAttemptRecord {
  paymentOrderId: string;
  receiptReference: string | null;
  amountBdt: number;
  status: PaymentStatus;
  recordedAt: string;
  channelLabel: string;
  feePolicyVersion: string;
}

export interface EvidenceRequestRecord {
  requestId: string;
  category: string;
  requestedBy: string;
  requestedAt: string;
  note: string;
  status: 'OPEN' | 'RESPONDED' | 'RESOLVED';
  responseSummary?: string;
}

export interface BangladeshApplicationRecord {
  caseId: string;
  reference: string;
  applicantName: string;
  passportNumber: string;
  serviceType: string;
  accountType: ApplicantAccountType;
  source: ApplicationSource;
  submittingCompanyId: string | null;
  submittingCompanyName: string | null;
  employerDeclaredName: string;
  submittedAt: string;
  paidStatus: PaymentStatus;
  amountBdt: number;
  routing: RoutingRoute;
  reviewStatus: BangladeshReviewStatus;
  assigneeId: string | null;
  assigneeName: string | null;
  applicationVersion: number;
  revision: number;
  locked: boolean;
  transferReference: string | null;
  transferCommittedAt: string | null;
  identityCheckPassed: boolean;
  employerDocCheckPassed: boolean;
  reviewSummaryNote: string;
  paymentHistory: PaymentAttemptRecord[];
  evidenceRequests: EvidenceRequestRecord[];
  allowedActions: ServerActionCode[];
}

export interface BangladeshDashboardMetrics {
  draftUnpaid: number;
  paidReview: number;
  readyTransferred: number;
}

export interface InspectionCriterionRecord {
  criterionId: string;
  area: InspectionAreaId;
  order: number;
  labelEn: string;
  labelBn: string;
  outcome: InspectionOutcome | null;
  observation: string;
  reason: string;
  naTrigger: string;
  evidenceAttached: boolean;
}

export interface SiteRecord {
  siteId: string;
  siteType: 'WORKPLACE' | 'ACCOMMODATION';
  version: number;
  lockedByInspection: boolean;
  address: string;
  municipality: string;
  capacityCount: number;
  accessStatus: 'CONFIRMED' | 'DENIED' | 'UNCONFIRMED';
  updatedAt: string;
}

export interface ReportDistributionRecord {
  deliveryId: string;
  recipientCategory: ReportRecipientCategory;
  reportVersion: number;
  status: DeliveryStatus;
  updatedAt: string;
  simulatedChannel: boolean;
  failureReason?: string;
}

export interface SerbiaCaseRecord {
  caseId: string;
  clientReference: string;
  applicantName: string;
  source: ApplicationSource;
  submittingCompanyName: string | null;
  verifiedEmployerId: string | null;
  verifiedEmployerName: string | null;
  verifiedEmployerRegistryCode: string | null;
  verifiedEmployerRegistryAuthority: string | null;
  receivedAt: string;
  ageDays: number;
  agingBand: AgingBand;
  status: SerbiaCaseStatus;
  assigneeId: string | null;
  assigneeName: string | null;
  applicationVersion: number;
  revision: number;
  sites: SiteRecord[];
  inspectionAttempt: number;
  inspectionLocked: boolean;
  inspectionCriteria: InspectionCriterionRecord[];
  autoApprovalEligible: boolean;
  autoApprovalRuleVersion: string;
  autoApprovalVetoed: boolean;
  autoApprovalVetoReason?: string;
  decisionOutcome: DecisionOutcome | null;
  decisionReason: string;
  decisionCommittedAt: string | null;
  reportVersion: number;
  reportReference: string | null;
  reportReleased: boolean;
  reportContentHash: string | null;
  reportPublishableExplanationEn: string;
  reportPublishableExplanationBn: string;
  distributions: ReportDistributionRecord[];
  allowedActions: ServerActionCode[];
}

export interface SerbiaDashboardMetrics {
  pending: number;
  processing: number;
  escalations: number;
  unlinkedEmployers: number;
}

export interface VerifiedEmployerGroup {
  employerId: string;
  legalName: string;
  registryAuthority: string;
  registryCode: string;
  municipality: string;
  linkedCaseCount: number;
  verifiedAt: string;
}

export interface StaffAccountRecord {
  staffId: string;
  fullName: string;
  email: string;
  office: OfficeCode;
  role: StaffRole;
  status: StaffLifecycleStatus;
  revision: number;
  updatedAt: string;
  lastActionReason: string;
}

export interface CompanyRepresentativeRecord {
  membershipId: string;
  companyName: string;
  registrationCode: string;
  activeRepresentativeName: string;
  activeRepresentativeEmail: string;
  revision: number;
  updatedAt: string;
}

export interface PolicyRecord {
  policyId: string;
  formId: 'FM23' | 'FM24' | 'FM30' | 'FM31';
  category: 'FEE' | 'APPROVAL' | 'RETENTION' | 'SETTINGS';
  nameEn: string;
  nameBn: string;
  version: string;
  status: PolicyLifecycleStatus;
  effectiveDate: string;
  summary: string;
  revision: number;
}

export interface WorkingCalendarRecord {
  calendarId: string;
  version: string;
  supportedYears: string;
  timezone: 'Europe/Belgrade';
  monThuHours: string;
  fridayHours: string;
  publishedHolidayCount: number;
  status: PolicyLifecycleStatus;
  effectiveDate: string;
}

export interface ReferenceDatasetRecord {
  datasetId: string;
  code: string;
  nameEn: string;
  nameBn: string;
  version: string;
  entryCount: number;
  provenance: string;
  effectiveDate: string;
  verified: boolean;
}

export interface ContentArticleRecord {
  contentId: string;
  slug: string;
  titleEn: string;
  titleBn: string;
  category: string;
  status: ContentLifecycleStatus;
  version: number;
  updatedAt: string;
}

export interface AuditActivityRecord {
  activityId: string;
  timestamp: string;
  category: 'AUTH' | 'REVIEW' | 'TRANSFER' | 'INSPECTION' | 'DECISION' | 'REPORT' | 'GOVERNANCE';
  actorName: string;
  actorRole: StaffRole;
  action: string;
  targetReference: string;
  summary: string;
  revisionLabel?: string;
}

export interface CorrectionPreviewResult {
  caseReference: string;
  currentRevision: number;
  previewDigest: string;
  fieldId: string;
  beforeValue: string;
  afterValue: string;
  serverDerivedImpacts: string[];
}

export interface SuperAdminMetrics {
  activeCases: number;
  pendingTasks: number;
  escalations: number;
  failedDeliveries: number;
  activePolicyVersions: number;
}

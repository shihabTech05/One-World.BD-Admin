import type { OfficeView } from '../office/office-client.mjs';
/**
 * Authoritative One World.BD Admin Typed API Contracts (FINAL R3).
 * Shared DTO boundary compatible with the Citizen platform and authoritative Supabase API.
 */

export type AdminWorkspaceId = 'bangladesh' | 'serbia' | 'administration';

export type StaffRole =
  | 'BD_INTAKE'
  | 'BD_REVIEWER'
  | 'BD_LEAD'
  | 'BD_TRANSLATOR'
  | 'BD_GOV_RECORDER'
  | 'RS_INTAKE'
  | 'RS_LEAD'
  | 'RS_INSPECTOR'
  | 'RS_LEGAL'
  | 'RS_FINAL'
  | 'RS_DECIDER'
  | 'RS_RELEASER'
  | 'SUPER_ADMIN';

export type OfficeCode = 'BD' | 'RS' | 'GLOBAL';

export type ApplicationSource = 'SELF_SERVICE' | 'BD_ASSISTED' | 'COMPANY_ASSISTED';

export type SubmissionMode = 'INDIVIDUAL_WALK_IN' | 'COMPANY_REPRESENTATIVE';

export type ApplicantAccountType = 'INDIVIDUAL' | 'COMPANY';

export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'FAILED';

export type ProvisioningStatus = 'NOT_APPLICABLE' | 'PROVISIONED' | 'PAID_PROVISIONING_PENDING' | 'FAILED';

export type RoutingRoute = 'DIRECT_DEFAULT' | 'OPTIONAL_REVIEW';

export type BangladeshReviewStatus =
  | 'DRAFT'
  | 'AWAITING_PAYMENT'
  | 'PENDING_REVIEW'
  | 'IN_REVIEW'
  | 'EVIDENCE_REQUESTED'
  | 'READY_FOR_TRANSFER'
  | 'TRANSFERRED'
  | 'CANCELLED_DRAFT';

export type SerbiaCaseStatus =
  | 'PENDING_RECEIPT'
  | 'UNLINKED_EMPLOYER'
  | 'IN_PROCESSING'
  | 'INSPECTION_IN_PROGRESS'
  | 'INSPECTION_LOCKED'
  | 'LEGAL_REVIEW_PENDING'
  | 'LEGAL_IN_PROGRESS'
  | 'DECISION_PENDING'
  | 'PENDING_HOLD'
  | 'REFERRED_TO_GOV'
  | 'DECIDED'
  | 'TRANSLATION_PENDING'
  | 'GOV_DECISION_PENDING'
  | 'REPORT_RELEASED';

export type AgingBand = 'NORMAL' | 'YELLOW_1_9' | 'ORANGE_10_14' | 'RED_15_30' | 'ESCALATED_31_PLUS';

export type InspectionAreaId = 'EMPLOYER' | 'WORKPLACE' | 'ACCOMMODATION';

export type InspectionOutcome =
  | 'SATISFACTORY'
  | 'UNSATISFACTORY'
  | 'NOT_APPLICABLE'
  | 'UNABLE_TO_VERIFY';

export type SiteAccessResult = 'GRANTED' | 'DENIED' | 'UNCONFIRMED';

export type VerificationResultCode = 'MATCH' | 'MISMATCH' | 'UNVERIFIED' | 'NOT_APPLICABLE';

export type DecisionOutcome = 'APPROVED' | 'NOT_APPROVED' | 'ADDITIONAL_EVIDENCE_REQUIRED';

export type FinalCheckerAction = 'ACCEPT' | 'REJECT' | 'PENDING';

export type GovernmentDecisionOutcome = 'GOV_APPROVED' | 'GOV_REJECTED';

export type SerbiaDutyCode =
  | 'RS_INSPECTOR'
  | 'RS_LEGAL'
  | 'RS_FINAL'
  | 'RS_DECIDER'
  | 'RS_RELEASER'
  | 'RS_LEAD';

export type Ow14DistributionDestination =
  | 'OWBD'
  | 'BD_MINISTRY'
  | 'BMET'
  | 'RS_OFFICE'
  | 'ARCHIVE';

export type LegacyReportRecipientCategory =
  | 'CLIENT'
  | 'MINISTRY'
  | 'BMET'
  | 'EMBASSY_ROME'
  | 'BANGLADESH_OFFICE'
  | 'SERBIA_OFFICE';

export type ReportRecipientCategory =
  | Ow14DistributionDestination
  | LegacyReportRecipientCategory;

export type DeliveryStatus = 'QUEUED' | 'DELIVERED_SIMULATED' | 'FAILED' | 'WITHDRAWN';

export type StaffLifecycleStatus = 'PENDING' | 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'REVOKED';

export type PolicyLifecycleStatus = 'STAGED' | 'VALIDATED' | 'ACTIVE' | 'RETIRED';

export type ContentLifecycleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type ServerActionCode =
  | 'CASE_VIEW'
  | 'BD_ASSISTED_CREATE'
  | 'BD_MANAGE_COMPANIES'
  | 'BD_ASSIGN_REVIEWER'
  | 'BD_SAVE_REVIEW'
  | 'BD_COMPLETE_REVIEW'
  | 'BD_REOPEN_REVIEW'
  | 'BD_ISSUE_EVIDENCE_REQUEST'
  | 'BD_RESOLVE_REQUEST'
  | 'BD_TRANSFER_TO_SERBIA'
  | 'BD_TRANSLATION_EDIT'
  | 'BD_TRANSLATION_SUBMIT'
  | 'BD_RECORD_GOV_DECISION'
  | 'RS_RECEIVE_TRANSFER'
  | 'RS_LINK_EMPLOYER'
  | 'RS_ASSIGN_OFFICER'
  | 'RS_START_PROCESSING'
  | 'RS_MANAGE_SITE'
  | 'RS_REVISE_SITE'
  | 'RS_RESOLVE_REQUEST'
  | 'RS_EDIT_INSPECTION'
  | 'RS_LOCK_INSPECTION'
  | 'RS_START_REINSPECTION'
  | 'RS_LEGAL_EDIT'
  | 'RS_LEGAL_SUBMIT'
  | 'RS_FINAL_DECIDE'
  | 'RS_REFER_TO_GOV'
  | 'RS_SUBMIT_DECISION'
  | 'RS_VETO_AUTO_APPROVAL'
  | 'RS_RENDER_REPORT'
  | 'RS_RELEASE_REPORT'
  | 'RS_WITHDRAW_REPORT'
  | 'RS_RETRY_DISTRIBUTION'
  | 'RS_ACK_ESCALATION'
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
  authSubjectId?: string;
  employeeId?: string;
  fullName: string;
  email: string;
  activeRole: StaffRole;
  authorizedRoles: StaffRole[];
  office: OfficeCode;
  authorizedWorkspaces: AdminWorkspaceId[];
  expiresAt: string;
  status: StaffLifecycleStatus;
  accessToken?: string;
  refreshToken?: string;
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

/** Cursor page returned by the canonical R3 list operations. */
export interface CursorPage<T> {
  items: T[];
  total?: number;
  nextCursor?: string;
}

export type AdminConfigKind =
  | 'fees'
  | 'approval'
  | 'calendar'
  | 'staff'
  | 'devices'
  | 'networks'
  | 'reference'
  | 'content'
  | 'retention'
  | 'settings'
  | 'offices';

/** Exact A67 projection. `fields` contains canonical FieldMap identifiers only. */
export interface AdminConfigRecordView {
  recordId: string;
  kind: AdminConfigKind;
  revision: number;
  version: number;
  status: string;
  fields: Record<string, unknown>;
  allowedActions: string[];
}

export interface UploadedFileSlotRecord {
  fileId: string;
  linkId: string;
  fieldId: string;
  labelEn: string;
  labelBn: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedAt: string;
  uploadedBy: string;
  status: 'ATTACHED' | 'VERIFIED' | 'REJECTED';
}

export interface DocumentReviewItem {
  documentId: string;
  fieldId: string;
  documentLabel: string;
  status: VerificationResultCode;
  reason: string;
}

export interface IdentityCheckRecord {
  kind: string; // F-0399
  source: string; // F-0400
  result: VerificationResultCode; // F-0401
  reason: string; // F-0404
}

export interface EmployerCheckRecord {
  checkId: string;
  registryName: string; // F-0408
  registryUrl: string; // F-0409
  registryReference: string; // F-0410
  result: VerificationResultCode; // F-0413
  findings: string; // F-0414
  evidenceId?: string; // F-0415
}

export interface PaymentAttemptRecord {
  paymentOrderId: string;
  attemptId?: string;
  receiptReference: string | null;
  amountBdt: number;
  status: PaymentStatus;
  recordedAt: string;
  channelLabel: string;
  methodGroup?: string;
  selectedMethod?: string;
  feePolicyVersion: string;
}

export interface EvidenceRequestRecord {
  requestId: string;
  requestType: string; // F-0464
  category: string; // F-0465
  requestedBy: string;
  requestedAt: string;
  dueAt?: string; // F-0467
  note: string; // F-0466
  status: 'OPEN' | 'RESPONDED' | 'RESOLVED';
  responseSummary?: string; // F-0473
  responseAttachmentName?: string; // F-0474
  resolutionDisposition?: 'ACCEPTED' | 'FOLLOW_UP_REQUIRED';
  resolutionReason?: string;
}

export interface ReleasedReportProjection {
  reportId: string;
  reportReference: string;
  version: number;
  releasedAt: string;
  outcome: DecisionOutcome;
  withdrawn: boolean;
  withdrawalReason?: string;
  contentHash: string;
  explanationEn: string;
  explanationBn: string;
}

/**
 * Full Citizen-parity FM02–FM06 intake field snapshot (exact FINAL R3 field IDs).
 */
export interface ApplicationIntakeSnapshot {
  // FM02
  destinationCountry: string; // F-0029
  serviceType: string; // F-0320
  employmentBasis: string; // F-0321
  // FM03 Name & birth
  givenNames: string; // F-0005
  surname: string; // F-0003
  surnameAtBirth: string; // F-0004
  nameInBangla: string; // F-0710
  dateOfBirth: string; // F-0006
  placeOfBirth: string; // F-0008
  countryOfBirth: string; // F-0009
  currentNationalities: string; // F-0010
  nationalityAtBirth: string; // F-0011
  // FM03 Passport
  passportType: string; // F-0016
  otherPassportType: string; // F-0017
  passportNumber: string; // F-0018
  passportIssuingCountry: string; // F-0217
  passportIssuingAuthority: string; // F-0019
  placeOfPassportIssue: string; // F-0107
  passportIssueDate: string; // F-0020
  passportExpiryDate: string; // F-0021
  // FM03 Contact & Address
  contactRoute: 'EMAIL' | 'PHONE'; // K41
  applicantMobile: string; // F-0068
  applicantEmail: string; // F-0069
  addressType: string; // F-0329
  addressCountry: string; // F-0336
  division: string; // F-0330
  district: string; // F-0331
  postalCode: string; // F-0334
  addressLine: string; // F-0335
  // FM04 Employer & Job
  employerLegalName: string; // F-0091
  employerRegistrationNumber: string; // F-0122
  employerTaxIdentifier: string; // F-0244
  employerRegisteredAddress: string; // F-0123
  employerContactPerson: string; // F-0137
  employerContactPhone: string; // F-0139
  employerContactEmail: string; // F-0140
  jobTitle: string; // F-0110
  monthlySalary: string; // F-0111
  salaryCurrency: string; // F-0799
  representativeActing: boolean; // R7X01
  // FM05 comments
  applicationComments: string; // F-0267
}

export interface PerApplicantFeeLineItem {
  itemId: string;
  code: string;
  labelEn: string;
  labelBn: string;
  amountBdt: number;
}

export interface PerApplicantFeeBreakdown {
  caseId?: string;
  reference: string;
  applicantName: string;
  submissionMode: SubmissionMode;
  submittingCompanyName: string | null;
  recruitingAgencyName: string | null;
  employerDeclaredName: string;
  feePolicyVersion: string;
  currency: 'BDT';
  totalBdt: number;
  lineItems: PerApplicantFeeLineItem[];
  simulationDisclaimer: string;
}

export interface ApplicationVersionHistoryEntry {
  versionNumber: number;
  revision: number;
  eventType: 'DRAFT_SAVED' | 'FINALIZED_LOCKED' | 'CANCELLED_DRAFT';
  recordedAt: string;
  actorName: string;
  actorRole: StaffRole;
  summary: string;
  applicantName: string;
  passportNumber: string;
  employerDeclaredName: string;
  documentCount: number;
  snapshotCopy?: Partial<ApplicationIntakeSnapshot>;
}

export interface SimulationNotificationPreview {
  channelPreview: 'SMS_PREVIEW' | 'EMAIL_PREVIEW' | 'SMS_AND_EMAIL_PREVIEW';
  recipientDestination: string;
  receiptReference: string;
  caseReference: string;
  applicantName: string;
  demoLoginCode: string;
  issuedAt: string;
  messageTextEn: string;
  messageTextBn: string;
  simulationDisclaimer: string;
}

export interface SimulationCitizenAccessRecord {
  caseId: string;
  reference: string;
  applicantName: string;
  receiptReference: string;
  demoLoginCode: string;
  syntheticOnly: true;
  isolatedFromRealAccounts: true;
  issuedAt: string;
  notificationPreview: SimulationNotificationPreview;
}

export interface BangladeshApplicationRecord {
  /** Shared submission identity for grouped company cases. */
  companySubmissionId?: string;
  companyApplicantSlotId?: string;
  companyConsentAccepted?: boolean;
  caseId: string;
  reviewId: string;
  reference: string;
  applicantName: string;
  passportNumber: string;
  serviceType: string;
  accountType: ApplicantAccountType;
  source: ApplicationSource;
  submissionMode?: SubmissionMode;
  submittingCompanyId: string | null;
  submittingCompanyName: string | null;
  recruitingAgencyName?: string | null;
  recruitingAgencyLicenseNumber?: string | null;
  employerDeclaredName: string;
  submittedAt: string;
  paidStatus: PaymentStatus;
  provisioningStatus?: ProvisioningStatus;
  provisionedClientId?: string | null;
  amountBdt: number;
  feeBreakdown?: PerApplicantFeeBreakdown;
  routing: RoutingRoute;
  reviewStatus: BangladeshReviewStatus;
  assigneeId: string | null;
  assigneeName: string | null;
  applicationVersion: number;
  revision: number;
  locked: boolean;
  versionHistory?: ApplicationVersionHistoryEntry[];
  transferId?: string | null;
  transferReference: string | null;
  transferCommittedAt: string | null;
  serbiaAcknowledged?: boolean;
  identityCheckPassed: boolean;
  employerDocCheckPassed: boolean;
  reviewSummaryNote: string;
  internalReviewNote?: string;
  intakeSnapshot?: Partial<ApplicationIntakeSnapshot>;
  documents: UploadedFileSlotRecord[];
  documentReviews: DocumentReviewItem[];
  identityCheck: IdentityCheckRecord;
  employerCheck: EmployerCheckRecord;
  paymentHistory: PaymentAttemptRecord[];
  evidenceRequests: EvidenceRequestRecord[];
  releasedReport?: ReleasedReportProjection | null;
  syntheticSimulationCase?: boolean;
  simulationCitizenAccess?: SimulationCitizenAccessRecord | null;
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
  evidenceFileName?: string;
}

export interface InspectionAccessEventRecord {
  area: InspectionAreaId;
  result: SiteAccessResult;
  actualVisitAt: string; // RFC3339 / Europe/Belgrade local visit time
  note: string;
  recordedBy: string;
  updatedAt: string;
}

export interface InspectionHeaderRecord {
  workplaceSiteId: string; // F-0445
  accommodationSiteId: string; // F-0446
  inspectionDate: string; // F-0448
  locationSummary: string; // F-0449
  employerCheckId: string; // F-0275
}

export interface InspectionEvidenceBundle {
  workplacePhotos: UploadedFileSlotRecord[]; // F-0276
  accommodationPhotos: UploadedFileSlotRecord[]; // F-0277
  findingsSummary: string; // F-0278
  reportFile: UploadedFileSlotRecord | null; // F-0279
  inspectionComments: string; // F-0280
  attachment1: UploadedFileSlotRecord | null; // F-0281
  attachment2: UploadedFileSlotRecord | null; // F-0282
}

export interface InspectionHistoryAttempt {
  attemptId: string;
  attemptNumber: number;
  inspectorName: string;
  lockedAt: string;
  satisfactoryCount: number;
  unsatisfactoryCount: number;
  notApplicableCount: number;
  unableToVerifyCount: number;
  reopenReason?: string;
}

export interface SiteRecord {
  siteId: string;
  siteType: 'WORKPLACE' | 'ACCOMMODATION';
  version: number;
  lockedByInspection: boolean;
  address: string;
  municipality: string;
  capacityCount: number;
  provenance: string; // K14
  sourceDocumentId?: string; // K13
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
  revision?: number;
  copyEvidence?: {
    retainUntil: string;
    reportDigest: string;
    acknowledgedAt?: string;
    ackDigest?: string;
    recordedAttempts: number;
  };
}

export interface EscalationTaskRecord {
  taskId: string;
  caseId: string;
  clientReference: string;
  caseRef?: string;
  applicantName?: string;
  office: OfficeCode;
  firstReceiptAt: string;
  ageDays: number;
  agingBand: AgingBand;
  dueAt: string;
  officeId?: string;
  calendarVersion?: string;
  status: string;
  acknowledged: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  allowedActions?: string[];
  revision: number;
}

export interface CanonicalEscalationTaskView {
  taskId: string;
  caseId: string;
  caseRef: string;
  revision: number;
  firstReceivedAt: string;
  ageDays: number;
  officeId: string;
  dueAt: string;
  acknowledgedAt?: string;
  status: string;
  allowedActions: string[];
}

export interface CanonicalAuditActivityView {
  eventId: string;
  occurredAt: string;
  actorRef: string;
  action: string;
  entityType: string;
  entityRef?: string;
  result: string;
  correlationId: string;
}

export interface SerbiaCaseRecord {
  caseId: string;
  transferId?: string;
  transferReceived: boolean;
  clientReference: string;
  applicantName: string;
  passportNumber?: string;
  serviceType?: string;
  source: ApplicationSource;
  submittingCompanyId?: string | null;
  submittingCompanyName: string | null;
  employerDeclaredName?: string;
  verifiedEmployerId: string | null;
  verifiedEmployerName: string | null;
  verifiedEmployerRegistryCode: string | null;
  verifiedEmployerRegistryAuthority: string | null;
  employerCheckId?: string | null;
  receivedAt: string;
  ageDays: number;
  agingBand: AgingBand;
  calendarVersion: string;
  status: SerbiaCaseStatus;
  assigneeId: string | null;
  assigneeName: string | null;
  dutyAssignments: Partial<Record<SerbiaDutyCode, { staffId: string; staffName: string }>>;
  applicationVersion: number;
  revision: number;
  sites: SiteRecord[];
  evidenceRequests: EvidenceRequestRecord[];
  inspectionAttemptId: string;
  inspectionAttempt: number;
  inspectionLocked: boolean;
  inspectionHeader: InspectionHeaderRecord;
  inspectionAccessEvents: InspectionAccessEventRecord[];
  inspectionCriteria: InspectionCriterionRecord[];
  inspectionEvidence: InspectionEvidenceBundle;
  inspectionHistory: InspectionHistoryAttempt[];
  autoApprovalEligible: boolean;
  autoApprovalRuleVersion: string;
  autoApprovalVetoed: boolean;
  autoApprovalVetoReason?: string;
  decisionOutcome: DecisionOutcome | null;
  finalCheckerAction?: FinalCheckerAction | null;
  finalCheckerComment?: string;
  pendingOptionId?: string | null;
  pendingDurationLabel?: string | null;
  pendingDueAt?: string | null;
  pendingComment?: string;
  verificationResultLabel?: string; // F-0284
  decisionReason: string; // F-0286
  decisionCommittedAt: string | null;
  recruitingAgencyName?: string | null;
  legalAssessment?: LegalAssessmentRecord | null;
  referralRecord?: ReferralRecord | null;
  translationRecord?: TranslationRecord | null;
  governmentDecision?: GovernmentDecisionRecord | null;
  reportId?: string | null;
  reportVersion: number;
  reportReference: string | null;
  reportRendered: boolean;
  reportReleased: boolean;
  reportWithdrawn: boolean;
  reportWithdrawalReason?: string;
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
  employeeId: string; // F-0537
  fullName: string; // F-0538
  email: string; // F-0539
  office: OfficeCode; // F-0540
  role: StaffRole; // F-0541
  status: StaffLifecycleStatus;
  revision: number;
  updatedAt?: string;
  lastActionReason?: string;
  allowedActions?: string[];
}

export interface CompanyRepresentativeRecord {
  membershipId: string;
  companyId: string;
  companyName: string;
  registrationCode: string;
  activeRepresentativeName: string;
  activeRepresentativeEmail: string;
  status: 'ACTIVE' | 'REVOKED';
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
  configFields?: Record<string, string>;
  revision: number;
  allowedActions?: string[];
}

export interface CalendarHolidayItem {
  holidayId: string;
  date: string; // F-0533
  active: boolean; // F-0534
  labelEn: string; // K35
  labelBn: string; // K35
  closureType: 'PUBLIC' | 'OFFICE'; // K36
  sourceReference: string; // K37
}

export interface WorkingCalendarRecord {
  calendarId: string;
  version: string;
  supportedYears: string;
  timezone: 'Europe/Belgrade';
  monThuHours: string;
  fridayHours: string;
  publishedHolidayCount: number;
  holidays: CalendarHolidayItem[];
  status: PolicyLifecycleStatus;
  effectiveDate: string;
  revision: number;
}

export interface ReferenceDatasetRecord {
  datasetId: string;
  code: string;
  nameEn: string;
  nameBn: string;
  version: string;
  entryCount: number;
  provenance: string;
  sourceUrl?: string;
  effectiveDate: string;
  status: 'STAGED' | 'PUBLISHED' | 'RETIRED';
  verified: boolean;
  revision: number;
}

export interface ContentArticleRecord {
  contentId: string;
  slug?: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  sourceUrl?: string;
  sourceDate?: string;
  category: string;
  status: ContentLifecycleStatus;
  version: number;
  updatedAt?: string;
  allowedActions?: string[];
}

export interface AuditActivityRecord {
  activityId: string;
  timestamp: string;
  category: string;
  actorName?: string;
  actorRole?: StaffRole;
  actorRef?: string;
  action: string;
  targetReference: string;
  summary?: string;
  result?: string;
  correlationId?: string;
  entityType?: string;
  revisionLabel?: string;
  purposeScope?: string;
}

export interface CorrectionPreviewResult {
  recordId: string;
  caseReference: string;
  recordType: 'APPLICATION_SNAPSHOT' | 'EMPLOYER_LINK' | 'SITE_VERSION';
  currentRevision: number;
  previewDigest: string;
  fieldId: string;
  fieldLabel: string;
  beforeValue: string;
  afterValue: string;
  impactClass: 'LOW_METADATA' | 'MODERATE_REVIEW_SYNC' | 'HIGH_REPORT_REISSUE';
  serverDerivedImpacts: string[];
}

export interface CorrectionHistoryRecord {
  correctionId: string;
  caseReference: string;
  fieldId: string;
  beforeValue: string;
  afterValue: string;
  committedRevision: number;
  previewDigest: string;
  reason: string;
  actorName: string;
  committedAt: string;
}

export interface SuperAdminMetrics {
  activeCases: number | null;
  pendingTasks: number | null;
  escalations: number | null;
  failedDeliveries: number | null;
  activePolicyVersions: number | null;
  retentionPendingReview: number | null;
}

export interface PendingDurationOption {
  optionId: string;
  label: string;
  durationDays: number;
  policyVersion: string;
  active: boolean;
  publishedAt?: string;
  publishedBy?: string;
}

export interface LegalArtifactVersion {
  version: number;
  language: 'EN' | 'SR';
  fileName: string;
  digest: string;
  summaryText: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface LegalAssessmentRecord {
  officeView?: OfficeView;
  caseId: string;
  revision: number;
  status: 'PENDING' | 'DRAFT' | 'SUBMITTED';
  pinnedPhysicalReportFileId: string | null;
  pinnedPhysicalReportFileName: string | null;
  pinnedPhysicalReportDigest: string | null;
  sourceVersion: number;
  enSummary: string;
  srSummary: string;
  enFile: UploadedFileSlotRecord | null;
  srFile: UploadedFileSlotRecord | null;
  enHistory: LegalArtifactVersion[];
  srHistory: LegalArtifactVersion[];
  submittedAt: string | null;
  submittedBy: string | null;
}

export interface ReferralRecord {
  referralId: string;
  caseId: string;
  reason: string;
  referredAt: string;
  referredBy: string;
  sourceVersion: number;
  status: 'OPEN' | 'DECIDED';
}

export interface TranslationArtifactVersion {
  version: number;
  fileName: string;
  digest: string;
  textContent: string;
  sourceLegalEnDigest: string;
  sourceLegalSrDigest: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface TranslationRecord {
  officeView?: OfficeView;
  caseId: string;
  revision: number;
  status: 'PENDING' | 'DRAFT' | 'SUBMITTED';
  sourceLegalEnDigest: string;
  sourceLegalSrDigest: string;
  sourceLegalEnFileName: string;
  sourceLegalSrFileName: string;
  sourceLegalEnSummary: string;
  sourceLegalSrSummary: string;
  banglaText: string;
  banglaFile: UploadedFileSlotRecord | null;
  history: TranslationArtifactVersion[];
  submittedAt: string | null;
  submittedBy: string | null;
  staleSourceDetected: boolean;
}

export interface GovernmentDecisionRecord {
  decisionId: string;
  caseId: string;
  outcome: GovernmentDecisionOutcome;
  provenanceReference: string;
  evidenceNote: string;
  evidenceFileName?: string;
  simulated: true;
  recordedAt: string;
  recordedBy: string;
  revision: number;
}

export interface CompanyRegistryRecord {
  companyId: string;
  legalName: string;
  registrationCode: string;
  tradeLicenseNumber: string;
  recruitingLicenseNumber: string;
  contactPerson: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  district: string;
  status: 'ACTIVE' | 'PENDING_REVIEW' | 'SUSPENDED';
  revision: number;
  updatedAt: string;
  linkedApplicationCount: number;
}

export interface BangladeshCompanyRosterItem {
  caseId: string;
  reference: string;
  applicantName: string;
  passportNumber: string;
  employerDeclaredName?: string;
  recruitingAgencyName?: string | null;
  paidStatus: PaymentStatus;
  paymentUnknown?: boolean;
  reviewStatus: BangladeshReviewStatus;
  provisioningStatus?: ProvisioningStatus;
  requiredDocumentsAttached?: number;
  requiredDocumentsTotal?: number;
  optionalDocumentsAttached?: number;
  documentStatusSummary?: string;
  nextAction?: string;
  serbiaQueueState?: 'NOT_QUEUED' | 'QUEUED_FOR_HANDOFF' | 'TRANSFERRED_TO_SERBIA';
  submittedAt: string;
  submittedAtUnknown?: boolean;
}


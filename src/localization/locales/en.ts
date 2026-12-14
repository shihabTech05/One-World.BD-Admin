export const EN_TRANSLATIONS = {
  brandName: 'One World.BD',
  brandAdminTag: 'Admin',
  brandEmblemBangladeshAlt: 'National Emblem of Bangladesh',
  brandEmblemSerbiaAlt: 'Coat of Arms of the Republic of Serbia',
  brandIdentityAriaLabel: 'One World.BD — Bangladesh and Serbia verification identity',
  languageLabel: 'Language',
  english: 'English',
  bengali: 'বাংলা',
  serbian: 'Српски',
  workspaceSelector: 'Authorized workspace',
  workspaceBangladesh: 'Bangladesh Office',
  workspaceSerbia: 'Serbia Office',
  workspaceAdministration: 'Super Admin',
  collapseSidebar: 'Collapse sidebar',
  expandSidebar: 'Expand sidebar',
  openNavigation: 'Open navigation menu',
  closeNavigation: 'Close navigation menu',
  accountMenu: 'Account menu',
  signOut: 'Sign out',
  back: 'Back',
  cancel: 'Cancel',
  save: 'Save changes',
  confirm: 'Confirm',
  submit: 'Submit',
  retry: 'Try again',
  clearFilters: 'Clear filters',
  close: 'Close',
  searchLabel: 'Search',
  searchPlaceholder: 'Search by reference, applicant, or company',
  rowsPerPage: 'Rows per page',
  noRecords: 'No records available',
  noMatchingRecords: 'No matching records found',
  viewDetails: 'Open case',
  resumeDraft: 'Resume draft',
  fixtureBanner:
    'Synthetic development fixtures active for component testing. No real government verification or financial processing is performed.',
  connectedBanner: 'Connected to authoritative One World.BD API.',

  // Navigation items
  navBdDashboard: 'Applications queue',
  navBdAssistedIntake: 'Assisted intake',
  navRsDashboard: 'Serbia cases',
  navRsEmployers: 'Employer groups',
  navRsEscalations: 'Aging & escalations',
  navAdminOverview: 'Overview',
  navAdminStaff: 'Staff & access',
  navAdminCorrections: 'Corrections',
  navAdminPolicies: 'Policies & calendar',
  navAdminAudit: 'Activity & audit',
  navAdminCatalogue: 'UI, API & audit matrix',

  // Login SC20 & Auth
  loginTitle: 'Staff sign in',
  loginSubtitle: 'Sign in to access your authorized One World.BD workspace.',
  loginEmailLabel: 'Staff email address',
  loginEmailPlaceholder: 'name@oneworldbd.org',
  loginDevAccountPlaceholder: 'Select a staff profile or enter staff email',
  loginDevAccountHint: 'Development testing mode: choose a synthetic profile or type an email.',
  loginPasswordLabel: 'Password',
  loginButton: 'Sign in',
  loginBrandHeading: 'Integrated office management',
  loginBrandSubtitle:
    'Coordinated verification across Bangladesh Office, Serbia Office, and Super Admin governance.',
  loginHighlightBdDesc: 'Assisted intake, document review, and authorized case handoff.',
  loginHighlightRsDesc: 'Employer checks, 30-criterion inspection, and report release.',
  loginHighlightAdminDesc: 'Staff scope governance, policies, and audit ledger oversight.',
  loginPreviewLabel: 'Verification pipeline overview',
  loginPreviewStep1: 'Intake',
  loginPreviewStep2: 'BD Review',
  loginPreviewStep3: 'RS Inspection',
  loginDevProfileTitle: 'Synthetic development staff profiles',
  loginDevProfileHint:
    'Development testing only. Workspace access and allowed actions reflect each authorized staff session.',
  loginPolicyNote:
    'Managed verified login with active role and office authorization. No mandatory device or network gate.',
  loginRecoveryNote:
    'Need help signing in? Contact your Office Lead or Super Admin to manage verified staff access.',
  authValidationMissingCredentials:
    'Enter a valid staff email address and password (minimum 6 characters).',
  authInvalidCredentials: 'Invalid staff email address or password.',
  authAccountInactive: 'Your staff account is inactive, pending activation, or has been revoked.',
  authAccountSuspended:
    'Your staff account is currently suspended. Contact your Office Lead or Super Admin.',
  authUnauthorizedStaff:
    'Your account is not assigned an active authorized Admin workspace or staff role.',
  authInvalidTokenResponse:
    'Authentication response did not include a valid managed access token.',
  authSessionExpired: 'Your session expired. Sign in again to continue.',
  authSessionRevoked:
    'Your staff session or role authorization was revoked. Sign in again to continue.',
  authSessionInactive: 'Your staff session is no longer active. Sign in again.',
  authSessionMalformed:
    'Session authorization data was missing or inconsistent. Sign in again to establish a verified session.',
  authLogoutServerRevocationFailed:
    'Local session data was cleared, but server-side session revocation could not be confirmed. Close this browser or contact your administrator if on a shared device.',
  authNetworkUnavailable:
    'Unable to reach the authentication service. Check your network connection and try again.',
  authRestoreNetworkError:
    'Temporary network error while verifying your saved session. Workspace access remains locked until verified.',
  authRetryVerification: 'Retry session verification',
  authWorkspaceDenied:
    'Workspace transition denied by active role and office authorization.',
  authSignInFailed: 'Unable to sign in.',

  // Unauthorized, Not Found & Error Boundary
  unauthorizedTitle: 'Workspace access denied',
  unauthorizedDescription:
    'Your active staff role and office scope do not authorize access to this route. Return to an authorized workspace or sign in with an authorized account.',
  notFoundTitle: 'Page not available',
  notFoundDescription:
    'The requested Admin route does not exist or is unavailable in this workspace. Return to your authorized workspace.',
  returnToWorkspace: 'Return to authorized workspace',
  errorBoundaryTitle: 'Unable to display this view',
  errorBoundaryMessage:
    'An unexpected interface issue prevented this screen from rendering. Retry the view or return to your authorized workspace.',
  errorBoundaryReturn: 'Return to workspace',
  errorGenericRequestFailed:
    'The requested operation could not be completed. Please try again or contact support if the issue persists.',
  errorForbidden:
    'Your active staff role and office scope do not permit this action.',
  errorNotFound:
    'The requested record or resource could not be found.',
  errorRevisionConflict:
    'This record was updated elsewhere. Refresh to load the latest version and try again.',
  errorValidationFailed:
    'Some required fields or values are invalid. Review the highlighted inputs and try again.',
  errorRateLimited:
    'Too many requests were sent in a short period. Wait a moment and try again.',
  errorServerUnavailable:
    'The One World.BD service is temporarily unavailable. Please try again shortly.',
  errorNetworkUnavailable:
    'Unable to reach the One World.BD service. Check your network connection and try again.',
  errorMalformedResponse:
    'The service returned an unexpected response format. Please retry or contact support.',
  errorRequestCancelled:
    'The request was cancelled before completion.',
  errorOperationContract:
    'This request could not be verified against the authorized API contract.',
  errorConfigMissingProdApi:
    'Production API endpoint is not configured. Contact your system administrator.',
  errorConfigInvalidApiUrl:
    'The configured API address is invalid. Contact your system administrator.',
  errorConfigCandidateForbidden:
    'Production sign-in cannot target a candidate endpoint. Contact your system administrator.',
  errorConfigInsecureProtocol:
    'A secure HTTPS API endpoint is required. Contact your system administrator.',
  errorConfigGeneric:
    'Application API configuration is incomplete. Contact your system administrator.',
  errorCaseLoadFailed:
    'Unable to load case details. Please try again.',
  errorOperationSaveFailed:
    'Unable to save changes. Please verify your inputs and try again.',
  loadingWorkspaceAria: 'Loading workspace view',

  // Shared Documents & Previews
  docPreviewTitle: 'Preview',
  docRemoveLabel: 'Remove',
  docPrintPreview: 'Print preview',
  docDownloadCopy: 'Download authorized copy',
  docReferenceLabel: 'Document reference',
  docRecordedTimestampLabel: 'Recorded timestamp',
  docContentDigestLabel: 'Content digest',
  docSupportedFormatsHint: 'Supported formats: PDF, JPG, PNG up to 10 MiB.',
  docUploadReady: 'Select file',
  docReplaceFile: 'Replace file',
  docUploading: 'Uploading…',
  docAttachedBadge: 'Attached',
  docMissingRequired: 'Required file missing',
  docInvalidTypeError: 'Unsupported file format. Upload PDF, JPG, or PNG files only.',
  docMaxSizeError: 'File exceeds the 10 MiB maximum size limit.',
  docUploadFailed: 'Unable to upload file. Please retry.',
  docRemoveFailed: 'Unable to remove attached file.',

  // Bangladesh Office
  bdPageTitle: 'Bangladesh Office applications',
  bdPageSubtitle: 'Review submitted Citizen, Company-assisted, and Bangladesh-assisted applications.',
  bdMetricDraftUnpaid: 'Draft / unpaid',
  bdMetricPaidReview: 'Paid review',
  bdMetricReadyTransferred: 'Ready / transferred',
  bdColReference: 'Reference',
  bdColApplicant: 'Applicant',
  bdColSubmitted: 'Submitted date',
  bdColPaidStatus: 'Paid status',
  bdColRouting: 'Routing',
  bdColReviewStatus: 'Review status',
  bdColSource: 'Source',
  bdColAssignee: 'Assignee',
  bdColAction: 'Next action',
  bdFilterAllSources: 'All sources',
  bdFilterAllStatuses: 'All statuses',
  bdFilterAllCompanies: 'All submitting companies',
  bdStartAssistedIntake: 'New assisted application',
  bdTabDetails: 'Application details',
  bdTabReview: 'Evidence review',
  bdTabPayments: 'Payments (read-only)',
  bdTabTransfer: 'Transfer to Serbia',
  bdTabReleasedReport: 'Released report',
  bdReadOnlyPaymentNotice:
    'Payment outcomes are committed by the backend payment engine and are strictly read-only for staff. Manual payment marking is not permitted.',
  bdTransferAction: 'Commit transfer to Serbia Office',
  bdIssueRequestAction: 'Issue evidence request',
  bdAssignAction: 'Assign reviewer',
  bdSaveReviewAction: 'Save review checks',
  bdCompleteReviewAction: 'Complete review',
  bdReopenReviewAction: 'Reopen review',
  bdCompanyDrilldown: 'Submitting company drill-down',
  bdFilterByCompany: 'Filter queue by company',
  bdCompanyDrawerSubtitle: 'Applications submitted through this authorized company account.',
  bdAssistedRestrictedTitle: 'Assisted intake restricted',
  bdAssistedRestrictedDesc:
    'Your active Bangladesh Office role does not authorize creating assisted applications.',
  bdAssistedSaveDraft: 'Save draft',
  bdAssistedCancelDraft: 'Cancel draft',
  bdAssistedStep1: 'Step 1: Service selection',
  bdAssistedStep2: 'Step 2: Applicant identity & portrait',
  bdAssistedStep3: 'Step 3: Employer & employment offer',
  bdAssistedStep4: 'Step 4: Supporting documents',
  bdAssistedStep5: 'Step 5: Review & finalize',
  bdAssistedStep6: 'Step 6: Simulated payment & receipt',
  bdAssistedContinue: 'Continue',
  bdAssistedFinalizeLock: 'Finalize & lock application',
  bdAssistedDraftSaved: 'Assisted application draft saved.',
  bdAssistedDraftCancelled: 'Assisted application draft cancelled.',

  // Serbia Office
  rsPageTitle: 'Serbia Office verification cases',
  rsPageSubtitle:
    'Manage verified employer groups, workplace and accommodation sites, 30-criterion inspections, decisions, and report distribution.',
  rsMetricPending: 'Pending receipt / intake',
  rsMetricProcessing: 'In processing & inspection',
  rsMetricEscalations: 'Open escalations',
  rsMetricUnlinked: 'Unlinked employers',
  rsColClientRef: 'Client reference',
  rsColApplicant: 'Applicant',
  rsColReceived: 'Received date',
  rsColAgeBand: 'Age band',
  rsColEmployerGroup: 'Verified employer',
  rsColSource: 'Source & company',
  rsColStatus: 'Current status',
  rsColAssignee: 'Assignee',
  rsEmployersTitle: 'Verified employer groups',
  rsEmployersSubtitle:
    'Verified Serbian employers linked by official registry identity. Submitting companies remain strictly separate from Serbian employers.',
  rsEscalationsTitle: 'Aging, reminders and escalations',
  rsEscalationsSubtitle:
    'Europe/Belgrade working schedule (Monday–Thursday 10:00 AM–4:00 PM, Friday 10:00 AM–2:00 PM).',
  rsTabCaseSites: 'Case & sites',
  rsTabEvidence: 'Evidence & requests',
  rsTabInspection: '3-area inspection (30 criteria)',
  rsTabDecision: 'Decision & evaluation',
  rsTabReport: 'Report & distribution',
  rsAreaEmployer: 'Area 1: Employer inspection (EM01–EM10)',
  rsAreaWorkplace: 'Area 2: Workplace inspection (WO01–WO10)',
  rsAreaAccommodation: 'Area 3: Accommodation inspection (AC01–AC10)',
  rsOutcomeSatisfactory: 'Satisfactory',
  rsOutcomeUnsatisfactory: 'Unsatisfactory',
  rsOutcomeNotApplicable: 'Not applicable',
  rsOutcomeUnableToVerify: 'Unable to verify',
  rsReceiveTransfer: 'Receive transfer',
  rsStartProcessing: 'Start processing',
  rsLockInspection: 'Lock inspection',
  rsStartReinspection: 'Start reinspection',
  rsAddSiteAction: 'Add site version',
  rsReviseSiteAction: 'Revise site',
  rsSubmitDecision: 'Submit decision',
  rsVetoAutoApproval: 'Veto automated evaluation',
  rsRenderReport: 'Render report',
  rsPreviewReport: 'Preview canonical report',
  rsReleaseReport: 'Release report',
  rsWithdrawReport: 'Withdraw report',
  rsRetryDelivery: 'Retry failed delivery',
  rsAcknowledgeEscalation: 'Acknowledge escalation',
  rsAgeBandEscalated: 'Escalated (31+ days)',
  rsAgeBandRed: 'Red (15–30 days)',
  rsAgeBandOrange: 'Orange (10–14 days)',
  rsAgeBandYellow: 'Yellow (1–9 days)',
  rsAgeBandNormal: 'On track',
  rsAccessEmployerTitle: 'Employer premises access',
  rsAccessWorkplaceTitle: 'Workplace site access',
  rsAccessAccommodationTitle: 'Accommodation site access',
  rsFilterAllAgeBands: 'All age bands',
  rsFilterAllCases: 'All cases',
  rsFilterEmployerLinked: 'Verified employer linked',
  rsFilterEmployerUnlinked: 'Unlinked employer queue',
  rsSeparateFromEmployersHint: '(separate from Serbian employers)',
  rsUnlinkedEmployerChip: 'Unlinked employer',
  rsLinkEmployerAction: 'Link employer',

  // Super Admin
  adminOverviewTitle: 'Super Admin operations overview',
  adminOverviewSubtitle:
    'Server-derived operational metrics, escalations, delivery health, and governance registers.',
  adminMetricCases: 'Active cases',
  adminMetricTasks: 'Pending tasks',
  adminMetricEscalations: 'Open escalations',
  adminMetricFailedDeliveries: 'Failed deliveries',
  adminMetricPolicies: 'Active policy versions',
  adminStaffTitle: 'Staff and authorized access',
  adminStaffSubtitle:
    'Manage staff office roles with mandatory reasons and handle authorized company representative recovery.',
  adminCorrectionsTitle: 'Controlled corrections and reopening',
  adminCorrectionsSubtitle:
    'Preview allowlisted field corrections with digest verification and server-derived impact before committing.',
  adminPoliciesTitle: 'Policies, working calendar, references and content',
  adminPoliciesSubtitle:
    'Versioned governance lifecycle synchronized with Citizen and Admin platforms.',
  adminAuditTitle: 'Activity and audit ledger',
  adminAuditSubtitle:
    'Purpose-limited read-only redacted operational audit projections. Audit records cannot be edited or deleted.',
  adminCatalogueTitle: 'Component catalogue, API contracts and ADM audit matrix',
  adminCatalogueSubtitle:
    'Canonical MUI component inventory, individual FINAL R3 API contracts, and ADM-01–ADM-122 traceability.',

  // Common case labels
  labelVersion: 'Application version',
  labelSource: 'Source',
  labelSubmittingCompany: 'Submitting company (Applicant side)',
  labelVerifiedEmployer: 'Verified Serbian employer (Destination)',
  labelNotApplicable: 'Not applicable (Individual)',
  labelUnlinked: 'Unlinked — pending registry verification',
  sourceSelfService: 'Self-service',
  sourceBdAssisted: 'Bangladesh-assisted',
  sourceCompanyAssisted: 'Company-assisted',
  routingDirect: 'Direct route (default)',
  routingOptionalReview: 'Optional review route',
  paidPaid: 'Paid',
  paidUnpaid: 'Unpaid',
  paidPending: 'Pending',
  paidFailed: 'Failed',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  loadingOptions: 'Loading options…',
  unresolvedReferenceValue: 'saved value — unresolved reference',
} as const;

export type TranslationKey = keyof typeof EN_TRANSLATIONS;
export type TranslationDictionary = Record<TranslationKey, string>;

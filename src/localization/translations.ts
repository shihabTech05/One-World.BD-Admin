import type { AppLocale } from '../design-system/tokens/ow09Tokens';

export const TRANSLATIONS = {
  en: {
    brandName: 'One World.BD',
    brandAdminTag: 'Admin',
    languageLabel: 'Language',
    english: 'English',
    bengali: 'বাংলা',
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

    // Login SC20
    loginTitle: 'Staff sign in',
    loginSubtitle:
      'Sign in with your verified One World.BD staff account. Authorized workspaces are assigned by the backend session.',
    loginEmailLabel: 'Staff email address',
    loginPasswordLabel: 'Password',
    loginButton: 'Sign in to Admin',
    loginDevProfileTitle: 'Synthetic development staff profiles',
    loginDevProfileHint:
      'Development testing only. Workspace access and allowed actions reflect each authorized staff session.',
    loginPolicyNote:
      'Managed verified login with active role and office authorization. No mandatory device or network gate.',
    loginRecoveryNote:
      'Need account activation or password recovery? Contact your Office Lead or Super Admin to manage verified staff access.',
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
    authNetworkUnavailable:
      'Unable to reach the authentication service. Check your network connection and try again.',
    authRestoreNetworkError:
      'Temporary network error while verifying your saved session. Workspace access remains locked until verified.',
    authRetryVerification: 'Retry session verification',
    authWorkspaceDenied:
      'Workspace transition denied by active role and office authorization.',
    authSignInFailed: 'Unable to sign in.',

    // Unauthorized & Not Found
    unauthorizedTitle: 'Workspace access denied',
    unauthorizedDescription:
      'Your active staff role and office scope do not authorize access to this route. Return to an authorized workspace or sign in with an authorized account.',
    notFoundTitle: 'Page not available',
    notFoundDescription:
      'The requested Admin route does not exist or is unavailable in this workspace. Return to your authorized workspace.',
    returnToWorkspace: 'Return to authorized workspace',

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
  },
  bn: {
    brandName: 'ওয়ান ওয়ার্ল্ড.বিডি',
    brandAdminTag: 'অ্যাডমিন',
    languageLabel: 'ভাষা',
    english: 'English',
    bengali: 'বাংলা',
    workspaceSelector: 'অনুমোদিত ওয়ার্কস্পেস',
    workspaceBangladesh: 'বাংলাদেশ অফিস',
    workspaceSerbia: 'সার্বিয়া অফিস',
    workspaceAdministration: 'সুপার অ্যাডমিন',
    collapseSidebar: 'সাইডবার সংকুচিত করুন',
    expandSidebar: 'সাইডবার প্রসারিত করুন',
    openNavigation: 'নেভিগেশন মেনু খুলুন',
    closeNavigation: 'নেভিগেশন মেনু বন্ধ করুন',
    accountMenu: 'অ্যাকাউন্ট মেনু',
    signOut: 'সাইন আউট',
    back: 'পেছনে',
    cancel: 'বাতিল',
    save: 'পরিবর্তন সংরক্ষণ করুন',
    confirm: 'নিশ্চিত করুন',
    submit: 'জমা দিন',
    retry: 'আবার চেষ্টা করুন',
    clearFilters: 'ফিল্টার মুছুন',
    close: 'বন্ধ করুন',
    searchLabel: 'অনুসন্ধান',
    searchPlaceholder: 'রেফারেন্স, আবেদনকারী বা কোম্পানি দিয়ে খুঁজুন',
    rowsPerPage: 'প্রতি পৃষ্ঠায় সারি',
    noRecords: 'কোনো রেকর্ড নেই',
    noMatchingRecords: 'মিলে যাওয়া কোনো রেকর্ড পাওয়া যায়নি',
    viewDetails: 'কেস খুলুন',
    resumeDraft: 'খসড়া চালু করুন',
    fixtureBanner:
      'কম্পোনেন্ট পরীক্ষার জন্য সিন্থেটিক ডেভেলপমেন্ট ফিক্সচার সক্রিয় রয়েছে। কোনো বাস্তব সরকারি যাচাই বা আর্থিক লেনদেন সম্পাদিত হচ্ছে না।',
    connectedBanner: 'অনুমোদিত ওয়ান ওয়ার্ল্ড.বিডি এপিআই-এর সাথে সংযুক্ত।',

    // Navigation items
    navBdDashboard: 'আবেদনের তালিকা',
    navBdAssistedIntake: 'সহায়তাপ্রাপ্ত আবেদন',
    navRsDashboard: 'সার্বিয়া কেস তালিকা',
    navRsEmployers: 'নিয়োগকর্তা গ্রুপ',
    navRsEscalations: 'বকেয়া ও এসকালেশন',
    navAdminOverview: 'কার্যক্রম সারসংক্ষেপ',
    navAdminStaff: 'স্টাফ ও অ্যাক্সেস',
    navAdminCorrections: 'নিয়ন্ত্রিত সংশোধন',
    navAdminPolicies: 'নীতিমালা ও ক্যালেন্ডার',
    navAdminAudit: 'কার্যক্রম ও অডিট',
    navAdminCatalogue: 'কম্পোনেন্ট ও অডিট তালিকা',

    // Login SC20
    loginTitle: 'স্টাফ সাইন ইন',
    loginSubtitle:
      'আপনার যাচাইকৃত ওয়ান ওয়ার্ল্ড.বিডি স্টাফ অ্যাকাউন্ট দিয়ে সাইন ইন করুন। অনুমোদিত ওয়ার্কস্পেস ব্যাকএন্ড সেশন দ্বারা নির্ধারিত হয়।',
    loginEmailLabel: 'স্টাফ ইমেইল ঠিকানা',
    loginPasswordLabel: 'পাসওয়ার্ড',
    loginButton: 'অ্যাডমিনে সাইন ইন করুন',
    loginDevProfileTitle: 'সিন্থেটিক ডেভেলপমেন্ট স্টাফ প্রোফাইল',
    loginDevProfileHint:
      'শুধুমাত্র ডেভেলপমেন্ট পরীক্ষার জন্য। প্রতিটি প্রোফাইল তার অনুমোদিত ওয়ার্কস্পেস ও অনুমতি প্রতিফলিত করে।',
    loginPolicyNote:
      'পরিচালিত যাচাইকৃত লগইন, সক্রিয় ভূমিকা এবং অফিস অনুমোদন। বাধ্যতামূলক ডিভাইস বা নেটওয়ার্ক শর্ত নেই।',
    loginRecoveryNote:
      'অ্যাকাউন্ট সক্রিয়করণ বা পাসওয়ার্ড পুনরুদ্ধারের প্রয়োজন? যাচাইকৃত স্টাফ অ্যাক্সেসের জন্য আপনার অফিস লিড বা সুপার অ্যাডমিনের সাথে যোগাযোগ করুন।',
    authValidationMissingCredentials:
      'অনুগ্রহ করে বৈধ স্টাফ ইমেইল ঠিকানা এবং পাসওয়ার্ড (সর্বনিম্ন ৬ অক্ষর) লিখুন।',
    authInvalidCredentials: 'স্টাফ ইমেইল ঠিকানা বা পাসওয়ার্ড সঠিক নয়।',
    authAccountInactive: 'আপনার স্টাফ অ্যাকাউন্টটি নিষ্ক্রিয়, অপেক্ষমাণ বা বাতিল করা হয়েছে।',
    authAccountSuspended:
      'আপনার স্টাফ অ্যাকাউন্টটি বর্তমানে স্থগিত রয়েছে। অফিস লিড বা সুপার অ্যাডমিনের সাথে যোগাযোগ করুন।',
    authUnauthorizedStaff:
      'আপনার অ্যাকাউন্টে কোনো সক্রিয় অনুমোদিত অ্যাডমিন ওয়ার্কস্পেস বা স্টাফ ভূমিকা নির্ধারিত নেই।',
    authInvalidTokenResponse:
      'প্রমাণীকরণ প্রতিক্রিয়ায় বৈধ পরিচালিত অ্যাক্সেস টোকেন পাওয়া যায়নি।',
    authSessionExpired: 'আপনার সেশনের মেয়াদ শেষ হয়েছে। চালিয়ে যেতে পুনরায় সাইন ইন করুন।',
    authSessionRevoked:
      'আপনার স্টাফ সেশন বা ভূমিকার অনুমোদন বাতিল করা হয়েছে। চালিয়ে যেতে পুনরায় সাইন ইন করুন।',
    authSessionInactive: 'আপনার স্টাফ সেশনটি আর সক্রিয় নেই। পুনরায় সাইন ইন করুন।',
    authNetworkUnavailable:
      'প্রমাণীকরণ সেবার সাথে সংযোগ স্থাপন করা যায়নি। নেটওয়ার্ক পরীক্ষা করে আবার চেষ্টা করুন।',
    authRestoreNetworkError:
      'সংরক্ষিত সেশন যাচাই করার সময় সাময়িক নেটওয়ার্ক ত্রুটি হয়েছে। যাচাই সম্পন্ন না হওয়া পর্যন্ত ওয়ার্কস্পেস লক থাকবে।',
    authRetryVerification: 'সেশন পুনরায় যাচাই করুন',
    authWorkspaceDenied:
      'আপনার সক্রিয় ভূমিকা ও অফিস অনুমোদন অনুযায়ী এই ওয়ার্কস্পেসে পরিবর্তন অনুমোদিত নয়।',
    authSignInFailed: 'সাইন ইন করা সম্ভব হয়নি।',

    // Unauthorized & Not Found
    unauthorizedTitle: 'ওয়ার্কস্পেস অ্যাক্সেস অনুমোদিত নয়',
    unauthorizedDescription:
      'আপনার বর্তমান ভূমিকা ও অফিস সীমা এই পৃষ্ঠায় প্রবেশের অনুমতি দেয় না। অনুমোদিত ওয়ার্কস্পেসে ফিরে যান।',
    notFoundTitle: 'পৃষ্ঠাটি উপলব্ধ নয়',
    notFoundDescription:
      'অনুরোধকৃত অ্যাডমিন ঠিকানাটি বিদ্যমান নয় বা এই ওয়ার্কস্পেসে উপলব্ধ নয়। আপনার অনুমোদিত ওয়ার্কস্পেসে ফিরে যান।',
    returnToWorkspace: 'অনুমোদিত ওয়ার্কস্পেসে ফিরুন',

    // Bangladesh Office
    bdPageTitle: 'বাংলাদেশ অফিস আবেদনসমূহ',
    bdPageSubtitle: 'স্ব-সেবা, কোম্পানি-সহায়তাপ্রাপ্ত এবং বাংলাদেশ-সহায়তাপ্রাপ্ত আবেদনসমূহ পর্যালোচনা করুন।',
    bdMetricDraftUnpaid: 'খসড়া / অপরিশোধিত',
    bdMetricPaidReview: 'পরিশোধিত পর্যালোচনা',
    bdMetricReadyTransferred: 'প্রস্তুত / স্থানান্তরিত',
    bdColReference: 'রেফারেন্স',
    bdColApplicant: 'আবেদনকারী',
    bdColSubmitted: 'জমার তারিখ',
    bdColPaidStatus: 'পেমেন্ট অবস্থা',
    bdColRouting: 'রাউটিং',
    bdColReviewStatus: 'পর্যালোচনা অবস্থা',
    bdColSource: 'উৎস',
    bdColAssignee: 'দায়িত্বপ্রাপ্ত',
    bdColAction: 'পরবর্তী পদক্ষেপ',
    bdFilterAllSources: 'সব উৎস',
    bdFilterAllStatuses: 'সব অবস্থা',
    bdFilterAllCompanies: 'সব জমাদানকারী কোম্পানি',
    bdStartAssistedIntake: 'নতুন সহায়তাপ্রাপ্ত আবেদন',
    bdTabDetails: 'আবেদনের বিবরণ',
    bdTabReview: 'প্রমাণ পর্যালোচনা',
    bdTabPayments: 'পেমেন্ট (শুধুমাত্র পাঠযোগ্য)',
    bdTabTransfer: 'সার্বিয়ায় স্থানান্তর',
    bdTabReleasedReport: 'প্রকাশিত রিপোর্ট',
    bdReadOnlyPaymentNotice:
      'পেমেন্ট ফলাফল ব্যাকএন্ড পেমেন্ট ইঞ্জিন দ্বারা চূড়ান্ত হয় এবং স্টাফদের জন্য শুধুমাত্র পাঠযোগ্য। ম্যানুয়াল পেমেন্ট চিহ্নিতকরণ অনুমোদিত নয়।',
    bdTransferAction: 'সার্বিয়া অফিসে স্থানান্তর নিশ্চিত করুন',
    bdIssueRequestAction: 'প্রমাণ অনুরোধ পাঠান',
    bdAssignAction: 'পর্যালোচক নিয়োগ করুন',
    bdSaveReviewAction: 'পর্যালোচনা সংরক্ষণ করুন',
    bdCompleteReviewAction: 'পর্যালোচনা সম্পন্ন করুন',
    bdReopenReviewAction: 'পর্যালোচনা পুনরায় খুলুন',
    bdCompanyDrilldown: 'জমাদানকারী কোম্পানির বিবরণ',

    // Serbia Office
    rsPageTitle: 'সার্বিয়া অফিস যাচাইকরণ কেস',
    rsPageSubtitle:
      'যাচাইকৃত নিয়োগকর্তা গ্রুপ, কর্মস্থল ও আবাসন, ৩০-মানদণ্ডের পরিদর্শন, সিদ্ধান্ত এবং রিপোর্ট বিতরণ পরিচালনা করুন।',
    rsMetricPending: 'গ্রহণের অপেক্ষায়',
    rsMetricProcessing: 'প্রক্রিয়াধীন ও পরিদর্শন',
    rsMetricEscalations: 'খোলা এসকালেশন',
    rsMetricUnlinked: 'অসংযুক্ত নিয়োগকর্তা',
    rsColClientRef: 'ক্লায়েন্ট রেফারেন্স',
    rsColApplicant: 'আবেদনকারী',
    rsColReceived: 'প্রাপ্তির তারিখ',
    rsColAgeBand: 'সময়সীমা স্তর',
    rsColEmployerGroup: 'যাচাইকৃত নিয়োগকর্তা',
    rsColSource: 'উৎস ও কোম্পানি',
    rsColStatus: 'বর্তমান অবস্থা',
    rsColAssignee: 'দায়িত্বপ্রাপ্ত',
    rsEmployersTitle: 'যাচাইকৃত নিয়োগকর্তা গ্রুপ',
    rsEmployersSubtitle:
      'সরকারি রেজিস্ট্রি পরিচিতির মাধ্যমে সংযুক্ত সার্বিয়ান নিয়োগকর্তা। জমাদানকারী কোম্পানি সর্বদা আলাদা।',
    rsEscalationsTitle: 'বকেয়া, রিমাইন্ডার ও এসকালেশন',
    rsEscalationsSubtitle:
      'ইউরোপ/বেলগ্রেড কর্মঘণ্টা (সোম–বৃহঃ সকাল ১০:০০–বিকেল ৪:০০, শুক্র সকাল ১০:০০–দুপুর ২:০০)।',
    rsTabCaseSites: 'কেস ও সাইটসমূহ',
    rsTabEvidence: 'প্রমাণ ও অনুরোধ',
    rsTabInspection: '৩-ক্ষেত্র পরিদর্শন (৩০ মানদণ্ড)',
    rsTabDecision: 'সিদ্ধান্ত ও মূল্যায়ন',
    rsTabReport: 'রিপোর্ট ও বিতরণ',
    rsAreaEmployer: 'ক্ষেত্র ১: নিয়োগকর্তা পরিদর্শন (EM01–EM10)',
    rsAreaWorkplace: 'ক্ষেত্র ২: কর্মস্থল পরিদর্শন (WO01–WO10)',
    rsAreaAccommodation: 'ক্ষেত্র ৩: আবাসন পরিদর্শন (AC01–AC10)',
    rsOutcomeSatisfactory: 'সন্তোষজনক',
    rsOutcomeUnsatisfactory: 'অসন্তোষজনক',
    rsOutcomeNotApplicable: 'প্রযোজ্য নয়',
    rsOutcomeUnableToVerify: 'যাচাই করা সম্ভব নয়',
    rsReceiveTransfer: 'স্থানান্তর গ্রহণ করুন',
    rsStartProcessing: 'প্রক্রিয়াকরণ শুরু করুন',
    rsLockInspection: 'পরিদর্শন লক করুন',
    rsStartReinspection: 'পুনঃপরিদর্শন শুরু করুন',
    rsAddSiteAction: 'সাইট সংস্করণ যোগ করুন',
    rsReviseSiteAction: 'সাইট সংশোধন',
    rsSubmitDecision: 'সিদ্ধান্ত জমা দিন',
    rsVetoAutoApproval: 'স্বয়ংক্রিয় মূল্যায়ন বাতিল করুন',
    rsRenderReport: 'রিপোর্ট তৈরি করুন',
    rsPreviewReport: 'রিপোর্ট প্রিভিউ দেখুন',
    rsReleaseReport: 'রিপোর্ট প্রকাশ করুন',
    rsWithdrawReport: 'রিপোর্ট প্রত্যাহার করুন',
    rsRetryDelivery: 'ব্যর্থ বিতরণ পুনরায় চেষ্টা করুন',
    rsAcknowledgeEscalation: 'এসকালেশন স্বীকার করুন',

    // Super Admin
    adminOverviewTitle: 'সুপার অ্যাডমিন কার্যক্রম সারসংক্ষেপ',
    adminOverviewSubtitle:
      'সার্ভার-নির্ধারিত কার্যক্রম পরিসংখ্যান, এসকালেশন, বিতরণ অবস্থা এবং শাসন রেজিস্টার।',
    adminMetricCases: 'সক্রিয় কেস',
    adminMetricTasks: 'অপেক্ষমাণ কাজ',
    adminMetricEscalations: 'খোলা এসকালেশন',
    adminMetricFailedDeliveries: 'ব্যর্থ বিতরণ',
    adminMetricPolicies: 'সক্রিয় নীতিমালা সংস্করণ',
    adminStaffTitle: 'স্টাফ এবং অনুমোদিত অ্যাক্সেস',
    adminStaffSubtitle:
      'বাধ্যতামূলক কারণসহ স্টাফ অফিস ভূমিকা পরিচালনা এবং অনুমোদিত কোম্পানি প্রতিনিধি পুনরুদ্ধার।',
    adminCorrectionsTitle: 'নিয়ন্ত্রিত সংশোধন ও পুনরায় খোলা',
    adminCorrectionsSubtitle:
      'চূড়ান্ত করার আগে অনুমোদিত ফিল্ড সংশোধনের প্রিভিউ ডাইজেস্ট ও সার্ভার প্রভাব যাচাই করুন।',
    adminPoliciesTitle: 'নীতিমালা, কর্ম-ক্যালেন্ডার, রেফারেন্স এবং কনটেন্ট',
    adminPoliciesSubtitle:
      'সিটিজেন ও অ্যাডমিন প্ল্যাটফর্মের সাথে সমন্বিত সংস্করণকৃত শাসন জীবনচক্র।',
    adminAuditTitle: 'কার্যক্রম ও অডিট লেজার',
    adminAuditSubtitle:
      'উদ্দেশ্য-সীমাবদ্ধ ও শুধুমাত্র পাঠযোগ্য অডিট বিবরণী। অডিট রেকর্ড সম্পাদনা বা মুছে ফেলা যায় না।',
    adminCatalogueTitle: 'শেয়ার্ড কম্পোনেন্ট, এপিআই চুক্তি ও অডিট তালিকা',
    adminCatalogueSubtitle:
      'শেয়ার্ড MUI কম্পোনেন্ট তালিকা, FINAL R3 এপিআই চুক্তি এবং ADM-01–ADM-122 ট্রেসেবিলিটি।',

    // Common case labels
    labelVersion: 'আবেদন সংস্করণ',
    labelSource: 'উৎস',
    labelSubmittingCompany: 'জমাদানকারী কোম্পানি (আবেদনকারী পক্ষ)',
    labelVerifiedEmployer: 'যাচাইকৃত সার্বিয়ান নিয়োগকর্তা (গন্তব্য)',
    labelNotApplicable: 'প্রযোজ্য নয় (ব্যক্তিগত)',
    labelUnlinked: 'অসংযুক্ত — রেজিস্ট্রি যাচাই অপেক্ষমাণ',
    sourceSelfService: 'স্ব-সেবা',
    sourceBdAssisted: 'বাংলাদেশ-সহায়তাপ্রাপ্ত',
    sourceCompanyAssisted: 'কোম্পানি-সহায়তাপ্রাপ্ত',
    routingDirect: 'সরাসরি রুট (ডিফল্ট)',
    routingOptionalReview: 'ঐচ্ছিক পর্যালোচনা রুট',
    paidPaid: 'পরিশোধিত',
    paidUnpaid: 'অপরিশোধিত',
    paidPending: 'অপেক্ষমাণ',
    paidFailed: 'ব্যর্থ',
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.en;

export function getTranslation(locale: AppLocale, key: TranslationKey): string {
  return TRANSLATIONS[locale][key] ?? TRANSLATIONS.en[key];
}

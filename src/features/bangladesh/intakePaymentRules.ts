import type {
  ApplicationVersionHistoryEntry,
  BangladeshApplicationRecord,
  BangladeshCompanyRosterItem,
  PaymentAttemptRecord,
  PaymentStatus,
  PerApplicantFeeBreakdown,
  SimulationCitizenAccessRecord,
  StaffSession,
  SubmissionMode,
  UploadedFileSlotRecord,
} from '../../api/contracts/types';
import {
  OW14_OPTIONAL_FM05_FIELD_IDS,
  OW14_REQUIRED_FM05_FIELD_IDS,
} from '../../utilities/validation';

export interface SerbiaDownstreamStageDescriptor {
  stageKey: 'PHYSICAL' | 'LEGAL' | 'FINAL' | 'PENDING_REFERRAL' | 'TRANSLATION' | 'MINISTRY_SIM' | 'RELEASE_5_COPY';
  labelEn: string;
  labelBn: string;
  labelSr: string;
}

/**
 * Authoritative downstream verification workflow preserved once a paid case enters Serbia queue.
 */
export const SERBIA_DOWNSTREAM_SEQUENCE: readonly SerbiaDownstreamStageDescriptor[] = [
  {
    stageKey: 'PHYSICAL',
    labelEn: '1. Physical inspection',
    labelBn: '১. সরেজমিন পরিদর্শন',
    labelSr: '1. Физичка инспекција',
  },
  {
    stageKey: 'LEGAL',
    labelEn: '2. Legal assessment (EN/SR)',
    labelBn: '২. আইনি মূল্যায়ন (EN/SR)',
    labelSr: '2. Правна процена (EN/SR)',
  },
  {
    stageKey: 'FINAL',
    labelEn: '3. Final decision',
    labelBn: '৩. চূড়ান্ত সিদ্ধান্ত',
    labelSr: '3. Коначна одлука',
  },
  {
    stageKey: 'PENDING_REFERRAL',
    labelEn: '4. Pending hold / Gov referral',
    labelBn: '৪. পেন্ডিং / সরকারি রেফারেল',
    labelSr: '4. На чекању / владино упућивање',
  },
  {
    stageKey: 'TRANSLATION',
    labelEn: '5. Bangla translation',
    labelBn: '৫. বাংলা অনুবাদ',
    labelSr: '5. Превод на бенгалски',
  },
  {
    stageKey: 'MINISTRY_SIM',
    labelEn: '6. Ministry simulation',
    labelBn: '৬. মন্ত্রণালয় সিমুলেশন',
    labelSr: '6. Симулација министарства',
  },
  {
    stageKey: 'RELEASE_5_COPY',
    labelEn: '7. 5-copy report release',
    labelBn: '৭. ৫-কপি প্রতিবেদন প্রকাশ',
    labelSr: '7. Издавање извештаја у 5 примерака',
  },
] as const;

/**
 * Generates repeatable system-issued Citizen simulation login codes:
 * 1 -> '111111', 2 -> '222222', 3 -> '333333', ..., 9 -> '999999', 10 -> '101010' (6+ digits)
 */
export function formatSyntheticDemoCode(sequenceNumber: number): string {
  const safeSeq = Number.isFinite(sequenceNumber) && sequenceNumber >= 1 ? Math.floor(sequenceNumber) : 1;
  if (safeSeq <= 9) {
    return String(safeSeq).repeat(6);
  }
  return String(100000 + safeSeq * 111).slice(0, 6);
}

export function buildPerApplicantFeeBreakdown(input: {
  caseId?: string;
  reference: string;
  applicantName: string;
  submissionMode: SubmissionMode;
  submittingCompanyName: string | null;
  recruitingAgencyName: string | null;
  employerDeclaredName: string;
  amountBdt?: number;
  feePolicyVersion?: string;
}): PerApplicantFeeBreakdown {
  const totalBdt = typeof input.amountBdt === 'number' && input.amountBdt > 0 ? input.amountBdt : 5500;
  const baseBdt = Math.round(totalBdt * 0.818181);
  const attestationBdt = Math.round(totalBdt * 0.118181);
  const coordinationBdt = Math.max(0, totalBdt - baseBdt - attestationBdt);

  return {
    caseId: input.caseId,
    reference: input.reference,
    applicantName: input.applicantName || 'Pending Applicant',
    submissionMode: input.submissionMode,
    submittingCompanyName: input.submittingCompanyName,
    recruitingAgencyName: input.recruitingAgencyName,
    employerDeclaredName: input.employerDeclaredName || 'Declared Serbian Employer',
    feePolicyVersion: input.feePolicyVersion ?? 'FEE-v2.1',
    currency: 'BDT',
    totalBdt,
    lineItems: [
      {
        itemId: 'fee-base',
        code: 'OWBD-VERIF-BASE',
        labelEn: 'Employment verification processing fee (per applicant)',
        labelBn: 'কর্মসংস্থান যাচাইকরণ প্রক্রিয়াকরণ ফি (প্রতি আবেদনকারী)',
        amountBdt: baseBdt,
      },
      {
        itemId: 'fee-docs',
        code: 'OWBD-DOC-ATTEST',
        labelEn: 'Passport, visa & contract dossier handling fee',
        labelBn: 'পাসপোর্ট, ভিসা ও চুক্তিপত্র নথি ব্যবস্থাপনা ফি',
        amountBdt: attestationBdt,
      },
      {
        itemId: 'fee-handoff',
        code: 'OWBD-RS-COORD',
        labelEn: 'Serbia employer verification queue coordination',
        labelBn: 'সার্বিয়া নিয়োগকর্তা যাচাইকরণ সমন্বয় ফি',
        amountBdt: coordinationBdt,
      },
    ],
    simulationDisclaimer:
      'Simulated payment schedule for demonstration only. No real bank charge, MFS debit, or live gateway settlement occurs.',
  };
}

export interface SettlementGuardResult {
  allowed: boolean;
  reason?: 'ALREADY_SETTLED' | 'IDEMPOTENT_REPLAY';
  existingOrderId?: string;
}

export function evaluatePaymentSettlementGuard(input: {
  paidStatus: PaymentStatus;
  paymentHistory: readonly PaymentAttemptRecord[];
  processedIdempotencyKeys: ReadonlySet<string>;
  idempotencyKey?: string;
  outcome: 'PAID' | 'PENDING' | 'FAILED';
}): SettlementGuardResult {
  if (input.idempotencyKey && input.processedIdempotencyKeys.has(input.idempotencyKey)) {
    const existing = input.paymentHistory.find((p) => p.status === 'PAID');
    return {
      allowed: false,
      reason: 'IDEMPOTENT_REPLAY',
      existingOrderId: existing?.paymentOrderId,
    };
  }

  const alreadyPaid =
    input.paidStatus === 'PAID' ||
    input.paymentHistory.some((item) => item.status === 'PAID' && Boolean(item.receiptReference));

  if (alreadyPaid) {
    return {
      allowed: false,
      reason: 'ALREADY_SETTLED',
      existingOrderId: input.paymentHistory.find((p) => p.status === 'PAID')?.paymentOrderId,
    };
  }

  return { allowed: true };
}

export function issueSyntheticCitizenAccess(input: {
  caseId: string;
  caseReference: string;
  applicantName: string;
  contactRoute: 'EMAIL' | 'PHONE';
  applicantMobile?: string;
  applicantEmail?: string;
  receiptReference: string;
  demoLoginCode: string;
  issuedAt: string;
}): SimulationCitizenAccessRecord {
  const destination =
    input.contactRoute === 'EMAIL' && input.applicantEmail?.trim()
      ? input.applicantEmail.trim()
      : input.applicantMobile?.trim() || input.applicantEmail?.trim() || '+8801700000000 (Simulated)';

  const channelPreview =
    input.contactRoute === 'EMAIL'
      ? input.applicantMobile?.trim()
        ? 'SMS_AND_EMAIL_PREVIEW'
        : 'EMAIL_PREVIEW'
      : 'SMS_PREVIEW';

  return {
    caseId: input.caseId,
    reference: input.caseReference,
    applicantName: input.applicantName,
    receiptReference: input.receiptReference,
    demoLoginCode: input.demoLoginCode,
    syntheticOnly: true,
    isolatedFromRealAccounts: true,
    issuedAt: input.issuedAt,
    notificationPreview: {
      channelPreview,
      recipientDestination: destination,
      receiptReference: input.receiptReference,
      caseReference: input.caseReference,
      applicantName: input.applicantName,
      demoLoginCode: input.demoLoginCode,
      issuedAt: input.issuedAt,
      messageTextEn: `Receipt ${input.receiptReference} settled for case ${input.caseReference}. Citizen portal simulation code: ${input.demoLoginCode}.`,
      messageTextBn: `রসিদ ${input.receiptReference} এবং আবেদন নম্বর ${input.caseReference}-এর জন্য সিমুলেশন লগইন কোড: ${input.demoLoginCode}।`,
      simulationDisclaimer:
        'Simulated notification preview only — no real SMS or email was sent. Issued strictly for synthetic Citizen portal testing.',
    },
  };
}

/**
 * Strictly isolates simulation Citizen login codes:
 * - Only returned for synthetic simulation cases that are PAID
 * - Strictly scoped to the exact viewing case (never exposes another applicant's code)
 * - Strictly requires an active Bangladesh-office session
 */
export function getAuthorizedSimulationAccessForCase(input: {
  targetCaseId: string;
  viewingCaseId: string;
  caseRecord: Pick<
    BangladeshApplicationRecord,
    'caseId' | 'paidStatus' | 'syntheticSimulationCase' | 'simulationCitizenAccess'
  > | null;
  actor: StaffSession | null;
}): SimulationCitizenAccessRecord | null {
  if (!input.actor || input.actor.status !== 'ACTIVE' || input.actor.office !== 'BD') {
    return null;
  }
  if (!input.caseRecord) {
    return null;
  }
  if (input.targetCaseId !== input.viewingCaseId || input.caseRecord.caseId !== input.viewingCaseId) {
    return null;
  }
  if (!input.caseRecord.syntheticSimulationCase || input.caseRecord.paidStatus !== 'PAID') {
    return null;
  }
  const access = input.caseRecord.simulationCitizenAccess;
  if (!access || !access.syntheticOnly || access.caseId !== input.viewingCaseId) {
    return null;
  }
  return {
    ...access,
    notificationPreview: { ...access.notificationPreview },
  };
}

export function summarizeDocumentSlots(documents: readonly UploadedFileSlotRecord[]): {
  requiredAttached: number;
  requiredTotal: number;
  optionalAttached: number;
  optionalTotal: number;
  allRequiredPresent: boolean;
  summaryText: string;
} {
  const presentIds = new Set(documents.map((d) => d.fieldId));
  const requiredAttached = OW14_REQUIRED_FM05_FIELD_IDS.filter((id) => presentIds.has(id)).length;
  const optionalAttached = OW14_OPTIONAL_FM05_FIELD_IDS.filter((id) => presentIds.has(id)).length;
  const requiredTotal = OW14_REQUIRED_FM05_FIELD_IDS.length;
  const optionalTotal = OW14_OPTIONAL_FM05_FIELD_IDS.length;

  return {
    requiredAttached,
    requiredTotal,
    optionalAttached,
    optionalTotal,
    allRequiredPresent: requiredAttached === requiredTotal,
    summaryText: `${requiredAttached}/${requiredTotal} required · ${optionalAttached}/${optionalTotal} optional`,
  };
}

export function deriveRosterNextAction(
  record: Pick<
    BangladeshApplicationRecord,
    'reviewStatus' | 'paidStatus' | 'locked' | 'documents' | 'transferReference'
  >,
): string {
  if (record.reviewStatus === 'CANCELLED_DRAFT') {
    return 'Cancelled draft';
  }
  if (!record.locked || record.reviewStatus === 'DRAFT') {
    const docSummary = summarizeDocumentSlots(record.documents);
    return docSummary.allRequiredPresent
      ? 'Review, confirm consent & finalize'
      : `Attach missing required documents (${docSummary.requiredAttached}/${docSummary.requiredTotal})`;
  }
  if (record.paidStatus === 'FAILED') {
    return 'Retry simulated fee settlement';
  }
  if (record.paidStatus === 'PENDING') {
    return 'Refresh or cancel pending payment';
  }
  if (record.paidStatus !== 'PAID' || record.reviewStatus === 'AWAITING_PAYMENT') {
    return 'Collect simulated per-applicant payment';
  }
  if (record.transferReference || record.reviewStatus === 'TRANSFERRED') {
    return 'Transferred to Serbia Office queue';
  }
  if (record.reviewStatus === 'READY_FOR_TRANSFER') {
    return 'Queued for Serbia handoff';
  }
  if (record.reviewStatus === 'EVIDENCE_REQUESTED') {
    return 'Resolve open evidence request';
  }
  return 'Complete Bangladesh office review';
}

export function buildSerbiaHandoffProjection(
  record: Pick<
    BangladeshApplicationRecord,
    'caseId' | 'reference' | 'applicantName' | 'paidStatus' | 'reviewStatus' | 'transferReference' | 'serbiaAcknowledged'
  >,
): {
  eligibleForSerbiaQueue: boolean;
  queueState: 'NOT_QUEUED' | 'QUEUED_FOR_HANDOFF' | 'TRANSFERRED_TO_SERBIA';
  currentStageLabel: string;
} {
  if (record.transferReference || record.reviewStatus === 'TRANSFERRED') {
    return {
      eligibleForSerbiaQueue: true,
      queueState: 'TRANSFERRED_TO_SERBIA',
      currentStageLabel: record.serbiaAcknowledged
        ? 'Acknowledged in Serbia Office (Physical -> Legal -> Final)'
        : 'Transfer committed — awaiting Serbia receipt',
    };
  }
  if (record.paidStatus === 'PAID') {
    return {
      eligibleForSerbiaQueue: true,
      queueState: 'QUEUED_FOR_HANDOFF',
      currentStageLabel:
        record.reviewStatus === 'READY_FOR_TRANSFER'
          ? 'Paid & ready for Serbia handoff'
          : 'Paid — completing Bangladesh verification before Serbia handoff',
    };
  }
  return {
    eligibleForSerbiaQueue: false,
    queueState: 'NOT_QUEUED',
    currentStageLabel: 'Awaiting completed application & simulated payment',
  };
}

export function buildVersionHistoryEntry(input: {
  versionNumber: number;
  revision: number;
  eventType: ApplicationVersionHistoryEntry['eventType'];
  actor: Pick<StaffSession, 'fullName' | 'activeRole'>;
  summary: string;
  applicantName: string;
  passportNumber: string;
  employerDeclaredName: string;
  documentCount: number;
  snapshotCopy?: ApplicationVersionHistoryEntry['snapshotCopy'];
  recordedAt?: string;
}): ApplicationVersionHistoryEntry {
  return {
    versionNumber: input.versionNumber,
    revision: input.revision,
    eventType: input.eventType,
    recordedAt: input.recordedAt ?? new Date().toISOString(),
    actorName: input.actor.fullName,
    actorRole: input.actor.activeRole,
    summary: input.summary,
    applicantName: input.applicantName,
    passportNumber: input.passportNumber,
    employerDeclaredName: input.employerDeclaredName,
    documentCount: input.documentCount,
    snapshotCopy: input.snapshotCopy ? { ...input.snapshotCopy } : undefined,
  };
}

export interface RosterFilterOptions {
  search?: string;
  paymentFilter?: 'ALL' | PaymentStatus;
  docFilter?: 'ALL' | 'COMPLETE' | 'INCOMPLETE';
  page: number;
  pageSize: number;
}

export function filterAndPaginateRoster(
  items: readonly BangladeshCompanyRosterItem[],
  options: RosterFilterOptions,
): {
  items: BangladeshCompanyRosterItem[];
  total: number;
  totalPages: number;
  safePage: number;
} {
  const needle = (options.search ?? '').trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (needle) {
      const hay = [
        item.reference,
        item.applicantName,
        item.passportNumber,
        item.employerDeclaredName ?? '',
        item.nextAction ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    if (options.paymentFilter && options.paymentFilter !== 'ALL' && (item.paymentUnknown || item.paidStatus !== options.paymentFilter)) {
      return false;
    }
    if (options.docFilter && options.docFilter !== 'ALL') {
      const attached = item.requiredDocumentsAttached ?? 0;
      const requiredTotal = item.requiredDocumentsTotal ?? OW14_REQUIRED_FM05_FIELD_IDS.length;
      const isComplete = attached >= requiredTotal;
      if (options.docFilter === 'COMPLETE' && !isComplete) return false;
      if (options.docFilter === 'INCOMPLETE' && isComplete) return false;
    }
    return true;
  });

  const safePageSize = Math.max(1, options.pageSize || 10);
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const safePage = Math.min(Math.max(0, options.page), totalPages - 1);
  const start = safePage * safePageSize;

  return {
    items: filtered.slice(start, start + safePageSize),
    total,
    totalPages,
    safePage,
  };
}

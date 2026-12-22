import type {
  ApplicationIntakeSnapshot,
  BangladeshApplicationRecord,
  UploadedFileSlotRecord,
} from '../../api/contracts/types';
import { summarizeDocumentSlots } from './intakePaymentRules';

export const DEFAULT_PER_APPLICANT_FEE_BDT = 5500;
export const COMPACT_SWITCHER_THRESHOLD = 6;
export const ROSTER_PAGE_SIZE = 25;

export interface CompanyApplicantSlot {
  slotId: string;
  draftCaseId?: string;
  draftRecord: BangladeshApplicationRecord | null;
  snapshot: ApplicationIntakeSnapshot;
  documents: UploadedFileSlotRecord[];
  consentAccepted: boolean;
  activeStep: number;
  errors: Record<string, string>;
  recruitingAgencyName: string;
  recruitingAgencyLicenseNumber: string;
  paymentChannel: 'ONLINE' | 'BRANCH';
  paymentGroup: 'MOBILE_BANKING' | 'CARD' | 'INTERNET_BANKING';
  paymentMethod: string;
}

export type ApplicantSlotStatusKind =
  | 'PAID'
  | 'AWAITING_PAYMENT'
  | 'READY_TO_FINALIZE'
  | 'NEEDS_DOCS'
  | 'NEEDS_DETAILS';

export type BatchFilterKind =
  | 'ALL'
  | 'INCOMPLETE'
  | 'READY'
  | 'AWAITING_PAYMENT'
  | 'PAID';

export interface ApplicantSlotSummary {
  slotId: string;
  index: number;
  displayName: string;
  hasTypedName: boolean;
  identifierText: string;
  statusKind: ApplicantSlotStatusKind;
  statusTone: 'success' | 'info' | 'warning' | 'neutral';
  amountBdt: number;
  requiredAttached: number;
  requiredTotal: number;
  missingRequiredDocs: number;
  employerName: string;
  isPaid: boolean;
  isLocked: boolean;
  canRemove: boolean;
}

export interface CompanyBatchSummary {
  count: number;
  totalBdt: number;
  paidCount: number;
  awaitingPaymentCount: number;
  readyCount: number;
  incompleteCount: number;
  draftCount: number;
  allPaid: boolean;
}

export interface PaginatedApplicantSlots {
  items: ApplicantSlotSummary[];
  filteredTotal: number;
  page: number;
  pageSize: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  counts: Record<BatchFilterKind, number>;
}

export function createEmptyApplicantSlot(input: {
  slotId: string;
  snapshot: ApplicationIntakeSnapshot;
  recruitingAgencyName?: string;
  recruitingAgencyLicenseNumber?: string;
  activeStep?: number;
  draftCaseId?: string;
  draftRecord?: BangladeshApplicationRecord | null;
  documents?: UploadedFileSlotRecord[];
  consentAccepted?: boolean;
}): CompanyApplicantSlot {
  return {
    slotId: input.slotId,
    draftCaseId: input.draftCaseId,
    draftRecord: input.draftRecord ?? null,
    snapshot: { ...input.snapshot },
    documents: input.documents ? [...input.documents] : [],
    consentAccepted: input.consentAccepted ?? false,
    activeStep: input.activeStep ?? 1,
    errors: {},
    recruitingAgencyName: input.recruitingAgencyName ?? '',
    recruitingAgencyLicenseNumber: input.recruitingAgencyLicenseNumber ?? '',
    paymentChannel: 'ONLINE',
    paymentGroup: 'MOBILE_BANKING',
    paymentMethod: 'bKash (Simulated)',
  };
}

export function summarizeApplicantSlot(
  slot: CompanyApplicantSlot,
  index: number,
  totalSlots: number,
): ApplicantSlotSummary {
  const fullName = `${slot.snapshot.givenNames} ${slot.snapshot.surname}`.trim();
  const hasTypedName = Boolean(fullName || slot.draftRecord?.applicantName?.trim());
  const displayName = fullName || slot.draftRecord?.applicantName?.trim() || '';
  const docs = summarizeDocumentSlots(slot.documents);
  const amountBdt = slot.draftRecord?.amountBdt ?? DEFAULT_PER_APPLICANT_FEE_BDT;
  const isPaid = slot.draftRecord?.paidStatus === 'PAID';
  const isLocked = Boolean(slot.draftRecord?.locked);
  const hasCoreIdentity =
    Boolean(slot.snapshot.givenNames.trim()) &&
    Boolean(slot.snapshot.surname.trim()) &&
    Boolean(slot.snapshot.passportNumber.trim()) &&
    Boolean(slot.snapshot.employerLegalName.trim());

  let statusKind: ApplicantSlotStatusKind;
  let statusTone: ApplicantSlotSummary['statusTone'];
  if (isPaid) {
    statusKind = 'PAID';
    statusTone = 'success';
  } else if (isLocked) {
    statusKind = 'AWAITING_PAYMENT';
    statusTone = 'info';
  } else if (!hasCoreIdentity) {
    statusKind = 'NEEDS_DETAILS';
    statusTone = 'warning';
  } else if (!docs.allRequiredPresent) {
    statusKind = 'NEEDS_DOCS';
    statusTone = 'warning';
  } else {
    statusKind = 'READY_TO_FINALIZE';
    statusTone = 'neutral';
  }

  const identifierText =
    slot.draftRecord?.reference || slot.snapshot.passportNumber.trim() || '';

  return {
    slotId: slot.slotId,
    index,
    displayName,
    hasTypedName,
    identifierText,
    statusKind,
    statusTone,
    amountBdt,
    requiredAttached: docs.requiredAttached,
    requiredTotal: docs.requiredTotal,
    missingRequiredDocs: Math.max(0, docs.requiredTotal - docs.requiredAttached),
    employerName:
      slot.snapshot.employerLegalName.trim() || slot.draftRecord?.employerDeclaredName || '',
    isPaid,
    isLocked,
    canRemove: totalSlots > 1 && !isLocked && !isPaid,
  };
}

export function summarizeCompanyBatch(
  slots: readonly CompanyApplicantSlot[],
): CompanyBatchSummary {
  let totalBdt = 0;
  let paidCount = 0;
  let awaitingPaymentCount = 0;
  let readyCount = 0;
  let incompleteCount = 0;
  let draftCount = 0;

  slots.forEach((slot, idx) => {
    const s = summarizeApplicantSlot(slot, idx, slots.length);
    totalBdt += s.amountBdt;
    if (s.statusKind === 'PAID') {
      paidCount += 1;
    } else if (s.statusKind === 'AWAITING_PAYMENT') {
      awaitingPaymentCount += 1;
    } else if (s.statusKind === 'READY_TO_FINALIZE') {
      readyCount += 1;
      draftCount += 1;
    } else {
      incompleteCount += 1;
      draftCount += 1;
    }
  });

  return {
    count: slots.length,
    totalBdt,
    paidCount,
    awaitingPaymentCount,
    readyCount,
    incompleteCount,
    draftCount,
    allPaid: slots.length > 0 && paidCount === slots.length,
  };
}

export function matchesBatchFilter(
  summary: ApplicantSlotSummary,
  filter: BatchFilterKind,
): boolean {
  switch (filter) {
    case 'INCOMPLETE':
      return summary.statusKind === 'NEEDS_DETAILS' || summary.statusKind === 'NEEDS_DOCS';
    case 'READY':
      return summary.statusKind === 'READY_TO_FINALIZE';
    case 'AWAITING_PAYMENT':
      return summary.statusKind === 'AWAITING_PAYMENT';
    case 'PAID':
      return summary.statusKind === 'PAID';
    case 'ALL':
    default:
      return true;
  }
}

export function filterAndPaginateApplicantSlots(
  summaries: readonly ApplicantSlotSummary[],
  options: {
    search?: string;
    filter?: BatchFilterKind;
    page?: number;
    pageSize?: number;
  },
): PaginatedApplicantSlots {
  const counts: Record<BatchFilterKind, number> = {
    ALL: summaries.length,
    INCOMPLETE: 0,
    READY: 0,
    AWAITING_PAYMENT: 0,
    PAID: 0,
  };

  for (const s of summaries) {
    if (s.statusKind === 'PAID') {
      counts.PAID += 1;
    } else if (s.statusKind === 'AWAITING_PAYMENT') {
      counts.AWAITING_PAYMENT += 1;
    } else if (s.statusKind === 'READY_TO_FINALIZE') {
      counts.READY += 1;
    } else {
      counts.INCOMPLETE += 1;
    }
  }

  const filter = options.filter ?? 'ALL';
  const query = (options.search ?? '').trim().toLowerCase();

  const filtered = summaries.filter((s) => {
    if (!matchesBatchFilter(s, filter)) return false;
    if (!query) return true;
    const positionLabel = `#${s.index + 1}`;
    const numLabel = String(s.index + 1);
    return (
      s.displayName.toLowerCase().includes(query) ||
      s.identifierText.toLowerCase().includes(query) ||
      s.employerName.toLowerCase().includes(query) ||
      positionLabel.includes(query) ||
      numLabel === query
    );
  });

  const safePageSize = Math.max(1, Math.floor(options.pageSize ?? ROSTER_PAGE_SIZE));
  const totalPages = Math.max(1, Math.ceil(filtered.length / safePageSize));
  const safePage = Math.min(Math.max(0, Math.floor(options.page ?? 0)), totalPages - 1);
  const startIndex = safePage * safePageSize;
  const items = filtered.slice(startIndex, startIndex + safePageSize);
  const endIndex = startIndex + items.length;

  return {
    items,
    filteredTotal: filtered.length,
    page: safePage,
    pageSize: safePageSize,
    totalPages,
    startIndex: filtered.length === 0 ? 0 : startIndex + 1,
    endIndex,
    counts,
  };
}

export function getAdjacentSlotId(
  slots: readonly CompanyApplicantSlot[],
  activeSlotId: string,
  direction: 'prev' | 'next',
): string | null {
  const idx = slots.findIndex((s) => s.slotId === activeSlotId);
  if (idx === -1) return null;
  const nextIdx = direction === 'prev' ? idx - 1 : idx + 1;
  if (nextIdx < 0 || nextIdx >= slots.length) return null;
  return slots[nextIdx].slotId;
}

export function removeApplicantSlot(
  slots: readonly CompanyApplicantSlot[],
  targetSlotId: string,
  activeSlotId: string,
): { slots: CompanyApplicantSlot[]; nextActiveSlotId: string } {
  const targetIdx = slots.findIndex((s) => s.slotId === targetSlotId);
  if (targetIdx === -1 || slots.length <= 1) {
    return { slots: [...slots], nextActiveSlotId: activeSlotId };
  }
  const target = slots[targetIdx];
  if (target.draftRecord?.locked || target.draftRecord?.paidStatus === 'PAID') {
    return { slots: [...slots], nextActiveSlotId: activeSlotId };
  }
  const nextSlots = slots.filter((s) => s.slotId !== targetSlotId);
  const nextActiveSlotId =
    activeSlotId === targetSlotId
      ? nextSlots[Math.min(targetIdx, nextSlots.length - 1)].slotId
      : activeSlotId;
  return { slots: nextSlots, nextActiveSlotId };
}

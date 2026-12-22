import type {
  ApplicationIntakeSnapshot,
  BangladeshApplicationRecord,
  UploadedFileSlotRecord,
} from '../../api/contracts/types';
import { summarizeDocumentSlots } from './intakePaymentRules';

export const DEFAULT_PER_APPLICANT_FEE_BDT = 5500;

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
  draftCount: number;
  allPaid: boolean;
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
  const displayName =
    fullName || slot.draftRecord?.applicantName?.trim() || '';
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
    slot.draftRecord?.reference ||
    slot.snapshot.passportNumber.trim() ||
    '';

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
    employerName: slot.snapshot.employerLegalName.trim() || slot.draftRecord?.employerDeclaredName || '',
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
      draftCount += 1;
    }
  });

  return {
    count: slots.length,
    totalBdt,
    paidCount,
    awaitingPaymentCount,
    readyCount,
    draftCount,
    allPaid: slots.length > 0 && paidCount === slots.length,
  };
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

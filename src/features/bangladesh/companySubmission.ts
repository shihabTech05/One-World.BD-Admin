import type { CompanyApplicantSlot } from './companyBatchState';
import { summarizeApplicantSlot } from './companyBatchState';

export interface CompanyReviewRow {
  slot: CompanyApplicantSlot;
  index: number;
  name: string;
  amountBdt: number;
  documents: string;
  complete: boolean;
  consented: boolean;
  duplicate: boolean;
}

export function reviewCompanySubmission(
  slots: readonly CompanyApplicantSlot[],
  isValid: (slot: CompanyApplicantSlot) => boolean,
) {
  const passports = new Map<string, number>();
  for (const slot of slots) {
    const passport = slot.snapshot.passportNumber.trim().toUpperCase().replace(/\s/g, '');
    if (passport) passports.set(passport, (passports.get(passport) ?? 0) + 1);
  }
  const rows: CompanyReviewRow[] = slots.map((slot, index) => {
    const summary = summarizeApplicantSlot({...slot, documents: slot.documents.filter(d => d.status !== 'REJECTED')}, index, slots.length);
    const passport = slot.snapshot.passportNumber.trim().toUpperCase().replace(/\s/g, '');
    const duplicate = !!passport && (passports.get(passport) ?? 0) > 1;
    const amountBdt = slot.draftRecord?.amountBdt ?? 5500;
    return {
      slot, index, name: summary.displayName || 'Pending applicant',
      amountBdt, documents: `${summary.requiredAttached}/${summary.requiredTotal}`,
      complete: !duplicate && isValid(slot), consented: slot.consentAccepted || !!slot.draftRecord?.locked,
      duplicate,
    };
  });
  const completed = rows.filter(row => row.complete && row.consented).length;
  return {
    rows, count: rows.length, completed, pending: rows.length - completed,
    totalBdt: rows.reduce((sum, row) => sum + row.amountBdt, 0),
    canFinalize: rows.length > 0 && completed === rows.length,
  };
}

import type { BangladeshCompanyRosterItem, BangladeshReviewStatus } from '../../api/contracts/types';
import type { BangladeshIntakeRow } from '../../api/office/office-client.mjs';

export interface ValidReceiptSummary {
  receiptRef: string;
  total: string;
  currency: string;
}

export interface ConnectedRosterRow {
  caseId: string;
  status: string;
  revision: number;
}

export interface MergeConnectedRosterOptions {
  rosterRows: readonly ConnectedRosterRow[];
  queueRows: readonly BangladeshIntakeRow[];
  fallbackApplicantLabel: string;
  draftActionLabel: string;
  viewActionLabel: string;
  formatStatus: (status: string) => string;
}

/**
 * Cross-references company roster rows with authoritative bdIntakeQueue rows so
 * paid applicants are never mislabeled UNPAID or stamped with epoch dates.
 */
export function mergeConnectedRosterItems({
  rosterRows,
  queueRows,
  fallbackApplicantLabel,
  draftActionLabel,
  viewActionLabel,
  formatStatus,
}: MergeConnectedRosterOptions): BangladeshCompanyRosterItem[] {
  const byCaseId = new Map<string, BangladeshIntakeRow>();
  for (const row of queueRows) {
    byCaseId.set(row.caseId, row);
  }
  return rosterRows.map((row) => {
    const matched = byCaseId.get(row.caseId);
    const reviewStatus = ((matched?.status || row.status) as BangladeshReviewStatus) || 'DRAFT';
    const hasQueueRow = Boolean(matched);
    const hasValidDate = Boolean(matched?.recordedAt && !Number.isNaN(Date.parse(matched.recordedAt)));
    return {
      caseId: row.caseId,
      reference: matched?.reference || row.caseId,
      applicantName: matched?.applicantName || fallbackApplicantLabel,
      passportNumber: '—',
      paidStatus: matched?.paid ? 'PAID' : 'UNPAID',
      paymentUnknown: !hasQueueRow,
      reviewStatus,
      requiredDocumentsTotal: 6,
      documentStatusSummary: formatStatus(reviewStatus),
      nextAction: reviewStatus === 'DRAFT' ? draftActionLabel : viewActionLabel,
      submittedAt: hasValidDate ? matched!.recordedAt : '',
      submittedAtUnknown: !hasValidDate,
    };
  });
}

/**
 * Validates receipt payloads returned from A14 / readReceipt before rendering them in UI.
 */
export function extractValidReceipt(data: unknown): ValidReceiptSummary | null {
  if (!data || typeof data !== 'object') return null;
  const candidate = data as Record<string, unknown>;
  const rawRef = candidate.receiptRef;
  const rawTotal = candidate.total;
  const rawCurrency = candidate.currency;
  if (typeof rawRef !== 'string' || !rawRef.trim()) return null;
  const total =
    typeof rawTotal === 'string' && rawTotal.trim()
      ? rawTotal.trim()
      : typeof rawTotal === 'number' && Number.isFinite(rawTotal)
        ? String(rawTotal)
        : null;
  if (!total) return null;
  if (typeof rawCurrency !== 'string' || !rawCurrency.trim()) return null;
  return {
    receiptRef: rawRef.trim(),
    total,
    currency: rawCurrency.trim(),
  };
}

/**
 * Guards A10 simulated payment invocation against pending, paid, or disallowed states.
 */
export function canRunSimulatedPayment(
  payment: { orderStatus?: string; allowedActions?: readonly string[] } | null,
  paymentMethod: string,
): boolean {
  if (!payment || !paymentMethod.trim()) return false;
  if (payment.orderStatus === 'PENDING' || payment.orderStatus === 'PAID') return false;
  return Array.isArray(payment.allowedActions) && payment.allowedActions.includes('A10');
}

/**
 * Clamps pagination index to valid bounds when rows shrink after filtering or refetch.
 */
export function clampTablePage(page: number, totalRows: number, rowsPerPage: number): number {
  const safeSize = Math.max(1, Math.floor(rowsPerPage) || 1);
  const maxPage = Math.max(0, Math.ceil(Math.max(0, totalRows) / safeSize) - 1);
  return Math.min(Math.max(0, Math.floor(page) || 0), maxPage);
}

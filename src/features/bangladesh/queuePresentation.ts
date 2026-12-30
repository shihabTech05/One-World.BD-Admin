import type { OwStatusTone } from '../../design-system/components/OwStatusChip';
import type { CompanyQueueRow } from './companyQueueGrouping';

export function reviewStatusTone(status: string): OwStatusTone {
  switch (status) {
    case 'PAID':
    case 'READY_FOR_TRANSFER':
    case 'IN_TRANSFER':
    case 'TRANSFERRED':
      return 'success';
    case 'SUBMITTED':
    case 'BD_REVIEW':
    case 'IN_REVIEW':
      return 'orange';
    case 'AWAITING_PAYMENT':
    case 'EVIDENCE_REQUESTED':
    case 'MIXED':
      return 'warning';
    case 'CANCELLED_DRAFT':
    case 'FAILED':
      return 'danger';
    default:
      return 'neutral';
  }
}

/** Prefer the submission's name, then a named member of the same submission. */
export function queueApplicantName(row: CompanyQueueRow): string {
  return row.applicantName.trim() || row.applicants.find(applicant => applicant.applicantName.trim())?.applicantName.trim() || '';
}

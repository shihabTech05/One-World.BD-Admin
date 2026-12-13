import type {
  BangladeshApplicationRecord,
  InspectionCriterionRecord,
  InspectionOutcome,
} from '../api/contracts/types';

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export interface AssistedIntakeDraft {
  serviceType: string;
  applicantFullName: string;
  passportNumber: string;
  dateOfBirth: string;
  phoneNumber: string;
  employerName: string;
  jobRole: string;
  monthlySalaryEur: string;
  passportScanAttached: boolean;
  offerLetterAttached: boolean;
}

/**
 * Validates Citizen-parity Assisted Intake form (FM02-FM06).
 */
export function validateAssistedIntake(draft: AssistedIntakeDraft): ValidationResult {
  const errors: Record<string, string> = {};

  if (!draft.serviceType.trim()) {
    errors.serviceType = 'Select a verification service.';
  }
  if (draft.applicantFullName.trim().length < 3) {
    errors.applicantFullName = 'Enter the applicant full name as printed on the passport.';
  }
  if (!/^[A-Z0-9]{7,12}$/i.test(draft.passportNumber.trim())) {
    errors.passportNumber = 'Enter a valid 7 to 12 character passport number.';
  }
  if (!draft.dateOfBirth.trim()) {
    errors.dateOfBirth = 'Date of birth is required.';
  }
  if (!/^\+?[0-9\s-]{8,16}$/.test(draft.phoneNumber.trim())) {
    errors.phoneNumber = 'Enter a valid contact phone number.';
  }
  if (draft.employerName.trim().length < 2) {
    errors.employerName = 'Enter the declared Serbian employer name.';
  }
  if (draft.jobRole.trim().length < 2) {
    errors.jobRole = 'Enter the employment role or trade.';
  }
  const salary = Number(draft.monthlySalaryEur);
  if (!Number.isFinite(salary) || salary <= 0) {
    errors.monthlySalaryEur = 'Enter a positive monthly salary amount in EUR.';
  }
  if (!draft.passportScanAttached) {
    errors.passportScanAttached = 'Passport bio-page supporting document is required.';
  }
  if (!draft.offerLetterAttached) {
    errors.offerLetterAttached = 'Employment offer or contract supporting document is required.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Validates transfer prerequisites (SC23 / A29 / FM13).
 * Transfer requires locked application, committed PAID order, eligible routing, and valid reason when optional review applies.
 */
export function validateTransferPrerequisites(
  app: Pick<
    BangladeshApplicationRecord,
    'locked' | 'paidStatus' | 'reviewStatus' | 'routing' | 'transferReference'
  >,
  transferReason: string,
): ValidationResult {
  const errors: Record<string, string> = {};

  if (!app.locked) {
    errors.locked = 'Application must be finalized and locked before transfer.';
  }
  if (app.paidStatus !== 'PAID') {
    errors.paidStatus = 'A committed paid order is required before transfer.';
  }
  if (app.transferReference) {
    errors.transferReference = 'Application has already been transferred to Serbia Office.';
  }
  if (app.reviewStatus === 'EVIDENCE_REQUESTED' || app.reviewStatus === 'DRAFT') {
    errors.reviewStatus = 'Resolve open draft or evidence requests before transfer.';
  }
  if (app.routing === 'OPTIONAL_REVIEW' && transferReason.trim().length < 10) {
    errors.transferReason = 'Enter at least 10 characters explaining transfer readiness (FM13).';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Validates individual FM17 inspection criterion according to FINAL R3 Section 22:
 * - Satisfactory: requires observation and evidence
 * - Unsatisfactory: requires reason and evidence
 * - Not applicable: requires trigger and reason
 * - Unable to verify: requires reason and is never treated as passing evidence
 */
export function validateInspectionCriterion(
  criterion: Pick<
    InspectionCriterionRecord,
    'outcome' | 'observation' | 'reason' | 'naTrigger' | 'evidenceAttached'
  >,
): { valid: boolean; blockingReason: string | null; isPassing: boolean } {
  const outcome: InspectionOutcome | null = criterion.outcome;

  if (!outcome) {
    return {
      valid: false,
      blockingReason: 'Select an inspection outcome.',
      isPassing: false,
    };
  }

  if (outcome === 'SATISFACTORY') {
    if (criterion.observation.trim().length < 5) {
      return {
        valid: false,
        blockingReason: 'Satisfactory result requires a recorded observation.',
        isPassing: false,
      };
    }
    if (!criterion.evidenceAttached) {
      return {
        valid: false,
        blockingReason: 'Satisfactory result requires supporting inspection evidence.',
        isPassing: false,
      };
    }
    return { valid: true, blockingReason: null, isPassing: true };
  }

  if (outcome === 'UNSATISFACTORY') {
    if (criterion.reason.trim().length < 8) {
      return {
        valid: false,
        blockingReason: 'Unsatisfactory result requires a documented reason.',
        isPassing: false,
      };
    }
    if (!criterion.evidenceAttached) {
      return {
        valid: false,
        blockingReason: 'Unsatisfactory result requires supporting evidence.',
        isPassing: false,
      };
    }
    return { valid: true, blockingReason: null, isPassing: false };
  }

  if (outcome === 'NOT_APPLICABLE') {
    if (criterion.naTrigger.trim().length < 3 || criterion.reason.trim().length < 8) {
      return {
        valid: false,
        blockingReason: 'Not applicable requires both a valid trigger and an explanation.',
        isPassing: false,
      };
    }
    return { valid: true, blockingReason: null, isPassing: true };
  }

  // UNABLE_TO_VERIFY: must never be treated as passing evidence
  if (criterion.reason.trim().length < 8) {
    return {
      valid: false,
      blockingReason: 'Unable to verify requires a documented access or verification obstacle.',
      isPassing: false,
    };
  }
  return { valid: true, blockingReason: null, isPassing: false };
}

/**
 * Summarizes 30-criterion inspection readiness for lock review (SC34).
 */
export function evaluateInspectionLockReadiness(criteria: InspectionCriterionRecord[]): {
  total: number;
  completedValid: number;
  blockingCriteriaIds: string[];
  hasUnableToVerify: boolean;
  canLock: boolean;
} {
  let completedValid = 0;
  const blockingCriteriaIds: string[] = [];
  let hasUnableToVerify = false;

  for (const item of criteria) {
    if (item.outcome === 'UNABLE_TO_VERIFY') {
      hasUnableToVerify = true;
    }
    const result = validateInspectionCriterion(item);
    if (result.valid) {
      completedValid += 1;
    } else {
      blockingCriteriaIds.push(item.criterionId);
    }
  }

  return {
    total: criteria.length,
    completedValid,
    blockingCriteriaIds,
    hasUnableToVerify,
    canLock: criteria.length === 30 && blockingCriteriaIds.length === 0,
  };
}

/**
 * Validates mandatory audit reason for sensitive Super Admin mutations (FM22, FM26, OW13-A10).
 */
export function validateMandatoryReason(reason: string, minLength = 10): string | null {
  if (reason.trim().length < minLength) {
    return `A documented reason of at least ${minLength} characters is required.`;
  }
  return null;
}

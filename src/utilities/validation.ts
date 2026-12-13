import type {
  ApplicationIntakeSnapshot,
  BangladeshApplicationRecord,
  InspectionAccessEventRecord,
  InspectionCriterionRecord,
  InspectionOutcome,
  UploadedFileSlotRecord,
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

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);
export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MiB per FINAL R3

/**
 * Validates uploaded document file type and size before staging (A04).
 */
export function validateDocumentUploadFile(file: {
  name: string;
  type: string;
  size: number;
}): string | null {
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type)) {
    return 'Unsupported file format. Upload PDF, JPG, or PNG only.';
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_SIZE_BYTES) {
    return 'File size must be greater than 0 bytes and at most 10 MiB.';
  }
  return null;
}

/**
 * Legacy-compatible Assisted Intake validator preserved for existing unit tests.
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
 * Full Citizen-parity FM02–FM06 Assisted Intake validation (ADM-14–ADM-16).
 */
export function validateFullApplicationIntake(
  snapshot: ApplicationIntakeSnapshot,
  documents: UploadedFileSlotRecord[],
  consentAccepted: boolean,
  step?: 0 | 1 | 2 | 3 | 4,
): ValidationResult {
  const errors: Record<string, string> = {};
  const checkAll = step === undefined;

  if (checkAll || step === 0) {
    if (!snapshot.destinationCountry.trim()) {
      errors.destinationCountry = 'Select a destination country (F-0029).';
    }
    if (!snapshot.serviceType.trim()) {
      errors.serviceType = 'Select a verification service (F-0320).';
    }
    if (!snapshot.employmentBasis.trim()) {
      errors.employmentBasis = 'Select an employment basis (F-0321).';
    }
  }

  if (checkAll || step === 1) {
    if (snapshot.givenNames.trim().length < 2) {
      errors.givenNames = 'Enter given names as printed on the passport (F-0005).';
    }
    if (snapshot.surname.trim().length < 2) {
      errors.surname = 'Enter surname as printed on the passport (F-0003).';
    }
    if (!snapshot.dateOfBirth.trim()) {
      errors.dateOfBirth = 'Date of birth is required (F-0006).';
    }
    if (!snapshot.placeOfBirth.trim()) {
      errors.placeOfBirth = 'Place of birth is required (F-0008).';
    }
    if (!snapshot.passportType.trim()) {
      errors.passportType = 'Select passport type (F-0016).';
    }
    if (snapshot.passportType === 'OTHER' && snapshot.otherPassportType.trim().length < 2) {
      errors.otherPassportType = 'Specify other passport type (F-0017).';
    }
    if (!/^[A-Z0-9]{7,12}$/i.test(snapshot.passportNumber.trim())) {
      errors.passportNumber = 'Enter a valid 7 to 12 character passport number (F-0018).';
    }
    if (!snapshot.passportIssueDate.trim()) {
      errors.passportIssueDate = 'Passport issue date is required (F-0020).';
    }
    if (!snapshot.passportExpiryDate.trim()) {
      errors.passportExpiryDate = 'Passport expiry date is required (F-0021).';
    } else if (
      snapshot.passportIssueDate &&
      snapshot.passportExpiryDate <= snapshot.passportIssueDate
    ) {
      errors.passportExpiryDate = 'Passport expiry date must be after issue date (F-0021).';
    }
    if (!/^\+?[0-9\s-]{8,16}$/.test(snapshot.applicantMobile.trim())) {
      errors.applicantMobile = 'Enter a valid mobile phone number (F-0068).';
    }
    if (
      snapshot.contactRoute === 'EMAIL' &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(snapshot.applicantEmail.trim())
    ) {
      errors.applicantEmail = 'Enter a valid email address when Email is the preferred route (F-0069).';
    }
    if (snapshot.addressCountry === 'Bangladesh') {
      if (!snapshot.division.trim()) {
        errors.division = 'Select a Bangladesh division (F-0330).';
      }
      if (!snapshot.district.trim()) {
        errors.district = 'Select a Bangladesh district (F-0331).';
      }
    }
    if (snapshot.addressLine.trim().length < 4) {
      errors.addressLine = 'Enter the applicant street or village address (F-0335).';
    }
  }

  if (checkAll || step === 2) {
    if (snapshot.employerLegalName.trim().length < 2) {
      errors.employerLegalName = 'Enter the employer legal name (F-0091).';
    }
    if (snapshot.employerRegisteredAddress.trim().length < 4) {
      errors.employerRegisteredAddress = 'Enter the employer registered address (F-0123).';
    }
    if (snapshot.jobTitle.trim().length < 2) {
      errors.jobTitle = 'Enter the offered job title or trade (F-0110).';
    }
    const salary = Number(snapshot.monthlySalary);
    if (!Number.isFinite(salary) || salary <= 0) {
      errors.monthlySalary = 'Enter a positive monthly salary amount (F-0111).';
    }
  }

  if (checkAll || step === 3) {
    const hasPassport = documents.some((d) => d.fieldId === 'F-0260');
    const hasContract = documents.some((d) => d.fieldId === 'F-0263');
    const hasPoa = documents.some((d) => d.fieldId === 'F-0264');

    if (!hasPassport) {
      errors['F-0260'] = 'Upload the applicant passport scan (F-0260).';
    }
    if (!hasContract) {
      errors['F-0263'] = 'Upload the employment offer or contract (F-0263).';
    }
    if (snapshot.representativeActing && !hasPoa) {
      errors['F-0264'] =
        'Power of attorney document (F-0264) is required when a representative is acting (R7X01).';
    }
  }

  if (checkAll || step === 4) {
    if (!consentAccepted) {
      errors.consentAccepted =
        'Applicant consent acknowledgement (K01) must be explicitly confirmed before finalization.';
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Validates transfer prerequisites (SC23 / A29 / FM13).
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
  if (
    app.reviewStatus === 'EVIDENCE_REQUESTED' ||
    app.reviewStatus === 'DRAFT' ||
    app.reviewStatus === 'CANCELLED_DRAFT'
  ) {
    errors.reviewStatus = 'Resolve open draft or evidence requests before transfer.';
  }
  if (app.routing === 'OPTIONAL_REVIEW' && transferReason.trim().length < 10) {
    errors.transferReason = 'Enter at least 10 characters explaining transfer readiness.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * Validates individual FM17 inspection criterion according to FINAL R3 Section 22.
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
 * Evaluates FM19 site access readiness across Employer, Workplace, and Accommodation areas.
 */
export function evaluateInspectionAccessReadiness(
  accessEvents: InspectionAccessEventRecord[],
): {
  allGranted: boolean;
  blockingAreas: string[];
} {
  const requiredAreas: Array<InspectionAccessEventRecord['area']> = [
    'EMPLOYER',
    'WORKPLACE',
    'ACCOMMODATION',
  ];
  const blockingAreas: string[] = [];

  for (const area of requiredAreas) {
    const record = accessEvents.find((item) => item.area === area);
    if (!record || record.result !== 'GRANTED' || !record.actualVisitAt.trim()) {
      blockingAreas.push(area);
    }
  }

  return {
    allGranted: blockingAreas.length === 0,
    blockingAreas,
  };
}

/**
 * Summarizes 30-criterion inspection readiness for lock review (SC34 / A40).
 */
export function evaluateInspectionLockReadiness(
  criteria: InspectionCriterionRecord[],
  accessEvents?: InspectionAccessEventRecord[],
): {
  total: number;
  completedValid: number;
  blockingCriteriaIds: string[];
  blockingAccessAreas: string[];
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

  const accessCheck = accessEvents
    ? evaluateInspectionAccessReadiness(accessEvents)
    : { allGranted: true, blockingAreas: [] };

  return {
    total: criteria.length,
    completedValid,
    blockingCriteriaIds,
    blockingAccessAreas: accessCheck.blockingAreas,
    hasUnableToVerify,
    canLock:
      criteria.length === 30 &&
      blockingCriteriaIds.length === 0 &&
      accessCheck.allGranted,
  };
}

/**
 * Validates mandatory audit reason for sensitive mutations (FM13, FM14, FM22, FM26, OW13-A10).
 */
export function validateMandatoryReason(reason: string, minLength = 10): string | null {
  if (reason.trim().length < minLength) {
    return `A documented reason of at least ${minLength} characters is required.`;
  }
  return null;
}

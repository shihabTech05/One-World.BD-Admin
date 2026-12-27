export type IntakeSubmissionMode = 'INDIVIDUAL_WALK_IN' | 'COMPANY_REPRESENTATIVE';

// A selected company is passed only after the existing company object is validated.
export function getInitialIntakeSelection(search: string, hasSelectedCompany: boolean): {
  mode: IntakeSubmissionMode;
  showChoices: boolean;
} {
  const requested = new URLSearchParams(search).get('mode');
  if (requested === 'individual') return { mode: 'INDIVIDUAL_WALK_IN', showChoices: false };
  if (requested === 'company' || hasSelectedCompany) {
    return { mode: 'COMPANY_REPRESENTATIVE', showChoices: false };
  }
  return { mode: 'COMPANY_REPRESENTATIVE', showChoices: true };
}

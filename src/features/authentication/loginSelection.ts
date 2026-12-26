import type { StaffRole } from '../../api/contracts/types';
import type { DevLoginProfileOption } from './devLoginProfiles';

export interface LoginCredentialsDraftState {
  email: string;
  password: string;
  selectedStaffId: string | null;
  selectedEmail: string | null;
  isSyntheticPasswordAutofill: boolean;
}

const WORKFLOW_ROLE_ORDER: readonly StaffRole[] = [
  'BD_INTAKE',
  'BD_REVIEWER',
  'BD_LEAD',
  'RS_INTAKE',
  'RS_LEAD',
  'RS_INSPECTOR',
  'RS_LEGAL',
  'RS_DECIDER',
  'RS_FINAL',
  'RS_RELEASER',
  'BD_TRANSLATOR',
  'BD_GOV_RECORDER',
  'SUPER_ADMIN',
];

/** Keep staff choices in the same order that applications move through the offices. */
export function sortStaffProfilesByWorkflow(
  profiles: readonly DevLoginProfileOption[],
): DevLoginProfileOption[] {
  return [...profiles].sort((left, right) => {
    const leftIndex = WORKFLOW_ROLE_ORDER.indexOf(left.activeRole);
    const rightIndex = WORKFLOW_ROLE_ORDER.indexOf(right.activeRole);
    return (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) -
      (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex) ||
      left.fullName.localeCompare(right.fullName, 'en', { sensitivity: 'base' });
  });
}

export function applyDevProfileSelection(
  profile: DevLoginProfileOption,
): LoginCredentialsDraftState {
  return {
    email: profile.email,
    password: profile.syntheticPassword ?? '',
    selectedStaffId: profile.staffId,
    selectedEmail: profile.email,
    isSyntheticPasswordAutofill: Boolean(profile.syntheticPassword),
  };
}

export function applyManualEmailEdit(
  state: LoginCredentialsDraftState,
  nextEmail: string,
): LoginCredentialsDraftState {
  const emailChangedFromSelected =
    state.selectedEmail === null ||
    nextEmail.trim().toLowerCase() !== state.selectedEmail.toLowerCase();

  return {
    email: nextEmail,
    password:
      state.isSyntheticPasswordAutofill && emailChangedFromSelected
        ? ''
        : state.password,
    selectedStaffId: emailChangedFromSelected ? null : state.selectedStaffId,
    selectedEmail: emailChangedFromSelected ? null : state.selectedEmail,
    isSyntheticPasswordAutofill:
      state.isSyntheticPasswordAutofill && !emailChangedFromSelected,
  };
}

export function applyManualPasswordEdit(
  state: LoginCredentialsDraftState,
  nextPassword: string,
): LoginCredentialsDraftState {
  return {
    ...state,
    password: nextPassword,
    isSyntheticPasswordAutofill: false,
  };
}

export function filterDevLoginOptions(
  options: readonly DevLoginProfileOption[],
  rawQuery: string,
  selectedEmail: string | null,
  formatRoleLabel: (role: StaffRole) => string,
): DevLoginProfileOption[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return [...options];
  }
  if (selectedEmail && query === selectedEmail.toLowerCase()) {
    return [...options];
  }
  return options.filter((opt) => {
    const localizedRole = formatRoleLabel(opt.activeRole).toLowerCase();
    return (
      opt.fullName.toLowerCase().includes(query) ||
      opt.email.toLowerCase().includes(query) ||
      localizedRole.includes(query) ||
      opt.activeRole.toLowerCase().includes(query)
    );
  });
}

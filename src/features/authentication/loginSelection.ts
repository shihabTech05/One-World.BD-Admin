import type { StaffRole } from '../../api/contracts/types';
import type { DevLoginProfileOption } from './devLoginProfiles';

export interface LoginCredentialsDraftState {
  email: string;
  password: string;
  selectedStaffId: string | null;
  selectedEmail: string | null;
  isSyntheticPasswordAutofill: boolean;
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

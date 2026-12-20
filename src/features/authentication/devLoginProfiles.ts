import { DEV_STAFF_PROFILES } from '../../api/client/fixtures';
import type { AdminWorkspaceId, StaffRole } from '../../api/contracts/types';

export interface DevLoginProfileOption {
  staffId: string;
  fullName: string;
  email: string;
  activeRole: StaffRole;
  authorizedWorkspaces: AdminWorkspaceId[];
  syntheticPassword: string;
}

/**
 * Invented synthetic passwords for isolated local development fixture testing ONLY.
 * Never imported into production bundles (tree-shaken via !import.meta.env?.PROD)
 * and never valid against any live backend.
 */
export const DEV_STAFF_SYNTHETIC_PASSWORDS: Record<string, string> = {
  'stf-bd-lead-01': 'OwbdDev#Lead01',
  'stf-bd-intake-02': 'OwbdDev#Intake02',
  'stf-rs-insp-03': 'OwbdDev#Inspector03',
  'stf-admin-04': 'OwbdDev#Admin04',
  'stf-rs-legal-06': 'OwbdDev#Legal06',
  'stf-rs-final-07': 'OwbdDev#Final07',
  'stf-bd-trans-08': 'OwbdDev#Translator08',
  'stf-bd-gov-09': 'OwbdDev#GovRec09',
};

export function getDevLoginProfileOptions(): DevLoginProfileOption[] {
  return DEV_STAFF_PROFILES.map((profile) => ({
    staffId: profile.staffId,
    fullName: profile.fullName,
    email: profile.email,
    activeRole: profile.activeRole,
    authorizedWorkspaces: profile.authorizedWorkspaces,
    syntheticPassword: DEV_STAFF_SYNTHETIC_PASSWORDS[profile.staffId] ?? '',
  }));
}

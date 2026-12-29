import type { DevLoginProfileOption } from './devLoginProfiles';

/** The approved simulated staff profiles shown in the connected login picker. */
const CONNECTED_STAFF_DIRECTORY: readonly DevLoginProfileOption[] = [
  {
    staffId: 'stf-bd-lead-01', fullName: 'Farhana Rahman', email: 'farhana.lead@oneworldbd.test',
    activeRole: 'BD_LEAD', authorizedWorkspaces: ['bangladesh'], syntheticPassword: '',
  },
  {
    staffId: 'stf-bd-intake-02', fullName: 'Mahmudul Hasan', email: 'mahmudul.intake@oneworldbd.test',
    activeRole: 'BD_INTAKE', authorizedWorkspaces: ['bangladesh'], syntheticPassword: '',
  },
  {
    staffId: 'stf-rs-intake-simulation', fullName: 'Serbia Intake Officer (simulation)',
    email: 'owbd-rev14-20261212-rs-intake@example.invalid',
    activeRole: 'RS_INTAKE', authorizedWorkspaces: ['serbia'], syntheticPassword: '',
  },
  {
    staffId: 'stf-rs-lead-simulation', fullName: 'Serbia Lead (simulation)',
    email: 'owbd-rev14-20261212-rs-lead@example.invalid',
    activeRole: 'RS_LEAD', authorizedWorkspaces: ['serbia'], syntheticPassword: '',
  },
  {
    staffId: 'stf-rs-insp-03', fullName: 'Marko Petrovic', email: 'marko.inspector@oneworldbd.test',
    activeRole: 'RS_INSPECTOR', authorizedWorkspaces: ['serbia'], syntheticPassword: '',
  },
  {
    staffId: 'stf-admin-04', fullName: 'Nusrat Jahan', email: 'nusrat.admin@oneworldbd.test',
    activeRole: 'SUPER_ADMIN', authorizedWorkspaces: ['administration'], syntheticPassword: '',
  },
  {
    staffId: 'stf-rs-legal-06', fullName: 'Ana Stojanovic', email: 'ana.legal@oneworldbd.test',
    activeRole: 'RS_LEGAL', authorizedWorkspaces: ['serbia'], syntheticPassword: '',
  },
  {
    staffId: 'stf-rs-final-07', fullName: 'Nikola Kovacevic', email: 'nikola.final@oneworldbd.test',
    activeRole: 'RS_RELEASER', authorizedWorkspaces: ['serbia'], syntheticPassword: '',
  },
  {
    staffId: 'stf-bd-trans-08', fullName: 'Sadia Afrin', email: 'sadia.translator@oneworldbd.test',
    activeRole: 'BD_TRANSLATOR', authorizedWorkspaces: ['bangladesh'], syntheticPassword: '',
  },
  {
    staffId: 'stf-bd-gov-09', fullName: 'Imran Chowdhury', email: 'imran.gov@oneworldbd.test',
    activeRole: 'BD_GOV_RECORDER', authorizedWorkspaces: ['bangladesh'], syntheticPassword: '',
  },
];

/**
 * The published simulation uses a shared password for these profiles.
 * Vite embeds the configured value in the public client bundle.
 */
export function getConnectedStaffDirectoryOptions(
  simulatedPassword = import.meta.env?.VITE_OWBD_SIMULATED_PASSWORD ?? '',
): DevLoginProfileOption[] {
  return CONNECTED_STAFF_DIRECTORY.map((profile) => ({
    ...profile,
    authorizedWorkspaces: [...profile.authorizedWorkspaces],
    syntheticPassword: simulatedPassword,
  }));
}

import type { DevLoginProfileOption } from './devLoginProfiles';

/** Public demo profiles approved for this simulated workspace.
 * Their passwords authenticate only through the existing Supabase Auth and Admin API flow.
 * No tokens or session data belong in this directory.
 */
const CONNECTED_STAFF_DIRECTORY: readonly DevLoginProfileOption[] = [
  {
    staffId: 'stf-bd-lead-01', fullName: 'Farhana Rahman', email: 'farhana.lead@oneworldbd.test',
    activeRole: 'BD_LEAD', authorizedWorkspaces: ['bangladesh'], syntheticPassword: 'OWBD-Demo#BDLead01',
  },
  {
    staffId: 'stf-bd-intake-02', fullName: 'Mahmudul Hasan', email: 'mahmudul.intake@oneworldbd.test',
    activeRole: 'BD_INTAKE', authorizedWorkspaces: ['bangladesh'], syntheticPassword: 'OWBD-Demo#BDIntake02',
  },
  {
    staffId: 'stf-rs-insp-03', fullName: 'Marko Petrovic', email: 'marko.inspector@oneworldbd.test',
    activeRole: 'RS_INSPECTOR', authorizedWorkspaces: ['serbia'], syntheticPassword: 'OWBD-Demo#RSInspector03',
  },
  {
    staffId: 'stf-admin-04', fullName: 'Nusrat Jahan', email: 'nusrat.admin@oneworldbd.test',
    activeRole: 'SUPER_ADMIN', authorizedWorkspaces: ['administration'], syntheticPassword: 'OWBD-Demo#Admin04',
  },
  {
    staffId: 'stf-rs-legal-06', fullName: 'Ana Stojanovic', email: 'ana.legal@oneworldbd.test',
    activeRole: 'RS_LEGAL', authorizedWorkspaces: ['serbia'], syntheticPassword: 'OWBD-Demo#RSLegal06',
  },
  {
    staffId: 'stf-rs-final-07', fullName: 'Nikola Kovacevic', email: 'nikola.final@oneworldbd.test',
    activeRole: 'RS_RELEASER', authorizedWorkspaces: ['serbia'], syntheticPassword: 'OWBD-Demo#RSReleaser07',
  },
  {
    staffId: 'stf-bd-trans-08', fullName: 'Sadia Afrin', email: 'sadia.translator@oneworldbd.test',
    activeRole: 'BD_TRANSLATOR', authorizedWorkspaces: ['bangladesh'], syntheticPassword: 'OWBD-Demo#BDTranslator08',
  },
  {
    staffId: 'stf-bd-gov-09', fullName: 'Imran Chowdhury', email: 'imran.gov@oneworldbd.test',
    activeRole: 'BD_GOV_RECORDER', authorizedWorkspaces: ['bangladesh'], syntheticPassword: 'OWBD-Demo#BDGovRec09',
  },
];

export function getConnectedStaffDirectoryOptions(): DevLoginProfileOption[] {
  return CONNECTED_STAFF_DIRECTORY.map((profile) => ({
    ...profile,
    authorizedWorkspaces: [...profile.authorizedWorkspaces],
  }));
}

import type { StaffSession } from '../../api/contracts/types';
import { canPerformAction } from '../authentication/permissions';

// The connected office API admits intake officers for company and intake writes.
export function canUseConnectedIntake(session: StaffSession | null | undefined): boolean {
  return session?.activeRole === 'BD_INTAKE' &&
    canPerformAction({ session, action: 'BD_ASSISTED_CREATE', requiredOffice: 'BD' });
}

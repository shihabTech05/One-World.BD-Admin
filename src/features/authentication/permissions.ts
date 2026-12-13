import type {
  AdminWorkspaceId,
  OfficeCode,
  ServerActionCode,
  StaffRole,
  StaffSession,
} from '../../api/contracts/types';

export const BANGLADESH_ROLES: readonly StaffRole[] = [
  'BD_INTAKE',
  'BD_REVIEWER',
  'BD_LEAD',
] as const;

export const SERBIA_ROLES: readonly StaffRole[] = [
  'RS_INTAKE',
  'RS_LEAD',
  'RS_INSPECTOR',
  'RS_DECIDER',
  'RS_RELEASER',
] as const;

export const SUPER_ADMIN_ROLES: readonly StaffRole[] = ['SUPER_ADMIN'] as const;

/**
 * Derives office ownership for a role.
 */
export function getRoleOffice(role: StaffRole): OfficeCode {
  if (BANGLADESH_ROLES.includes(role)) return 'BD';
  if (SERBIA_ROLES.includes(role)) return 'RS';
  return 'GLOBAL';
}

/**
 * Derives authorized workspace for a role.
 */
export function getRoleWorkspace(role: StaffRole): AdminWorkspaceId {
  if (BANGLADESH_ROLES.includes(role)) return 'bangladesh';
  if (SERBIA_ROLES.includes(role)) return 'serbia';
  return 'administration';
}

/**
 * Checks whether a staff session is active and authorized for a workspace route (including direct URLs).
 */
export function canAccessWorkspace(
  session: StaffSession | null,
  workspace: AdminWorkspaceId,
): boolean {
  if (!session || session.status !== 'ACTIVE') {
    return false;
  }
  return session.authorizedWorkspaces.includes(workspace);
}

/**
 * Returns the default landing route for a staff session based on active role / authorized workspaces.
 */
export function getDefaultWorkspaceRoute(session: StaffSession): string {
  const preferred = getRoleWorkspace(session.activeRole);
  const chosen = session.authorizedWorkspaces.includes(preferred)
    ? preferred
    : session.authorizedWorkspaces[0];

  switch (chosen) {
    case 'bangladesh':
      return '/bangladesh';
    case 'serbia':
      return '/serbia';
    case 'administration':
      return '/administration';
    default:
      return '/unauthorized';
  }
}

export interface PermissionCheckContext {
  session: StaffSession | null;
  action: ServerActionCode;
  requiredOffice?: OfficeCode;
  assignedStaffId?: string | null;
  requireAssignmentMatch?: boolean;
  recordAllowedActions?: readonly ServerActionCode[];
}

/**
 * Effective permission intersection (FINAL R3 Section 11):
 * Active Session + Role + Office + Assignment + Current Record State (server allowedActions).
 * Note: SUPER_ADMIN does NOT automatically inherit office-level operational mutations.
 */
export function canPerformAction(ctx: PermissionCheckContext): boolean {
  const { session, action, requiredOffice, assignedStaffId, requireAssignmentMatch, recordAllowedActions } =
    ctx;

  if (!session || session.status !== 'ACTIVE') {
    return false;
  }

  // Server-derived allowedActions is authoritative when provided on a record
  if (recordAllowedActions && !recordAllowedActions.includes(action)) {
    return false;
  }

  // Office boundary check: office-scoped actions require matching office
  if (requiredOffice && requiredOffice !== 'GLOBAL') {
    const roleOffice = getRoleOffice(session.activeRole);
    if (roleOffice !== requiredOffice) {
      return false;
    }
  }

  // Assignment boundary check (e.g., reviewer/inspector editing only assigned cases)
  if (requireAssignmentMatch && assignedStaffId && assignedStaffId !== session.staffId) {
    const isOfficeLead =
      session.activeRole === 'BD_LEAD' || session.activeRole === 'RS_LEAD';
    if (!isOfficeLead) {
      return false;
    }
  }

  // Role capability matrix (frontend rendering guard; backend enforces authoritatively)
  const roleCapabilities: Record<StaffRole, readonly ServerActionCode[]> = {
    BD_INTAKE: ['CASE_VIEW', 'BD_ASSISTED_CREATE'],
    BD_REVIEWER: ['CASE_VIEW', 'BD_SAVE_REVIEW', 'BD_ISSUE_EVIDENCE_REQUEST'],
    BD_LEAD: [
      'CASE_VIEW',
      'BD_ASSIGN_REVIEWER',
      'BD_SAVE_REVIEW',
      'BD_ISSUE_EVIDENCE_REQUEST',
      'BD_TRANSFER_TO_SERBIA',
    ],
    RS_INTAKE: ['CASE_VIEW', 'RS_LINK_EMPLOYER'],
    RS_LEAD: [
      'CASE_VIEW',
      'RS_LINK_EMPLOYER',
      'RS_ASSIGN_OFFICER',
      'RS_START_PROCESSING',
      'RS_MANAGE_SITE',
      'RS_LOCK_INSPECTION',
      'RS_START_REINSPECTION',
      'RS_VETO_AUTO_APPROVAL',
      'BD_ISSUE_EVIDENCE_REQUEST',
    ],
    RS_INSPECTOR: [
      'CASE_VIEW',
      'RS_EDIT_INSPECTION',
      'RS_LOCK_INSPECTION',
      'BD_ISSUE_EVIDENCE_REQUEST',
    ],
    RS_DECIDER: [
      'CASE_VIEW',
      'RS_SUBMIT_DECISION',
      'RS_VETO_AUTO_APPROVAL',
      'BD_ISSUE_EVIDENCE_REQUEST',
    ],
    RS_RELEASER: [
      'CASE_VIEW',
      'RS_RENDER_REPORT',
      'RS_RELEASE_REPORT',
      'RS_WITHDRAW_REPORT',
      'RS_RETRY_DISTRIBUTION',
    ],
    SUPER_ADMIN: [
      'CASE_VIEW',
      'RS_RETRY_DISTRIBUTION',
      'ADMIN_MANAGE_STAFF',
      'ADMIN_RECOVER_COMPANY_REP',
      'ADMIN_PREVIEW_CORRECTION',
      'ADMIN_COMMIT_CORRECTION',
      'ADMIN_MANAGE_POLICY',
      'ADMIN_MANAGE_CALENDAR',
      'ADMIN_MANAGE_REFERENCE',
      'ADMIN_MANAGE_CONTENT',
      'ADMIN_VIEW_AUDIT',
    ],
  };

  return roleCapabilities[session.activeRole].includes(action);
}

/**
 * Prevents staff self-escalation (FINAL R3 Section 11 & 31).
 */
export function isSelfEscalationAttempt(
  actorStaffId: string,
  targetStaffId: string,
): boolean {
  return actorStaffId === targetStaffId;
}

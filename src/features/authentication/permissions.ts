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
  'BD_TRANSLATOR',
  'BD_GOV_RECORDER',
] as const;

export const SERBIA_ROLES: readonly StaffRole[] = [
  'RS_INTAKE',
  'RS_LEAD',
  'RS_INSPECTOR',
  'RS_LEGAL',
  'RS_FINAL',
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
  if (!Array.isArray(session.authorizedRoles) || !session.authorizedRoles.includes(session.activeRole)) {
    return false;
  }
  if (session.office !== getRoleOffice(session.activeRole)) {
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
      if (session.activeRole === 'BD_TRANSLATOR') return '/bangladesh/translation';
      if (session.activeRole === 'BD_GOV_RECORDER') return '/bangladesh/referrals';
      return '/bangladesh';
    case 'serbia':
      if (session.activeRole === 'RS_LEGAL') return '/serbia/legal';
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
 * Effective permission intersection (FINAL R3 Section 11 + OW14 Execution Master):
 * Active Session + Role + Office + Assignment + Current Record State (server allowedActions).
 * Note: SUPER_ADMIN does NOT automatically inherit office-level operational, legal,
 * final-decision, translation, or government-decision powers.
 */
export function canPerformAction(ctx: PermissionCheckContext): boolean {
  const { session, action, requiredOffice, assignedStaffId, requireAssignmentMatch, recordAllowedActions } =
    ctx;

  if (!session || session.status !== 'ACTIVE') {
    return false;
  }

  if (!Array.isArray(session.authorizedRoles) || !session.authorizedRoles.includes(session.activeRole)) {
    return false;
  }

  const activeOffice = getRoleOffice(session.activeRole);
  if (session.office !== activeOffice) {
    return false;
  }

  // Server-derived allowedActions is authoritative when provided on a record
  if (recordAllowedActions && !recordAllowedActions.includes(action)) {
    return false;
  }

  // Office boundary check: office-scoped actions require matching active workspace/office
  if (requiredOffice && requiredOffice !== 'GLOBAL' && activeOffice !== requiredOffice) {
    return false;
  }

  // Same-office roles held by this staff member (never crosses office boundaries)
  const sameOfficeRoles = Array.from(
    new Set<StaffRole>([
      session.activeRole,
      ...(session.authorizedRoles ?? []).filter((role) => getRoleOffice(role) === activeOffice),
    ]),
  );

  // Assignment boundary check (e.g., reviewer/inspector editing only assigned cases)
  if (requireAssignmentMatch && assignedStaffId && assignedStaffId !== session.staffId) {
    const isOfficeLead =
      sameOfficeRoles.includes('BD_LEAD') || sameOfficeRoles.includes('RS_LEAD');
    if (!isOfficeLead) {
      return false;
    }
  }

  // Role capability matrix (frontend rendering guard; backend enforces authoritatively)
  const roleCapabilities: Record<StaffRole, readonly ServerActionCode[]> = {
    BD_INTAKE: ['CASE_VIEW', 'BD_ASSISTED_CREATE', 'BD_MANAGE_COMPANIES'],
    BD_REVIEWER: [
      'CASE_VIEW',
      'BD_SAVE_REVIEW',
      'BD_COMPLETE_REVIEW',
      'BD_REOPEN_REVIEW',
      'BD_ISSUE_EVIDENCE_REQUEST',
      'BD_RESOLVE_REQUEST',
    ],
    BD_LEAD: [
      'CASE_VIEW',
      'BD_ASSISTED_CREATE',
      'BD_MANAGE_COMPANIES',
      'BD_ASSIGN_REVIEWER',
      'BD_SAVE_REVIEW',
      'BD_COMPLETE_REVIEW',
      'BD_REOPEN_REVIEW',
      'BD_ISSUE_EVIDENCE_REQUEST',
      'BD_RESOLVE_REQUEST',
      'BD_TRANSFER_TO_SERBIA',
      'BD_TRANSLATION_EDIT',
      'BD_TRANSLATION_SUBMIT',
      'BD_RECORD_GOV_DECISION',
    ],
    BD_TRANSLATOR: [
      'CASE_VIEW',
      'BD_TRANSLATION_EDIT',
      'BD_TRANSLATION_SUBMIT',
    ],
    BD_GOV_RECORDER: [
      'CASE_VIEW',
      'BD_RECORD_GOV_DECISION',
    ],
    RS_INTAKE: ['CASE_VIEW', 'RS_RECEIVE_TRANSFER', 'RS_LINK_EMPLOYER'],
    RS_LEAD: [
      'CASE_VIEW',
      'RS_RECEIVE_TRANSFER',
      'RS_LINK_EMPLOYER',
      'RS_ASSIGN_OFFICER',
      'RS_START_PROCESSING',
      'RS_MANAGE_SITE',
      'RS_REVISE_SITE',
      'RS_EDIT_INSPECTION',
      'RS_LOCK_INSPECTION',
      'RS_START_REINSPECTION',
      'RS_LEGAL_EDIT',
      'RS_LEGAL_SUBMIT',
      'RS_FINAL_DECIDE',
      'RS_REFER_TO_GOV',
      'RS_SUBMIT_DECISION',
      'RS_RENDER_REPORT',
      'RS_RELEASE_REPORT',
      'RS_WITHDRAW_REPORT',
      'RS_RETRY_DISTRIBUTION',
      'RS_RESOLVE_REQUEST',
      'BD_ISSUE_EVIDENCE_REQUEST',
      'RS_ACK_ESCALATION',
    ],
    RS_INSPECTOR: [
      'CASE_VIEW',
      'RS_MANAGE_SITE',
      'RS_REVISE_SITE',
      'RS_EDIT_INSPECTION',
      'RS_LOCK_INSPECTION',
      'RS_RESOLVE_REQUEST',
      'BD_ISSUE_EVIDENCE_REQUEST',
      'RS_ACK_ESCALATION',
    ],
    RS_LEGAL: [
      'CASE_VIEW',
      'RS_LEGAL_EDIT',
      'RS_LEGAL_SUBMIT',
    ],
    RS_FINAL: [
      'CASE_VIEW',
      'RS_FINAL_DECIDE',
      'RS_REFER_TO_GOV',
      'RS_SUBMIT_DECISION',
      'RS_ACK_ESCALATION',
    ],
    RS_DECIDER: [
      'CASE_VIEW',
      'RS_FINAL_DECIDE',
      'RS_REFER_TO_GOV',
      'RS_SUBMIT_DECISION',
      'RS_RESOLVE_REQUEST',
      'BD_ISSUE_EVIDENCE_REQUEST',
      'RS_ACK_ESCALATION',
    ],
    RS_RELEASER: [
      'CASE_VIEW',
      'RS_RENDER_REPORT',
      'RS_RELEASE_REPORT',
      'RS_WITHDRAW_REPORT',
      'RS_RETRY_DISTRIBUTION',
      'RS_ACK_ESCALATION',
    ],
    SUPER_ADMIN: [
      'CASE_VIEW',
      'RS_RETRY_DISTRIBUTION',
      'RS_ACK_ESCALATION',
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

  return sameOfficeRoles.some((role) => roleCapabilities[role].includes(action));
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

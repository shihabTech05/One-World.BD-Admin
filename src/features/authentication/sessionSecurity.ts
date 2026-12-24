import type {
  AdminWorkspaceId,
  OfficeCode,
  ServerActionCode,
  StaffRole,
  StaffSession,
} from '../../api/contracts/types';
import {
  BANGLADESH_ROLES,
  canPerformAction,
  getRoleOffice,
  getRoleWorkspace,
  SERBIA_ROLES,
  SUPER_ADMIN_ROLES,
} from './permissions';

export const SESSION_STORAGE_KEY = 'owbd_admin_auth_session_v3';

export const ALL_VALID_STAFF_ROLES: readonly StaffRole[] = [
  ...BANGLADESH_ROLES,
  ...SERBIA_ROLES,
  ...SUPER_ADMIN_ROLES,
];

export const ALL_VALID_WORKSPACES: readonly AdminWorkspaceId[] = [
  'bangladesh',
  'serbia',
  'administration',
];

/**
 * Tab-scoped session descriptor persisted in sessionStorage for A78 reload verification (D14).
 * refreshToken is NEVER persisted to browser storage (localStorage or sessionStorage);
 * it lives strictly in volatile memory inside AuthContext.
 */
export interface StoredSessionDescriptor {
  accessToken: string;
  activeWorkspace?: AdminWorkspaceId;
  expiresAt: string;
}

export type SessionValidationFailureCode =
  | 'MISSING_TOKEN'
  | 'TOKEN_IS_SESSION_ID'
  | 'MISSING_SESSION_ID'
  | 'INVALID_IDENTITY'
  | 'CITIZEN_IDENTITY_FORBIDDEN'
  | 'INACTIVE_STATUS'
  | 'MISSING_EXPIRES_AT'
  | 'SESSION_EXPIRED'
  | 'NO_AUTHORIZED_ROLES'
  | 'NO_AUTHORIZED_WORKSPACES'
  | 'INVALID_ROLE'
  | 'ROLE_NOT_AUTHORIZED'
  | 'INCONSISTENT_OFFICE_SCOPE'
  | 'WORKSPACE_NOT_AUTHORIZED';

export interface SessionValidationResult {
  valid: boolean;
  failureCode?: SessionValidationFailureCode;
  session?: StaffSession;
}

const FORBIDDEN_NON_STAFF_TYPES = new Set(['CITIZEN', 'APPLICANT', 'COMPANY', 'PUBLIC']);

export function isNonStaffIdentityRecord(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const rec = raw as Record<string, unknown>;
  if (rec.isStaff === false || rec.isCitizen === true) return true;
  for (const field of [
    'accountType',
    'actorType',
    'subjectType',
    'principalType',
    'userType',
    'portalScope',
  ]) {
    const val = rec[field];
    if (typeof val === 'string' && FORBIDDEN_NON_STAFF_TYPES.has(val.trim().toUpperCase())) {
      return true;
    }
  }
  return false;
}

export function isKnownStaffRole(role: unknown): role is StaffRole {
  return typeof role === 'string' && (ALL_VALID_STAFF_ROLES as readonly string[]).includes(role);
}

export function isKnownWorkspace(workspace: unknown): workspace is AdminWorkspaceId {
  return (
    typeof workspace === 'string' &&
    (ALL_VALID_WORKSPACES as readonly string[]).includes(workspace)
  );
}

export function isValidBearerToken(
  token: string | undefined | null,
  sessionId?: string | null,
): boolean {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  if (!trimmed) return false;
  // Never allow substituting sessionId as the bearer access token (ADM-01 / ADM-02)
  if (sessionId && trimmed === sessionId.trim()) return false;
  return true;
}

/**
 * Fail-closed expiry check (B01 Audit Closure — ADM-04):
 * Missing, empty, or malformed expiresAt timestamps are strictly treated as expired.
 */
export function isTimestampExpired(
  expiresAt: string | undefined | null,
  nowMs = Date.now(),
): boolean {
  if (typeof expiresAt !== 'string' || !expiresAt.trim()) return true;
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return true;
  return parsed <= nowMs;
}

export function pickAuthorizedRoleForWorkspace(
  session: Pick<StaffSession, 'authorizedRoles'>,
  workspace: AdminWorkspaceId,
): StaffRole | null {
  const matched = session.authorizedRoles.find(
    (role) => isKnownStaffRole(role) && getRoleWorkspace(role) === workspace,
  );
  return matched ?? null;
}

export function deriveExpectedOffice(role: StaffRole): OfficeCode {
  return getRoleOffice(role);
}

/**
 * Strictly validates an authenticated StaffSession returned from A74, A76, or A78.
 * - Rejects Citizen / non-staff identities explicitly (Task 02).
 * - Never fabricates an access token from sessionId.
 * - Never treats missing or malformed expiresAt as valid (fail-closed).
 * - Never locally reconstructs or overwrites activeRole or office; strictly verifies
 *   consistency between backend-returned activeRole, office, authorizedRoles, and authorizedWorkspaces.
 */
export function validateAuthenticatedStaffSession(
  raw: StaffSession | null | undefined,
  expectedWorkspace?: AdminWorkspaceId,
  nowMs = Date.now(),
): SessionValidationResult {
  if (isNonStaffIdentityRecord(raw)) {
    return { valid: false, failureCode: 'CITIZEN_IDENTITY_FORBIDDEN' };
  }

  if (
    !raw ||
    typeof raw.staffId !== 'string' ||
    !raw.staffId.trim() ||
    typeof raw.fullName !== 'string' ||
    !raw.fullName.trim() ||
    typeof raw.email !== 'string' ||
    !raw.email.trim()
  ) {
    return { valid: false, failureCode: 'INVALID_IDENTITY' };
  }

  if (typeof raw.sessionId !== 'string' || !raw.sessionId.trim()) {
    return { valid: false, failureCode: 'MISSING_SESSION_ID' };
  }

  if (typeof raw.accessToken !== 'string' || !raw.accessToken.trim()) {
    return { valid: false, failureCode: 'MISSING_TOKEN' };
  }

  if (raw.accessToken.trim() === raw.sessionId.trim()) {
    return { valid: false, failureCode: 'TOKEN_IS_SESSION_ID' };
  }

  if (raw.status !== 'ACTIVE') {
    return { valid: false, failureCode: 'INACTIVE_STATUS' };
  }

  if (typeof raw.expiresAt !== 'string' || !raw.expiresAt.trim()) {
    return { valid: false, failureCode: 'MISSING_EXPIRES_AT' };
  }

  if (isTimestampExpired(raw.expiresAt, nowMs)) {
    return { valid: false, failureCode: 'SESSION_EXPIRED' };
  }

  const authorizedRoles = Array.isArray(raw.authorizedRoles) ? raw.authorizedRoles : [];
  if (authorizedRoles.length === 0) {
    return { valid: false, failureCode: 'NO_AUTHORIZED_ROLES' };
  }
  if (!authorizedRoles.every(isKnownStaffRole)) {
    return { valid: false, failureCode: 'INVALID_ROLE' };
  }

  const authorizedWorkspaces = Array.isArray(raw.authorizedWorkspaces)
    ? raw.authorizedWorkspaces
    : [];
  if (authorizedWorkspaces.length === 0 || !authorizedWorkspaces.every(isKnownWorkspace)) {
    return { valid: false, failureCode: 'NO_AUTHORIZED_WORKSPACES' };
  }

  // Every authorized workspace must be backed by at least one authorized staff role
  const roleBackedWorkspaces = new Set(authorizedRoles.map((role) => getRoleWorkspace(role)));
  if (!authorizedWorkspaces.every((ws) => roleBackedWorkspaces.has(ws))) {
    return { valid: false, failureCode: 'WORKSPACE_NOT_AUTHORIZED' };
  }

  if (!isKnownStaffRole(raw.activeRole) || !authorizedRoles.includes(raw.activeRole)) {
    return { valid: false, failureCode: 'ROLE_NOT_AUTHORIZED' };
  }

  const expectedOffice = getRoleOffice(raw.activeRole);
  if (raw.office !== expectedOffice) {
    return { valid: false, failureCode: 'INCONSISTENT_OFFICE_SCOPE' };
  }

  const activeRoleWorkspace = getRoleWorkspace(raw.activeRole);
  if (!authorizedWorkspaces.includes(activeRoleWorkspace)) {
    return { valid: false, failureCode: 'WORKSPACE_NOT_AUTHORIZED' };
  }

  if (
    expectedWorkspace &&
    (activeRoleWorkspace !== expectedWorkspace ||
      !authorizedWorkspaces.includes(expectedWorkspace))
  ) {
    return { valid: false, failureCode: 'WORKSPACE_NOT_AUTHORIZED' };
  }

  return {
    valid: true,
    session: {
      ...raw,
      sessionId: raw.sessionId.trim(),
      staffId: raw.staffId.trim(),
      authSubjectId: typeof raw.authSubjectId === 'string' && raw.authSubjectId.trim()
        ? raw.authSubjectId.trim()
        : undefined,
      fullName: raw.fullName.trim(),
      email: raw.email.trim(),
      accessToken: raw.accessToken.trim(),
      refreshToken: typeof raw.refreshToken === 'string' && raw.refreshToken.trim()
        ? raw.refreshToken.trim()
        : undefined,
      expiresAt: raw.expiresAt.trim(),
    },
  };
}

/**
 * Classifies API/fetch errors to distinguish temporary network outages from invalid credentials/sessions.
 */
export function isTransientNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const maybe = err as { code?: string; status?: number; name?: string };
  if (maybe.name === 'AbortError' || maybe.code === 'ABORTED') return false;
  if (maybe.code === 'NETWORK_UNAVAILABLE') return true;
  if (typeof maybe.status === 'number' && maybe.status >= 500) return true;
  return false;
}

export function isAuthInvalidationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const maybe = err as { code?: string; status?: number };
  if (
    maybe.code === 'UNAUTHENTICATED' ||
    maybe.code === 'SESSION_REVOKED' ||
    maybe.code === 'SESSION_EXPIRED' ||
    maybe.code === 'FORBIDDEN' ||
    maybe.code === 'INVALID_SESSION_TOKEN'
  ) {
    return true;
  }
  return maybe.status === 401 || maybe.status === 403;
}

/**
 * Validates post-login deep-link return routes to prevent open redirects or auth-page loops.
 */
export function resolveSafeLoginReturnPath(
  candidate: string | undefined | null,
  fallbackRoute: string,
  authorizedWorkspaces?: readonly AdminWorkspaceId[],
  session?: StaffSession,
): string {
  if (!candidate || typeof candidate !== 'string') return fallbackRoute;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallbackRoute;
  if (
    trimmed === '/' ||
    trimmed === '/login' ||
    trimmed.startsWith('/login?') ||
    trimmed === '/unauthorized' ||
    trimmed.startsWith('/unauthorized?')
  ) {
    return fallbackRoute;
  }

  // A previous staff member's protected route must not override the new staff
  // member's office after logout and account switching.
  const requestedWorkspace = (['bangladesh', 'serbia', 'administration'] as const).find(
    (workspace) =>
      trimmed === `/${workspace}` ||
      trimmed.startsWith(`/${workspace}/`) ||
      trimmed.startsWith(`/${workspace}?`) ||
      trimmed.startsWith(`/${workspace}#`),
  );
  if (
    requestedWorkspace &&
    authorizedWorkspaces &&
    !authorizedWorkspaces.includes(requestedWorkspace)
  ) {
    return fallbackRoute;
  }

  if (session) {
    const pathname = trimmed.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
    const guardedRouteRequirements: ReadonlyArray<{
      pattern: RegExp;
      action: ServerActionCode;
      office: OfficeCode;
    }> = [
      { pattern: /^\/(?:bangladesh\/assisted-intake|bd\/assisted-intake)(?:\/|$)/, action: 'BD_ASSISTED_CREATE', office: 'BD' },
      { pattern: /^\/(?:bangladesh\/translation|bd\/translation)(?:\/|$)/, action: 'BD_TRANSLATION_EDIT', office: 'BD' },
      { pattern: /^\/(?:bangladesh|bd)\/cases\/[^/]+\/translation(?:\/|$)/, action: 'BD_TRANSLATION_EDIT', office: 'BD' },
      { pattern: /^\/(?:bangladesh\/referrals|bd\/referrals)(?:\/|$)/, action: 'BD_RECORD_GOV_DECISION', office: 'BD' },
      { pattern: /^\/(?:bangladesh|bd)\/cases\/[^/]+\/government-decision(?:\/|$)/, action: 'BD_RECORD_GOV_DECISION', office: 'BD' },
      { pattern: /^\/(?:serbia|rs)\/legal(?:\/|$)/, action: 'RS_LEGAL_EDIT', office: 'RS' },
      { pattern: /^\/(?:serbia|rs)\/cases\/[^/]+\/legal(?:\/|$)/, action: 'RS_LEGAL_EDIT', office: 'RS' },
    ];
    const guardedRoute = guardedRouteRequirements.find(({ pattern }) => pattern.test(pathname));
    if (
      guardedRoute &&
      !canPerformAction({
        session,
        action: guardedRoute.action,
        requiredOffice: guardedRoute.office,
      })
    ) {
      return fallbackRoute;
    }
  }

  return trimmed;
}

/**
 * Normalizes Vite BASE_URL into a clean React Router basename (e.g. '/One-World.BD-Admin' or undefined for '/').
 */
export function resolveRouterBasename(baseUrl: string | undefined | null): string | undefined {
  if (!baseUrl) return undefined;
  const trimmed = baseUrl.trim();
  if (!trimmed || trimmed === '/' || trimmed === './') return undefined;
  const noTrailing = trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
  return noTrailing.startsWith('/') ? noTrailing : `/${noTrailing}`;
}

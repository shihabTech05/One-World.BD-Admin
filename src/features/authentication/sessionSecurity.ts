import type {
  AdminWorkspaceId,
  OfficeCode,
  StaffRole,
  StaffSession,
} from '../../api/contracts/types';
import { getRoleOffice, getRoleWorkspace } from './permissions';

export const SESSION_STORAGE_KEY = 'owbd_admin_auth_session_v3';

export interface StoredSessionDescriptor {
  accessToken: string;
  activeWorkspace?: AdminWorkspaceId;
  expiresAt?: string;
}

export type SessionValidationFailureCode =
  | 'MISSING_TOKEN'
  | 'TOKEN_IS_SESSION_ID'
  | 'INVALID_IDENTITY'
  | 'INACTIVE_STATUS'
  | 'NO_AUTHORIZED_ROLES'
  | 'NO_AUTHORIZED_WORKSPACES'
  | 'ROLE_NOT_AUTHORIZED'
  | 'SESSION_EXPIRED';

export interface SessionValidationResult {
  valid: boolean;
  failureCode?: SessionValidationFailureCode;
  session?: StaffSession;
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

export function isTimestampExpired(expiresAt: string | undefined | null, nowMs = Date.now()): boolean {
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return true;
  return parsed <= nowMs;
}

export function pickAuthorizedRoleForWorkspace(
  session: Pick<StaffSession, 'authorizedRoles'>,
  workspace: AdminWorkspaceId,
): StaffRole | null {
  const matched = session.authorizedRoles.find((role) => getRoleWorkspace(role) === workspace);
  return matched ?? null;
}

export function deriveExpectedOffice(role: StaffRole): OfficeCode {
  return getRoleOffice(role);
}

/**
 * Strictly validates an authenticated StaffSession returned from A74, A76, or A78.
 * Never fabricates an access token from sessionId and never honors inactive/expired sessions.
 */
export function validateAuthenticatedStaffSession(
  raw: StaffSession | null | undefined,
  preferredWorkspace?: AdminWorkspaceId,
  nowMs = Date.now(),
): SessionValidationResult {
  if (!raw || typeof raw.staffId !== 'string' || !raw.staffId.trim()) {
    return { valid: false, failureCode: 'INVALID_IDENTITY' };
  }

  if (typeof raw.accessToken !== 'string' || !raw.accessToken.trim()) {
    return { valid: false, failureCode: 'MISSING_TOKEN' };
  }

  if (raw.sessionId && raw.accessToken.trim() === raw.sessionId.trim()) {
    return { valid: false, failureCode: 'TOKEN_IS_SESSION_ID' };
  }

  if (raw.status !== 'ACTIVE') {
    return { valid: false, failureCode: 'INACTIVE_STATUS' };
  }

  if (isTimestampExpired(raw.expiresAt, nowMs)) {
    return { valid: false, failureCode: 'SESSION_EXPIRED' };
  }

  const authorizedRoles = Array.isArray(raw.authorizedRoles) ? raw.authorizedRoles : [];
  if (authorizedRoles.length === 0) {
    return { valid: false, failureCode: 'NO_AUTHORIZED_ROLES' };
  }

  const authorizedWorkspaces = Array.isArray(raw.authorizedWorkspaces)
    ? raw.authorizedWorkspaces
    : [];
  if (authorizedWorkspaces.length === 0) {
    return { valid: false, failureCode: 'NO_AUTHORIZED_WORKSPACES' };
  }

  if (!authorizedRoles.includes(raw.activeRole)) {
    return { valid: false, failureCode: 'ROLE_NOT_AUTHORIZED' };
  }

  const targetWorkspace =
    preferredWorkspace &&
    authorizedWorkspaces.includes(preferredWorkspace) &&
    pickAuthorizedRoleForWorkspace({ authorizedRoles }, preferredWorkspace)
      ? preferredWorkspace
      : authorizedWorkspaces.includes(getRoleWorkspace(raw.activeRole))
        ? getRoleWorkspace(raw.activeRole)
        : authorizedWorkspaces[0];

  const resolvedRole = pickAuthorizedRoleForWorkspace({ authorizedRoles }, targetWorkspace);
  if (!resolvedRole) {
    return { valid: false, failureCode: 'ROLE_NOT_AUTHORIZED' };
  }

  return {
    valid: true,
    session: {
      ...raw,
      activeRole: resolvedRole,
      office: deriveExpectedOffice(resolvedRole),
      accessToken: raw.accessToken.trim(),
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

import { OwbdApiError } from '../../api/client/apiClient';
import type { AdminWorkspaceId, StaffRole, StaffSession } from '../../api/contracts/types';
import { getRoleOffice, getRoleWorkspace } from './permissions';
import { isKnownStaffRole, validateAuthenticatedStaffSession } from './sessionSecurity';
import type { ManagedProviderTokenResult } from './managedAuthAdapter';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const workspaceMap = { BD: 'bangladesh', RS: 'serbia', ADMIN: 'administration' } as const;
const requiredKeys = ['subjectId', 'activeRoles', 'officeIds', 'assurance', 'deviceVerified', 'networkVerified', 'allowedWorkspaces', 'allowedActions'];
const optionalKeys = ['allowedContexts', 'effectiveContext'];
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const uniqueStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(x => typeof x === 'string' && x.length > 0) && new Set(value).size === value.length;

/** The canonical R3 AccessView is not a StaffSession. Detect it before legacy DTO validation. */
export function isCanonicalStaffAccess(value: unknown): boolean {
  return record(value) && ['subjectId', 'activeRoles', 'officeIds', 'allowedWorkspaces'].some(k => Object.hasOwn(value, k));
}

/**
 * Build a UI session from an already-successful authenticated A78 response and the
 * verified managed Auth identity. JWT claims are decoded ONLY after these server
 * checks; they do not supply roles or office permissions. No employee number,
 * staff name, role, session UUID, or expiry is invented. As AccessView does not
 * carry a profile name, the verified email is the existing identity label fallback.
 * A76 selects an authorized view role; all real mutations remain server-authorized.
 */
export function projectCanonicalStaffSession(
  value: unknown,
  accessToken: string,
  identity: Pick<ManagedProviderTokenResult, 'providerUserId' | 'providerEmail'> & Partial<Pick<ManagedProviderTokenResult, 'expiresAt'>>,
  requestedRole?: StaffRole,
  nowMs = Date.now(),
): StaffSession {
  const reject = (code: string, status = 403): never => { throw new OwbdApiError({ operationId: requestedRole ? 'A76' : 'A78', status, code, message: 'The verified staff access projection is missing or inconsistent.' }); };
  if (!record(value) || requiredKeys.some(k => !Object.hasOwn(value, k)) || Object.keys(value).some(k => !requiredKeys.includes(k) && !optionalKeys.includes(k))) return reject('INVALID_RESPONSE_SCHEMA');
  if (typeof value.subjectId !== 'string' || !uuid.test(value.subjectId) || value.subjectId !== identity.providerUserId || !identity.providerEmail.trim()) return reject('IDENTITY_MISMATCH', 401);
  if (value.effectiveContext !== undefined || value.allowedContexts !== undefined) {
    if (value.effectiveContext !== 'INDIVIDUAL' || !Array.isArray(value.allowedContexts) || value.allowedContexts.length !== 1 || value.allowedContexts[0] !== 'INDIVIDUAL') return reject('CITIZEN_IDENTITY_FORBIDDEN');
  }
  if (!uniqueStrings(value.activeRoles) || !value.activeRoles.length || !value.activeRoles.every(isKnownStaffRole)) return reject('CITIZEN_IDENTITY_FORBIDDEN');
  const roles = value.activeRoles as StaffRole[];
  if (!uniqueStrings(value.officeIds) || !value.officeIds.length || !value.officeIds.every(id => uuid.test(id))) return reject('INVALID_RESPONSE_SCHEMA');
  if (!uniqueStrings(value.allowedWorkspaces) || !value.allowedWorkspaces.length || !value.allowedWorkspaces.every(ws => Object.hasOwn(workspaceMap, ws))) return reject('FORBIDDEN');
  const workspaces = value.allowedWorkspaces.map(ws => workspaceMap[ws as keyof typeof workspaceMap]);
  const roleWorkspaces = new Set(roles.map(getRoleWorkspace));
  if (workspaces.length !== roleWorkspaces.size || workspaces.some(ws => !roleWorkspaces.has(ws))) return reject('FORBIDDEN');
  if (value.officeIds.length < workspaces.length || (value.assurance !== 'AAL1' && value.assurance !== 'AAL2') || typeof value.deviceVerified !== 'boolean' || typeof value.networkVerified !== 'boolean' || !uniqueStrings(value.allowedActions) || !value.allowedActions.every(action => /^(?:A\d{2}|OW13-A\d{2})$/.test(action)) || !value.allowedActions.includes('A78') || !value.allowedActions.includes('A77')) return reject('INVALID_RESPONSE_SCHEMA');
  const activeRole = requestedRole ?? roles[0];
  if (!roles.includes(activeRole)) return reject('FORBIDDEN');
  let sessionId = '', expiresAtMs = 0;
  try {
    const pieces = accessToken.split('.');
    if (pieces.length !== 3 || pieces.some(p => !p)) return reject('INVALID_TOKEN_RESPONSE', 401);
    const segment = pieces[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims: unknown = JSON.parse(atob(segment.padEnd(Math.ceil(segment.length / 4) * 4, '=')));
    if (!record(claims) || claims.sub !== value.subjectId || typeof claims.session_id !== 'string' || !uuid.test(claims.session_id) || typeof claims.exp !== 'number' || !Number.isSafeInteger(claims.exp) || claims.role !== 'authenticated') return reject('INVALID_TOKEN_RESPONSE', 401);
    sessionId = claims.session_id;
    expiresAtMs = claims.exp * 1000;
    if (identity.expiresAt !== undefined) expiresAtMs = Math.min(expiresAtMs, Date.parse(identity.expiresAt));
    if (!Number.isFinite(expiresAtMs) || !Number.isFinite(new Date(expiresAtMs).getTime()) || expiresAtMs <= nowMs) return reject('SESSION_EXPIRED', 401);
  } catch (err) {
    if (err instanceof OwbdApiError) throw err;
    return reject('INVALID_TOKEN_RESPONSE', 401);
  }
  const email = identity.providerEmail.trim().toLowerCase();
  const session: StaffSession = {
    staffId: value.subjectId, authSubjectId: value.subjectId, sessionId,
    fullName: email, email, activeRole, authorizedRoles: roles,
    office: getRoleOffice(activeRole), authorizedWorkspaces: workspaces as AdminWorkspaceId[],
    status: 'ACTIVE', expiresAt: new Date(expiresAtMs).toISOString(), accessToken,
  };
  const checked = validateAuthenticatedStaffSession(session, getRoleWorkspace(activeRole), nowMs);
  if (!checked.valid || !checked.session) return reject('SESSION_MALFORMED', 401);
  return checked.session;
}

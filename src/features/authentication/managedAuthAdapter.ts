import { OwbdApiError } from '../../api/client/apiClient';
import type { StaffSession } from '../../api/contracts/types';

export interface ManagedProviderTokenResult {
  accessToken: string;
  refreshToken?: string;
  expiresAt: string;
  providerUserId: string;
  providerEmail: string;
}

export interface ManagedProviderSignInParams {
  supabaseUrl: string;
  supabaseAnonKey: string;
  email: string;
  password: string;
  signal?: AbortSignal;
}

export interface ManagedProviderRefreshParams {
  supabaseUrl: string;
  supabaseAnonKey: string;
  refreshToken: string;
  signal?: AbortSignal;
}

export interface ManagedProviderLogoutParams {
  supabaseUrl: string;
  supabaseAnonKey: string;
  accessToken: string;
  signal?: AbortSignal;
}

export interface IdentityBindingResult {
  valid: boolean;
  code?: 'IDENTITY_MISMATCH';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Strictly parses a Supabase GoTrue token payload.
 * Never derives roles, offices, or workspaces from user-editable provider metadata
 * (`user_metadata` or `app_metadata` are ignored completely).
 */
export function parseManagedProviderTokenPayload(
  raw: unknown,
  operationId: 'A74' | 'A78',
): ManagedProviderTokenResult {
  if (!isPlainRecord(raw)) {
    throw new OwbdApiError({
      operationId,
      status: 401,
      code: 'INVALID_TOKEN_RESPONSE',
      message: 'Authentication provider returned an unexpected token payload.',
    });
  }

  const accessToken = isNonEmptyString(raw.access_token) ? raw.access_token.trim() : '';
  if (!accessToken) {
    throw new OwbdApiError({
      operationId,
      status: 401,
      code: 'INVALID_TOKEN_RESPONSE',
      message: 'Authentication provider did not return an access token.',
    });
  }

  const user = isPlainRecord(raw.user) ? raw.user : null;
  const providerUserId = user && isNonEmptyString(user.id) ? user.id.trim() : '';
  const providerEmail = user && isNonEmptyString(user.email) ? user.email.trim().toLowerCase() : '';
  if (!providerUserId || !providerEmail) {
    throw new OwbdApiError({
      operationId,
      status: 401,
      code: 'INVALID_TOKEN_RESPONSE',
      message: 'Authentication provider did not return a verified subject identity.',
    });
  }

  let expiresAt = '';
  if (typeof raw.expires_at === 'number' && Number.isFinite(raw.expires_at) && raw.expires_at > 0) {
    expiresAt = new Date(raw.expires_at * 1000).toISOString();
  } else if (typeof raw.expires_in === 'number' && Number.isFinite(raw.expires_in) && raw.expires_in > 0) {
    expiresAt = new Date(Date.now() + raw.expires_in * 1000).toISOString();
  }
  if (!expiresAt) {
    throw new OwbdApiError({
      operationId,
      status: 401,
      code: 'INVALID_TOKEN_RESPONSE',
      message: 'Authentication provider did not supply a valid session expiry.',
    });
  }

  const refreshToken = isNonEmptyString(raw.refresh_token) ? raw.refresh_token.trim() : undefined;

  return {
    accessToken,
    refreshToken,
    expiresAt,
    providerUserId,
    providerEmail,
  };
}

/**
 * Verifies that the managed provider subject identity matches the backend-projected
 * staff identity returned by A78/A76 (Task 02 identity binding).
 */
export function verifyProviderIdentityBinding(
  provider: Pick<ManagedProviderTokenResult, 'providerUserId' | 'providerEmail'>,
  backendSession: Pick<StaffSession, 'authSubjectId' | 'email'>,
): IdentityBindingResult {
  if (
    backendSession.authSubjectId &&
    backendSession.authSubjectId.trim() !== provider.providerUserId.trim()
  ) {
    return { valid: false, code: 'IDENTITY_MISMATCH' };
  }
  if (backendSession.email.trim().toLowerCase() !== provider.providerEmail.trim().toLowerCase()) {
    return { valid: false, code: 'IDENTITY_MISMATCH' };
  }
  return { valid: true };
}

function mapProviderAuthError(
  status: number,
  rawJson: unknown,
  operationId: 'A74' | 'A78' | 'A77',
): OwbdApiError {
  const errCode =
    isPlainRecord(rawJson) && isNonEmptyString(rawJson.error_code)
      ? rawJson.error_code.trim().toLowerCase()
      : isPlainRecord(rawJson) && isNonEmptyString(rawJson.error)
        ? rawJson.error.trim().toLowerCase()
        : '';

  if (status === 429 || errCode.includes('rate_limit')) {
    return new OwbdApiError({
      operationId,
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Wait a moment and try again.',
    });
  }

  if (
    status === 400 ||
    status === 401 ||
    errCode === 'invalid_credentials' ||
    errCode === 'invalid_grant'
  ) {
    return new OwbdApiError({
      operationId,
      status: 401,
      code: operationId === 'A74' ? 'INVALID_CREDENTIALS' : 'SESSION_EXPIRED',
      message:
        operationId === 'A74'
          ? 'Invalid staff email address or password.'
          : 'Your managed session expired. Sign in again.',
    });
  }

  if (status === 403 || errCode === 'user_banned') {
    return new OwbdApiError({
      operationId,
      status: 403,
      code: 'ACCOUNT_SUSPENDED',
      message: 'Staff account is suspended or inactive.',
    });
  }

  return new OwbdApiError({
    operationId,
    status,
    code: status >= 500 ? 'SERVER_ERROR' : 'UNAUTHENTICATED',
    message: 'Unable to verify managed authentication session.',
  });
}

function assertAuthResponseOrigin(
  response: Response,
  expectedBaseUrl: string,
  operationId: 'A74' | 'A78' | 'A77',
): void {
  if (!response.url) return;
  try {
    const expectedOrigin = new URL(expectedBaseUrl).origin;
    const actualOrigin = new URL(response.url).origin;
    if (actualOrigin !== expectedOrigin) {
      throw new OwbdApiError({
        operationId,
        status: 403,
        code: 'UNAPPROVED_REDIRECT_ORIGIN',
        message: 'Authentication response origin did not match the authorized identity provider.',
      });
    }
  } catch (err) {
    if (err instanceof OwbdApiError) throw err;
  }
}

/**
 * Authenticates staff credentials against Supabase Managed Auth (GoTrue password grant).
 * Returns only verified provider tokens & subject identity — never workspace permissions.
 */
export async function signInWithSupabasePassword(
  params: ManagedProviderSignInParams,
): Promise<ManagedProviderTokenResult> {
  const endpoint = `${params.supabaseUrl.replace(/\/+$/, '')}/auth/v1/token?grant_type=password`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        apikey: params.supabaseAnonKey,
        'x-client-info': 'owbd-admin-web/2.0',
      },
      body: JSON.stringify({
        email: params.email.trim(),
        password: params.password,
      }),
      redirect: 'error',
      signal: params.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new OwbdApiError({
        operationId: 'A74',
        code: 'ABORTED',
        message: 'Sign-in request was cancelled.',
      });
    }
    throw new OwbdApiError({
      operationId: 'A74',
      code: 'NETWORK_UNAVAILABLE',
      message: 'Unable to reach the authentication service.',
    });
  }

  assertAuthResponseOrigin(response, params.supabaseUrl, 'A74');

  let rawJson: unknown = null;
  try {
    rawJson = await response.json();
  } catch {
    rawJson = null;
  }

  if (!response.ok) {
    throw mapProviderAuthError(response.status, rawJson, 'A74');
  }

  return parseManagedProviderTokenPayload(rawJson, 'A74');
}

/**
 * Refreshes an active managed provider session via Supabase refresh_token grant.
 */
export async function refreshSupabaseSession(
  params: ManagedProviderRefreshParams,
): Promise<ManagedProviderTokenResult> {
  const endpoint = `${params.supabaseUrl.replace(/\/+$/, '')}/auth/v1/token?grant_type=refresh_token`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        apikey: params.supabaseAnonKey,
        'x-client-info': 'owbd-admin-web/2.0',
      },
      body: JSON.stringify({
        refresh_token: params.refreshToken.trim(),
      }),
      redirect: 'error',
      signal: params.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new OwbdApiError({
        operationId: 'A78',
        code: 'ABORTED',
        message: 'Session refresh request was cancelled.',
      });
    }
    throw new OwbdApiError({
      operationId: 'A78',
      code: 'NETWORK_UNAVAILABLE',
      message: 'Unable to reach the authentication service.',
    });
  }

  assertAuthResponseOrigin(response, params.supabaseUrl, 'A78');

  let rawJson: unknown = null;
  try {
    rawJson = await response.json();
  } catch {
    rawJson = null;
  }

  if (!response.ok) {
    throw mapProviderAuthError(response.status, rawJson, 'A78');
  }

  return parseManagedProviderTokenPayload(rawJson, 'A78');
}

/** Fetch the verified managed subject on reload, never trust a browser-stored profile. */
export async function readManagedProviderIdentity(params: ManagedProviderLogoutParams): Promise<Pick<ManagedProviderTokenResult, 'providerUserId' | 'providerEmail'>> {
  const endpoint = `${params.supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'GET', redirect: 'error', signal: params.signal,
      headers: { Accept: 'application/json', apikey: params.supabaseAnonKey, Authorization: `Bearer ${params.accessToken.trim()}`, 'x-client-info': 'owbd-admin-web/2.0' },
    });
  } catch (err) {
    throw new OwbdApiError({ operationId: 'A78', code: err instanceof Error && err.name === 'AbortError' ? 'ABORTED' : 'NETWORK_UNAVAILABLE', message: 'Unable to verify managed staff identity.' });
  }
  assertAuthResponseOrigin(response, params.supabaseUrl, 'A78');
  const raw: unknown = await response.json().catch(() => null);
  if (!response.ok) throw mapProviderAuthError(response.status, raw, 'A78');
  if (!isPlainRecord(raw) || raw.is_anonymous === true || !isNonEmptyString(raw.id) || !isNonEmptyString(raw.email)) {
    throw new OwbdApiError({ operationId: 'A78', status: 401, code: 'INVALID_TOKEN_RESPONSE', message: 'Managed provider identity is missing.' });
  }
  return { providerUserId: raw.id.trim(), providerEmail: raw.email.trim().toLowerCase() };
}

/**
 * Revokes the managed provider session (scope=local) on logout.
 * Always attempted during sign-out even if A77 file-grant revocation fails (Task 06).
 */
export async function revokeSupabaseProviderSession(
  params: ManagedProviderLogoutParams,
): Promise<{ revoked: boolean; status?: number }> {
  const endpoint = `${params.supabaseUrl.replace(/\/+$/, '')}/auth/v1/logout?scope=local`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        apikey: params.supabaseAnonKey,
        Authorization: `Bearer ${params.accessToken.trim()}`,
        'x-client-info': 'owbd-admin-web/2.0',
      },
      redirect: 'error',
      signal: params.signal,
    });
    assertAuthResponseOrigin(response, params.supabaseUrl, 'A77');
    return {
      revoked: response.ok || response.status === 204,
      status: response.status,
    };
  } catch {
    return { revoked: false };
  }
}

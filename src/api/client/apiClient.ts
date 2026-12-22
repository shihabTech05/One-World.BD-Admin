import { APPROVED_SUPABASE_HOST, APPROVED_SUPABASE_FUNCTION_PATH, getAppEnvironment, isApprovedEndpointOrigin } from '../../app/configuration/env';
import type { ApiEnvelope, ApiErrorDetail } from '../contracts/types';
import {
  extractStructuredApiError,
  normalizeHttpErrorCode,
  sanitizeUserFacingErrorMessage,
  validateApiEnvelope,
  validateOperationContract,
  validateRequestContext,
  type PayloadValidationResult,
} from './runtimeValidation';

export class OwbdApiError extends Error {
  readonly code: string;
  readonly operationId: string;
  readonly status?: number;
  readonly details?: ApiErrorDetail[];

  constructor(params: {
    message: string;
    code: string;
    operationId: string;
    status?: number;
    details?: ApiErrorDetail[];
  }) {
    super(params.message);
    this.name = 'OwbdApiError';
    this.code = params.code;
    this.operationId = params.operationId;
    this.status = params.status;
    this.details = params.details;
  }
}

export interface ActiveWorkspaceContext {
  workspace?: string | null;
  role?: string | null;
  office?: string | null;
  sessionId?: string | null;
}

export interface ApiRequestOptions<T = unknown> {
  operationId: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  expectedRevision?: number;
  idempotencyKey?: string;
  signal?: AbortSignal;
  accessToken?: string | null;
  workspaceContext?: ActiveWorkspaceContext | null;
  requiresAuth?: boolean;
  skipAuthFailureHandler?: boolean;
  allowNoContent?: boolean;
  responseValidator?: (data: unknown) => PayloadValidationResult<T>;
}

type TokenProvider = () => string | null;
type WorkspaceContextProvider = () => ActiveWorkspaceContext | null;
type AuthFailureHandler = (reason: 'EXPIRED' | 'REVOKED') => void;

let registeredTokenProvider: TokenProvider = () => null;
let registeredWorkspaceContextProvider: WorkspaceContextProvider = () => null;
let registeredAuthFailureHandler: AuthFailureHandler | null = null;
const inFlightMutations = new Map<string, Promise<ApiEnvelope<unknown>>>();
let nextActorSeq = 0;
let actorTokenSlots: Record<string, string> = Object.create(null);
let actorSlotCount = 0;
let nextSessionSeq = 0;
let sessionIdSlots: Record<string, string> = Object.create(null);
let sessionSlotCount = 0;
let nextValidatorSeq = 0;
const validatorSlots = new WeakMap<Function, string>();

function isDevEnvironment(): boolean {
  try {
    return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  } catch {
    return false;
  }
}

export function redactDiagnosticText(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(apikey|refresh_token|access_token)["':=\s]+[A-Za-z0-9._-]+/gi, '$1=[REDACTED]');
}

function logDevDiagnostic(context: string, detail: unknown): void {
  if (!isDevEnvironment()) return;
  const safeDetail =
    typeof detail === 'string'
      ? redactDiagnosticText(detail)
      : detail instanceof Error
        ? redactDiagnosticText(`${detail.name}: ${detail.message}`)
        : detail;
  console.warn(`[OWBD API Diagnostic] ${redactDiagnosticText(context)}`, safeDetail);
}

/**
 * Registers the active managed-auth bearer token getter so every protected request
 * automatically binds the current authorized session token (ADM-02).
 */
export function setAuthTokenProvider(provider: TokenProvider): void {
  registeredTokenProvider = provider;
}

/** Read the current managed session only when an authorized request is made. */
export function getManagedAccessToken(): string | null {
  const token = registeredTokenProvider();
  return typeof token === 'string' && token.trim() ? token.trim() : null;
}

/**
 * Registers the active workspace/role/session context provider so protected requests
 * carry backend-defined X-OWBD-Context metadata and isolate cross-workspace/session mutations.
 */
export function setWorkspaceContextProvider(provider: WorkspaceContextProvider): void {
  registeredWorkspaceContextProvider = provider;
}

/**
 * Resets module-level providers and in-flight dedupe state between unit tests.
 */
export function resetApiClientRuntimeStateForTests(): void {
  registeredTokenProvider = () => null;
  registeredWorkspaceContextProvider = () => null;
  registeredAuthFailureHandler = null;
  inFlightMutations.clear();
}

/**
 * Registers the session-revocation / expiry callback invoked whenever a protected
 * backend endpoint returns 401 UNAUTHENTICATED or SESSION_REVOKED (ADM-04).
 */
export function setAuthFailureHandler(handler: AuthFailureHandler | null): void {
  registeredAuthFailureHandler = handler;
}

export function generateRequestKey(prefix = 'req'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function resolveEffectiveBearerToken(options: ApiRequestOptions<unknown>): string {
  const requiresAuth = options.requiresAuth !== false;
  const rawToken =
    !requiresAuth && options.accessToken === undefined
      ? null
      : options.accessToken !== undefined
        ? options.accessToken
        : registeredTokenProvider();
  return typeof rawToken === 'string' ? rawToken.trim() : '';
}

function resolveEffectiveWorkspaceContext(
  options: ApiRequestOptions<unknown>,
): ActiveWorkspaceContext | null {
  const requiresAuth = options.requiresAuth !== false;
  if (!requiresAuth && options.workspaceContext === undefined) {
    return null;
  }
  return options.workspaceContext !== undefined
    ? options.workspaceContext
    : registeredWorkspaceContextProvider();
}

function formatWorkspaceContextHeader(ctx: ActiveWorkspaceContext | null): string | null {
  if (!ctx?.workspace) return null;
  const workspace = ctx.workspace.trim();
  if (!workspace) return null;
  const office = ctx.office?.trim();
  const role = ctx.role?.trim();
  if (office && role) {
    return `admin:${workspace}:${office}:${role}`;
  }
  return `admin:${workspace}`;
}

function getOpaqueActorScope(token: string): string {
  if (!token) return 'anon';
  const existing = actorTokenSlots[token];
  if (existing) return existing;
  if (actorSlotCount >= 512) {
    actorTokenSlots = Object.create(null);
    actorSlotCount = 0;
  }
  nextActorSeq += 1;
  const opaqueId = `actor-${nextActorSeq}`;
  actorTokenSlots[token] = opaqueId;
  actorSlotCount += 1;
  return opaqueId;
}

function getOpaqueSessionScope(sessionId: string | null | undefined): string {
  const trimmed = typeof sessionId === 'string' ? sessionId.trim() : '';
  if (!trimmed) return 'sess:none';
  const existing = sessionIdSlots[trimmed];
  if (existing) return existing;
  if (sessionSlotCount >= 512) {
    sessionIdSlots = Object.create(null);
    sessionSlotCount = 0;
  }
  nextSessionSeq += 1;
  const opaqueId = `sess-${nextSessionSeq}`;
  sessionIdSlots[trimmed] = opaqueId;
  sessionSlotCount += 1;
  return opaqueId;
}

function getOpaqueValidatorScope(validator: Function | undefined): string {
  if (!validator) return 'val:none';
  const existing = validatorSlots.get(validator);
  if (existing) return existing;
  nextValidatorSeq += 1;
  const opaqueId = `val-${nextValidatorSeq}`;
  validatorSlots.set(validator, opaqueId);
  return opaqueId;
}

function canonicalizeForSerialization(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (seen.has(value)) {
    throw new TypeError('Circular payload reference');
  }
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForSerialization(item, seen));
  }
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    const prop = (value as Record<string, unknown>)[key];
    if (prop !== undefined) {
      sorted[key] = canonicalizeForSerialization(prop, seen);
    }
  }
  return sorted;
}

function buildMutationDedupeKey(options: ApiRequestOptions<unknown>): string | null {
  if (options.method === 'GET' || options.signal) {
    return null;
  }
  const authContext = options.requiresAuth === false ? 'public' : 'auth';
  const actorScope = getOpaqueActorScope(resolveEffectiveBearerToken(options));
  const wsCtx = resolveEffectiveWorkspaceContext(options);
  const sessionScope = getOpaqueSessionScope(wsCtx?.sessionId);
  const workspaceScope = formatWorkspaceContextHeader(wsCtx) ?? 'ws:none';
  const validationScope = `${getOpaqueValidatorScope(options.responseValidator)}:${options.allowNoContent ? '204' : 'body'}`;
  let serializedBody = 'body:undefined';
  if (options.body !== undefined) {
    try {
      const normalized = canonicalizeForSerialization(options.body, new WeakSet<object>());
      serializedBody = `body:${JSON.stringify(normalized)}`;
    } catch {
      return null;
    }
  }
  const revision =
    options.expectedRevision !== undefined ? `rev:${String(options.expectedRevision)}` : 'rev:none';
  const idem = options.idempotencyKey ? `idem:${options.idempotencyKey.trim()}` : 'idem:none';
  return `${authContext}:${actorScope}:${sessionScope}:${workspaceScope}:${validationScope}:${options.operationId}:${options.method}:${options.path}:${revision}:${idem}:${serializedBody}`;
}

async function performConnectedRequest<T>(options: ApiRequestOptions<T>): Promise<ApiEnvelope<T>> {
  const env = getAppEnvironment();
  if (env.configurationError) {
    throw new OwbdApiError({
      operationId: options.operationId,
      code: env.configurationErrorCode ?? 'CONFIGURATION_ERROR',
      message: env.configurationError,
    });
  }

  const contractCheck = validateOperationContract(
    options.operationId,
    options.method,
    options.path,
  );
  if (!contractCheck.valid) {
    logDevDiagnostic('Operation contract mismatch', contractCheck.reason);
    throw new OwbdApiError({
      operationId: options.operationId,
      code: 'INVALID_OPERATION_CONTRACT',
      message: `Requested operation ${options.operationId} does not match the authorized API contract.`,
    });
  }

  const contextCheck = validateRequestContext({
    expectedRevision: options.expectedRevision,
    idempotencyKey: options.idempotencyKey,
  });
  if (!contextCheck.valid) {
    logDevDiagnostic('Invalid request context', contextCheck.reason);
    throw new OwbdApiError({
      operationId: options.operationId,
      code: 'INVALID_REQUEST_CONTEXT',
      message: `Request metadata for operation ${options.operationId} is invalid.`,
    });
  }

  const requiresAuth = options.requiresAuth !== false;
  const baseUrl = env.apiBaseUrl.replace(/\/$/, '');
  const expectedOrigin = new URL(baseUrl).origin;
  const token = resolveEffectiveBearerToken(options);
  const wsHeader = formatWorkspaceContextHeader(resolveEffectiveWorkspaceContext(options));

  if (requiresAuth && !token) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: 401,
      code: 'UNAUTHENTICATED',
      message: `Active managed bearer token is required for operation ${options.operationId}.`,
    });
  }

  let url = `${baseUrl}${options.path}`;
  let requestBodyPayload: unknown = options.body;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'x-client-info': 'owbd-admin-web/2.0',
  };

  if (env.supabaseAnonKey) {
    headers.apikey = env.supabaseAnonKey;
  }
  // Canonical managed-session routes accept neither admin:<workspace> context nor
  // legacy operation metadata. Keep local deduplication scope, but never send it
  // as an authority claim to the R3 Edge handler.
  const base = new URL(baseUrl);
  const canonicalSessionWire = base.protocol === 'https:' && base.hostname === APPROVED_SUPABASE_HOST &&
    (base.pathname === APPROVED_SUPABASE_FUNCTION_PATH || (!env.isProductionBuild && base.pathname === `${APPROVED_SUPABASE_FUNCTION_PATH}-candidate`)) &&
    ((['A76', 'A78'].includes(options.operationId) && options.method === 'GET' && options.path === '/session/access') ||
     (options.operationId === 'A77' && options.method === 'POST' && options.path === '/session/revoke-file-grants'));
  const canonicalDeliveryWire = base.protocol === 'https:' && base.hostname === APPROVED_SUPABASE_HOST &&
    (base.pathname === APPROVED_SUPABASE_FUNCTION_PATH || (!env.isProductionBuild && base.pathname === `${APPROVED_SUPABASE_FUNCTION_PATH}-candidate`)) &&
    ((options.operationId === 'A51' && options.method === 'GET') || (options.operationId === 'A52' && options.method === 'POST'));
  if (wsHeader && !canonicalSessionWire && !canonicalDeliveryWire) {
    headers['X-OWBD-Context'] = wsHeader;
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (canonicalSessionWire || canonicalDeliveryWire) {
    // A78 is bearer-only; A77 accepts an exact empty object.
    requestBodyPayload = canonicalDeliveryWire ? options.body : options.operationId === 'A77' ? {} : undefined;
  } else if (env.corsSafeHeaders) {
    // D04: Strict CORS-allowlisted header mode (authorization, apikey, content-type, x-client-info, x-owbd-context)
    if (
      requestBodyPayload !== undefined &&
      typeof requestBodyPayload === 'object' &&
      requestBodyPayload !== null &&
      !Array.isArray(requestBodyPayload)
    ) {
      requestBodyPayload = {
        ...(requestBodyPayload as Record<string, unknown>),
        _meta: {
          operationId: options.operationId,
          ...(typeof options.expectedRevision === 'number'
            ? { expectedRevision: options.expectedRevision }
            : {}),
          ...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey.trim() } : {}),
        },
      };
    } else if (options.method === 'GET' || options.body === undefined) {
      const sep = url.includes('?') ? '&' : '?';
      const metaParams = new URLSearchParams({ _op: options.operationId });
      if (typeof options.expectedRevision === 'number') {
        metaParams.set('_rev', String(options.expectedRevision));
      }
      if (options.idempotencyKey) {
        metaParams.set('_idem', options.idempotencyKey.trim());
      }
      url = `${url}${sep}${metaParams.toString()}`;
    }
  } else {
    headers['X-OWBD-Operation-Id'] = options.operationId;
    if (typeof options.expectedRevision === 'number') {
      headers['X-OWBD-Expected-Revision'] = String(options.expectedRevision);
    }
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey.trim();
    }
  }

  if (requestBodyPayload !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method,
      headers,
      body: requestBodyPayload !== undefined ? JSON.stringify(requestBodyPayload) : undefined,
      redirect: 'error',
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new OwbdApiError({
        operationId: options.operationId,
        code: 'ABORTED',
        message: `Request ${options.operationId} was cancelled.`,
      });
    }
    logDevDiagnostic(`Network failure on ${options.operationId}`, err);
    throw new OwbdApiError({
      operationId: options.operationId,
      code: 'NETWORK_UNAVAILABLE',
      message: 'Unable to reach the One World.BD service. Check your connection and try again.',
    });
  }

  // D05: Reject unexpected cross-origin responses or redirects on credentialed calls
  if (response.redirected) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: 403,
      code: 'UNAPPROVED_REDIRECT_ORIGIN',
      message: 'Unexpected redirect rejected on authorized One World.BD request.',
    });
  }
  if (response.url) {
    try {
      const actualOrigin = new URL(response.url).origin;
      if (actualOrigin !== expectedOrigin) {
        throw new OwbdApiError({
          operationId: options.operationId,
          status: 403,
          code: 'UNAPPROVED_REDIRECT_ORIGIN',
          message: 'Response origin did not match the authorized One World.BD endpoint.',
        });
      }
    } catch (err) {
      if (err instanceof OwbdApiError) throw err;
    }
  }

  if (response.status === 204) {
    const permitsNoContent =
      options.allowNoContent === true ||
      (options.method === 'DELETE' && !options.responseValidator);
    if (!permitsNoContent) {
      logDevDiagnostic(`Unexpected HTTP 204 on ${options.operationId}`, 'Payload required');
      throw new OwbdApiError({
        operationId: options.operationId,
        status: 204,
        code: 'INVALID_ENVELOPE',
        message: 'The service returned an empty response where data was required.',
      });
    }
    return {
      ok: true,
      operationId: options.operationId,
      requestId: response.headers.get('x-request-id') ?? generateRequestKey('http'),
      timestamp: new Date().toISOString(),
      data: undefined as T,
    };
  }

  let rawJson: unknown = null;
  try {
    rawJson = await response.json();
  } catch (parseErr) {
    logDevDiagnostic(`Non-JSON response on ${options.operationId} (HTTP ${response.status})`, parseErr);
    rawJson = null;
  }

  const validatedEnvelope = validateApiEnvelope<T>(rawJson, options.operationId, {
    allowUndefinedData: options.allowNoContent === true && !options.responseValidator,
  });
  const parsed = validatedEnvelope.valid ? validatedEnvelope.envelope ?? null : null;
  const structuredError = parsed?.error ?? extractStructuredApiError(rawJson);

  if (
    !options.skipAuthFailureHandler &&
    (response.status === 401 ||
      structuredError?.code === 'UNAUTHENTICATED' ||
      structuredError?.code === 'SESSION_EXPIRED' ||
      structuredError?.code === 'SESSION_REVOKED')
  ) {
    registeredAuthFailureHandler?.(
      structuredError?.code === 'SESSION_REVOKED' ? 'REVOKED' : 'EXPIRED',
    );
  }

  if (response.ok && !validatedEnvelope.valid) {
    logDevDiagnostic(
      `Malformed success envelope on ${options.operationId}`,
      validatedEnvelope.reason,
    );
    throw new OwbdApiError({
      operationId: options.operationId,
      status: response.status,
      code: 'INVALID_ENVELOPE',
      message: 'The service returned an unexpected response format. Please retry or contact support.',
    });
  }

  if (!response.ok || !parsed || !parsed.ok) {
    const fallbackMessage = `The requested operation (${options.operationId}) could not be completed.`;
    const normalizedCode = normalizeHttpErrorCode(response.status, structuredError?.code);
    throw new OwbdApiError({
      operationId: options.operationId,
      status: response.status,
      code: normalizedCode,
      message: sanitizeUserFacingErrorMessage(structuredError?.message, fallbackMessage),
      details: structuredError?.details,
    });
  }

  if (options.responseValidator) {
    const payloadResult = options.responseValidator(parsed.data);
    if (!payloadResult.valid) {
      logDevDiagnostic(
        `Invalid response payload schema on ${options.operationId}`,
        payloadResult.reason,
      );
      throw new OwbdApiError({
        operationId: options.operationId,
        status: response.status,
        code: 'INVALID_RESPONSE_SCHEMA',
        message: 'The service returned an unexpected response payload. Please retry or contact support.',
      });
    }
    return {
      ...parsed,
      data: payloadResult.data,
    };
  }

  return parsed;
}

/**
 * Shared Typed HTTP Client for One World.BD Admin & Citizen (FINAL R3 Section 8).
 * Enforces stable Operation IDs, runtime request/response validation, managed Bearer
 * authorization, record revision checks, idempotency headers, duplicate in-flight
 * mutation prevention, request cancellation, and strict production configuration safety.
 */
export async function executeConnectedRequest<T>(options: ApiRequestOptions<T>): Promise<ApiEnvelope<T>> {
  const dedupeKey = buildMutationDedupeKey(options);
  if (dedupeKey) {
    const existing = inFlightMutations.get(dedupeKey);
    if (existing) {
      return existing as Promise<ApiEnvelope<T>>;
    }
    const pending = performConnectedRequest<T>(options).finally(() => {
      inFlightMutations.delete(dedupeKey);
    });
    inFlightMutations.set(dedupeKey, pending as Promise<ApiEnvelope<unknown>>);
    return pending;
  }

  return performConnectedRequest<T>(options);
}

export interface BinaryFetchOptions {
  operationId: string;
  pathOrUrl: string;
  accept?: string;
  signal?: AbortSignal;
  accessToken?: string | null;
}

export interface BinaryFetchResult {
  bytes: Uint8Array;
  mimeType: string;
  contentLength: number | null;
}

/**
 * Centralized credentialed binary fetcher for A71 authorized private document streams (D05, D08).
 * Enforces registered Bearer token, apikey, x-client-info, redirect: 'error', approved origin check,
 * and 401 session-failure signaling.
 */
export async function executeConnectedBinaryFetch(
  options: BinaryFetchOptions,
): Promise<BinaryFetchResult> {
  const env = getAppEnvironment();
  if (env.configurationError) {
    throw new OwbdApiError({
      operationId: options.operationId,
      code: env.configurationErrorCode ?? 'CONFIGURATION_ERROR',
      message: env.configurationError,
    });
  }

  const token =
    options.accessToken !== undefined
      ? (options.accessToken ?? '').trim()
      : (registeredTokenProvider() ?? '').trim();

  if (!token) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Active managed bearer token is required to stream private documents.',
    });
  }

  const baseUrl = env.apiBaseUrl.replace(/\/$/, '');
  const isAbsolute = /^https?:\/\//i.test(options.pathOrUrl);
  const targetUrl = isAbsolute
    ? options.pathOrUrl
    : `${baseUrl}${options.pathOrUrl.startsWith('/') ? options.pathOrUrl : `/${options.pathOrUrl}`}`;

  let expectedOrigin: string;
  try {
    const parsedTarget = new URL(targetUrl);
    const apiOrigin = new URL(baseUrl).origin;
    if (parsedTarget.username || parsedTarget.password) {
      throw new OwbdApiError({
        operationId: options.operationId,
        status: 403,
        code: 'UNAPPROVED_API_ORIGIN',
        message: 'Document grant URL must not contain embedded credentials.',
      });
    }
    if (
      parsedTarget.origin !== apiOrigin &&
      !isApprovedEndpointOrigin(parsedTarget.toString(), env.isProductionBuild)
    ) {
      throw new OwbdApiError({
        operationId: options.operationId,
        status: 403,
        code: 'UNAPPROVED_API_ORIGIN',
        message: 'Document grant URL does not belong to an approved One World.BD origin.',
      });
    }
    expectedOrigin = parsedTarget.origin;
  } catch (err) {
    if (err instanceof OwbdApiError) throw err;
    throw new OwbdApiError({
      operationId: options.operationId,
      code: 'INVALID_API_URL',
      message: 'Document grant URL is malformed.',
    });
  }

  const headers: Record<string, string> = {
    Accept: options.accept ?? 'application/pdf,image/png,image/jpeg,application/octet-stream',
    Authorization: `Bearer ${token}`,
    'x-client-info': 'owbd-admin-web/2.0',
  };
  if (env.supabaseAnonKey) {
    headers.apikey = env.supabaseAnonKey;
  }

  let response: Response;
  try {
    response = await fetch(targetUrl, {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new OwbdApiError({
        operationId: options.operationId,
        code: 'ABORTED',
        message: 'Document download was cancelled.',
      });
    }
    throw new OwbdApiError({
      operationId: options.operationId,
      code: 'NETWORK_UNAVAILABLE',
      message: 'Unable to retrieve the authorized document stream.',
    });
  }

  if (response.redirected) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: 403,
      code: 'UNAPPROVED_REDIRECT_ORIGIN',
      message: 'Document download redirect was rejected.',
    });
  }
  if (response.url) {
    try {
      if (new URL(response.url).origin !== expectedOrigin) {
        throw new OwbdApiError({
          operationId: options.operationId,
          status: 403,
          code: 'UNAPPROVED_REDIRECT_ORIGIN',
          message: 'Document download redirected to an unapproved origin.',
        });
      }
    } catch (err) {
      if (err instanceof OwbdApiError) throw err;
    }
  }

  if (response.status === 401) {
    registeredAuthFailureHandler?.('EXPIRED');
    throw new OwbdApiError({
      operationId: options.operationId,
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Session expired while downloading document.',
    });
  }

  if (response.status === 403) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: 403,
      code: 'GRANT_REVOKED',
      message: 'Document access grant is revoked or unauthorized.',
    });
  }

  if (!response.ok) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: response.status,
      code: normalizeHttpErrorCode(response.status),
      message: 'Unable to redeem authorized document grant.',
    });
  }

  const rawContentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (rawContentType === 'text/html' || rawContentType === 'application/json') {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: response.status,
      code: 'DOCUMENT_INTEGRITY_FAILED',
      message: 'Unexpected non-binary content type returned for private document stream.',
    });
  }

  const rawLength = response.headers.get('content-length');
  const contentLength =
    rawLength !== null && /^\d+$/.test(rawLength.trim()) ? Number.parseInt(rawLength.trim(), 10) : null;

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: response.status,
      code: 'DOCUMENT_INTEGRITY_FAILED',
      message: 'Document stream returned zero bytes.',
    });
  }
  if (contentLength !== null && bytes.byteLength !== contentLength) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: response.status,
      code: 'DOCUMENT_INTEGRITY_FAILED',
      message: 'Document stream length did not match Content-Length header.',
    });
  }

  return {
    bytes,
    mimeType: rawContentType || 'application/octet-stream',
    contentLength,
  };
}

export function createFixtureEnvelope<T>(operationId: string, data: T): ApiEnvelope<T> {
  return {
    ok: true,
    operationId,
    requestId: `dev-${operationId.toLowerCase()}-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    data,
  };
}

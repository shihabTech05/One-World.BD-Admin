import { getAppEnvironment } from '../../app/configuration/env';
import type { ApiEnvelope, ApiErrorDetail } from '../contracts/types';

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

export interface ApiRequestOptions {
  operationId: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  expectedRevision?: number;
  idempotencyKey?: string;
  signal?: AbortSignal;
  accessToken?: string | null;
  requiresAuth?: boolean;
  skipAuthFailureHandler?: boolean;
}

type TokenProvider = () => string | null;
type AuthFailureHandler = (reason: 'EXPIRED' | 'REVOKED') => void;

let registeredTokenProvider: TokenProvider = () => null;
let registeredAuthFailureHandler: AuthFailureHandler | null = null;

/**
 * Registers the active managed-auth bearer token getter so every protected request
 * automatically binds the current authorized session token (ADM-02).
 */
export function setAuthTokenProvider(provider: TokenProvider): void {
  registeredTokenProvider = provider;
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

/**
 * Shared Typed HTTP Client for One World.BD Admin & Citizen (FINAL R3 Section 8).
 * Enforces stable Operation IDs, managed Bearer authorization, record revision checks,
 * idempotency headers, request cancellation, and strict production configuration safety.
 */
export async function executeConnectedRequest<T>(options: ApiRequestOptions): Promise<ApiEnvelope<T>> {
  const env = getAppEnvironment();
  if (env.configurationError) {
    throw new OwbdApiError({
      operationId: options.operationId,
      code: 'CONFIGURATION_ERROR',
      message: env.configurationError,
    });
  }

  const requiresAuth = options.requiresAuth !== false;
  const url = `${env.apiBaseUrl.replace(/\/$/, '')}${options.path}`;
  const rawToken = options.accessToken !== undefined ? options.accessToken : registeredTokenProvider();
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';

  if (requiresAuth && !token) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: 401,
      code: 'UNAUTHENTICATED',
      message: `Active managed bearer token is required for operation ${options.operationId}.`,
    });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-OWBD-Operation-Id': options.operationId,
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (typeof options.expectedRevision === 'number') {
    headers['X-OWBD-Expected-Revision'] = String(options.expectedRevision);
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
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
    throw new OwbdApiError({
      operationId: options.operationId,
      code: 'NETWORK_UNAVAILABLE',
      message:
        err instanceof Error
          ? `Authoritative API unavailable (${options.operationId}): ${err.message}`
          : `Authoritative API unavailable (${options.operationId}).`,
    });
  }

  if (response.status === 204) {
    return {
      ok: true,
      operationId: options.operationId,
      requestId: response.headers.get('x-request-id') ?? generateRequestKey('http'),
      timestamp: new Date().toISOString(),
      data: undefined as T,
    };
  }

  let parsed: ApiEnvelope<T> | null = null;
  try {
    parsed = (await response.json()) as ApiEnvelope<T>;
  } catch {
    parsed = null;
  }

  if (
    !options.skipAuthFailureHandler &&
    (response.status === 401 ||
      parsed?.error?.code === 'UNAUTHENTICATED' ||
      parsed?.error?.code === 'SESSION_EXPIRED' ||
      parsed?.error?.code === 'SESSION_REVOKED')
  ) {
    registeredAuthFailureHandler?.(
      parsed?.error?.code === 'SESSION_REVOKED' ? 'REVOKED' : 'EXPIRED',
    );
  }

  if (!response.ok || !parsed || !parsed.ok) {
    throw new OwbdApiError({
      operationId: options.operationId,
      status: response.status,
      code: parsed?.error?.code ?? `HTTP_${response.status}`,
      message:
        parsed?.error?.message ??
        `Operation ${options.operationId} returned status ${response.status}.`,
      details: parsed?.error?.details,
    });
  }

  return parsed;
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

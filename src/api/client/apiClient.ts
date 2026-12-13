import { getAppEnvironment } from '../../app/configuration/env';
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

export interface ApiRequestOptions<T = unknown> {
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
  allowNoContent?: boolean;
  responseValidator?: (data: unknown) => PayloadValidationResult<T>;
}

type TokenProvider = () => string | null;
type AuthFailureHandler = (reason: 'EXPIRED' | 'REVOKED') => void;

let registeredTokenProvider: TokenProvider = () => null;
let registeredAuthFailureHandler: AuthFailureHandler | null = null;
const inFlightMutations = new Map<string, Promise<ApiEnvelope<unknown>>>();

function isDevEnvironment(): boolean {
  try {
    return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  } catch {
    return false;
  }
}

function logDevDiagnostic(context: string, detail: unknown): void {
  if (isDevEnvironment()) {
    console.warn(`[OWBD API Diagnostic] ${context}`, detail);
  }
}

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

function buildMutationDedupeKey(options: ApiRequestOptions<unknown>): string | null {
  if (options.method === 'GET' || options.signal) {
    return null;
  }
  if (options.idempotencyKey) {
    return `${options.operationId}:${options.method}:${options.path}:${options.idempotencyKey}`;
  }
  let serializedBody = '';
  try {
    serializedBody = options.body !== undefined ? JSON.stringify(options.body) : '';
  } catch {
    serializedBody = '';
  }
  return `${options.operationId}:${options.method}:${options.path}:${serializedBody}`;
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
    headers['Idempotency-Key'] = options.idempotencyKey.trim();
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
    logDevDiagnostic(`Network failure on ${options.operationId}`, err);
    throw new OwbdApiError({
      operationId: options.operationId,
      code: 'NETWORK_UNAVAILABLE',
      message: 'Unable to reach the One World.BD service. Check your connection and try again.',
    });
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

export function createFixtureEnvelope<T>(operationId: string, data: T): ApiEnvelope<T> {
  return {
    ok: true,
    operationId,
    requestId: `dev-${operationId.toLowerCase()}-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    data,
  };
}

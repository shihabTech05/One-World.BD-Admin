import { ADMIN_OPERATIONS_REGISTRY } from '../contracts/operationsRegistry';
import type { ApiEnvelope, ApiErrorDetail } from '../contracts/types';

export interface EnvelopeValidationResult<T> {
  valid: boolean;
  envelope?: ApiEnvelope<T>;
  reason?: string;
}

export interface ContractAlignmentResult {
  valid: boolean;
  reason?: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseErrorDetails(raw: unknown): ApiErrorDetail[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const parsed: ApiErrorDetail[] = [];
  for (const item of raw) {
    if (isPlainRecord(item) && typeof item.message === 'string' && item.message.trim()) {
      parsed.push({
        field: typeof item.field === 'string' ? item.field : undefined,
        code: typeof item.code === 'string' && item.code.trim() ? item.code.trim() : 'VALIDATION_ERROR',
        message: item.message,
      });
    }
  }
  return parsed.length > 0 ? parsed : undefined;
}

/**
 * Runtime contract validator for all authoritative API envelopes (Task 05 / ADM-100).
 * Rejects malformed, non-object, or schema-breaking payloads instead of blindly casting.
 */
export function validateApiEnvelope<T>(
  raw: unknown,
  expectedOperationId: string,
): EnvelopeValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return {
      valid: false,
      reason: 'Response payload is not a JSON object.',
    };
  }

  // FINAL R3 HTTP envelope returned by the Supabase backend:
  // { data, meta: { contractVersion, requestId, serverTime } }
  // or { error, meta }. Adapt to the existing UI-facing envelope without
  // manufacturing server metadata or accepting an ambiguous success/error.
  if ('meta' in raw) {
    const meta = raw.meta;
    const hasData = Object.hasOwn(raw, 'data');
    const hasError = Object.hasOwn(raw, 'error');
    if (
      !isPlainRecord(meta) || meta.contractVersion !== '1.1' ||
      typeof meta.requestId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(meta.requestId) ||
      typeof meta.serverTime !== 'string' || !Number.isFinite(Date.parse(meta.serverTime)) ||
      hasData === hasError || Object.keys(raw).length !== 2
    ) {
      return { valid: false, reason: 'Invalid FINAL R3 response envelope.' };
    }
    const common = { operationId: expectedOperationId, requestId: meta.requestId, timestamp: meta.serverTime };
    if (hasData) {
      if (raw.data === undefined) return { valid: false, reason: 'Missing response data.' };
      return { valid: true, envelope: { ...common, ok: true, data: raw.data as T } };
    }
    const err = raw.error;
    if (
      !isPlainRecord(err) || typeof err.code !== 'string' || !err.code.trim() ||
      typeof err.messageKey !== 'string' || !err.messageKey.trim() ||
      typeof err.retryable !== 'boolean' || !Array.isArray(err.fieldErrors) ||
      !err.fieldErrors.every(item => isPlainRecord(item) && typeof item.key === 'string' && item.key.trim() &&
        (item.fieldId === undefined || typeof item.fieldId === 'string'))
    ) {
      return { valid: false, reason: 'Invalid FINAL R3 error envelope.' };
    }
    const details: ApiErrorDetail[] = err.fieldErrors.map(item => ({
      field: typeof item.fieldId === 'string' ? item.fieldId : undefined,
      code: item.key,
      message: item.key,
    }));
    return { valid: true, envelope: { ...common, ok: false, error: { code: err.code, message: err.messageKey, details } } };
  }

  if (typeof raw.ok !== 'boolean') {
    return {
      valid: false,
      reason: 'Response envelope is missing boolean "ok" status.',
    };
  }

  // Retain the existing legacy gateway/fixture shape only when its
  // operation identity and server-provided metadata are present.
  if (
    raw.operationId !== expectedOperationId ||
    typeof raw.requestId !== 'string' || !raw.requestId.trim() ||
    typeof raw.timestamp !== 'string' || !Number.isFinite(Date.parse(raw.timestamp)) ||
    (raw.ok ? (!Object.hasOwn(raw, 'data') || Object.hasOwn(raw, 'error')) : Object.hasOwn(raw, 'data'))
  ) {
    return { valid: false, reason: 'Invalid legacy response identity or metadata.' };
  }
  const operationId = raw.operationId;
  const requestId = raw.requestId;
  const timestamp = raw.timestamp;

  if (raw.ok === false) {
    if (raw.error !== undefined && !isPlainRecord(raw.error)) {
      return {
        valid: false,
        reason: 'Error envelope contains malformed "error" payload.',
      };
    }
    const errObj = isPlainRecord(raw.error) ? raw.error : {};
    const code =
      typeof errObj.code === 'string' && errObj.code.trim()
        ? errObj.code.trim()
        : 'API_ERROR';
    const message =
      typeof errObj.message === 'string' && errObj.message.trim()
        ? errObj.message.trim()
        : `Operation ${operationId} failed.`;

    return {
      valid: true,
      envelope: {
        ok: false,
        operationId,
        requestId,
        timestamp,
        error: {
          code,
          message,
          details: parseErrorDetails(errObj.details),
        },
      },
    };
  }

  return {
    valid: true,
    envelope: {
      ok: true,
      operationId,
      requestId,
      timestamp,
      data: raw.data as T,
    },
  };
}

/**
 * Extracts structured error details from non-2xx responses including observed live
 * Supabase Edge responses such as {"error":{"code":"UNAUTHENTICATED"}} where "ok" is omitted.
 */
export function extractStructuredApiError(
  raw: unknown,
): { code?: string; message?: string; details?: ApiErrorDetail[] } | null {
  if (!isPlainRecord(raw) || !isPlainRecord(raw.error)) return null;
  const err = raw.error;
  return {
    code: typeof err.code === 'string' && err.code.trim() ? err.code.trim() : undefined,
    message: typeof err.message === 'string' && err.message.trim() ? err.message.trim() : undefined,
    details: parseErrorDetails(err.details),
  };
}

/**
 * Converts a route pattern like "/cases/{caseId}/draft" into a path-matching RegExp.
 */
function routeTemplateToRegex(routeTemplate: string): RegExp {
  const escaped = routeTemplate
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\{[^/]+\\\}/g, '[^/?]+');
  return new RegExp(`^${escaped}(\\?.*)?$`);
}

/**
 * Validates that an outgoing request matches the canonical 68-operation FINAL R3 registry.
 */
export function validateOperationContract(
  operationId: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
): ContractAlignmentResult {
  const spec = ADMIN_OPERATIONS_REGISTRY.find((op) => op.operationId === operationId);
  if (!spec) {
    return {
      valid: false,
      reason: `Operation ${operationId} is not registered in ADMIN_OPERATIONS_REGISTRY.`,
    };
  }
  if (spec.method !== method) {
    return {
      valid: false,
      reason: `Operation ${operationId} expects HTTP ${spec.method}, received ${method}.`,
    };
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!routeTemplateToRegex(spec.route).test(normalizedPath)) {
    return {
      valid: false,
      reason: `Path "${normalizedPath}" does not match contract "${spec.route}" for ${operationId}.`,
    };
  }
  return { valid: true };
}

const RAW_TECHNICAL_ERROR_PATTERN =
  /(TypeError|ReferenceError|SyntaxError|RangeError|Failed to fetch|Unexpected token|JSON\.parse|ECONNREFUSED|stack\s*trace|at\s+\w+\s*\()/i;

/**
 * Prevents leaking raw technical exceptions, stack traces, or internal parser messages to end users.
 */
export function sanitizeUserFacingErrorMessage(
  rawMessage: string | undefined | null,
  fallbackMessage: string,
): string {
  if (typeof rawMessage !== 'string') return fallbackMessage;
  const trimmed = rawMessage.trim();
  if (!trimmed) return fallbackMessage;
  if (RAW_TECHNICAL_ERROR_PATTERN.test(trimmed) || trimmed.includes('\n')) {
    return fallbackMessage;
  }
  return trimmed;
}

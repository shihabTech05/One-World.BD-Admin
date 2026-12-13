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

  if (typeof raw.ok !== 'boolean') {
    return {
      valid: false,
      reason: 'Response envelope is missing boolean "ok" status.',
    };
  }

  const operationId =
    typeof raw.operationId === 'string' && raw.operationId.trim()
      ? raw.operationId.trim()
      : expectedOperationId;

  const requestId =
    typeof raw.requestId === 'string' && raw.requestId.trim()
      ? raw.requestId.trim()
      : 'untracked';

  const timestamp =
    typeof raw.timestamp === 'string' && raw.timestamp.trim()
      ? raw.timestamp.trim()
      : new Date().toISOString();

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

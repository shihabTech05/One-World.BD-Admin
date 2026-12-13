import { ADMIN_OPERATIONS_REGISTRY } from '../contracts/operationsRegistry';
import type {
  AdminWorkspaceId,
  ApiEnvelope,
  ApiErrorDetail,
  OfficeCode,
  PaginatedResult,
  StaffRole,
  StaffSession,
} from '../contracts/types';

export interface EnvelopeValidationResult<T> {
  valid: boolean;
  envelope?: ApiEnvelope<T>;
  reason?: string;
}

export interface PayloadValidationResult<T> {
  valid: boolean;
  data?: T;
  reason?: string;
}

export interface ContractAlignmentResult {
  valid: boolean;
  reason?: string;
}

export interface EnvelopeValidationOptions {
  allowUndefinedData?: boolean;
}

const VALID_OFFICES: readonly OfficeCode[] = ['BD', 'RS', 'GLOBAL'];
const VALID_WORKSPACES: readonly AdminWorkspaceId[] = ['bangladesh', 'serbia', 'administration'];
const VALID_ACCOUNT_STATUSES: readonly StaffSession['status'][] = [
  'PENDING',
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED',
  'REVOKED',
];
const VALID_STAFF_ROLES: readonly StaffRole[] = [
  'BD_INTAKE',
  'BD_REVIEWER',
  'BD_LEAD',
  'RS_INTAKE',
  'RS_INSPECTOR',
  'RS_DECIDER',
  'RS_RELEASER',
  'RS_LEAD',
  'SUPER_ADMIN',
];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidIsoTimestamp(value: unknown): boolean {
  if (!isNonEmptyString(value)) return false;
  return Number.isFinite(Date.parse(value));
}

function parseErrorDetails(
  raw: unknown,
): { valid: boolean; details?: ApiErrorDetail[] } {
  if (raw === undefined) return { valid: true, details: undefined };
  if (!Array.isArray(raw)) return { valid: false };
  const parsed: ApiErrorDetail[] = [];
  for (const item of raw) {
    if (!isPlainRecord(item) || !isNonEmptyString(item.message)) {
      return { valid: false };
    }
    if (item.field !== undefined && typeof item.field !== 'string') {
      return { valid: false };
    }
    if (item.code !== undefined && !isNonEmptyString(item.code)) {
      return { valid: false };
    }
    parsed.push({
      field: typeof item.field === 'string' ? item.field : undefined,
      code: isNonEmptyString(item.code) ? item.code.trim() : 'VALIDATION_ERROR',
      message: item.message.trim(),
    });
  }
  return { valid: true, details: parsed.length > 0 ? parsed : undefined };
}

/**
 * Runtime contract validator for all authoritative API envelopes (ADM-09 / ADM-100).
 * Supports both FINAL R3 canonical { data | error, meta } envelopes and strict legacy
 * { ok, operationId, requestId, timestamp, data | error } envelopes.
 * Rejects malformed, inconsistent, or schema-breaking payloads instead of blindly casting.
 */
export function validateApiEnvelope<T>(
  raw: unknown,
  expectedOperationId: string,
  options: EnvelopeValidationOptions = {},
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
      !isPlainRecord(meta) ||
      meta.contractVersion !== '1.1' ||
      typeof meta.requestId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(meta.requestId) ||
      !isValidIsoTimestamp(meta.serverTime) ||
      hasData === hasError ||
      Object.keys(raw).length !== 2
    ) {
      return { valid: false, reason: 'Invalid FINAL R3 response envelope.' };
    }
    const common = {
      operationId: expectedOperationId,
      requestId: meta.requestId,
      timestamp: meta.serverTime as string,
    };
    if (hasData) {
      if (!options.allowUndefinedData && (raw.data === undefined || raw.data === null)) {
        return { valid: false, reason: 'Missing response data.' };
      }
      return { valid: true, envelope: { ...common, ok: true, data: raw.data as T } };
    }
    const err = raw.error;
    if (
      !isPlainRecord(err) ||
      !isNonEmptyString(err.code) ||
      !isNonEmptyString(err.messageKey) ||
      typeof err.retryable !== 'boolean' ||
      !Array.isArray(err.fieldErrors) ||
      !err.fieldErrors.every(
        (item) =>
          isPlainRecord(item) &&
          isNonEmptyString(item.key) &&
          (item.fieldId === undefined || typeof item.fieldId === 'string'),
      )
    ) {
      return { valid: false, reason: 'Invalid FINAL R3 error envelope.' };
    }
    const details: ApiErrorDetail[] = err.fieldErrors.map((item) => ({
      field: typeof item.fieldId === 'string' ? item.fieldId : undefined,
      code: (item.key as string).trim(),
      message: (item.key as string).trim(),
    }));
    return {
      valid: true,
      envelope: {
        ...common,
        ok: false,
        error: {
          code: err.code.trim(),
          message: err.messageKey.trim(),
          details: details.length > 0 ? details : undefined,
        },
      },
    };
  }

  if (typeof raw.ok !== 'boolean') {
    return {
      valid: false,
      reason: 'Response envelope is missing boolean "ok" status.',
    };
  }

  if (
    !isNonEmptyString(raw.operationId) ||
    raw.operationId.trim() !== expectedOperationId
  ) {
    return {
      valid: false,
      reason: `Envelope operationId mismatch: expected "${expectedOperationId}".`,
    };
  }

  if (raw.requestId !== undefined && !isNonEmptyString(raw.requestId)) {
    return {
      valid: false,
      reason: 'Envelope "requestId" must be a non-empty string when present.',
    };
  }

  if (raw.timestamp !== undefined && !isValidIsoTimestamp(raw.timestamp)) {
    return {
      valid: false,
      reason: 'Envelope "timestamp" must be a valid ISO timestamp when present.',
    };
  }

  const operationId = raw.operationId.trim();
  const requestId = isNonEmptyString(raw.requestId) ? raw.requestId.trim() : '';
  const timestamp = isValidIsoTimestamp(raw.timestamp) ? (raw.timestamp as string).trim() : '';

  if (raw.ok === false) {
    if (Object.hasOwn(raw, 'data') && raw.data !== undefined && raw.data !== null) {
      return {
        valid: false,
        reason: 'Error envelope (ok: false) must not carry success "data".',
      };
    }
    if (!isPlainRecord(raw.error)) {
      return {
        valid: false,
        reason: 'Error envelope (ok: false) must include a structured "error" object.',
      };
    }
    if (!isNonEmptyString(raw.error.code)) {
      return {
        valid: false,
        reason: 'Error envelope "error.code" must be a non-empty string.',
      };
    }
    if (raw.error.message !== undefined && typeof raw.error.message !== 'string') {
      return {
        valid: false,
        reason: 'Error envelope "error.message" must be a string when present.',
      };
    }
    const parsedDetails = parseErrorDetails(raw.error.details);
    if (!parsedDetails.valid) {
      return {
        valid: false,
        reason: 'Error envelope "error.details" entries must be well-formed objects.',
      };
    }

    const code = raw.error.code.trim();
    const message = isNonEmptyString(raw.error.message)
      ? raw.error.message.trim()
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
          details: parsedDetails.details,
        },
      },
    };
  }

  if (!isNonEmptyString(requestId) || !isValidIsoTimestamp(timestamp)) {
    return {
      valid: false,
      reason: 'Success envelope must include valid "requestId" and "timestamp".',
    };
  }

  if (raw.error !== undefined && raw.error !== null) {
    return {
      valid: false,
      reason: 'Success envelope (ok: true) must not carry an "error" payload.',
    };
  }

  if (
    !options.allowUndefinedData &&
    (!Object.hasOwn(raw, 'data') || raw.data === undefined || raw.data === null)
  ) {
    return {
      valid: false,
      reason: 'Success envelope (ok: true) is missing required "data" payload.',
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
 * Supabase Edge responses such as {"error":{"code":"UNAUTHENTICATED"}} or FINAL R3
 * canonical errors {"error":{"code":"...","messageKey":"...","fieldErrors":[...]}}.
 */
export function extractStructuredApiError(
  raw: unknown,
): { code?: string; message?: string; details?: ApiErrorDetail[] } | null {
  if (!isPlainRecord(raw)) return null;
  if (isPlainRecord(raw.error)) {
    const err = raw.error;
    const parsedDetails = parseErrorDetails(err.details);
    let finalR3Details: ApiErrorDetail[] | undefined;
    if (Array.isArray(err.fieldErrors)) {
      const mapped = err.fieldErrors
        .filter((item) => isPlainRecord(item) && isNonEmptyString(item.key))
        .map((item) => ({
          field: typeof item.fieldId === 'string' ? item.fieldId : undefined,
          code: (item.key as string).trim(),
          message: (item.key as string).trim(),
        }));
      if (mapped.length > 0) finalR3Details = mapped;
    }
    const rawMsg = isNonEmptyString(err.message)
      ? err.message.trim()
      : isNonEmptyString(err.messageKey)
        ? err.messageKey.trim()
        : undefined;
    return {
      code: isNonEmptyString(err.code) ? err.code.trim() : undefined,
      message: rawMsg,
      details: parsedDetails.valid ? parsedDetails.details ?? finalR3Details : finalR3Details,
    };
  }
  if (isNonEmptyString(raw.code)) {
    return {
      code: raw.code.trim(),
      message: isNonEmptyString(raw.message) ? raw.message.trim() : undefined,
    };
  }
  return null;
}

const FORBIDDEN_NON_STAFF_TYPES = new Set(['CITIZEN', 'APPLICANT', 'COMPANY', 'PUBLIC']);

function isOptionalNullableString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

/**
 * Reusable schema validator for StaffSession payloads returned by A74, A76, and A78.
 * Explicitly rejects Citizen/non-staff identities and validates nullable/optional fields.
 */
export function validateStaffSessionPayload(
  raw: unknown,
  options?: { allowFallbackToken?: boolean },
): PayloadValidationResult<StaffSession> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Staff session payload must be an object.' };
  }
  if (raw.isStaff === false || raw.isCitizen === true) {
    return { valid: false, reason: 'Citizen or non-staff identities cannot access Admin workspaces.' };
  }
  for (const field of [
    'accountType',
    'actorType',
    'subjectType',
    'principalType',
    'userType',
    'portalScope',
  ]) {
    const val = raw[field];
    if (typeof val === 'string' && FORBIDDEN_NON_STAFF_TYPES.has(val.trim().toUpperCase())) {
      return { valid: false, reason: 'Citizen or non-staff identities cannot access Admin workspaces.' };
    }
  }
  if (!isNonEmptyString(raw.sessionId)) {
    return { valid: false, reason: 'Staff session is missing non-empty "sessionId".' };
  }
  if (!isNonEmptyString(raw.staffId)) {
    return { valid: false, reason: 'Staff session is missing non-empty "staffId".' };
  }
  if (!isOptionalNullableString(raw.employeeId)) {
    return { valid: false, reason: 'Staff session "employeeId" must be a string when present.' };
  }
  if (!isOptionalNullableString(raw.authSubjectId)) {
    return { valid: false, reason: 'Staff session "authSubjectId" must be a string when present.' };
  }
  if (!isOptionalNullableString(raw.refreshToken)) {
    return { valid: false, reason: 'Staff session "refreshToken" must be a string when present.' };
  }
  if (!isNonEmptyString(raw.fullName)) {
    return { valid: false, reason: 'Staff session is missing non-empty "fullName".' };
  }
  if (!isNonEmptyString(raw.email)) {
    return { valid: false, reason: 'Staff session is missing non-empty "email".' };
  }
  if (
    typeof raw.activeRole !== 'string' ||
    !(VALID_STAFF_ROLES as readonly string[]).includes(raw.activeRole)
  ) {
    return { valid: false, reason: 'Staff session "activeRole" is not a valid StaffRole enum.' };
  }
  if (
    !Array.isArray(raw.authorizedRoles) ||
    raw.authorizedRoles.length === 0 ||
    !raw.authorizedRoles.every(
      (role) => typeof role === 'string' && (VALID_STAFF_ROLES as readonly string[]).includes(role),
    )
  ) {
    return { valid: false, reason: 'Staff session "authorizedRoles" must be a non-empty array of valid roles.' };
  }
  if (typeof raw.office !== 'string' || !(VALID_OFFICES as readonly string[]).includes(raw.office)) {
    return { valid: false, reason: 'Staff session "office" is not a valid OfficeCode enum.' };
  }
  if (
    !Array.isArray(raw.authorizedWorkspaces) ||
    raw.authorizedWorkspaces.length === 0 ||
    !raw.authorizedWorkspaces.every(
      (ws) => typeof ws === 'string' && (VALID_WORKSPACES as readonly string[]).includes(ws),
    )
  ) {
    return {
      valid: false,
      reason: 'Staff session "authorizedWorkspaces" must be a non-empty array of valid workspaces.',
    };
  }
  if (
    typeof raw.status !== 'string' ||
    !(VALID_ACCOUNT_STATUSES as readonly string[]).includes(raw.status)
  ) {
    return { valid: false, reason: 'Staff session "status" is not a valid StaffAccountStatus enum.' };
  }
  if (!isValidIsoTimestamp(raw.expiresAt)) {
    return { valid: false, reason: 'Staff session "expiresAt" must be a valid timestamp.' };
  }
  if (!options?.allowFallbackToken) {
    if (!isNonEmptyString(raw.accessToken)) {
      return { valid: false, reason: 'Staff session is missing non-empty managed "accessToken".' };
    }
    if (raw.accessToken.trim() === raw.sessionId.trim()) {
      return { valid: false, reason: 'Staff session "accessToken" must not equal "sessionId".' };
    }
  } else if (raw.accessToken !== undefined && raw.accessToken !== null && !isNonEmptyString(raw.accessToken)) {
    return { valid: false, reason: 'Staff session "accessToken" must be a non-empty string when present.' };
  }

  return {
    valid: true,
    data: {
      sessionId: raw.sessionId.trim(),
      staffId: raw.staffId.trim(),
      authSubjectId: isNonEmptyString(raw.authSubjectId) ? raw.authSubjectId.trim() : undefined,
      employeeId: isNonEmptyString(raw.employeeId) ? raw.employeeId.trim() : undefined,
      fullName: raw.fullName.trim(),
      email: raw.email.trim(),
      activeRole: raw.activeRole as StaffRole,
      authorizedRoles: raw.authorizedRoles as StaffRole[],
      office: raw.office as OfficeCode,
      authorizedWorkspaces: raw.authorizedWorkspaces as AdminWorkspaceId[],
      expiresAt: (raw.expiresAt as string).trim(),
      status: raw.status as StaffSession['status'],
      accessToken: isNonEmptyString(raw.accessToken) ? raw.accessToken.trim() : undefined,
      refreshToken: isNonEmptyString(raw.refreshToken) ? raw.refreshToken.trim() : undefined,
    },
  };
}

/**
 * Reusable schema validator for authoritative A77 logout revocation responses.
 * Requires an explicit boolean "signedOut" field — never fabricates confirmation.
 */
export function validateLogoutPayload(
  raw: unknown,
): PayloadValidationResult<{ signedOut: boolean }> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Logout response payload must be a JSON object.' };
  }
  if (typeof raw.signedOut !== 'boolean') {
    return { valid: false, reason: 'Logout response payload must contain boolean "signedOut".' };
  }
  return {
    valid: true,
    data: { signedOut: raw.signedOut },
  };
}

/**
 * Operation-specific runtime validator for A04 upload staging payloads.
 */
export function validateUploadStagePayload(
  raw: unknown,
): PayloadValidationResult<{ stageId: string }> {
  if (!isPlainRecord(raw) || !isNonEmptyString(raw.stageId)) {
    return { valid: false, reason: 'Upload stage response must contain non-empty "stageId".' };
  }
  return {
    valid: true,
    data: { stageId: raw.stageId.trim() },
  };
}

/**
 * Operation-specific runtime validator for A50 session-bound opaque file grant payloads.
 */
export function validateFileGrantPayload(
  raw: unknown,
): PayloadValidationResult<{ opaqueToken: string; expiresAt: string }> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'File grant response must be a JSON object.' };
  }
  if (!isNonEmptyString(raw.opaqueToken)) {
    return { valid: false, reason: 'File grant response must include non-empty "opaqueToken".' };
  }
  if (!isValidIsoTimestamp(raw.expiresAt)) {
    return { valid: false, reason: 'File grant response must include valid ISO "expiresAt".' };
  }
  return {
    valid: true,
    data: {
      opaqueToken: raw.opaqueToken.trim(),
      expiresAt: (raw.expiresAt as string).trim(),
    },
  };
}

/**
 * Nested item validator for A21/A31 case queue rows.
 */
export function isValidQueueCaseItem(raw: unknown): boolean {
  if (!isPlainRecord(raw)) return false;
  return (
    isNonEmptyString(raw.caseId) &&
    isNonEmptyString(raw.referenceNumber) &&
    typeof raw.revision === 'number' &&
    Number.isInteger(raw.revision) &&
    raw.revision >= 0
  );
}

/**
 * Nested item validator for A60 redacted audit activity entries.
 */
export function isValidAuditActivityItem(raw: unknown): boolean {
  if (!isPlainRecord(raw)) return false;
  return (
    isNonEmptyString(raw.activityId) &&
    isNonEmptyString(raw.category) &&
    isNonEmptyString(raw.action) &&
    isValidIsoTimestamp(raw.timestamp)
  );
}

/**
 * Nested item validator for A53 escalation register items.
 */
export function isValidEscalationTaskItem(raw: unknown): boolean {
  if (!isPlainRecord(raw)) return false;
  return (
    isNonEmptyString(raw.taskId) &&
    isNonEmptyString(raw.caseId) &&
    typeof raw.ageDays === 'number' &&
    Number.isFinite(raw.ageDays) &&
    raw.ageDays >= 0 &&
    typeof raw.revision === 'number' &&
    Number.isInteger(raw.revision)
  );
}

/**
 * Reusable schema validator for paginated list payloads returned by queue/audit/register APIs.
 */
export function validatePaginatedPayload<T>(
  raw: unknown,
  itemValidator?: (item: unknown) => boolean,
): PayloadValidationResult<PaginatedResult<T>> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Paginated payload must be a JSON object.' };
  }
  if (!Array.isArray(raw.items)) {
    return { valid: false, reason: 'Paginated payload "items" must be an array.' };
  }
  if (typeof raw.total !== 'number' || !Number.isInteger(raw.total) || raw.total < 0) {
    return { valid: false, reason: 'Paginated payload "total" must be a non-negative integer.' };
  }
  if (raw.total < raw.items.length) {
    return { valid: false, reason: 'Paginated payload "total" cannot be smaller than "items.length".' };
  }
  if (typeof raw.page !== 'number' || !Number.isInteger(raw.page) || raw.page < 0) {
    return { valid: false, reason: 'Paginated payload "page" must be a non-negative integer.' };
  }
  if (typeof raw.pageSize !== 'number' || !Number.isInteger(raw.pageSize) || raw.pageSize < 1) {
    return { valid: false, reason: 'Paginated payload "pageSize" must be a positive integer.' };
  }
  if (itemValidator && !raw.items.every(itemValidator)) {
    return { valid: false, reason: 'Paginated payload contains invalid item entries.' };
  }
  return {
    valid: true,
    data: {
      items: raw.items as T[],
      total: raw.total,
      page: raw.page,
      pageSize: raw.pageSize,
    },
  };
}

/**
 * Validates revision locking headers and idempotency keys prior to executing requests.
 */
export function validateRequestContext(params: {
  expectedRevision?: number;
  idempotencyKey?: string;
}): ContractAlignmentResult {
  if (
    params.expectedRevision !== undefined &&
    (typeof params.expectedRevision !== 'number' ||
      !Number.isInteger(params.expectedRevision) ||
      params.expectedRevision < 0)
  ) {
    return {
      valid: false,
      reason: 'expectedRevision must be a non-negative integer.',
    };
  }
  if (params.idempotencyKey !== undefined && !isNonEmptyString(params.idempotencyKey)) {
    return {
      valid: false,
      reason: 'idempotencyKey must be a non-empty string when supplied.',
    };
  }
  return { valid: true };
}

/**
 * Maps HTTP error status codes onto canonical error codes when backend omits or sends generic codes.
 */
export function normalizeHttpErrorCode(status: number, rawCode?: string): string {
  const cleaned = isNonEmptyString(rawCode) ? rawCode.trim().toUpperCase() : undefined;
  if (cleaned && cleaned !== 'API_ERROR' && !cleaned.startsWith('HTTP_')) {
    return cleaned;
  }
  switch (status) {
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'REVISION_CONFLICT';
    case 400:
    case 422:
      return 'VALIDATION_ERROR';
    case 429:
      return 'RATE_LIMITED';
    default:
      if (status >= 500) return 'SERVER_ERROR';
      return cleaned ?? `HTTP_${status}`;
  }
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
  /(TypeError|ReferenceError|SyntaxError|RangeError|URIError|Failed to fetch|Unexpected token|JSON\.parse|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|Cannot read propert|stack\s*trace|\bat\s+[\w.$<>]+\s*\()/i;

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

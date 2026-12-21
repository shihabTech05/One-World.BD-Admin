import { ADMIN_OPERATIONS_REGISTRY } from '../contracts/operationsRegistry';
import type {
  AdminWorkspaceId,
  ApiEnvelope,
  ApiErrorDetail,
  OfficeCode,
  PaginatedResult,
  ReportDistributionRecord,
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
  'BD_TRANSLATOR',
  'BD_GOV_RECORDER',
  'RS_INTAKE',
  'RS_INSPECTOR',
  'RS_LEGAL',
  'RS_FINAL',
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

function pickFirstDefined(...values: unknown[]): unknown {
  for (const v of values) {
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
}

/**
 * Normalizes canonical flat camelCase, snake_case, and nested A78 `/session/access`
 * DTO shapes (`{ staff, session, access }` / `{ user, session, permissions }`) into
 * a single candidate record for strict fail-closed validation (D01).
 */
function normalizeA78CandidateRecord(raw: Record<string, unknown>): Record<string, unknown> {
  const staff = isPlainRecord(raw.staff)
    ? raw.staff
    : isPlainRecord(raw.user)
      ? raw.user
      : isPlainRecord(raw.actor)
        ? raw.actor
        : null;
  const sess = isPlainRecord(raw.session) ? raw.session : null;
  const access = isPlainRecord(raw.access)
    ? raw.access
    : isPlainRecord(raw.permissions)
      ? raw.permissions
      : null;

  return {
    isStaff: pickFirstDefined(raw.isStaff, raw.is_staff, staff?.isStaff, staff?.is_staff, access?.isStaff, access?.is_staff),
    isCitizen: pickFirstDefined(raw.isCitizen, raw.is_citizen, staff?.isCitizen, staff?.is_citizen, access?.isCitizen, access?.is_citizen),
    accountType: pickFirstDefined(raw.accountType, raw.account_type, staff?.accountType, staff?.account_type),
    actorType: pickFirstDefined(raw.actorType, raw.actor_type, staff?.actorType, staff?.actor_type, access?.actorType, access?.actor_type),
    subjectType: pickFirstDefined(raw.subjectType, raw.subject_type, staff?.subjectType, staff?.subject_type),
    principalType: pickFirstDefined(raw.principalType, raw.principal_type, staff?.principalType, staff?.principal_type),
    userType: pickFirstDefined(raw.userType, raw.user_type, staff?.userType, staff?.user_type),
    portalScope: pickFirstDefined(raw.portalScope, raw.portal_scope, access?.portalScope, access?.portal_scope),
    sessionId: pickFirstDefined(raw.sessionId, raw.session_id, sess?.sessionId, sess?.session_id, sess?.id),
    staffId: pickFirstDefined(raw.staffId, raw.staff_id, staff?.staffId, staff?.staff_id, staff?.id),
    authSubjectId: pickFirstDefined(raw.authSubjectId, raw.auth_subject_id, staff?.authSubjectId, staff?.auth_subject_id, sess?.authSubjectId, sess?.auth_subject_id),
    employeeId: pickFirstDefined(raw.employeeId, raw.employee_id, staff?.employeeId, staff?.employee_id),
    fullName: pickFirstDefined(raw.fullName, raw.full_name, staff?.fullName, staff?.full_name, staff?.displayName, staff?.display_name),
    email: pickFirstDefined(raw.email, staff?.email),
    activeRole: pickFirstDefined(raw.activeRole, raw.active_role, access?.activeRole, access?.active_role, staff?.activeRole, staff?.active_role),
    authorizedRoles: pickFirstDefined(raw.authorizedRoles, raw.authorized_roles, access?.authorizedRoles, access?.authorized_roles, access?.roles),
    office: pickFirstDefined(raw.office, raw.office_code, raw.officeCode, access?.office, access?.officeCode, access?.office_code, staff?.office, staff?.office_code),
    authorizedWorkspaces: pickFirstDefined(raw.authorizedWorkspaces, raw.authorized_workspaces, access?.authorizedWorkspaces, access?.authorized_workspaces, access?.workspaces),
    status: pickFirstDefined(raw.status, raw.account_status, raw.accountStatus, staff?.status, staff?.account_status, access?.status),
    expiresAt: pickFirstDefined(raw.expiresAt, raw.expires_at, sess?.expiresAt, sess?.expires_at),
    accessToken: pickFirstDefined(raw.accessToken, raw.access_token, sess?.accessToken, sess?.access_token),
    refreshToken: pickFirstDefined(raw.refreshToken, raw.refresh_token, sess?.refreshToken, sess?.refresh_token),
  };
}

/**
 * Reusable schema validator for StaffSession payloads returned by A74, A76, and A78.
 * Supports canonical camelCase, snake_case, and nested A78 `/session/access` projections (D01).
 * Explicitly rejects Citizen/non-staff identities and validates nullable/optional fields.
 */
export function validateStaffSessionPayload(
  rawInput: unknown,
  options?: { allowFallbackToken?: boolean },
): PayloadValidationResult<StaffSession> {
  if (!isPlainRecord(rawInput)) {
    return { valid: false, reason: 'Staff session payload must be an object.' };
  }
  const raw = normalizeA78CandidateRecord(rawInput);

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
 * Reusable schema validator for authoritative A77 session file-grant revocation responses
 * (`POST /session/revoke-file-grants`).
 * Accepts the canonical `{ accepted: boolean }` DTO (reconciled with PR #2) and explicit
 * `{ signedOut: boolean }` confirmations while rejecting speculative aliases, empty objects,
 * and non-boolean values.
 */
export function validateLogoutPayload(
  raw: unknown,
): PayloadValidationResult<{ signedOut: boolean; accepted?: boolean }> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Logout response payload must be a JSON object.' };
  }
  if (typeof raw.accepted === 'boolean') {
    return {
      valid: true,
      data: { accepted: raw.accepted, signedOut: raw.accepted },
    };
  }
  if (typeof raw.signedOut === 'boolean') {
    return {
      valid: true,
      data: { signedOut: raw.signedOut },
    };
  }
  return {
    valid: false,
    reason: 'A77 revocation payload must contain boolean "accepted" (canonical) or boolean "signedOut".',
  };
}

export interface ValidatedUploadStagePayload {
  stageId: string;
  uploadUrl?: string;
  uploadMethod?: 'PUT' | 'POST';
  uploadHeaders?: Record<string, string>;
  expiresAt?: string;
  maxSizeBytes?: number;
  storageKey?: string;
  allowedMimeTypes?: string[];
}

/**
 * Operation-specific runtime validator for A04 upload staging payloads (D06, D09).
 * Supports both canonical `uploadHeaders`/`maxSizeBytes` and backend aliases `requiredHeaders`/`maxBytes`.
 * When `requireUploadUrl` is true (connected upload pipeline), fails closed if no valid HTTPS uploadUrl is returned.
 */
export function validateUploadStagePayload(
  raw: unknown,
  nowMsOrOptions: number | { nowMs?: number; requireUploadUrl?: boolean } = Date.now(),
): PayloadValidationResult<ValidatedUploadStagePayload> {
  const nowMs =
    typeof nowMsOrOptions === 'number'
      ? nowMsOrOptions
      : (nowMsOrOptions.nowMs ?? Date.now());
  const requireUploadUrl =
    typeof nowMsOrOptions === 'object' && Boolean(nowMsOrOptions.requireUploadUrl);

  if (!isPlainRecord(raw) || !isNonEmptyString(raw.stageId)) {
    return { valid: false, reason: 'Upload stage response must contain non-empty "stageId".' };
  }

  let uploadUrl: string | undefined;
  const rawUploadUrl = raw.uploadUrl ?? raw.signedUploadUrl;
  if (rawUploadUrl !== undefined && rawUploadUrl !== null) {
    if (!isNonEmptyString(rawUploadUrl)) {
      return { valid: false, reason: 'Upload stage "uploadUrl" must be a non-empty string when present.' };
    }
    const trimmedUrl = rawUploadUrl.trim();
    if (trimmedUrl.startsWith('/uploads/')) {
      uploadUrl = trimmedUrl;
    } else {
      try {
        const parsed = new URL(trimmedUrl);
        const isLocalHttp =
          parsed.protocol === 'http:' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
        if (parsed.protocol !== 'https:' && !isLocalHttp) {
          return { valid: false, reason: 'Upload stage "uploadUrl" must use HTTPS.' };
        }
        if (parsed.username || parsed.password) {
          return { valid: false, reason: 'Upload stage "uploadUrl" must not contain embedded credentials.' };
        }
        uploadUrl = parsed.toString();
      } catch {
        return { valid: false, reason: 'Upload stage "uploadUrl" must be a valid absolute URL or /uploads/ path.' };
      }
    }
  } else if (requireUploadUrl) {
    return {
      valid: false,
      reason: 'Upload stage response must include an authorized "uploadUrl" for binary transfer.',
    };
  }

  let uploadMethod: 'PUT' | 'POST' | undefined;
  if (raw.uploadMethod !== undefined && raw.uploadMethod !== null) {
    if (raw.uploadMethod !== 'PUT' && raw.uploadMethod !== 'POST') {
      return { valid: false, reason: 'Upload stage "uploadMethod" must be PUT or POST.' };
    }
    uploadMethod = raw.uploadMethod;
  }

  let uploadHeaders: Record<string, string> | undefined;
  const rawHeaders = raw.uploadHeaders ?? raw.requiredHeaders;
  if (rawHeaders !== undefined && rawHeaders !== null) {
    if (!isPlainRecord(rawHeaders)) {
      return { valid: false, reason: 'Upload stage headers must be an object when present.' };
    }
    const cleanHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawHeaders)) {
      if (typeof v !== 'string') {
        return { valid: false, reason: 'Upload stage header values must be strings.' };
      }
      cleanHeaders[k] = v;
    }
    uploadHeaders = cleanHeaders;
  }

  let expiresAt: string | undefined;
  if (raw.expiresAt !== undefined && raw.expiresAt !== null) {
    if (!isValidIsoTimestamp(raw.expiresAt)) {
      return { valid: false, reason: 'Upload stage "expiresAt" must be a valid ISO timestamp.' };
    }
    if (Date.parse(raw.expiresAt as string) <= nowMs) {
      return { valid: false, reason: 'Upload stage descriptor is already expired.' };
    }
    expiresAt = (raw.expiresAt as string).trim();
  }

  let maxSizeBytes: number | undefined;
  const rawMaxBytes = raw.maxSizeBytes ?? raw.maxBytes;
  if (rawMaxBytes !== undefined && rawMaxBytes !== null) {
    if (
      typeof rawMaxBytes !== 'number' ||
      !Number.isInteger(rawMaxBytes) ||
      rawMaxBytes <= 0
    ) {
      return { valid: false, reason: 'Upload stage "maxSizeBytes" must be a positive integer.' };
    }
    maxSizeBytes = rawMaxBytes;
  }

  let allowedMimeTypes: string[] | undefined;
  if (Array.isArray(raw.allowedMimeTypes)) {
    const cleanMimes = raw.allowedMimeTypes.filter((m): m is string => isNonEmptyString(m)).map((m) => m.trim().toLowerCase());
    if (cleanMimes.length > 0) allowedMimeTypes = cleanMimes;
  }

  return {
    valid: true,
    data: {
      stageId: raw.stageId.trim(),
      uploadUrl,
      uploadMethod,
      uploadHeaders,
      expiresAt,
      maxSizeBytes,
      storageKey: isNonEmptyString(raw.storageKey) ? raw.storageKey.trim() : undefined,
      allowedMimeTypes,
    },
  };
}

/**
 * Operation-specific runtime validator for A05 attached document slot records (D06, D07, D09).
 */
export function validateUploadedFileSlotPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Attached document response must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.linkId) ||
    !isNonEmptyString(raw.fileId) ||
    !isNonEmptyString(raw.fieldId) ||
    !isNonEmptyString(raw.fileName) ||
    !isNonEmptyString(raw.mimeType)
  ) {
    return { valid: false, reason: 'Attached document response is missing required file metadata.' };
  }
  if (
    typeof raw.sizeBytes !== 'number' ||
    !Number.isInteger(raw.sizeBytes) ||
    raw.sizeBytes <= 0
  ) {
    return { valid: false, reason: 'Attached document "sizeBytes" must be a positive integer.' };
  }
  const sha = typeof raw.sha256 === 'string' ? raw.sha256.trim().toLowerCase() : '';
  const strippedSha = sha.startsWith('sha256:') ? sha.slice(7) : sha;
  if (!/^[0-9a-f]{64}$/.test(strippedSha)) {
    return { valid: false, reason: 'Attached document "sha256" must be a complete 64-char hex digest.' };
  }
  return { valid: true, data: raw as T };
}

export interface ValidatedFileGrantPayload {
  opaqueToken: string;
  grantId?: string;
  fileId?: string;
  expiresAt: string;
  grantUrl?: string;
  redeemUrl?: string;
  mimeType?: string;
  sizeBytes?: number;
  sha256?: string;
}

/**
 * Operation-specific runtime validator for A50 session-bound opaque file grant payloads (D08, D09).
 * Accepts canonical `opaqueToken`, `grantUrl`, and `redeemUrl`, enforces HTTPS/no-credentials on absolute URLs,
 * and rejects expired grants.
 */
export function validateFileGrantPayload(
  raw: unknown,
  nowMs = Date.now(),
): PayloadValidationResult<ValidatedFileGrantPayload> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'File grant response must be a JSON object.' };
  }
  const rawUrl = raw.grantUrl ?? raw.redeemUrl;
  const hasToken = isNonEmptyString(raw.opaqueToken);
  if (!hasToken && !isNonEmptyString(rawUrl)) {
    return { valid: false, reason: 'File grant response must include non-empty "opaqueToken" or "grantUrl".' };
  }
  if (!isValidIsoTimestamp(raw.expiresAt)) {
    return { valid: false, reason: 'File grant response must include valid ISO "expiresAt".' };
  }
  if (Date.parse(raw.expiresAt as string) <= nowMs) {
    return { valid: false, reason: 'File grant response is already expired.' };
  }

  let validatedUrl: string | undefined;
  if (rawUrl !== undefined && rawUrl !== null) {
    if (!isNonEmptyString(rawUrl)) {
      return { valid: false, reason: 'File grant URL must be a non-empty string when present.' };
    }
    const trimmedUrl = rawUrl.trim();
    if (trimmedUrl.startsWith('/files/grants/')) {
      validatedUrl = trimmedUrl;
    } else {
      try {
        const parsed = new URL(trimmedUrl);
        const isLocalHttp =
          parsed.protocol === 'http:' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
        if (parsed.protocol !== 'https:' && !isLocalHttp) {
          return { valid: false, reason: 'File grant URL must use HTTPS.' };
        }
        if (parsed.username || parsed.password) {
          return { valid: false, reason: 'File grant URL must not embed credentials.' };
        }
        validatedUrl = parsed.toString();
      } catch {
        return { valid: false, reason: 'File grant URL must be a valid absolute URL or /files/grants/ path.' };
      }
    }
  }

  const hasGrantId = isNonEmptyString(raw.grantId);
  if (!hasToken && !(isNonEmptyString(validatedUrl) && hasGrantId)) {
    return {
      valid: false,
      reason: 'File grant response must include authoritative "opaqueToken" or "grantId" with "grantUrl".',
    };
  }

  const opaqueToken = hasToken
    ? (raw.opaqueToken as string).trim()
    : (raw.grantId as string).trim();

  return {
    valid: true,
    data: {
      opaqueToken,
      grantId: isNonEmptyString(raw.grantId) ? raw.grantId.trim() : undefined,
      fileId: isNonEmptyString(raw.fileId) ? raw.fileId.trim() : undefined,
      expiresAt: (raw.expiresAt as string).trim(),
      grantUrl: validatedUrl,
      redeemUrl: validatedUrl,
      mimeType: isNonEmptyString(raw.mimeType) ? raw.mimeType.trim() : undefined,
      sizeBytes: typeof raw.sizeBytes === 'number' && raw.sizeBytes >= 0 ? raw.sizeBytes : undefined,
      sha256: isNonEmptyString(raw.sha256) ? raw.sha256.trim() : undefined,
    },
  };
}

/**
 * Operation-specific runtime validator for A80 released verification report projections (D12).
 */
export function validateReleasedReportPayload<T = Record<string, unknown> | null>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (raw === null) {
    return { valid: true, data: null as T };
  }
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Released report payload must be a JSON object or null.' };
  }
  if (
    !isNonEmptyString(raw.reportId) ||
    !isNonEmptyString(raw.reportReference) ||
    typeof raw.version !== 'number' ||
    !isValidIsoTimestamp(raw.releasedAt)
  ) {
    return {
      valid: false,
      reason: 'Released report payload is missing reportId, reportReference, version, or releasedAt.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for case record payloads (A01, A02, A03, A08, A10, A11, A17, A22–A29) (D12).
 */
export function validateCaseRecordPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Case payload must be a JSON object.' };
  }
  const hasRef = isNonEmptyString(raw.referenceNumber) || isNonEmptyString(raw.reference);
  const hasStatus = isNonEmptyString(raw.status) || isNonEmptyString(raw.reviewStatus);
  if (
    !isNonEmptyString(raw.caseId) ||
    !hasRef ||
    !hasStatus ||
    typeof raw.revision !== 'number' ||
    !Number.isInteger(raw.revision) ||
    raw.revision < 0
  ) {
    return { valid: false, reason: 'Case payload is missing required caseId, reference, status, or revision.' };
  }
  const hasApplicant = isPlainRecord(raw.applicant) || isNonEmptyString(raw.applicantName);
  const hasEmployer = isPlainRecord(raw.employer) || isNonEmptyString(raw.employerDeclaredName);
  if (!hasApplicant || !hasEmployer) {
    return { valid: false, reason: 'Case payload must contain applicant and employer data.' };
  }
  if (!Array.isArray(raw.documents)) {
    return { valid: false, reason: 'Case payload must contain a documents array.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A14 assisted intake attempt payloads (D12).
 */
export function validateAssistedIntakeAttemptPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Assisted intake attempt payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.attemptId) ||
    !isNonEmptyString(raw.caseId) ||
    !isNonEmptyString(raw.status) ||
    !isValidIsoTimestamp(raw.expiresAt)
  ) {
    return { valid: false, reason: 'Assisted intake attempt is missing required attemptId, caseId, status, or expiresAt.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A09 payment order/initiation payloads (D12).
 */
export function validatePaymentInitiationPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Payment initiation payload must be a JSON object.' };
  }
  const hasOrderOrPaymentId = isNonEmptyString(raw.orderId) || isNonEmptyString(raw.paymentId);
  if (!hasOrderOrPaymentId) {
    return { valid: false, reason: 'Payment initiation payload is missing orderId or paymentId.' };
  }
  if (
    raw.amountBdt !== undefined &&
    (typeof raw.amountBdt !== 'number' || !Number.isFinite(raw.amountBdt) || raw.amountBdt < 0)
  ) {
    return { valid: false, reason: 'Payment initiation amountBdt must be a non-negative number when present.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A10 payment receipt payloads (D12).
 */
export function validatePaymentReceiptPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Payment receipt payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.receiptId) ||
    !isNonEmptyString(raw.receiptNumber) ||
    !isNonEmptyString(raw.caseId) ||
    typeof raw.amountBdt !== 'number' ||
    !Number.isFinite(raw.amountBdt) ||
    !isValidIsoTimestamp(raw.issuedAt)
  ) {
    return { valid: false, reason: 'Payment receipt payload is missing required receipt metadata.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A06 document link removal payloads (D12).
 */
export function validateDocumentRemovePayload(
  raw: unknown,
): PayloadValidationResult<{ removed: boolean }> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Document removal payload must be a JSON object.' };
  }
  if (typeof raw.removed === 'boolean') {
    return { valid: true, data: { removed: raw.removed } };
  }
  if (isNonEmptyString(raw.linkId)) {
    return { valid: true, data: { removed: true } };
  }
  return { valid: false, reason: 'Document removal response must confirm removal.' };
}

/**
 * Operation-specific runtime validator for A17/A24 case timeline & audit payloads (D12).
 */
export function validateCaseTimelinePayload<T = unknown[]>(
  raw: unknown,
): PayloadValidationResult<T> {
  const list = Array.isArray(raw)
    ? raw
    : isPlainRecord(raw) && Array.isArray(raw.items)
      ? raw.items
      : null;
  if (!list) {
    return { valid: false, reason: 'Case timeline payload must be an array of timeline entries.' };
  }
  const allValid = list.every(
    (entry) =>
      isPlainRecord(entry) &&
      (isNonEmptyString(entry.activityId) || isNonEmptyString(entry.id)) &&
      isNonEmptyString(entry.action) &&
      isValidIsoTimestamp(entry.timestamp),
  );
  if (!allValid) {
    return { valid: false, reason: 'Case timeline payload contains invalid activity entries.' };
  }
  return { valid: true, data: list as T };
}

/**
 * Operation-specific runtime validator for A62 published reference datasets (D12, D16).
 */
export function validateReferenceDatasetPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Reference dataset payload must be a JSON object.' };
  }
  if (!isNonEmptyString(raw.datasetKey) || !Array.isArray(raw.items)) {
    return { valid: false, reason: 'Reference dataset must contain datasetKey and items array.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A83 canonical released report payloads (D12).
 */
export function validateCaseReportPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Case report payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.reportId) ||
    !isNonEmptyString(raw.caseId) ||
    !isNonEmptyString(raw.contentHash) ||
    !Array.isArray(raw.sections)
  ) {
    return { valid: false, reason: 'Case report payload is missing reportId, caseId, contentHash, or sections.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A68/A70 dashboard summary KPI payloads (D12).
 */
export function validateDashboardSummaryPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Dashboard summary payload must be a JSON object.' };
  }
  const numericValues = Object.values(raw).filter((v) => typeof v === 'number');
  if (numericValues.length === 0 || numericValues.some((v) => !Number.isFinite(v) || v < 0)) {
    return { valid: false, reason: 'Dashboard summary payload must contain non-negative KPI counts.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A80 submitting company lookup payloads (D12).
 */
export function validateCompanyLookupPayload<T = Array<{ id: string; name: string }>>(
  raw: unknown,
): PayloadValidationResult<T> {
  const list = Array.isArray(raw)
    ? raw
    : isPlainRecord(raw) && Array.isArray(raw.items)
      ? raw.items
      : null;
  if (!list) {
    return { valid: false, reason: 'Company lookup payload must be an array.' };
  }
  const allValid = list.every(
    (item) => isPlainRecord(item) && isNonEmptyString(item.id) && isNonEmptyString(item.name),
  );
  if (!allValid) {
    return { valid: false, reason: 'Company lookup entries must contain id and name.' };
  }
  return { valid: true, data: list as T };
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
  const canonical =
    isNonEmptyString(raw.eventId) &&
    isValidIsoTimestamp(raw.occurredAt) &&
    isNonEmptyString(raw.actorRef) &&
    isNonEmptyString(raw.action) &&
    isNonEmptyString(raw.entityType) &&
    isNonEmptyString(raw.result) &&
    isNonEmptyString(raw.correlationId);
  if (canonical) return raw.entityRef === undefined || isNonEmptyString(raw.entityRef);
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
  const canonical =
    isNonEmptyString(raw.taskId) &&
    isNonEmptyString(raw.caseId) &&
    isNonEmptyString(raw.caseRef) &&
    typeof raw.ageDays === 'number' &&
    Number.isFinite(raw.ageDays) &&
    raw.ageDays >= 0 &&
    typeof raw.revision === 'number' &&
    Number.isInteger(raw.revision) &&
    raw.revision >= 0 &&
    isValidIsoTimestamp(raw.firstReceivedAt) &&
    isNonEmptyString(raw.officeId) &&
    isValidIsoTimestamp(raw.dueAt) &&
    isNonEmptyString(raw.status) &&
    Array.isArray(raw.allowedActions) &&
    raw.allowedActions.every(isNonEmptyString) &&
    (raw.acknowledgedAt === undefined || isValidIsoTimestamp(raw.acknowledgedAt));
  if (canonical) return true;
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
 * Operation-specific runtime validator for Serbia Office case payloads
 * (A30, A32, A33, A34, A35, A37, A38, A40, A41, A42, A44, A45, A47, A48, A52, A79, A84).
 */
export function validateSerbiaCasePayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Serbia case payload must be a JSON object.' };
  }
  const hasRef = isNonEmptyString(raw.clientReference) || isNonEmptyString(raw.referenceNumber);
  if (
    !isNonEmptyString(raw.caseId) ||
    !hasRef ||
    !isNonEmptyString(raw.applicantName) ||
    !isNonEmptyString(raw.status) ||
    typeof raw.revision !== 'number' ||
    !Number.isInteger(raw.revision) ||
    raw.revision < 0
  ) {
    return {
      valid: false,
      reason: 'Serbia case payload is missing caseId, clientReference, applicantName, status, or revision.',
    };
  }
  if (raw.sites !== undefined && !Array.isArray(raw.sites)) {
    return { valid: false, reason: 'Serbia case "sites" must be an array when present.' };
  }
  if (raw.inspectionCriteria !== undefined && !Array.isArray(raw.inspectionCriteria)) {
    return { valid: false, reason: 'Serbia case "inspectionCriteria" must be an array when present.' };
  }
  if (raw.distributions !== undefined && !Array.isArray(raw.distributions)) {
    return { valid: false, reason: 'Serbia case "distributions" must be an array when present.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Nested item validator for A31 Serbia queue rows.
 */
export function isValidSerbiaQueueItem(raw: unknown): boolean {
  if (!isPlainRecord(raw)) return false;
  return (
    isNonEmptyString(raw.caseId) &&
    (isNonEmptyString(raw.clientReference) || isNonEmptyString(raw.referenceNumber)) &&
    isNonEmptyString(raw.status) &&
    typeof raw.revision === 'number' &&
    Number.isInteger(raw.revision) &&
    raw.revision >= 0
  );
}

/**
 * Operation-specific runtime validator for A31 Serbia Office queue + verified employer groups.
 */
export function validateSerbiaQueuePayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Serbia queue payload must be a JSON object.' };
  }
  const metrics = raw.metrics;
  if (
    !isPlainRecord(metrics) ||
    typeof metrics.pending !== 'number' ||
    typeof metrics.processing !== 'number' ||
    typeof metrics.escalations !== 'number' ||
    typeof metrics.unlinkedEmployers !== 'number'
  ) {
    return { valid: false, reason: 'Serbia queue payload is missing valid metrics counts.' };
  }
  const queueCheck = validatePaginatedPayload(raw.queue, isValidSerbiaQueueItem);
  if (!queueCheck.valid) {
    return { valid: false, reason: `Serbia queue pagination invalid: ${queueCheck.reason}` };
  }
  if (!Array.isArray(raw.employers) || !Array.isArray(raw.companies)) {
    return { valid: false, reason: 'Serbia queue payload must include employers and companies arrays.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A36 versioned workplace/accommodation site lists.
 */
export function validateSiteListPayload<T = unknown[]>(
  raw: unknown,
): PayloadValidationResult<T> {
  const list = Array.isArray(raw)
    ? raw
    : isPlainRecord(raw) && Array.isArray(raw.items)
      ? raw.items
      : null;
  if (!list) {
    return { valid: false, reason: 'Site list payload must be an array or { items: [] }.' };
  }
  const valid = list.every(
    (site) =>
      isPlainRecord(site) &&
      isNonEmptyString(site.siteId) &&
      (site.siteType === 'WORKPLACE' || site.siteType === 'ACCOMMODATION') &&
      typeof site.version === 'number' &&
      Number.isInteger(site.version) &&
      site.version >= 1 &&
      isNonEmptyString(site.address),
  );
  if (!valid) {
    return { valid: false, reason: 'Site list contains malformed site records.' };
  }
  return { valid: true, data: list as T };
}

/**
 * Operation-specific runtime validator for A39 authoritative inspection validation summary preview.
 */
export function validateInspectionPreviewPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Inspection preview payload must be a JSON object.' };
  }
  if (!isNonEmptyString(raw.attemptId) || typeof raw.canLock !== 'boolean') {
    return { valid: false, reason: 'Inspection preview payload must contain attemptId and boolean canLock.' };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A69 staff-only decision & automated positive-only evaluation context.
 */
export function validateDecisionContextPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Decision context payload must be a JSON object.' };
  }
  if (typeof raw.autoApprovalEligible !== 'boolean' || !isNonEmptyString(raw.ruleVersion)) {
    return {
      valid: false,
      reason: 'Decision context payload must contain boolean autoApprovalEligible and ruleVersion.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A46 private report preview artifact descriptors.
 */
export function validateReportPreviewPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Report preview payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.reportId) ||
    !(raw.reportReference === null || isNonEmptyString(raw.reportReference))
  ) {
    return {
      valid: false,
      reason: 'Report preview payload must include reportId and nullable reportReference.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A86 bilingual publishable explanation context.
 */
export function validateReportPreviewContextPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Report preview context payload must be a JSON object.' };
  }
  if (typeof raw.explanationEn !== 'string' || typeof raw.explanationBn !== 'string') {
    return {
      valid: false,
      reason: 'Report preview context payload must contain string explanationEn and explanationBn fields.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A51 six-category report distribution ledgers.
 */
export function validateDistributionLedgerPayload<T = unknown[]>(
  raw: unknown,
): PayloadValidationResult<T> {
  const list = Array.isArray(raw) ? raw : isPlainRecord(raw) && Array.isArray(raw.items) ? raw.items : null;
  if (!list) return { valid: false, reason: 'Distribution ledger payload must be an array or { items: [] }.' };
  const mapped: unknown[] = [];
  for (const entry of list) {
    if (!isPlainRecord(entry) || !isNonEmptyString(entry.deliveryId) || !isNonEmptyString(entry.status)) {
      return { valid: false, reason: 'Distribution ledger contains invalid delivery entries.' };
    }
    const category = entry.recipientCategory ?? entry.recipient;
    if (!isNonEmptyString(category)) return { valid: false, reason: 'Distribution recipient is missing.' };
    const status = entry.status === 'AVAILABLE' || entry.status === 'SIMULATED' ? 'DELIVERED_SIMULATED'
      : entry.status === 'SUPERSEDED' ? 'WITHDRAWN' : entry.status;
    if (!['QUEUED', 'DELIVERED_SIMULATED', 'FAILED', 'WITHDRAWN'].includes(status)) {
      return { valid: false, reason: 'Distribution status is invalid.' };
    }
    mapped.push({ ...entry, recipientCategory: category === 'BD_OFFICE' ? 'BANGLADESH_OFFICE' : category,
      status, simulatedChannel: entry.simulatedChannel ?? entry.mode === 'SIMULATED_EXTERNAL' });
  }
  return { valid: true, data: mapped as T };
}

export function validateDeliveryRetryPayload(raw: unknown): PayloadValidationResult<ReportDistributionRecord> {
  const result = validateDistributionLedgerPayload<ReportDistributionRecord[]>({ items: [raw] });
  const delivery = result.data?.[0];
  if (!result.valid || !delivery || delivery.status !== 'QUEUED' || !Number.isSafeInteger(delivery.revision)) {
    return { valid: false, reason: 'Delivery retry was not confirmed.' };
  }
  return { valid: true, data: delivery };
}

/**
 * Operation-specific runtime validator for A53 escalation register lists.
 */
export function validateEscalationListPayload<T = unknown[]>(
  raw: unknown,
): PayloadValidationResult<T> {
  const pagePayload = !Array.isArray(raw) && isPlainRecord(raw);
  if (pagePayload) {
    if (
      !Array.isArray(raw.items) ||
      (raw.total !== undefined && (typeof raw.total !== 'number' || !Number.isInteger(raw.total) || raw.total < 0)) ||
      (raw.nextCursor !== undefined && !isNonEmptyString(raw.nextCursor))
    ) {
      return { valid: false, reason: 'Escalations cursor page has invalid items, total, or nextCursor.' };
    }
  }
  const list = Array.isArray(raw) ? raw : isPlainRecord(raw) && Array.isArray(raw.items) ? raw.items : null;
  if (!list || !list.every(isValidEscalationTaskItem)) {
    return { valid: false, reason: 'Escalations payload must be an array of valid escalation tasks.' };
  }
  return { valid: true, data: (pagePayload ? raw : list) as T };
}

/**
 * Operation-specific runtime validator for A54 acknowledged escalation task records.
 */
export function validateEscalationTaskPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isValidEscalationTaskItem(raw)) {
    return {
      valid: false,
      reason: 'Escalation task response is missing required taskId, caseId, ageDays, or revision.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A56 allowlisted correction previews (FM22).
 */
export function validateCorrectionPreviewPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Correction preview payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.recordId) ||
    !isNonEmptyString(raw.caseReference) ||
    !isNonEmptyString(raw.previewDigest) ||
    !isNonEmptyString(raw.fieldId) ||
    typeof raw.currentRevision !== 'number' ||
    !Number.isInteger(raw.currentRevision) ||
    !Array.isArray(raw.serverDerivedImpacts)
  ) {
    return {
      valid: false,
      reason: 'Correction preview payload is missing recordId, previewDigest, currentRevision, or serverDerivedImpacts.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A57 committed correction revisions (FM22).
 */
export function validateCorrectionCommitPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Correction commit payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.caseReference) ||
    typeof raw.committedRevision !== 'number' ||
    !Number.isInteger(raw.committedRevision) ||
    raw.committedRevision < 1
  ) {
    return {
      valid: false,
      reason: 'Correction commit payload must contain caseReference and positive integer committedRevision.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A58 staff account lifecycle records (FM26).
 */
export function validateStaffAccountPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Staff account payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.staffId) ||
    !isNonEmptyString(raw.fullName) ||
    !isNonEmptyString(raw.email) ||
    !isNonEmptyString(raw.office) ||
    !isNonEmptyString(raw.role) ||
    !isNonEmptyString(raw.status) ||
    typeof raw.revision !== 'number' ||
    !Number.isInteger(raw.revision)
  ) {
    return {
      valid: false,
      reason: 'Staff account payload is missing staffId, fullName, email, office, role, status, or revision.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for OW13-A10 company representative recovery/revocation records.
 */
export function validateCompanyRepresentativePayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Company representative payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.membershipId) ||
    !isNonEmptyString(raw.companyId) ||
    !isNonEmptyString(raw.companyName) ||
    (raw.status !== 'ACTIVE' && raw.status !== 'REVOKED') ||
    typeof raw.revision !== 'number' ||
    !Number.isInteger(raw.revision)
  ) {
    return {
      valid: false,
      reason: 'Company representative payload is missing membershipId, companyId, companyName, status, or revision.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A59 typed policy versions (FM23/FM24/FM30/FM31).
 */
export function validatePolicyRecordPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Policy record payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.policyId) ||
    !isNonEmptyString(raw.category) ||
    !isNonEmptyString(raw.version) ||
    !isNonEmptyString(raw.status) ||
    typeof raw.revision !== 'number' ||
    !Number.isInteger(raw.revision)
  ) {
    return {
      valid: false,
      reason: 'Policy record payload is missing policyId, category, version, status, or revision.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A59 Serbia working calendar versions (FM25).
 */
export function validateWorkingCalendarPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Working calendar payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.calendarId) ||
    !isNonEmptyString(raw.version) ||
    raw.timezone !== 'Europe/Belgrade' ||
    !Array.isArray(raw.holidays) ||
    typeof raw.revision !== 'number' ||
    !Number.isInteger(raw.revision)
  ) {
    return {
      valid: false,
      reason: 'Working calendar payload must contain calendarId, version, Europe/Belgrade timezone, holidays, and revision.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A60 redacted operational audit activity streams.
 */
export function validateAuditActivityListPayload<T = unknown[]>(
  raw: unknown,
): PayloadValidationResult<T> {
  const pagePayload = !Array.isArray(raw) && isPlainRecord(raw);
  const list = Array.isArray(raw)
    ? raw
    : isPlainRecord(raw) && Array.isArray(raw.items)
      ? raw.items
      : null;
  if (!list || !list.every(isValidAuditActivityItem)) {
    return { valid: false, reason: 'Audit activity payload must be an array of valid entries.' };
  }
  return { valid: true, data: (pagePayload ? raw : list) as T };
}

/**
 * Operation-specific runtime validator for A63 bilingual CMS content articles (FM29).
 */
export function validateContentArticlePayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Content article payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.contentId) ||
    !isNonEmptyString(raw.slug) ||
    !isNonEmptyString(raw.titleEn) ||
    !isNonEmptyString(raw.titleBn) ||
    !isNonEmptyString(raw.status) ||
    typeof raw.version !== 'number' ||
    !Number.isInteger(raw.version)
  ) {
    return {
      valid: false,
      reason: 'Content article payload is missing contentId, slug, titleEn, titleBn, status, or version.',
    };
  }
  return { valid: true, data: raw as T };
}

/**
 * Operation-specific runtime validator for A64 governance reference dataset records (FM28).
 */
export function validateReferenceDatasetRecordPayload<T = Record<string, unknown>>(
  raw: unknown,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Reference dataset record payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.datasetId) ||
    !isNonEmptyString(raw.code) ||
    !isNonEmptyString(raw.version) ||
    !isNonEmptyString(raw.status) ||
    typeof raw.revision !== 'number' ||
    !Number.isInteger(raw.revision)
  ) {
    return {
      valid: false,
      reason: 'Reference dataset record payload is missing datasetId, code, version, status, or revision.',
    };
  }
  return { valid: true, data: raw as T };
}

/** Validates the actual A67 cursor-page DTO and its canonical record rows. */
export function validateAdminConfigPagePayload<T = Record<string, unknown>>(
  raw: unknown,
  expectedKind: string,
): PayloadValidationResult<T> {
  if (!isPlainRecord(raw) || !Array.isArray(raw.items)) {
    return { valid: false, reason: `A67 ${expectedKind} response must be a cursor page with an items array.` };
  }
  if (
    raw.total !== undefined &&
    (typeof raw.total !== 'number' || !Number.isInteger(raw.total) || raw.total < 0)
  ) {
    return { valid: false, reason: 'A67 total must be a non-negative integer when present.' };
  }
  if (raw.nextCursor !== undefined && !isNonEmptyString(raw.nextCursor)) {
    return { valid: false, reason: 'A67 nextCursor must be a non-empty opaque cursor when present.' };
  }
  for (const [index, row] of raw.items.entries()) {
    if (
      !isPlainRecord(row) ||
      !isNonEmptyString(row.recordId) ||
      row.kind !== expectedKind ||
      typeof row.revision !== 'number' || !Number.isInteger(row.revision) || row.revision < 0 ||
      typeof row.version !== 'number' || !Number.isInteger(row.version) || row.version < 1 ||
      !isNonEmptyString(row.status) ||
      !isPlainRecord(row.fields) ||
      !Array.isArray(row.allowedActions) ||
      !row.allowedActions.every(isNonEmptyString)
    ) {
      return { valid: false, reason: `A67 ${expectedKind} item ${index} does not match AdminRecordView.` };
    }
  }
  return { valid: true, data: raw as T };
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

export function validateLegalAssessmentPayload<T>(raw: unknown): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Legal assessment payload must be a JSON object.' };
  }
  if (!isNonEmptyString(raw.caseId) || typeof raw.revision !== 'number') {
    return { valid: false, reason: 'Legal assessment requires caseId and numeric revision.' };
  }
  if (!isNonEmptyString(raw.pinnedPhysicalReportFileId) || !isNonEmptyString(raw.pinnedPhysicalReportDigest)) {
    return { valid: false, reason: 'Legal assessment must pin physical inspection report ID and digest.' };
  }
  return { valid: true, data: raw as T };
}

export function validateReferralPayload<T>(raw: unknown): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Referral payload must be a JSON object.' };
  }
  if (!isNonEmptyString(raw.referralId) || !isNonEmptyString(raw.caseId) || !isNonEmptyString(raw.reason)) {
    return { valid: false, reason: 'Referral payload requires referralId, caseId, and reason.' };
  }
  return { valid: true, data: raw as T };
}

export function validateTranslationPayload<T>(raw: unknown): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Translation payload must be a JSON object.' };
  }
  if (!isNonEmptyString(raw.caseId) || typeof raw.revision !== 'number') {
    return { valid: false, reason: 'Translation payload requires caseId and numeric revision.' };
  }
  if (!isNonEmptyString(raw.sourceLegalEnDigest) || !isNonEmptyString(raw.sourceLegalSrDigest)) {
    return { valid: false, reason: 'Translation payload must include source EN and SR legal digests.' };
  }
  return { valid: true, data: raw as T };
}

export function validateGovernmentDecisionPayload<T>(raw: unknown): PayloadValidationResult<T> {
  if (!isPlainRecord(raw)) {
    return { valid: false, reason: 'Government decision payload must be a JSON object.' };
  }
  if (
    !isNonEmptyString(raw.decisionId) ||
    !isNonEmptyString(raw.caseId) ||
    (raw.outcome !== 'GOV_APPROVED' && raw.outcome !== 'GOV_REJECTED') ||
    !isNonEmptyString(raw.provenanceReference)
  ) {
    return {
      valid: false,
      reason: 'Government decision requires decisionId, caseId, GOV_APPROVED/GOV_REJECTED outcome, and provenanceReference.',
    };
  }
  return { valid: true, data: raw as T };
}

export function validateCompanyRegistryListPayload<T>(raw: unknown): PayloadValidationResult<T> {
  const items = Array.isArray(raw)
    ? raw
    : isPlainRecord(raw) && Array.isArray(raw.items)
      ? raw.items
      : null;
  if (!items) {
    return { valid: false, reason: 'Company registry response must be an array or { items: [] }.' };
  }
  for (const item of items) {
    if (!isPlainRecord(item) || !isNonEmptyString(item.companyId) || !isNonEmptyString(item.legalName)) {
      return { valid: false, reason: 'Each company registry entry requires companyId and legalName.' };
    }
  }
  return { valid: true, data: raw as T };
}


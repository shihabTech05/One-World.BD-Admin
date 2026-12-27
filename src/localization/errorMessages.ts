import { OwbdApiError } from '../api/client/apiClient';
import type { ConfigurationErrorCode } from '../app/configuration/env';
import type { TranslationKey } from './translations';

type TranslateFn = (key: TranslationKey) => string;

export interface LocalizedFieldError {
  field?: string;
  code: string;
  message: string;
}

/**
 * Maps environment configuration error codes to localized translation keys
 * so production fail-safe alerts render cleanly in English, Bangla, and Serbian.
 */
export function resolveConfigErrorTranslationKey(
  code: ConfigurationErrorCode | null | undefined,
): TranslationKey {
  switch (code) {
    case 'MISSING_PROD_API_URL':
      return 'errorConfigMissingProdApi';
    case 'INVALID_API_URL':
    case 'EMBEDDED_CREDENTIALS':
    case 'URL_HAS_QUERY_OR_HASH':
    case 'UNAPPROVED_API_ORIGIN':
    case 'UNAPPROVED_AUTH_ORIGIN':
      return 'errorConfigInvalidApiUrl';
    case 'CANDIDATE_ENDPOINT_FORBIDDEN':
      return 'errorConfigCandidateForbidden';
    case 'INSECURE_API_PROTOCOL':
      return 'errorConfigInsecureProtocol';
    case 'FORBIDDEN_PRIVATE_KEY':
    default:
      return 'errorConfigGeneric';
  }
}

/**
 * Maps authoritative API error codes and HTTP status codes to centralized localized
 * translation keys covering 401, 403, 404, 409, 422, 429, 5xx, network failures,
 * malformed responses, and expired/revoked sessions (V1.4/V1.5).
 */
export function resolveErrorTranslationKey(
  err: unknown,
  fallbackKey: TranslationKey = 'errorGenericRequestFailed',
): TranslationKey {
  if (err instanceof OwbdApiError) {
    const normalizedCode = err.code.trim().toUpperCase();
    switch (normalizedCode) {
      case 'INVALID_CREDENTIALS':
      case 'AUTH_INVALID_CREDENTIALS':
        return 'authInvalidCredentials';
      case 'UNAUTHENTICATED':
      case 'AUTH_REQUIRED':
      case 'TOKEN_EXPIRED':
      case 'SESSION_EXPIRED':
        return 'authSessionExpired';
      case 'SESSION_REVOKED':
      case 'STAFF_REVOKED':
      case 'TOKEN_REVOKED':
        return 'authSessionRevoked';
      case 'SESSION_INACTIVE':
      case 'AUTH_SESSION_INACTIVE':
        return 'authSessionInactive';
      case 'SESSION_MALFORMED':
      case 'INCONSISTENT_OFFICE_SCOPE':
      case 'WORKSPACE_NOT_AUTHORIZED':
      case 'IDENTITY_MISMATCH':
        return 'authSessionMalformed';
      case 'ACCOUNT_SUSPENDED':
      case 'STAFF_SUSPENDED':
        return 'authAccountSuspended';
      case 'ACCOUNT_INACTIVE':
      case 'ACCOUNT_PENDING':
        return 'authAccountInactive';
      case 'UNAUTHORIZED_STAFF':
      case 'FORBIDDEN_STAFF':
      case 'CITIZEN_IDENTITY_FORBIDDEN':
        return 'authUnauthorizedStaff';
      case 'INVALID_TOKEN_RESPONSE':
        return 'authInvalidTokenResponse';
      case 'LOGOUT_REVOCATION_FAILED':
      case 'LOGOUT_REVOCATION_UNCONFIRMED':
        return 'authLogoutServerRevocationFailed';
      case 'FORBIDDEN':
      case 'FIXTURE_AUTH_DISABLED':
      case 'INSUFFICIENT_ROLE':
      case 'OFFICE_SCOPE_FORBIDDEN':
      case 'GRANT_REVOKED':
      case 'GRANT_EXPIRED':
        return 'errorForbidden';
      case 'NOT_FOUND':
      case 'RECORD_NOT_FOUND':
        return 'errorNotFound';
      case 'REVISION_CONFLICT':
      case 'CONFLICT':
      case 'STALE_REVISION':
      case 'STALE_VERSION':
      case 'VERSION_CONFLICT':
      case 'STALE_SOURCE':
      case 'ALREADY_RECORDED':
      case 'DUPLICATE_REFERRAL':
      case 'IDEMPOTENCY_CONFLICT':
        return 'errorRevisionConflict';
      case 'VALIDATION_FAILED':
      case 'VALIDATION_ERROR':
      case 'INVALID_INPUT':
      case 'BAD_REQUEST':
      case 'INVALID_DOCUMENT_DIGEST':
        return 'errorValidationFailed';
      case 'UPLOAD_BYTES_FAILED':
      case 'DOCUMENT_INTEGRITY_FAILED':
        return 'docUploadFailed';
      case 'RATE_LIMITED':
      case 'TOO_MANY_REQUESTS':
        return 'errorRateLimited';
      case 'NETWORK_UNAVAILABLE':
      case 'NETWORK_ERROR':
        return 'errorNetworkUnavailable';
      case 'ABORTED':
      case 'REQUEST_CANCELLED':
        return 'errorRequestCancelled';
      case 'INVALID_ENVELOPE':
      case 'INVALID_RESPONSE_SCHEMA':
        return 'errorMalformedResponse';
      case 'INVALID_OPERATION_CONTRACT':
      case 'INVALID_REQUEST_CONTEXT':
        return 'errorOperationContract';
      case 'MISSING_PROD_API_URL':
        return 'errorConfigMissingProdApi';
      case 'INVALID_API_URL':
      case 'EMBEDDED_CREDENTIALS':
      case 'URL_HAS_QUERY_OR_HASH':
      case 'UNAPPROVED_API_ORIGIN':
      case 'UNAPPROVED_AUTH_ORIGIN':
      case 'UNAPPROVED_REDIRECT_ORIGIN':
        return 'errorConfigInvalidApiUrl';
      case 'CANDIDATE_ENDPOINT_FORBIDDEN':
        return 'errorConfigCandidateForbidden';
      case 'INSECURE_API_PROTOCOL':
        return 'errorConfigInsecureProtocol';
      case 'FORBIDDEN_PRIVATE_KEY':
      case 'CONFIGURATION_ERROR':
        return 'errorConfigGeneric';
      case 'SERVER_ERROR':
      case 'INTERNAL_ERROR':
      case 'SERVICE_UNAVAILABLE':
        return 'errorServerUnavailable';
      default:
        break;
    }

    if (typeof err.status === 'number') {
      if (err.status === 401) return 'authSessionExpired';
      if (err.status === 403) return 'errorForbidden';
      if (err.status === 404) return 'errorNotFound';
      if (err.status === 409) return 'errorRevisionConflict';
      if (err.status === 422 || err.status === 400) return 'errorValidationFailed';
      if (err.status === 429) return 'errorRateLimited';
      if (err.status >= 500) return 'errorServerUnavailable';
    }
  }

  return fallbackKey;
}

function resolveFieldDetailTranslationKey(detailCode: string | undefined): TranslationKey {
  const normalized = typeof detailCode === 'string' ? detailCode.trim().toUpperCase() : '';
  switch (normalized) {
    case 'REQUIRED':
    case 'MISSING_REQUIRED':
    case 'DOC_MISSING_REQUIRED':
      return 'docMissingRequired';
    case 'INVALID_FILE_TYPE':
    case 'UNSUPPORTED_MEDIA_TYPE':
      return 'docInvalidTypeError';
    case 'MAX_SIZE_EXCEEDED':
    case 'FILE_TOO_LARGE':
      return 'docMaxSizeError';
    case 'REVISION_CONFLICT':
    case 'STALE_REVISION':
    case 'CONFLICT':
      return 'errorRevisionConflict';
    case 'FORBIDDEN':
    case 'OFFICE_SCOPE_FORBIDDEN':
      return 'errorForbidden';
    case 'NOT_FOUND':
      return 'errorNotFound';
    default:
      return 'errorValidationFailed';
  }
}

/**
 * Centralized user-facing localized error resolver.
 * Maps authoritative error codes strictly to translated messages without appending
 * arbitrary backend detail strings or leaking raw JavaScript errors/stack traces.
 */
export function resolveLocalizedErrorMessage(
  err: unknown,
  t: TranslateFn,
  fallbackKey: TranslationKey = 'errorGenericRequestFailed',
): string {
  const key = resolveErrorTranslationKey(err, fallbackKey);
  return t(key);
}

/**
 * Resolves safe, localized field-specific validation feedback from structured API
 * fieldErrors/details without exposing arbitrary unlocalized backend detail strings.
 */
export function resolveLocalizedFieldErrors(
  err: unknown,
  t: TranslateFn,
): LocalizedFieldError[] {
  if (!(err instanceof OwbdApiError) || !Array.isArray(err.details) || err.details.length === 0) {
    return [];
  }

  return err.details.map((detail) => {
    const code = (detail.code || 'VALIDATION_ERROR').trim();
    const translationKey = resolveFieldDetailTranslationKey(code);
    return {
      field: detail.field?.trim() || undefined,
      code,
      message: t(translationKey),
    };
  });
}


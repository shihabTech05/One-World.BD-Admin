import { OwbdApiError } from '../api/client/apiClient';
import { sanitizeUserFacingErrorMessage } from '../api/client/runtimeValidation';
import type { ConfigurationErrorCode } from '../app/configuration/env';
import type { TranslationKey } from './translations';

type TranslateFn = (key: TranslationKey) => string;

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
      return 'errorConfigInvalidApiUrl';
    case 'CANDIDATE_ENDPOINT_FORBIDDEN':
      return 'errorConfigCandidateForbidden';
    case 'INSECURE_API_PROTOCOL':
      return 'errorConfigInsecureProtocol';
    default:
      return 'errorConfigGeneric';
  }
}

/**
 * Maps API error codes and HTTP status codes to centralized localized translation keys
 * covering 401, 403, 404, 409, 422, 429, 5xx, network failures, malformed responses,
 * and expired/revoked sessions (V1.4 Task 03 & Task 05).
 */
export function resolveErrorTranslationKey(
  err: unknown,
  fallbackKey: TranslationKey = 'errorGenericRequestFailed',
): TranslationKey {
  if (err instanceof OwbdApiError) {
    switch (err.code) {
      case 'INVALID_CREDENTIALS':
        return 'authInvalidCredentials';
      case 'UNAUTHENTICATED':
      case 'SESSION_EXPIRED':
        return 'authSessionExpired';
      case 'SESSION_REVOKED':
      case 'STAFF_REVOKED':
        return 'authSessionRevoked';
      case 'SESSION_INACTIVE':
        return 'authSessionInactive';
      case 'SESSION_MALFORMED':
      case 'INCONSISTENT_OFFICE_SCOPE':
      case 'WORKSPACE_NOT_AUTHORIZED':
        return 'authSessionMalformed';
      case 'ACCOUNT_SUSPENDED':
      case 'STAFF_SUSPENDED':
        return 'authAccountSuspended';
      case 'ACCOUNT_INACTIVE':
      case 'ACCOUNT_PENDING':
        return 'authAccountInactive';
      case 'UNAUTHORIZED_STAFF':
        return 'authUnauthorizedStaff';
      case 'INVALID_TOKEN_RESPONSE':
        return 'authInvalidTokenResponse';
      case 'LOGOUT_REVOCATION_FAILED':
      case 'LOGOUT_REVOCATION_UNCONFIRMED':
        return 'authLogoutServerRevocationFailed';
      case 'FORBIDDEN':
      case 'FIXTURE_AUTH_DISABLED':
        return 'errorForbidden';
      case 'NOT_FOUND':
        return 'errorNotFound';
      case 'REVISION_CONFLICT':
      case 'CONFLICT':
      case 'STALE_REVISION':
        return 'errorRevisionConflict';
      case 'VALIDATION_ERROR':
      case 'INVALID_INPUT':
      case 'BAD_REQUEST':
        return 'errorValidationFailed';
      case 'RATE_LIMITED':
      case 'TOO_MANY_REQUESTS':
        return 'errorRateLimited';
      case 'NETWORK_UNAVAILABLE':
        return 'errorNetworkUnavailable';
      case 'ABORTED':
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
        return 'errorConfigInvalidApiUrl';
      case 'CANDIDATE_ENDPOINT_FORBIDDEN':
        return 'errorConfigCandidateForbidden';
      case 'INSECURE_API_PROTOCOL':
        return 'errorConfigInsecureProtocol';
      case 'CONFIGURATION_ERROR':
        return 'errorConfigGeneric';
      case 'SERVER_ERROR':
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

/**
 * Centralized user-facing localized error resolver.
 * Never exposes raw technical exceptions, JavaScript error types, or stack traces.
 */
export function resolveLocalizedErrorMessage(
  err: unknown,
  t: TranslateFn,
  fallbackKey: TranslationKey = 'errorGenericRequestFailed',
): string {
  const key = resolveErrorTranslationKey(err, fallbackKey);
  const localized = t(key);

  if (err instanceof OwbdApiError && err.details && err.details.length > 0) {
    const firstSafeDetail = sanitizeUserFacingErrorMessage(err.details[0]?.message, '');
    if (firstSafeDetail) {
      return `${localized} ${firstSafeDetail}`;
    }
  }

  return localized;
}

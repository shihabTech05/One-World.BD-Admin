export type ApiDataMode = 'connected' | 'fixtures';

export type ConfigurationErrorCode =
  | 'MISSING_PROD_API_URL'
  | 'INVALID_API_URL'
  | 'EMBEDDED_CREDENTIALS'
  | 'URL_HAS_QUERY_OR_HASH'
  | 'INSECURE_API_PROTOCOL'
  | 'CANDIDATE_ENDPOINT_FORBIDDEN'
  | 'UNAPPROVED_API_ORIGIN'
  | 'UNAPPROVED_AUTH_ORIGIN'
  | 'FORBIDDEN_PRIVATE_KEY';

export interface AppEnvironmentConfig {
  apiBaseUrl: string;
  supabaseProjectRef: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  dataMode: ApiDataMode;
  officeApiSlug: 'owbd-api' | 'owbd-api-candidate';
  simulationMode: boolean;
  enableStaffDirectory?: boolean;
  corsSafeHeaders: boolean;
  isProductionBuild: boolean;
  configurationError: string | null;
  configurationErrorCode: ConfigurationErrorCode | null;
}

const DEV_CANDIDATE_API =
  'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api-candidate';
const DEV_PROJECT_REF = 'kxnwyeqyutuedowmrjll';

export const APPROVED_SUPABASE_HOST = 'kxnwyeqyutuedowmrjll.supabase.co';
export const APPROVED_PRODUCTION_HOSTS: readonly string[] = [
  APPROVED_SUPABASE_HOST,
  'api.oneworldbd.org',
  'oneworldbd.org',
  'api.oneworld.bd',
  'oneworld.bd',
];

export const APPROVED_CANDIDATE_FUNCTION_PATH = '/functions/v1/owbd-api-candidate';
export const APPROVED_CANDIDATE_API_URL =
  `https://${APPROVED_SUPABASE_HOST}${APPROVED_CANDIDATE_FUNCTION_PATH}`;

const FORBIDDEN_NON_PRODUCTION_SLUGS =
  /owbd-api-(candidate|acceptance|staging|dev|test)\b/i;

export interface RawEnvInput {
  PROD?: boolean;
  VITE_OWBD_API_BASE_URL?: string;
  VITE_OWBD_SUPABASE_PROJECT_REF?: string;
  VITE_OWBD_SUPABASE_URL?: string;
  VITE_OWBD_SUPABASE_ANON_KEY?: string;
  VITE_OWBD_DATA_MODE?: string;
  VITE_OWBD_OFFICE_CANDIDATE_MODE?: string;
  VITE_OWBD_ENABLE_STAFF_DIRECTORY?: string;
  VITE_OWBD_CORS_SAFE_HEADERS?: string;
}

export const APPROVED_SUPABASE_FUNCTION_PATH = '/functions/v1/owbd-api';
const APPROVED_SUPABASE_ORIGIN_PATH_PREFIXES = [
  '/',
  '/auth/v1',
  '/storage/v1',
  '/functions/v1/owbd-api',
];
const APPROVED_CUSTOM_API_PATH_PREFIXES = ['', '/', '/v1', '/api', '/functions/v1/owbd-api'];

/**
 * Verifies that an API, Auth, or storage endpoint URL belongs to an exact approved
 * One World.BD or project-scoped Supabase origin with standard HTTPS port and
 * approved endpoint path (D05 / D24). Unrelated functions and nonstandard ports are rejected.
 */
export function isApprovedEndpointOrigin(
  rawUrl: string,
  isProductionBuild: boolean,
): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();

    if (
      !isProductionBuild &&
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === 'localhost' || host === '127.0.0.1')
    ) {
      return true;
    }

    if (parsed.protocol !== 'https:') {
      return false;
    }

    // Standard HTTPS port only (empty or explicit 443)
    if (parsed.port !== '' && parsed.port !== '443') {
      return false;
    }

    if (!APPROVED_PRODUCTION_HOSTS.includes(host)) {
      return false;
    }

    if (isProductionBuild && host === APPROVED_SUPABASE_HOST) {
      const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
      return APPROVED_SUPABASE_ORIGIN_PATH_PREFIXES.some(
        (prefix) =>
          cleanPath === prefix ||
          (prefix !== '/' && cleanPath.startsWith(`${prefix}/`)),
      );
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Verifies full approved production API base URL including exact Edge Function path (D24).
 */
export function isApprovedProductionApiUrl(
  rawUrl: string,
  isProductionBuild = true,
): boolean {
  if (!isApprovedEndpointOrigin(rawUrl, isProductionBuild)) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (host === APPROVED_SUPABASE_HOST) {
      return cleanPath === APPROVED_SUPABASE_FUNCTION_PATH;
    }
    return APPROVED_CUSTOM_API_PATH_PREFIXES.includes(cleanPath);
  } catch {
    return false;
  }
}

function isServiceRoleJwt(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const parsed = JSON.parse(decoded) as { role?: unknown };
    return parsed?.role === 'service_role';
  } catch {
    return false;
  }
}

function hasForbiddenSupabaseSecretPrefix(value: string): boolean {
  const normalized = value.toLowerCase();
  return normalized.startsWith('sb_') && normalized.slice(3, 10) === 'secret_';
}

function validatePublicSupabaseKey(
  rawKey: string,
): { key: string; error: string | null; code: ConfigurationErrorCode | null } {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { key: '', error: null, code: null };
  }
  if (hasForbiddenSupabaseSecretPrefix(trimmed) || isServiceRoleJwt(trimmed)) {
    return {
      key: '',
      error: 'Private service-role credentials must never be configured in browser builds.',
      code: 'FORBIDDEN_PRIVATE_KEY',
    };
  }
  return { key: trimmed, error: null, code: null };
}

function resolveSupabaseOrigin(
  rawSupabaseUrl: string,
  projectRef: string,
  apiBaseUrl: string,
  isProductionBuild: boolean,
): { url: string; error: string | null; code: ConfigurationErrorCode | null } {
  const explicit = rawSupabaseUrl.trim().replace(/\/+$/, '');
  if (explicit) {
    let parsed: URL;
    try {
      parsed = new URL(explicit);
    } catch {
      return {
        url: '',
        error: 'Configured VITE_OWBD_SUPABASE_URL is not a valid absolute URL.',
        code: 'UNAPPROVED_AUTH_ORIGIN',
      };
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      return {
        url: '',
        error: 'Configured VITE_OWBD_SUPABASE_URL must not contain credentials, queries, or fragments.',
        code: 'UNAPPROVED_AUTH_ORIGIN',
      };
    }
    if (!isApprovedEndpointOrigin(parsed.origin, isProductionBuild)) {
      return {
        url: '',
        error: 'Configured authentication origin is not in the approved One World.BD allowlist.',
        code: 'UNAPPROVED_AUTH_ORIGIN',
      };
    }
    return { url: parsed.origin, error: null, code: null };
  }
  if (projectRef && /^[a-z0-9-]+$/i.test(projectRef)) {
    const derived = `https://${projectRef}.supabase.co`;
    if (isProductionBuild && !isApprovedEndpointOrigin(derived, true)) {
      return {
        url: '',
        error: 'Configured Supabase project reference is not in the approved allowlist.',
        code: 'UNAPPROVED_AUTH_ORIGIN',
      };
    }
    return { url: derived, error: null, code: null };
  }
  if (apiBaseUrl) {
    try {
      const parsed = new URL(apiBaseUrl);
      if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co')) {
        return { url: parsed.origin, error: null, code: null };
      }
    } catch {
      return { url: '', error: null, code: null };
    }
  }
  return { url: '', error: null, code: null };
}

function validateApiBaseUrl(
  rawUrl: string,
  isProductionBuild: boolean,
): { url: string; error: string | null; code: ConfigurationErrorCode | null } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return {
      url: '',
      error: isProductionBuild
        ? 'Production API endpoint is not configured. Set VITE_OWBD_API_BASE_URL to the authorized production API URL.'
        : null,
      code: isProductionBuild ? 'MISSING_PROD_API_URL' : null,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: '',
      error: 'Configured VITE_OWBD_API_BASE_URL is not a valid absolute URL.',
      code: 'INVALID_API_URL',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      url: '',
      error: 'VITE_OWBD_API_BASE_URL must not contain embedded credentials.',
      code: 'EMBEDDED_CREDENTIALS',
    };
  }

  if (parsed.search || parsed.hash) {
    return {
      url: '',
      error: 'VITE_OWBD_API_BASE_URL must not contain query strings or hash fragments.',
      code: 'URL_HAS_QUERY_OR_HASH',
    };
  }

  const isLocalDevHttp =
    !isProductionBuild &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

  if (parsed.protocol !== 'https:' && !isLocalDevHttp) {
    return {
      url: '',
      error: isProductionBuild
        ? 'Production VITE_OWBD_API_BASE_URL must use HTTPS.'
        : 'Configured VITE_OWBD_API_BASE_URL must use HTTPS (or http://localhost in development).',
      code: 'INSECURE_API_PROTOCOL',
    };
  }

  if (isProductionBuild && FORBIDDEN_NON_PRODUCTION_SLUGS.test(trimmed)) {
    return {
      url: '',
      error:
        'Production build cannot target candidate, acceptance, or staging endpoints. Configure the authorized production API URL.',
      code: 'CANDIDATE_ENDPOINT_FORBIDDEN',
    };
  }

  if (isProductionBuild && parsed.port !== '' && parsed.port !== '443') {
    return {
      url: '',
      error:
        'Production VITE_OWBD_API_BASE_URL cannot use a nonstandard port. Standard HTTPS (443) is required.',
      code: 'UNAPPROVED_API_ORIGIN',
    };
  }

  if (isProductionBuild && !isApprovedEndpointOrigin(trimmed, true)) {
    return {
      url: '',
      error:
        'Production VITE_OWBD_API_BASE_URL must target an exact approved One World.BD or authorized Supabase origin.',
      code: 'UNAPPROVED_API_ORIGIN',
    };
  }

  if (isProductionBuild && !isApprovedProductionApiUrl(trimmed, true)) {
    return {
      url: '',
      error:
        'Production VITE_OWBD_API_BASE_URL must target the exact approved /functions/v1/owbd-api function path.',
      code: 'UNAPPROVED_API_ORIGIN',
    };
  }

  return {
    url: trimmed,
    error: null,
    code: null,
  };
}

/**
 * Pure environment resolver (unit-tested for ADM-08 production safety & D04/D05 origin hardening).
 * - Production builds strictly disable fixtures, enforce approved origins, and NEVER target candidate APIs.
 * - Development builds default to isolated synthetic fixtures unless VITE_OWBD_DATA_MODE="connected".
 * - Rejects private/service-role keys in public browser variables.
 */
export function resolveAppEnvironment(raw: RawEnvInput): AppEnvironmentConfig {
  const isProductionBuild = Boolean(raw.PROD);
  const configuredBaseUrl = (raw.VITE_OWBD_API_BASE_URL ?? '').trim();
  const configuredRef = (raw.VITE_OWBD_SUPABASE_PROJECT_REF ?? '').trim();
  const configuredSupabaseUrl = (raw.VITE_OWBD_SUPABASE_URL ?? '').trim();
  const validatedAnonKey = validatePublicSupabaseKey(raw.VITE_OWBD_SUPABASE_ANON_KEY ?? '');
  const rawMode = (raw.VITE_OWBD_DATA_MODE ?? 'fixtures').trim();
  const requestedCandidateMode =
    (raw.VITE_OWBD_OFFICE_CANDIDATE_MODE ?? '').trim().toLowerCase() === 'true';
  const enableStaffDirectory =
    (raw.VITE_OWBD_ENABLE_STAFF_DIRECTORY ?? '').trim().toLowerCase() === 'true';
  const corsSafeHeaders = (raw.VITE_OWBD_CORS_SAFE_HEADERS ?? '').trim().toLowerCase() === 'true';

  if (isProductionBuild) {
    const validated = validateApiBaseUrl(configuredBaseUrl, true);
    const resolvedAuth = resolveSupabaseOrigin(
      configuredSupabaseUrl,
      configuredRef,
      validated.url,
      true,
    );
    if (enableStaffDirectory && rawMode === 'fixtures') {
      return {
        apiBaseUrl: validated.url,
        supabaseProjectRef: configuredRef,
        supabaseUrl: resolvedAuth.url,
        supabaseAnonKey: validatedAnonKey.key,
        dataMode: 'fixtures',
        officeApiSlug: 'owbd-api',
        simulationMode: false,
        enableStaffDirectory: true,
        corsSafeHeaders,
        isProductionBuild: true,
        configurationError: validatedAnonKey.error,
        configurationErrorCode: validatedAnonKey.code,
      };
    }
    const configError = validated.error ?? resolvedAuth.error ?? validatedAnonKey.error;
    const configCode = validated.code ?? resolvedAuth.code ?? validatedAnonKey.code;
    return {
      apiBaseUrl: validated.url,
      supabaseProjectRef: configuredRef,
      supabaseUrl: resolvedAuth.url,
      supabaseAnonKey: validatedAnonKey.key,
      dataMode: 'connected',
      officeApiSlug: 'owbd-api',
      simulationMode: false,
      enableStaffDirectory: false,
      corsSafeHeaders,
      isProductionBuild: true,
      configurationError: configError,
      configurationErrorCode: configCode,
    };
  }

  const dataMode: ApiDataMode = rawMode === 'connected' ? 'connected' : 'fixtures';
  const validatedDev = configuredBaseUrl
    ? validateApiBaseUrl(configuredBaseUrl, false)
    : { url: DEV_CANDIDATE_API, error: null, code: null };
  const effectiveRef = configuredRef || DEV_PROJECT_REF;
  const resolvedAuth = resolveSupabaseOrigin(
    configuredSupabaseUrl,
    effectiveRef,
    validatedDev.url,
    false,
  );
  const cleanDevBase = validatedDev.url.replace(/\/+$/, '');
  const isExactCandidate =
    cleanDevBase === APPROVED_CANDIDATE_API_URL ||
    (requestedCandidateMode && cleanDevBase === `https://${DEV_PROJECT_REF}.supabase.co${APPROVED_CANDIDATE_FUNCTION_PATH}`);
  const devError = validatedDev.error ?? resolvedAuth.error ?? validatedAnonKey.error;
  const devCode = validatedDev.code ?? resolvedAuth.code ?? validatedAnonKey.code;

  return {
    apiBaseUrl: validatedDev.url,
    supabaseProjectRef: effectiveRef,
    supabaseUrl: resolvedAuth.url,
    supabaseAnonKey: validatedAnonKey.key,
    dataMode,
    officeApiSlug: isExactCandidate ? 'owbd-api-candidate' : 'owbd-api',
    simulationMode: isExactCandidate,
    enableStaffDirectory,
    corsSafeHeaders,
    isProductionBuild: false,
    configurationError: dataMode === 'connected' ? devError : validatedAnonKey.error,
    configurationErrorCode: dataMode === 'connected' ? devCode : validatedAnonKey.code,
  };
}

/**
 * Resolves the exact authorized Office API target from environment config.
 * Production builds can NEVER select owbd-api-candidate.
 */
export function resolveOfficeApiTarget(env: AppEnvironmentConfig): {
  url: string;
  slug: 'owbd-api' | 'owbd-api-candidate';
  simulationMode: boolean;
} | null {
  if (env.configurationError || !env.supabaseUrl || !env.supabaseAnonKey) {
    return null;
  }
  const cleanSupabase = env.supabaseUrl.replace(/\/+$/, '');
  const cleanApi = env.apiBaseUrl.replace(/\/+$/, '');
  if (cleanApi === `${cleanSupabase}${APPROVED_SUPABASE_FUNCTION_PATH}`) {
    return { url: cleanSupabase, slug: 'owbd-api', simulationMode: false };
  }
  if (
    !env.isProductionBuild &&
    cleanSupabase === `https://${APPROVED_SUPABASE_HOST}` &&
    cleanApi === APPROVED_CANDIDATE_API_URL &&
    env.officeApiSlug === 'owbd-api-candidate'
  ) {
    return { url: cleanSupabase, slug: 'owbd-api-candidate', simulationMode: true };
  }
  return null;
}

let runtimeEnvOverrideForTests: AppEnvironmentConfig | null = null;

/**
 * Test-only hook allowing unit tests to exercise connected-mode paths deterministically.
 */
export function setRuntimeEnvironmentOverrideForTests(
  override: AppEnvironmentConfig | null,
): void {
  runtimeEnvOverrideForTests = override;
}

export function getAppEnvironment(): AppEnvironmentConfig {
  if (runtimeEnvOverrideForTests) {
    return runtimeEnvOverrideForTests;
  }
  return resolveAppEnvironment({
    PROD: Boolean(import.meta.env?.PROD),
    VITE_OWBD_API_BASE_URL: import.meta.env?.VITE_OWBD_API_BASE_URL as string | undefined,
    VITE_OWBD_SUPABASE_PROJECT_REF: import.meta.env?.VITE_OWBD_SUPABASE_PROJECT_REF as
      | string
      | undefined,
    VITE_OWBD_SUPABASE_URL: import.meta.env?.VITE_OWBD_SUPABASE_URL as string | undefined,
    VITE_OWBD_SUPABASE_ANON_KEY: import.meta.env?.VITE_OWBD_SUPABASE_ANON_KEY as
      | string
      | undefined,
    VITE_OWBD_DATA_MODE: import.meta.env?.VITE_OWBD_DATA_MODE as string | undefined,
    VITE_OWBD_OFFICE_CANDIDATE_MODE: import.meta.env?.VITE_OWBD_OFFICE_CANDIDATE_MODE as
      | string
      | undefined,
    VITE_OWBD_ENABLE_STAFF_DIRECTORY: import.meta.env?.VITE_OWBD_ENABLE_STAFF_DIRECTORY as
      | string
      | undefined,
    VITE_OWBD_CORS_SAFE_HEADERS: import.meta.env?.VITE_OWBD_CORS_SAFE_HEADERS as
      | string
      | undefined,
  });
}

export type ApiDataMode = 'connected' | 'fixtures';

export type ConfigurationErrorCode =
  | 'MISSING_PROD_API_URL'
  | 'INVALID_API_URL'
  | 'EMBEDDED_CREDENTIALS'
  | 'URL_HAS_QUERY_OR_HASH'
  | 'INSECURE_API_PROTOCOL'
  | 'CANDIDATE_ENDPOINT_FORBIDDEN'
  | 'FORBIDDEN_PRIVATE_KEY';

export interface AppEnvironmentConfig {
  apiBaseUrl: string;
  supabaseProjectRef: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  dataMode: ApiDataMode;
  isProductionBuild: boolean;
  configurationError: string | null;
  configurationErrorCode: ConfigurationErrorCode | null;
}

const DEV_CANDIDATE_API =
  'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api-candidate';
const DEV_PROJECT_REF = 'kxnwyeqyutuedowmrjll';

export interface RawEnvInput {
  PROD?: boolean;
  VITE_OWBD_API_BASE_URL?: string;
  VITE_OWBD_SUPABASE_PROJECT_REF?: string;
  VITE_OWBD_SUPABASE_URL?: string;
  VITE_OWBD_SUPABASE_ANON_KEY?: string;
  VITE_OWBD_DATA_MODE?: string;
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

function validatePublicSupabaseKey(
  rawKey: string,
): { key: string; error: string | null; code: ConfigurationErrorCode | null } {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { key: '', error: null, code: null };
  }
  if (/^sb_secret_/i.test(trimmed) || isServiceRoleJwt(trimmed)) {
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
): string {
  const explicit = rawSupabaseUrl.trim().replace(/\/+$/, '');
  if (explicit) {
    try {
      const parsed = new URL(explicit);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
        return parsed.origin;
      }
    } catch {
      return '';
    }
    return '';
  }
  if (projectRef && /^[a-z0-9-]+$/i.test(projectRef)) {
    return `https://${projectRef}.supabase.co`;
  }
  if (apiBaseUrl) {
    try {
      const parsed = new URL(apiBaseUrl);
      if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co')) {
        return parsed.origin;
      }
    } catch {
      return '';
    }
  }
  return '';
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

  if (isProductionBuild && /owbd-api-candidate/i.test(trimmed)) {
    return {
      url: '',
      error:
        'Production build cannot target the candidate endpoint. Configure the authorized production API URL.',
      code: 'CANDIDATE_ENDPOINT_FORBIDDEN',
    };
  }

  return {
    url: trimmed,
    error: null,
    code: null,
  };
}

/**
 * Pure environment resolver (unit-tested for ADM-08 production safety).
 * - Production builds strictly disable fixtures and NEVER silently default to the candidate API.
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

  if (isProductionBuild) {
    const validated = validateApiBaseUrl(configuredBaseUrl, true);
    const configError = validated.error ?? validatedAnonKey.error;
    const configCode = validated.code ?? validatedAnonKey.code;
    return {
      apiBaseUrl: validated.url,
      supabaseProjectRef: configuredRef,
      supabaseUrl: resolveSupabaseOrigin(configuredSupabaseUrl, configuredRef, validated.url),
      supabaseAnonKey: validatedAnonKey.key,
      dataMode: 'connected',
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
  const devError = validatedDev.error ?? validatedAnonKey.error;
  const devCode = validatedDev.code ?? validatedAnonKey.code;

  return {
    apiBaseUrl: validatedDev.url,
    supabaseProjectRef: effectiveRef,
    supabaseUrl: resolveSupabaseOrigin(configuredSupabaseUrl, effectiveRef, validatedDev.url),
    supabaseAnonKey: validatedAnonKey.key,
    dataMode,
    isProductionBuild: false,
    configurationError: dataMode === 'connected' ? devError : validatedAnonKey.error,
    configurationErrorCode: dataMode === 'connected' ? devCode : validatedAnonKey.code,
  };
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
  });
}

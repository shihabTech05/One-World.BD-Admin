export type ApiDataMode = 'connected' | 'fixtures';

export interface AppEnvironmentConfig {
  apiBaseUrl: string;
  supabaseProjectRef: string;
  dataMode: ApiDataMode;
  isProductionBuild: boolean;
  configurationError: string | null;
}

const DEV_CANDIDATE_API =
  'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api-candidate';
const DEV_PROJECT_REF = 'kxnwyeqyutuedowmrjll';

export interface RawEnvInput {
  PROD?: boolean;
  VITE_OWBD_API_BASE_URL?: string;
  VITE_OWBD_SUPABASE_PROJECT_REF?: string;
  VITE_OWBD_DATA_MODE?: string;
}

function validateApiBaseUrl(rawUrl: string, isProductionBuild: boolean): { url: string; error: string | null } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return {
      url: '',
      error: isProductionBuild
        ? 'Production API endpoint is not configured. Set VITE_OWBD_API_BASE_URL to the authorized production API URL.'
        : null,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: '',
      error: 'Configured VITE_OWBD_API_BASE_URL is not a valid absolute URL.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      url: '',
      error: 'VITE_OWBD_API_BASE_URL must not contain embedded credentials.',
    };
  }

  if (parsed.search || parsed.hash) {
    return {
      url: '',
      error: 'VITE_OWBD_API_BASE_URL must not contain query strings or hash fragments.',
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
    };
  }

  if (isProductionBuild && /owbd-api-candidate/i.test(trimmed)) {
    return {
      url: '',
      error:
        'Production build cannot target the candidate endpoint. Configure the authorized production API URL.',
    };
  }

  return {
    url: trimmed,
    error: null,
  };
}

/**
 * Pure environment resolver (unit-tested for ADM-08 production safety).
 * - Production builds strictly disable fixtures and NEVER silently default to the candidate API.
 * - Development builds default to isolated synthetic fixtures unless VITE_OWBD_DATA_MODE="connected".
 */
export function resolveAppEnvironment(raw: RawEnvInput): AppEnvironmentConfig {
  const isProductionBuild = Boolean(raw.PROD);
  const configuredBaseUrl = (raw.VITE_OWBD_API_BASE_URL ?? '').trim();
  const configuredRef = (raw.VITE_OWBD_SUPABASE_PROJECT_REF ?? '').trim();
  const rawMode = (raw.VITE_OWBD_DATA_MODE ?? 'fixtures').trim();

  if (isProductionBuild) {
    const validated = validateApiBaseUrl(configuredBaseUrl, true);
    return {
      apiBaseUrl: validated.url,
      supabaseProjectRef: configuredRef,
      dataMode: 'connected',
      isProductionBuild: true,
      configurationError: validated.error,
    };
  }

  const dataMode: ApiDataMode = rawMode === 'connected' ? 'connected' : 'fixtures';
  const validatedDev = configuredBaseUrl
    ? validateApiBaseUrl(configuredBaseUrl, false)
    : { url: DEV_CANDIDATE_API, error: null };

  return {
    apiBaseUrl: validatedDev.url,
    supabaseProjectRef: configuredRef || DEV_PROJECT_REF,
    dataMode,
    isProductionBuild: false,
    configurationError: dataMode === 'connected' ? validatedDev.error : null,
  };
}

export function getAppEnvironment(): AppEnvironmentConfig {
  return resolveAppEnvironment({
    PROD: Boolean(import.meta.env?.PROD),
    VITE_OWBD_API_BASE_URL: import.meta.env?.VITE_OWBD_API_BASE_URL as string | undefined,
    VITE_OWBD_SUPABASE_PROJECT_REF: import.meta.env?.VITE_OWBD_SUPABASE_PROJECT_REF as
      | string
      | undefined,
    VITE_OWBD_DATA_MODE: import.meta.env?.VITE_OWBD_DATA_MODE as string | undefined,
  });
}

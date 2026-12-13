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
    let configurationError: string | null = null;
    if (!configuredBaseUrl) {
      configurationError =
        'Production API endpoint is not configured. Set VITE_OWBD_API_BASE_URL to the authorized production API URL.';
    } else if (/owbd-api-candidate/i.test(configuredBaseUrl)) {
      configurationError =
        'Production build cannot target the candidate endpoint. Configure the authorized production API URL.';
    }

    return {
      apiBaseUrl: configuredBaseUrl,
      supabaseProjectRef: configuredRef,
      dataMode: 'connected',
      isProductionBuild: true,
      configurationError,
    };
  }

  const dataMode: ApiDataMode = rawMode === 'connected' ? 'connected' : 'fixtures';

  return {
    apiBaseUrl: configuredBaseUrl || DEV_CANDIDATE_API,
    supabaseProjectRef: configuredRef || DEV_PROJECT_REF,
    dataMode,
    isProductionBuild: false,
    configurationError: null,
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

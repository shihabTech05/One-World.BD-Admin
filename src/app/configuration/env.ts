export type ApiDataMode = 'connected' | 'fixtures';

export interface AppEnvironmentConfig {
  apiBaseUrl: string;
  supabaseProjectRef: string;
  dataMode: ApiDataMode;
  isProductionBuild: boolean;
}

const DEFAULT_CANDIDATE_API =
  'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api-candidate';
const DEFAULT_PROJECT_REF = 'kxnwyeqyutuedowmrjll';

export function getAppEnvironment(): AppEnvironmentConfig {
  const isProductionBuild = Boolean(import.meta.env?.PROD);
  const rawMode = (import.meta.env?.VITE_OWBD_DATA_MODE as string | undefined) ?? 'fixtures';

  // FINAL R3 Rule: No fixture fallback in production builds.
  const dataMode: ApiDataMode =
    isProductionBuild ? 'connected' : rawMode === 'connected' ? 'connected' : 'fixtures';

  return {
    apiBaseUrl:
      (import.meta.env?.VITE_OWBD_API_BASE_URL as string | undefined) || DEFAULT_CANDIDATE_API,
    supabaseProjectRef:
      (import.meta.env?.VITE_OWBD_SUPABASE_PROJECT_REF as string | undefined) ||
      DEFAULT_PROJECT_REF,
    dataMode,
    isProductionBuild,
  };
}

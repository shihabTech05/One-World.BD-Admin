/**
 * FINAL R3 OW09 (Revision V1.3) — Authoritative One World.BD Design System Tokens
 * Shared across Citizen and Admin platforms (Bangladesh Office, Serbia Office, Super Admin).
 * Primary palette: Serbian flag-inspired institutional blue (#0D3F77).
 */

export const OW09_COLORS = {
  primary: '#0D3F77',
  primaryHover: '#092D56',
  primarySelected: '#E7EEF6',
  primarySoft: '#E7EEF6',
  pageBackground: '#F5F7FA',
  surface: '#FFFFFF',
  surfaceSubtle: '#F8FAFC',
  mainText: '#172B36',
  secondaryText: '#52616B',
  border: '#DCE2E9',
  borderSubtle: '#E7ECF2',
  focus: '#0D3F77',
  danger: '#A12620',
  success: '#176747',
  warning: '#805600',
  info: '#0D3F77',
  statusNeutralBg: '#EEF2F6',
  statusSuccessBg: '#E7F4EA',
  statusWarningBg: '#FFF2D2',
  statusDangerBg: '#FDE9E7',
  // Aging policy explicit accents (SC41)
  agingOrangeText: '#9A4A00',
  agingOrangeBg: '#FFE8D1',
} as const;

export const OW09_SPACING = {
  unit: 4,
  scale: [4, 8, 12, 16, 20, 24, 32, 40, 48, 64] as const,
} as const;

export const OW09_RADIUS = {
  control: 4,
  table: 4,
  card: 8,
  dialog: 8,
} as const;

export const OW09_LAYOUT = {
  controlMinHeight: 44,
  sidebarDesktopWidth: 248,
  sidebarCollapsedWidth: 64,
  headerDesktopHeight: 64,
  headerMobileHeight: 56,
  contentMaxWidth: 1440,
  gutterDesktop: 24,
  gutterMobile: 16,
  dialogSmallMaxWidth: 440,
  dialogStandardMaxWidth: 640,
  dialogReviewMaxWidth: 960,
  floatingElevation: '0 2px 8px rgba(13,63,119,.08)',
} as const;

export type AppLocale = 'en' | 'bn-BD' | 'sr-Cyrl-RS';

export const SUPPORTED_LOCALES: readonly {
  code: AppLocale;
  displayName: string;
  shortLabel: string;
}[] = [
  { code: 'en', displayName: 'English', shortLabel: 'EN' },
  { code: 'bn-BD', displayName: 'বাংলা', shortLabel: 'বাং' },
  { code: 'sr-Cyrl-RS', displayName: 'Српски', shortLabel: 'СР' },
] as const;

export function normalizeLocale(input: string | null | undefined): AppLocale {
  if (!input) return 'en';
  const trimmed = input.trim().toLowerCase();
  if (trimmed === 'bn' || trimmed === 'bn-bd' || trimmed.startsWith('bn-')) {
    return 'bn-BD';
  }
  if (trimmed === 'sr' || trimmed === 'sr-cyrl' || trimmed === 'sr-cyrl-rs' || trimmed.startsWith('sr-')) {
    return 'sr-Cyrl-RS';
  }
  return 'en';
}

export const OW09_FONTS: Record<AppLocale, string> = {
  en: "'Poppins', 'Noto Sans', 'Noto Sans Bengali', -apple-system, BlinkMacSystemFont, sans-serif",
  'bn-BD': "'Noto Sans Bengali', 'Poppins', 'Noto Sans', -apple-system, BlinkMacSystemFont, sans-serif",
  'sr-Cyrl-RS': "'Noto Sans', 'Poppins', 'Noto Sans Bengali', -apple-system, BlinkMacSystemFont, sans-serif",
} as const;

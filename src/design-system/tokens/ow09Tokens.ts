/**
 * FINAL R3 OW09 (Revision V1.3) — Authoritative One World.BD Design System Tokens
 * Shared across Citizen and Admin platforms (Bangladesh Office, Serbia Office, Super Admin).
 * Primary palette: Serbian flag-inspired institutional blue (#0D3F77) framed inside a calm studio workspace.
 */

export const OW09_COLORS = {
  primary: '#0D3F77',
  primaryHover: '#092D56',
  primarySelected: '#E7EEF6',
  primarySoft: '#E7EEF6',
  pageBackground: '#F5F7FA',
  surface: '#FFFFFF',
  surfaceSubtle: '#F8FAFC',
  // Notebook-inspired studio workspace tokens
  studioCanvas: '#EDF2F7',
  studioTintedSurface: '#F4F7FC',
  studioTileHover: '#E9F0F8',
  studioHairline: '#E3E9F0',
  studioGuideBg: '#F1F6FD',
  studioGuideBorder: '#C7DAEE',
  studioBadgeMuted: '#EEF2F7',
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
  control: 10,
  table: 14,
  card: 16,
  dialog: 20,
  studioPanel: 20,
  studioTile: 14,
} as const;

export const OW09_LAYOUT = {
  controlMinHeight: 42,
  sidebarDesktopWidth: 268,
  sidebarCollapsedWidth: 74,
  headerDesktopHeight: 64,
  headerMobileHeight: 56,
  contentMaxWidth: 1520,
  gutterDesktop: 24,
  gutterMobile: 16,
  dialogSmallMaxWidth: 460,
  dialogStandardMaxWidth: 660,
  dialogReviewMaxWidth: 960,
  floatingElevation: '0 6px 24px rgba(15, 23, 42, 0.06)',
  cardShadow: '0 1px 3px rgba(15, 23, 42, 0.03), 0 6px 18px rgba(15, 23, 42, 0.025)',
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

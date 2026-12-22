/**
 * FINAL R3 OW09 (Revision V1.4) — Authoritative One World.BD Design System Tokens
 * Shared across Citizen and Admin platforms (Bangladesh Office, Serbia Office, Super Admin).
 * Primary palette: Soothing deep eucalyptus-teal (#2D6A6A) framed inside a calm soft-mist studio workspace.
 */

export const OW09_COLORS = {
  primary: '#2D6A6A',
  primaryHover: '#225353',
  primarySelected: '#E7F1F0',
  primarySoft: '#E7F1F0',
  pageBackground: '#F4F7F6',
  surface: '#FFFFFF',
  surfaceSubtle: '#F7FAF9',
  // Notebook-inspired soothing studio workspace tokens
  studioCanvas: '#EEF3F2',
  studioTintedSurface: '#F3F7F6',
  studioTileHover: '#E9F1F0',
  studioHairline: '#E1EAE8',
  studioGuideBg: '#ECF4F3',
  studioGuideBorder: '#C2DAD7',
  studioBadgeMuted: '#EAF0EF',
  mainText: '#1E2E2E',
  secondaryText: '#556868',
  border: '#D4E0DE',
  borderSubtle: '#E5EDEB',
  focus: '#2D6A6A',
  danger: '#A83B3B',
  success: '#266D50',
  warning: '#8A5B14',
  info: '#2D6A6A',
  statusNeutralBg: '#EEF3F2',
  statusSuccessBg: '#E9F5EE',
  statusWarningBg: '#FCF4E3',
  statusDangerBg: '#FCEEEE',
  // Aging policy explicit accents (SC41)
  agingOrangeText: '#944E17',
  agingOrangeBg: '#FCEEE0',
} as const;

export const OW09_SPACING = {
  unit: 4,
  scale: [4, 8, 12, 16, 20, 24, 32, 40, 48, 64] as const,
} as const;

/**
 * Unified semantic spacing tokens (explicit px strings).
 * Use these instead of raw numeric MUI spacing units because OW09_SPACING.unit is 4px.
 */
export const OW09_SPACE = {
  pageX: { xs: '16px', sm: '24px', lg: '32px', xl: '40px' },
  pageY: { xs: '20px', sm: '24px', lg: '32px' },
  sectionGap: '28px',
  gridGap: '20px',
  cardPad: { xs: '20px', md: '24px' },
  cardHeaderX: { xs: '20px', md: '24px' },
  cardHeaderY: { xs: '18px', md: '20px' },
  toolbarPadX: { xs: '16px', md: '24px' },
  toolbarPadY: { xs: '16px', md: '18px' },
  controlGap: '16px',
  inlineGap: '12px',
  tightGap: '8px',
  labelGap: '6px',
  cellX: '16px',
  cellEdgeX: '24px',
  cellY: '16px',
  headCellY: '14px',
  overlayX: { xs: '20px', sm: '28px' },
  overlayHeaderY: '20px',
  overlayBodyY: '24px',
  sidebarCardGap: '14px',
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
  gutterDesktop: 32,
  gutterMobile: 16,
  dialogSmallMaxWidth: 460,
  dialogStandardMaxWidth: 660,
  dialogReviewMaxWidth: 960,
  floatingElevation: '0 6px 24px rgba(30, 46, 46, 0.06)',
  cardShadow: '0 1px 3px rgba(30, 46, 46, 0.03), 0 6px 18px rgba(30, 46, 46, 0.025)',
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

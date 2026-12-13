/**
 * FINAL R3 OW09 — Authoritative One World.BD Design System Tokens
 * Shared across Citizen and Admin platforms (Bangladesh Office, Serbia Office, Super Admin).
 */

export const OW09_COLORS = {
  primary: '#0B6258',
  primaryHover: '#084B44',
  primarySoft: '#E6F2F0',
  pageBackground: '#F5F7F9',
  surface: '#FFFFFF',
  surfaceSubtle: '#F9FAFB',
  mainText: '#172B36',
  secondaryText: '#52616B',
  border: '#CBD5DC',
  borderSubtle: '#E2E8ED',
  focus: '#005FCC',
  danger: '#A12620',
  success: '#176747',
  warning: '#805600',
  statusNeutralBg: '#EEF2F5',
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
  floatingElevation: '0 2px 8px rgba(23,43,54,.08)',
} as const;

export const OW09_FONTS = {
  en: "'Poppins', 'Noto Sans Bengali', -apple-system, BlinkMacSystemFont, sans-serif",
  bn: "'Noto Sans Bengali', 'Poppins', -apple-system, BlinkMacSystemFont, sans-serif",
} as const;

export type AppLocale = 'en' | 'bn';

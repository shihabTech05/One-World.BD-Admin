import type { AdminWorkspaceId, StaffRole } from '../../api/contracts/types';
import { getRoleWorkspace } from '../../features/authentication/permissions';
import { OW09_COLORS } from './ow09Tokens';

export type WorkspaceThemeId = AdminWorkspaceId;

export interface WorkspacePalette {
  id: WorkspaceThemeId;
  primary: string;
  primaryHover: string;
  primaryRgb: string;
  primarySelected: string;
  primarySoft: string;
  primarySoftAlt: string;
  primaryTileBg: string;
  primaryTileHoverBg: string;
  primaryIconBg: string;
  primaryActiveBg: string;
  studioCanvas: string;
  studioTintedSurface: string;
  studioTileHover: string;
  studioRowHover: string;
  studioHairline: string;
  studioGuideBg: string;
  studioGuideBorder: string;
  studioActiveBorder: string;
  studioBadgeMuted: string;
  mobileAppBarBg: string;
  pageBackground: string;
  surface: string;
  surfaceSubtle: string;
  mainText: string;
  secondaryText: string;
  border: string;
  borderSubtle: string;
  inputHoverBorder: string;
  disabledBg: string;
  disabledText: string;
  tooltipBg: string;
  shadowRgb: string;
  focus: string;
  info: string;
  danger: string;
  success: string;
  warning: string;
  statusNeutralBg: string;
  statusNeutralBorder: string;
  statusNeutralDot: string;
  statusSuccessBg: string;
  statusWarningBg: string;
  statusDangerBg: string;
  agingOrangeText: string;
  agingOrangeBg: string;
}

const SHARED_SEMANTIC_TOKENS = {
  danger: OW09_COLORS.danger,
  success: OW09_COLORS.success,
  warning: OW09_COLORS.warning,
  statusSuccessBg: OW09_COLORS.statusSuccessBg,
  statusWarningBg: OW09_COLORS.statusWarningBg,
  statusDangerBg: OW09_COLORS.statusDangerBg,
  agingOrangeText: OW09_COLORS.agingOrangeText,
  agingOrangeBg: OW09_COLORS.agingOrangeBg,
} as const;

export const WORKSPACE_PALETTES: Record<WorkspaceThemeId, WorkspacePalette> = {
  bangladesh: {
    id: 'bangladesh',
    primary: OW09_COLORS.primary, // #2D6A6A — Eucalyptus Forest Teal
    primaryHover: OW09_COLORS.primaryHover, // #225353
    primaryRgb: '45, 106, 106',
    primarySelected: OW09_COLORS.primarySelected, // #E7F1F0
    primarySoft: OW09_COLORS.primarySoft, // #E7F1F0
    primarySoftAlt: '#DBEBE9',
    primaryTileBg: '#EEF6F5',
    primaryTileHoverBg: '#E3EFED',
    primaryIconBg: '#E4F0EF',
    primaryActiveBg: '#EFF6F5',
    studioCanvas: OW09_COLORS.studioCanvas, // #EEF3F2
    studioTintedSurface: OW09_COLORS.studioTintedSurface, // #F3F7F6
    studioTileHover: OW09_COLORS.studioTileHover, // #E9F1F0
    studioRowHover: '#F4F9F8',
    studioHairline: OW09_COLORS.studioHairline, // #E1EAE8
    studioGuideBg: OW09_COLORS.studioGuideBg, // #ECF4F3
    studioGuideBorder: OW09_COLORS.studioGuideBorder, // #C2DAD7
    studioActiveBorder: '#C5DDD9',
    studioBadgeMuted: OW09_COLORS.studioBadgeMuted, // #EAF0EF
    mobileAppBarBg: 'rgba(238, 243, 242, 0.92)',
    pageBackground: OW09_COLORS.pageBackground, // #F4F7F6
    surface: OW09_COLORS.surface, // #FFFFFF
    surfaceSubtle: OW09_COLORS.surfaceSubtle, // #F7FAF9
    mainText: OW09_COLORS.mainText, // #1E2E2E
    secondaryText: OW09_COLORS.secondaryText, // #556868
    border: OW09_COLORS.border, // #D4E0DE
    borderSubtle: OW09_COLORS.borderSubtle, // #E5EDEB
    inputHoverBorder: '#98B4B1',
    disabledBg: '#E5EEEC',
    disabledText: '#788C8C',
    tooltipBg: '#233838',
    shadowRgb: '30, 46, 46',
    focus: OW09_COLORS.focus, // #2D6A6A
    info: OW09_COLORS.info, // #2D6A6A
    statusNeutralBg: OW09_COLORS.statusNeutralBg, // #EEF3F2
    statusNeutralBorder: '#D5E0DE',
    statusNeutralDot: '#6A7E7E',
    ...SHARED_SEMANTIC_TOKENS,
  },
  serbia: {
    id: 'serbia',
    primary: '#284B8C', // Danube Sapphire Royal Blue
    primaryHover: '#1D386B',
    primaryRgb: '40, 75, 140',
    primarySelected: '#E6ECF7',
    primarySoft: '#E6ECF7',
    primarySoftAlt: '#D8E3F4',
    primaryTileBg: '#EDF2FA',
    primaryTileHoverBg: '#E1E9F6',
    primaryIconBg: '#E2EAF7',
    primaryActiveBg: '#EEF3FA',
    studioCanvas: '#ECEFF6',
    studioTintedSurface: '#F2F5FA',
    studioTileHover: '#E7ECF6',
    studioRowHover: '#F3F6FB',
    studioHairline: '#DEE4F0',
    studioGuideBg: '#EAF0FA',
    studioGuideBorder: '#BFCCE3',
    studioActiveBorder: '#C3D0E6',
    studioBadgeMuted: '#E9EDF5',
    mobileAppBarBg: 'rgba(236, 239, 246, 0.92)',
    pageBackground: '#F2F5FA',
    surface: '#FFFFFF',
    surfaceSubtle: '#F6F8FC',
    mainText: '#1D2436',
    secondaryText: '#505B73',
    border: '#CFD8E8',
    borderSubtle: '#E3E8F2',
    inputHoverBorder: '#94A5C4',
    disabledBg: '#E5E9F2',
    disabledText: '#738099',
    tooltipBg: '#212C45',
    shadowRgb: '29, 36, 54',
    focus: '#284B8C',
    info: '#284B8C',
    statusNeutralBg: '#ECEFF6',
    statusNeutralBorder: '#CFD8E8',
    statusNeutralDot: '#63708C',
    ...SHARED_SEMANTIC_TOKENS,
  },
  administration: {
    id: 'administration',
    primary: '#394960', // Sovereign Charcoal Slate
    primaryHover: '#283548',
    primaryRgb: '57, 73, 96',
    primarySelected: '#E8ECF2',
    primarySoft: '#E8ECF2',
    primarySoftAlt: '#DCE2EC',
    primaryTileBg: '#EEF1F6',
    primaryTileHoverBg: '#E3E8F0',
    primaryIconBg: '#E4E9F1',
    primaryActiveBg: '#F0F3F7',
    studioCanvas: '#EEEFF3',
    studioTintedSurface: '#F4F5F8',
    studioTileHover: '#EAECEF',
    studioRowHover: '#F5F6F9',
    studioHairline: '#E1E3EA',
    studioGuideBg: '#ECEEF3',
    studioGuideBorder: '#C7CDDA',
    studioActiveBorder: '#CBCFDA',
    studioBadgeMuted: '#EAECEF',
    mobileAppBarBg: 'rgba(238, 239, 243, 0.92)',
    pageBackground: '#F3F4F7',
    surface: '#FFFFFF',
    surfaceSubtle: '#F7F8FA',
    mainText: '#20242C',
    secondaryText: '#565D6B',
    border: '#D4D8E1',
    borderSubtle: '#E6E9EF',
    inputHoverBorder: '#9CA4B4',
    disabledBg: '#E7E9EE',
    disabledText: '#787F8C',
    tooltipBg: '#252B36',
    shadowRgb: '32, 36, 44',
    focus: '#394960',
    info: '#394960',
    statusNeutralBg: '#EEEFF3',
    statusNeutralBorder: '#D4D8E1',
    statusNeutralDot: '#6A7180',
    ...SHARED_SEMANTIC_TOKENS,
  },
};

export function resolveWorkspacePalette(workspace?: WorkspaceThemeId | null): WorkspacePalette {
  if (workspace === 'serbia') return WORKSPACE_PALETTES.serbia;
  if (workspace === 'administration') return WORKSPACE_PALETTES.administration;
  return WORKSPACE_PALETTES.bangladesh;
}

export function resolveEffectiveWorkspaceTheme(options: {
  pathname?: string | null;
  activeWorkspace?: AdminWorkspaceId | null;
  activeRole?: StaffRole | null;
}): WorkspaceThemeId {
  const path = options.pathname ?? '';
  if (path.startsWith('/login') || path.startsWith('/unauthorized')) return 'bangladesh';
  if (path.startsWith('/serbia')) return 'serbia';
  if (path.startsWith('/administration')) return 'administration';
  if (path.startsWith('/bangladesh')) return 'bangladesh';
  if (options.activeWorkspace) return options.activeWorkspace;
  if (options.activeRole) return getRoleWorkspace(options.activeRole);
  return 'bangladesh';
}

export const OW09_VAR = {
  primary: 'var(--ow-primary, #2D6A6A)',
  primaryHover: 'var(--ow-primary-hover, #225353)',
  primarySelected: 'var(--ow-primary-selected, #E7F1F0)',
  primarySoft: 'var(--ow-primary-soft, #E7F1F0)',
  primarySoftAlt: 'var(--ow-primary-soft-alt, #DBEBE9)',
  primaryTileBg: 'var(--ow-primary-tile-bg, #EEF6F5)',
  primaryTileHoverBg: 'var(--ow-primary-tile-hover-bg, #E3EFED)',
  primaryIconBg: 'var(--ow-primary-icon-bg, #E4F0EF)',
  primaryActiveBg: 'var(--ow-primary-active-bg, #EFF6F5)',
  studioCanvas: 'var(--ow-studio-canvas, #EEF3F2)',
  studioTintedSurface: 'var(--ow-studio-tinted-surface, #F3F7F6)',
  studioTileHover: 'var(--ow-studio-tile-hover, #E9F1F0)',
  studioRowHover: 'var(--ow-studio-row-hover, #F4F9F8)',
  studioHairline: 'var(--ow-studio-hairline, #E1EAE8)',
  studioGuideBg: 'var(--ow-studio-guide-bg, #ECF4F3)',
  studioGuideBorder: 'var(--ow-studio-guide-border, #C2DAD7)',
  studioActiveBorder: 'var(--ow-studio-active-border, #C5DDD9)',
  studioBadgeMuted: 'var(--ow-studio-badge-muted, #EAF0EF)',
  mobileAppBarBg: 'var(--ow-mobile-appbar-bg, rgba(238, 243, 242, 0.92))',
  pageBackground: 'var(--ow-page-background, #F4F7F6)',
  surface: 'var(--ow-surface, #FFFFFF)',
  surfaceSubtle: 'var(--ow-surface-subtle, #F7FAF9)',
  mainText: 'var(--ow-main-text, #1E2E2E)',
  secondaryText: 'var(--ow-secondary-text, #556868)',
  border: 'var(--ow-border, #D4E0DE)',
  borderSubtle: 'var(--ow-border-subtle, #E5EDEB)',
  statusNeutralBg: 'var(--ow-status-neutral-bg, #EEF3F2)',
  statusNeutralBorder: 'var(--ow-status-neutral-border, #D5E0DE)',
  statusNeutralDot: 'var(--ow-status-neutral-dot, #6A7E7E)',
  focus: 'var(--ow-focus, #2D6A6A)',
  floatingElevation: 'var(--ow-floating-elevation, 0 6px 24px rgba(30, 46, 46, 0.06))',
  cardShadow: 'var(--ow-card-shadow, 0 1px 3px rgba(30, 46, 46, 0.03), 0 6px 18px rgba(30, 46, 46, 0.025))',
  activeCardShadow: 'var(--ow-active-card-shadow, 0 4px 16px rgba(45, 106, 106, 0.12))',
  ctaShadow: 'var(--ow-cta-shadow, 0 6px 16px rgba(45, 106, 106, 0.22))',
  ctaShadowHover: 'var(--ow-cta-shadow-hover, 0 8px 20px rgba(45, 106, 106, 0.28))',
  menuShadow: 'var(--ow-menu-shadow, 0 16px 36px rgba(30, 46, 46, 0.16))',
} as const;

export function getWorkspaceCssVariableMap(palette: WorkspacePalette): Record<string, string> {
  return {
    '--ow-primary': palette.primary,
    '--ow-primary-hover': palette.primaryHover,
    '--ow-primary-rgb': palette.primaryRgb,
    '--ow-primary-selected': palette.primarySelected,
    '--ow-primary-soft': palette.primarySoft,
    '--ow-primary-soft-alt': palette.primarySoftAlt,
    '--ow-primary-tile-bg': palette.primaryTileBg,
    '--ow-primary-tile-hover-bg': palette.primaryTileHoverBg,
    '--ow-primary-icon-bg': palette.primaryIconBg,
    '--ow-primary-active-bg': palette.primaryActiveBg,
    '--ow-studio-canvas': palette.studioCanvas,
    '--ow-studio-tinted-surface': palette.studioTintedSurface,
    '--ow-studio-tile-hover': palette.studioTileHover,
    '--ow-studio-row-hover': palette.studioRowHover,
    '--ow-studio-hairline': palette.studioHairline,
    '--ow-studio-guide-bg': palette.studioGuideBg,
    '--ow-studio-guide-border': palette.studioGuideBorder,
    '--ow-studio-active-border': palette.studioActiveBorder,
    '--ow-studio-badge-muted': palette.studioBadgeMuted,
    '--ow-mobile-appbar-bg': palette.mobileAppBarBg,
    '--ow-page-background': palette.pageBackground,
    '--ow-surface': palette.surface,
    '--ow-surface-subtle': palette.surfaceSubtle,
    '--ow-main-text': palette.mainText,
    '--ow-secondary-text': palette.secondaryText,
    '--ow-border': palette.border,
    '--ow-border-subtle': palette.borderSubtle,
    '--ow-status-neutral-bg': palette.statusNeutralBg,
    '--ow-status-neutral-border': palette.statusNeutralBorder,
    '--ow-status-neutral-dot': palette.statusNeutralDot,
    '--ow-focus': palette.focus,
    '--ow-floating-elevation': `0 6px 24px rgba(${palette.shadowRgb}, 0.06)`,
    '--ow-card-shadow': `0 1px 3px rgba(${palette.shadowRgb}, 0.03), 0 6px 18px rgba(${palette.shadowRgb}, 0.025)`,
    '--ow-active-card-shadow': `0 4px 16px rgba(${palette.primaryRgb}, 0.12)`,
    '--ow-cta-shadow': `0 6px 16px rgba(${palette.primaryRgb}, 0.22)`,
    '--ow-cta-shadow-hover': `0 8px 20px rgba(${palette.primaryRgb}, 0.28)`,
    '--ow-menu-shadow': `0 16px 36px rgba(${palette.shadowRgb}, 0.16)`,
  };
}

function parseHexChannel(hex: string, offset: number): number {
  const srgb = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function getRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseHexChannel(clean, 0);
  const g = parseHexChannel(clean, 2);
  const b = parseHexChannel(clean, 4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

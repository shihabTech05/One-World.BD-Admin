import { createTheme, type Theme } from '@mui/material/styles';
import {
  normalizeLocale,
  OW09_FONTS,
  OW09_LAYOUT,
  OW09_RADIUS,
  OW09_SPACE,
  OW09_SPACING,
  type AppLocale,
} from '../tokens/ow09Tokens';
import {
  resolveWorkspacePalette,
  type WorkspaceThemeId,
} from '../tokens/workspaceThemes';

/**
 * Centralized One World.BD Material UI theme (FINAL R3 OW09 — Country-Aware Studio Palette).
 * Supports distinct studio palettes per country office:
 * - Bangladesh Office: deep calm eucalyptus-teal (#2D6A6A) on misty jade studio canvas (#EEF3F2).
 * - Serbia Office: Danube sapphire-indigo (#284B8C) on cool slate-blue studio canvas (#ECEFF6).
 * - Administration: sovereign charcoal slate (#394960) on soft dove canvas (#EEEFF3).
 */
export function createOwbdTheme(
  locale: AppLocale | string,
  workspace: WorkspaceThemeId = 'bangladesh',
): Theme {
  const fontFamily = OW09_FONTS[normalizeLocale(locale)];
  const p = resolveWorkspacePalette(workspace);
  const floatingElevation = `0 6px 24px rgba(${p.shadowRgb}, 0.06)`;
  const cardShadow = `0 1px 3px rgba(${p.shadowRgb}, 0.03), 0 6px 18px rgba(${p.shadowRgb}, 0.025)`;

  return createTheme({
    spacing: OW09_SPACING.unit,
    shape: {
      borderRadius: OW09_RADIUS.control,
    },
    breakpoints: {
      values: {
        xs: 0,
        sm: 600,
        md: 768,
        lg: 1024,
        xl: 1440,
      },
    },
    palette: {
      mode: 'light',
      primary: {
        main: p.primary,
        dark: p.primaryHover,
        light: p.primarySoft,
        contrastText: '#FFFFFF',
      },
      error: {
        main: p.danger,
        light: p.statusDangerBg,
        contrastText: '#FFFFFF',
      },
      success: {
        main: p.success,
        light: p.statusSuccessBg,
        contrastText: '#FFFFFF',
      },
      warning: {
        main: p.warning,
        light: p.statusWarningBg,
        contrastText: '#FFFFFF',
      },
      info: {
        main: p.info,
        light: p.primarySelected,
        contrastText: '#FFFFFF',
      },
      background: {
        default: p.studioCanvas,
        paper: p.surface,
      },
      text: {
        primary: p.mainText,
        secondary: p.secondaryText,
      },
      divider: p.studioHairline,
    },
    typography: {
      fontFamily,
      fontSize: 16,
      htmlFontSize: 16,
      h1: {
        fontSize: '1.625rem',
        lineHeight: '2.125rem',
        fontWeight: 600,
        color: p.mainText,
        letterSpacing: '-0.02em',
        '@media (max-width:767.95px)': {
          fontSize: '1.375rem',
          lineHeight: '1.875rem',
        },
      },
      h2: {
        fontSize: '1.25rem',
        lineHeight: '1.75rem',
        fontWeight: 600,
        letterSpacing: '-0.015em',
        color: p.mainText,
      },
      h3: {
        fontSize: '1.0625rem',
        lineHeight: '1.5rem',
        fontWeight: 600,
        letterSpacing: '-0.01em',
        color: p.mainText,
      },
      h6: {
        fontSize: '1rem',
        lineHeight: '1.45rem',
        fontWeight: 600,
        color: p.mainText,
      },
      subtitle1: {
        fontSize: '0.9375rem',
        lineHeight: '1.4rem',
        fontWeight: 600,
        color: p.mainText,
      },
      subtitle2: {
        fontSize: '0.8125rem',
        lineHeight: '1.2rem',
        fontWeight: 600,
        color: p.mainText,
      },
      body1: {
        fontSize: '0.9375rem',
        lineHeight: '1.45rem',
        fontWeight: 400,
        color: p.mainText,
      },
      body2: {
        fontSize: '0.84375rem',
        lineHeight: '1.3rem',
        fontWeight: 400,
        color: p.secondaryText,
      },
      caption: {
        fontSize: '0.8125rem',
        lineHeight: '1.2rem',
        fontWeight: 400,
        color: p.secondaryText,
      },
      button: {
        fontSize: '0.875rem',
        lineHeight: '1.25rem',
        fontWeight: 500,
        textTransform: 'none',
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: p.studioCanvas,
            color: p.mainText,
            fontFamily,
            fontSize: '15px',
            lineHeight: '22px',
            WebkitFontSmoothing: 'antialiased',
          },
          '*:focus-visible': {
            outline: `2px solid ${p.focus}`,
            outlineOffset: '2px',
          },
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
        },
        styleOverrides: {
          root: {
            minHeight: OW09_LAYOUT.controlMinHeight,
            borderRadius: OW09_RADIUS.control,
            paddingLeft: 16,
            paddingRight: 16,
            whiteSpace: 'nowrap',
            fontWeight: 500,
            transition: 'background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease',
            '&:focus-visible': {
              outline: `2px solid ${p.focus}`,
              outlineOffset: '2px',
            },
          },
          sizeSmall: {
            minHeight: 36,
            paddingLeft: 12,
            paddingRight: 12,
            fontSize: '0.8125rem',
          },
          contained: {
            '&.MuiButton-colorPrimary:not(.Mui-disabled)': {
              backgroundColor: p.primary,
              color: '#FFFFFF',
              '&:hover': {
                backgroundColor: p.primaryHover,
                boxShadow: `0 2px 8px rgba(${p.primaryRgb}, 0.22)`,
              },
            },
            '&.Mui-disabled': {
              backgroundColor: p.disabledBg,
              color: p.disabledText,
              border: `1px solid ${p.studioHairline}`,
            },
          },
          outlined: {
            borderColor: p.border,
            color: p.mainText,
            backgroundColor: p.surface,
            '&:hover': {
              borderColor: p.primary,
              backgroundColor: p.studioTintedSurface,
            },
            '&.Mui-disabled': {
              backgroundColor: p.surfaceSubtle,
              borderColor: p.borderSubtle,
              color: p.secondaryText,
            },
          },
          text: {
            '&:hover': {
              backgroundColor: p.studioTintedSurface,
            },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            minWidth: 40,
            minHeight: 40,
            borderRadius: OW09_RADIUS.control,
            transition: 'background-color 140ms ease',
            '&:hover': {
              backgroundColor: p.studioTintedSurface,
            },
            '&:focus-visible': {
              outline: `2px solid ${p.focus}`,
              outlineOffset: '2px',
            },
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            minHeight: OW09_LAYOUT.controlMinHeight,
            borderRadius: OW09_RADIUS.control,
            backgroundColor: p.surface,
            fontSize: '0.9375rem',
            lineHeight: '1.4rem',
            transition: 'border-color 140ms ease, box-shadow 140ms ease',
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: p.border,
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: p.inputHoverBorder,
            },
            '&.Mui-focused': {
              boxShadow: `0 0 0 3px rgba(${p.primaryRgb}, 0.12)`,
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: p.focus,
              borderWidth: '1.5px',
            },
            '&.Mui-error .MuiOutlinedInput-notchedOutline': {
              borderColor: p.danger,
            },
            '&.Mui-disabled': {
              backgroundColor: p.studioTintedSurface,
            },
          },
          input: {
            padding: '10px 14px',
          },
        },
      },
      MuiFormLabel: {
        styleOverrides: {
          root: {
            fontSize: '0.8125rem',
            lineHeight: '1.2rem',
            fontWeight: 600,
            color: p.mainText,
          },
        },
      },
      MuiFormHelperText: {
        styleOverrides: {
          root: {
            fontSize: '0.8125rem',
            lineHeight: '1.2rem',
            marginLeft: 0,
            marginTop: 5,
            color: p.secondaryText,
            '&.Mui-error': {
              color: p.danger,
            },
          },
        },
      },
      MuiCard: {
        defaultProps: {
          elevation: 0,
        },
        styleOverrides: {
          root: {
            borderRadius: OW09_RADIUS.card,
            border: `1px solid ${p.studioHairline}`,
            backgroundColor: p.surface,
            boxShadow: cardShadow,
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          rounded: {
            borderRadius: OW09_RADIUS.card,
          },
          elevation1: {
            boxShadow: floatingElevation,
          },
          elevation2: {
            boxShadow: floatingElevation,
          },
          elevation8: {
            boxShadow: `0 12px 36px rgba(${p.shadowRgb}, 0.10)`,
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: OW09_RADIUS.dialog,
            boxShadow: `0 16px 48px rgba(${p.shadowRgb}, 0.14)`,
            border: `1px solid ${p.studioHairline}`,
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            padding: `${OW09_SPACE.cellY} ${OW09_SPACE.cellX}`,
            borderBottom: `1px solid ${p.studioHairline}`,
            borderRight: 'none',
            borderLeft: 'none',
            fontSize: '0.9375rem',
            lineHeight: '1.4rem',
            color: p.mainText,
          },
          head: {
            fontSize: '0.8125rem',
            lineHeight: '1.2rem',
            fontWeight: 600,
            color: p.secondaryText,
            backgroundColor: p.studioTintedSurface,
            borderBottom: `1px solid ${p.studioHairline}`,
            whiteSpace: 'nowrap',
            paddingTop: OW09_SPACE.headCellY,
            paddingBottom: OW09_SPACE.headCellY,
          },
        },
      },
      MuiLink: {
        styleOverrides: {
          root: {
            color: p.primary,
            textDecorationColor: `rgba(${p.primaryRgb}, 0.35)`,
            '&:hover': {
              color: p.primaryHover,
              textDecorationColor: p.primaryHover,
            },
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          root: {
            minHeight: 44,
          },
          indicator: {
            backgroundColor: p.primary,
            height: 2.5,
            borderRadius: '2px 2px 0 0',
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: 42,
            minWidth: 'auto',
            padding: '10px 14px',
            borderRadius: `${OW09_RADIUS.control}px ${OW09_RADIUS.control}px 0 0`,
            textTransform: 'none',
            fontSize: '0.8125rem',
            fontWeight: 500,
            color: p.secondaryText,
            '&:hover': {
              color: p.mainText,
              backgroundColor: p.studioTintedSurface,
            },
            '&.Mui-selected': {
              color: p.primary,
              fontWeight: 600,
            },
          },
        },
      },
      MuiCheckbox: {
        styleOverrides: {
          root: {
            color: p.secondaryText,
            '&.Mui-checked': {
              color: p.primary,
            },
          },
        },
      },
      MuiRadio: {
        styleOverrides: {
          root: {
            color: p.secondaryText,
            '&.Mui-checked': {
              color: p.primary,
            },
          },
        },
      },
      MuiSwitch: {
        styleOverrides: {
          root: {
            padding: 8,
            '& .MuiSwitch-switchBase': {
              '&.Mui-checked': {
                color: '#FFFFFF',
                '& + .MuiSwitch-track': {
                  backgroundColor: p.primary,
                  opacity: 1,
                },
              },
              '&.Mui-focusVisible': {
                outline: `2px solid ${p.focus}`,
                outlineOffset: '2px',
              },
            },
          },
          track: {
            borderRadius: 12,
            backgroundColor: p.border,
            opacity: 1,
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 14,
            border: `1px solid ${p.studioHairline}`,
            boxShadow: `0 10px 30px rgba(${p.shadowRgb}, 0.10)`,
            marginTop: 6,
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            minHeight: 40,
            borderRadius: 8,
            marginLeft: 6,
            marginRight: 6,
            fontSize: '0.875rem',
            '&.Mui-selected': {
              backgroundColor: p.primarySelected,
              color: p.primary,
              fontWeight: 600,
              '&:hover': {
                backgroundColor: p.primarySelected,
              },
            },
          },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: OW09_RADIUS.control,
            '&.Mui-selected': {
              backgroundColor: p.primarySelected,
              color: p.primary,
              '&:hover': {
                backgroundColor: p.primarySelected,
              },
            },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            fontSize: '0.8125rem',
            lineHeight: '1.2rem',
            fontWeight: 500,
            borderRadius: 8,
          },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            padding: '10px 16px',
            fontSize: '0.875rem',
            lineHeight: '1.35rem',
            alignItems: 'center',
            '&.MuiAlert-standardInfo': {
              backgroundColor: p.studioGuideBg,
              color: p.mainText,
              border: `1px solid ${p.studioGuideBorder}`,
              '& .MuiAlert-icon': {
                color: p.primary,
              },
            },
            '&.MuiAlert-standardWarning': {
              backgroundColor: p.statusWarningBg,
              border: '1px solid #EED8A8',
            },
            '&.MuiAlert-standardSuccess': {
              backgroundColor: p.statusSuccessBg,
              border: '1px solid #C5E2D1',
            },
            '&.MuiAlert-standardError': {
              backgroundColor: p.statusDangerBg,
              border: '1px solid #EBC8C8',
            },
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: p.tooltipBg,
            borderRadius: 8,
            fontSize: '0.8125rem',
            padding: '6px 10px',
          },
        },
      },
    },
  });
}

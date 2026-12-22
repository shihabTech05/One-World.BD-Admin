import { createTheme, type Theme } from '@mui/material/styles';
import {
  normalizeLocale,
  OW09_COLORS,
  OW09_FONTS,
  OW09_LAYOUT,
  OW09_RADIUS,
  OW09_SPACE,
  OW09_SPACING,
  type AppLocale,
} from '../tokens/ow09Tokens';

/**
 * Centralized One World.BD Material UI theme (FINAL R3 OW09 — Soothing Studio Palette).
 * Deep calm eucalyptus-teal (#2D6A6A) paired with a restful soft-mist studio surface aesthetic.
 */
export function createOwbdTheme(locale: AppLocale | string): Theme {
  const fontFamily = OW09_FONTS[normalizeLocale(locale)];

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
        main: OW09_COLORS.primary,
        dark: OW09_COLORS.primaryHover,
        light: OW09_COLORS.primarySoft,
        contrastText: '#FFFFFF',
      },
      error: {
        main: OW09_COLORS.danger,
        light: OW09_COLORS.statusDangerBg,
        contrastText: '#FFFFFF',
      },
      success: {
        main: OW09_COLORS.success,
        light: OW09_COLORS.statusSuccessBg,
        contrastText: '#FFFFFF',
      },
      warning: {
        main: OW09_COLORS.warning,
        light: OW09_COLORS.statusWarningBg,
        contrastText: '#FFFFFF',
      },
      info: {
        main: OW09_COLORS.info,
        light: OW09_COLORS.primarySelected,
        contrastText: '#FFFFFF',
      },
      background: {
        default: OW09_COLORS.studioCanvas,
        paper: OW09_COLORS.surface,
      },
      text: {
        primary: OW09_COLORS.mainText,
        secondary: OW09_COLORS.secondaryText,
      },
      divider: OW09_COLORS.studioHairline,
    },
    typography: {
      fontFamily,
      fontSize: 16,
      htmlFontSize: 16,
      h1: {
        fontSize: '1.625rem', // 26px crisp desktop page title
        lineHeight: '2.125rem',
        fontWeight: 600,
        color: OW09_COLORS.mainText,
        letterSpacing: '-0.02em',
        '@media (max-width:767.95px)': {
          fontSize: '1.375rem',
          lineHeight: '1.875rem',
        },
      },
      h2: {
        fontSize: '1.25rem', // 20px section title
        lineHeight: '1.75rem',
        fontWeight: 600,
        letterSpacing: '-0.015em',
        color: OW09_COLORS.mainText,
      },
      h3: {
        fontSize: '1.0625rem', // 17px card/group title
        lineHeight: '1.5rem',
        fontWeight: 600,
        letterSpacing: '-0.01em',
        color: OW09_COLORS.mainText,
      },
      h6: {
        fontSize: '1rem',
        lineHeight: '1.45rem',
        fontWeight: 600,
        color: OW09_COLORS.mainText,
      },
      subtitle1: {
        fontSize: '0.9375rem',
        lineHeight: '1.4rem',
        fontWeight: 600,
        color: OW09_COLORS.mainText,
      },
      subtitle2: {
        fontSize: '0.8125rem',
        lineHeight: '1.2rem',
        fontWeight: 600,
        color: OW09_COLORS.mainText,
      },
      body1: {
        fontSize: '0.9375rem',
        lineHeight: '1.45rem',
        fontWeight: 400,
        color: OW09_COLORS.mainText,
      },
      body2: {
        fontSize: '0.84375rem',
        lineHeight: '1.3rem',
        fontWeight: 400,
        color: OW09_COLORS.secondaryText,
      },
      caption: {
        fontSize: '0.8125rem',
        lineHeight: '1.2rem',
        fontWeight: 400,
        color: OW09_COLORS.secondaryText,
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
            backgroundColor: OW09_COLORS.studioCanvas,
            color: OW09_COLORS.mainText,
            fontFamily,
            fontSize: '15px',
            lineHeight: '22px',
            WebkitFontSmoothing: 'antialiased',
          },
          '*:focus-visible': {
            outline: `2px solid ${OW09_COLORS.focus}`,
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
              outline: `2px solid ${OW09_COLORS.focus}`,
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
              backgroundColor: OW09_COLORS.primary,
              color: '#FFFFFF',
              '&:hover': {
                backgroundColor: OW09_COLORS.primaryHover,
                boxShadow: '0 2px 8px rgba(45, 106, 106, 0.22)',
              },
            },
            '&.Mui-disabled': {
              backgroundColor: '#E5EEEC',
              color: '#788C8C',
              border: `1px solid ${OW09_COLORS.studioHairline}`,
            },
          },
          outlined: {
            borderColor: OW09_COLORS.border,
            color: OW09_COLORS.mainText,
            backgroundColor: OW09_COLORS.surface,
            '&:hover': {
              borderColor: OW09_COLORS.primary,
              backgroundColor: OW09_COLORS.studioTintedSurface,
            },
            '&.Mui-disabled': {
              backgroundColor: OW09_COLORS.surfaceSubtle,
              borderColor: OW09_COLORS.borderSubtle,
              color: OW09_COLORS.secondaryText,
            },
          },
          text: {
            '&:hover': {
              backgroundColor: OW09_COLORS.studioTintedSurface,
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
              backgroundColor: OW09_COLORS.studioTintedSurface,
            },
            '&:focus-visible': {
              outline: `2px solid ${OW09_COLORS.focus}`,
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
            backgroundColor: OW09_COLORS.surface,
            fontSize: '0.9375rem',
            lineHeight: '1.4rem',
            transition: 'border-color 140ms ease, box-shadow 140ms ease',
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: OW09_COLORS.border,
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: '#98B4B1',
            },
            '&.Mui-focused': {
              boxShadow: '0 0 0 3px rgba(45, 106, 106, 0.12)',
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: OW09_COLORS.focus,
              borderWidth: '1.5px',
            },
            '&.Mui-error .MuiOutlinedInput-notchedOutline': {
              borderColor: OW09_COLORS.danger,
            },
            '&.Mui-disabled': {
              backgroundColor: OW09_COLORS.studioTintedSurface,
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
            color: OW09_COLORS.mainText,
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
            color: OW09_COLORS.secondaryText,
            '&.Mui-error': {
              color: OW09_COLORS.danger,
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
            border: `1px solid ${OW09_COLORS.studioHairline}`,
            backgroundColor: OW09_COLORS.surface,
            boxShadow: OW09_LAYOUT.cardShadow,
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          rounded: {
            borderRadius: OW09_RADIUS.card,
          },
          elevation1: {
            boxShadow: OW09_LAYOUT.floatingElevation,
          },
          elevation2: {
            boxShadow: OW09_LAYOUT.floatingElevation,
          },
          elevation8: {
            boxShadow: '0 12px 36px rgba(30, 46, 46, 0.10)',
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: OW09_RADIUS.dialog,
            boxShadow: '0 16px 48px rgba(30, 46, 46, 0.14)',
            border: `1px solid ${OW09_COLORS.studioHairline}`,
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            padding: `${OW09_SPACE.cellY} ${OW09_SPACE.cellX}`,
            borderBottom: `1px solid ${OW09_COLORS.studioHairline}`,
            borderRight: 'none',
            borderLeft: 'none',
            fontSize: '0.9375rem',
            lineHeight: '1.4rem',
            color: OW09_COLORS.mainText,
          },
          head: {
            fontSize: '0.8125rem',
            lineHeight: '1.2rem',
            fontWeight: 600,
            color: OW09_COLORS.secondaryText,
            backgroundColor: OW09_COLORS.studioTintedSurface,
            borderBottom: `1px solid ${OW09_COLORS.studioHairline}`,
            whiteSpace: 'nowrap',
            paddingTop: OW09_SPACE.headCellY,
            paddingBottom: OW09_SPACE.headCellY,
          },
        },
      },
      MuiLink: {
        styleOverrides: {
          root: {
            color: OW09_COLORS.primary,
            textDecorationColor: 'rgba(45, 106, 106, 0.35)',
            '&:hover': {
              color: OW09_COLORS.primaryHover,
              textDecorationColor: OW09_COLORS.primaryHover,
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
            backgroundColor: OW09_COLORS.primary,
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
            color: OW09_COLORS.secondaryText,
            '&:hover': {
              color: OW09_COLORS.mainText,
              backgroundColor: OW09_COLORS.studioTintedSurface,
            },
            '&.Mui-selected': {
              color: OW09_COLORS.primary,
              fontWeight: 600,
            },
          },
        },
      },
      MuiCheckbox: {
        styleOverrides: {
          root: {
            color: OW09_COLORS.secondaryText,
            '&.Mui-checked': {
              color: OW09_COLORS.primary,
            },
          },
        },
      },
      MuiRadio: {
        styleOverrides: {
          root: {
            color: OW09_COLORS.secondaryText,
            '&.Mui-checked': {
              color: OW09_COLORS.primary,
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
                  backgroundColor: OW09_COLORS.primary,
                  opacity: 1,
                },
              },
              '&.Mui-focusVisible': {
                outline: `2px solid ${OW09_COLORS.focus}`,
                outlineOffset: '2px',
              },
            },
          },
          track: {
            borderRadius: 12,
            backgroundColor: OW09_COLORS.border,
            opacity: 1,
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 14,
            border: `1px solid ${OW09_COLORS.studioHairline}`,
            boxShadow: '0 10px 30px rgba(30, 46, 46, 0.10)',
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
              backgroundColor: OW09_COLORS.primarySelected,
              color: OW09_COLORS.primary,
              fontWeight: 600,
              '&:hover': {
                backgroundColor: OW09_COLORS.primarySelected,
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
              backgroundColor: OW09_COLORS.primarySelected,
              color: OW09_COLORS.primary,
              '&:hover': {
                backgroundColor: OW09_COLORS.primarySelected,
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
              backgroundColor: OW09_COLORS.studioGuideBg,
              color: OW09_COLORS.mainText,
              border: `1px solid ${OW09_COLORS.studioGuideBorder}`,
              '& .MuiAlert-icon': {
                color: OW09_COLORS.primary,
              },
            },
            '&.MuiAlert-standardWarning': {
              backgroundColor: OW09_COLORS.statusWarningBg,
              border: '1px solid #EED8A8',
            },
            '&.MuiAlert-standardSuccess': {
              backgroundColor: OW09_COLORS.statusSuccessBg,
              border: '1px solid #C5E2D1',
            },
            '&.MuiAlert-standardError': {
              backgroundColor: OW09_COLORS.statusDangerBg,
              border: '1px solid #EBC8C8',
            },
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: '#233838',
            borderRadius: 8,
            fontSize: '0.8125rem',
            padding: '6px 10px',
          },
        },
      },
    },
  });
}

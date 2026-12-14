import { createTheme, type Theme } from '@mui/material/styles';
import {
  normalizeLocale,
  OW09_COLORS,
  OW09_FONTS,
  OW09_LAYOUT,
  OW09_RADIUS,
  OW09_SPACING,
  type AppLocale,
} from '../tokens/ow09Tokens';

/**
 * Centralized One World.BD Material UI theme (FINAL R3 OW09 — Revision V1.3).
 * One unified Serbian-blue theme shared across Citizen and Admin workspaces.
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
        default: OW09_COLORS.pageBackground,
        paper: OW09_COLORS.surface,
      },
      text: {
        primary: OW09_COLORS.mainText,
        secondary: OW09_COLORS.secondaryText,
      },
      divider: OW09_COLORS.border,
    },
    typography: {
      fontFamily,
      fontSize: 16,
      htmlFontSize: 16,
      h1: {
        fontSize: '1.75rem', // 28px desktop page title
        lineHeight: '2.25rem', // 36px
        fontWeight: 600,
        color: OW09_COLORS.mainText,
        letterSpacing: '-0.01em',
        '@media (max-width:767.95px)': {
          fontSize: '1.5rem', // 24px mobile page title
          lineHeight: '2rem', // 32px
        },
      },
      h2: {
        fontSize: '1.375rem', // 22px section title
        lineHeight: '1.875rem', // 30px
        fontWeight: 600,
        color: OW09_COLORS.mainText,
      },
      h3: {
        fontSize: '1.125rem', // 18px group title
        lineHeight: '1.625rem', // 26px
        fontWeight: 600,
        color: OW09_COLORS.mainText,
      },
      subtitle1: {
        fontSize: '1rem',
        lineHeight: '1.5rem',
        fontWeight: 500,
        color: OW09_COLORS.mainText,
      },
      subtitle2: {
        fontSize: '0.875rem', // 14px input labels and table headers
        lineHeight: '1.25rem', // 20px
        fontWeight: 500,
        color: OW09_COLORS.mainText,
      },
      body1: {
        fontSize: '1rem', // 16px body and table data
        lineHeight: '1.5rem', // 24px
        fontWeight: 400,
        color: OW09_COLORS.mainText,
      },
      body2: {
        fontSize: '0.875rem', // 14px minimum ordinary UI text
        lineHeight: '1.25rem', // 20px
        fontWeight: 400,
        color: OW09_COLORS.secondaryText,
      },
      caption: {
        fontSize: '0.875rem', // 14px helper text and captions
        lineHeight: '1.25rem', // 20px
        fontWeight: 400,
        color: OW09_COLORS.secondaryText,
      },
      button: {
        fontSize: '0.9375rem', // 15px readable sentence-case buttons
        lineHeight: '1.25rem',
        fontWeight: 500,
        textTransform: 'none',
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: OW09_COLORS.pageBackground,
            color: OW09_COLORS.mainText,
            fontFamily,
            fontSize: '16px',
            lineHeight: '24px',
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
            '&:focus-visible': {
              outline: `2px solid ${OW09_COLORS.focus}`,
              outlineOffset: '2px',
            },
          },
          contained: {
            '&.MuiButton-colorPrimary:not(.Mui-disabled)': {
              backgroundColor: OW09_COLORS.primary,
              color: '#FFFFFF',
              '&:hover': {
                backgroundColor: OW09_COLORS.primaryHover,
              },
            },
            '&.Mui-disabled': {
              backgroundColor: '#E6ECF0',
              color: OW09_COLORS.secondaryText,
              border: `1px solid ${OW09_COLORS.border}`,
            },
          },
          outlined: {
            borderColor: OW09_COLORS.border,
            color: OW09_COLORS.mainText,
            backgroundColor: OW09_COLORS.surface,
            '&:hover': {
              borderColor: OW09_COLORS.primary,
              backgroundColor: OW09_COLORS.primarySoft,
            },
            '&.Mui-disabled': {
              backgroundColor: OW09_COLORS.surfaceSubtle,
              borderColor: OW09_COLORS.borderSubtle,
              color: OW09_COLORS.secondaryText,
            },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            minWidth: OW09_LAYOUT.controlMinHeight,
            minHeight: OW09_LAYOUT.controlMinHeight,
            borderRadius: OW09_RADIUS.control,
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
            fontSize: '1rem',
            lineHeight: '1.5rem',
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: OW09_COLORS.border,
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: OW09_COLORS.mainText,
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: OW09_COLORS.focus,
              borderWidth: '2px',
            },
            '&.Mui-error .MuiOutlinedInput-notchedOutline': {
              borderColor: OW09_COLORS.danger,
            },
            '&.Mui-disabled': {
              backgroundColor: OW09_COLORS.statusNeutralBg,
            },
          },
          input: {
            padding: '10px 12px',
          },
        },
      },
      MuiFormLabel: {
        styleOverrides: {
          root: {
            fontSize: '0.875rem',
            lineHeight: '1.25rem',
            fontWeight: 500,
            color: OW09_COLORS.mainText,
          },
        },
      },
      MuiFormHelperText: {
        styleOverrides: {
          root: {
            fontSize: '0.875rem',
            lineHeight: '1.25rem',
            marginLeft: 0,
            marginTop: 4,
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
            border: `1px solid ${OW09_COLORS.border}`,
            backgroundColor: OW09_COLORS.surface,
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          elevation1: {
            boxShadow: OW09_LAYOUT.floatingElevation,
          },
          elevation2: {
            boxShadow: OW09_LAYOUT.floatingElevation,
          },
          elevation8: {
            boxShadow: OW09_LAYOUT.floatingElevation,
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: OW09_RADIUS.dialog,
            boxShadow: OW09_LAYOUT.floatingElevation,
            border: `1px solid ${OW09_COLORS.border}`,
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            padding: 12,
            borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
            borderRight: 'none',
            borderLeft: 'none',
            fontSize: '1rem',
            lineHeight: '1.5rem',
            color: OW09_COLORS.mainText,
          },
          head: {
            fontSize: '0.875rem',
            lineHeight: '1.25rem',
            fontWeight: 500,
            color: OW09_COLORS.secondaryText,
            backgroundColor: OW09_COLORS.surfaceSubtle,
            borderBottom: `1px solid ${OW09_COLORS.border}`,
            whiteSpace: 'nowrap',
          },
        },
      },
      MuiLink: {
        styleOverrides: {
          root: {
            color: OW09_COLORS.primary,
            textDecorationColor: OW09_COLORS.primary,
            '&:hover': {
              color: OW09_COLORS.primaryHover,
            },
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          indicator: {
            backgroundColor: OW09_COLORS.primary,
            height: 3,
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: OW09_LAYOUT.controlMinHeight,
            textTransform: 'none',
            fontSize: '0.9375rem',
            fontWeight: 500,
            color: OW09_COLORS.secondaryText,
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
      MuiMenuItem: {
        styleOverrides: {
          root: {
            minHeight: OW09_LAYOUT.controlMinHeight,
            fontSize: '0.9375rem',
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
            fontSize: '0.875rem',
            lineHeight: '1.25rem',
            fontWeight: 500,
            borderRadius: OW09_RADIUS.control,
          },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: OW09_RADIUS.control,
            fontSize: '0.875rem',
            lineHeight: '1.25rem',
          },
        },
      },
    },
  });
}

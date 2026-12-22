import React, { useState } from 'react';
import CheckIcon from '@mui/icons-material/Check';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import LanguageIcon from '@mui/icons-material/Language';
import Box from '@mui/material/Box';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import { OwButton } from './OwButton';
import { OW09_COLORS, SUPPORTED_LOCALES, type AppLocale } from '../tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';

export interface LanguageSelectorProps {
  compact?: boolean;
  variant?: 'default' | 'sidebar-row' | 'icon';
  'data-testid'?: string;
}

/**
 * Shared Three-Language Selector Component (CMP-LOC-01 — Revision V1.3).
 * Supports English (en), Bangla (bn-BD), and Serbian Cyrillic (sr-Cyrl-RS).
 * Persists selection via LocalizationContext without losing form inputs or session state.
 */
export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  compact = false,
  variant = 'default',
  'data-testid': testId = 'language-selector',
}) => {
  const { locale, setLocale, t } = useLocalization();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);

  const activeEntry =
    SUPPORTED_LOCALES.find((item) => item.code === locale) ?? SUPPORTED_LOCALES[0];

  const handleSelect = (next: AppLocale) => {
    setLocale(next);
    setAnchorEl(null);
  };

  const trigger =
    variant === 'sidebar-row' ? (
      <Box
        component="button"
        type="button"
        onClick={(e: React.MouseEvent<HTMLElement>) => setAnchorEl(e.currentTarget)}
        aria-label={t('languageLabel')}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={testId}
        sx={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          px: '14px',
          py: '12px',
          minHeight: 44,
          borderRadius: '10px',
          border: 'none',
          backgroundColor: 'transparent',
          color: OW09_COLORS.mainText,
          fontFamily: 'inherit',
          fontSize: '0.875rem',
          fontWeight: 500,
          cursor: 'pointer',
          transition: 'background-color 140ms ease',
          '&:hover': {
            backgroundColor: OW09_COLORS.studioTintedSurface,
          },
          '&:focus-visible': {
            outline: `2px solid ${OW09_COLORS.primary}`,
            outlineOffset: -2,
          },
        }}
      >
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <LanguageIcon sx={{ fontSize: 19, color: OW09_COLORS.secondaryText, flexShrink: 0 }} />
          <span>{t('languageLabel')}</span>
        </Box>
        <Box
          component="span"
          sx={{
            px: '8px',
            py: '3px',
            borderRadius: '6px',
            backgroundColor: OW09_COLORS.studioTintedSurface,
            border: `1px solid ${OW09_COLORS.studioHairline}`,
            fontSize: '0.75rem',
            fontWeight: 600,
            color: OW09_COLORS.mainText,
            lineHeight: 1.3,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {activeEntry.shortLabel}
        </Box>
      </Box>
    ) : variant === 'icon' ? (
      <Box
        component="button"
        type="button"
        onClick={(e: React.MouseEvent<HTMLElement>) => setAnchorEl(e.currentTarget)}
        aria-label={t('languageLabel')}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={testId}
        sx={{
          width: 40,
          height: 40,
          borderRadius: '10px',
          border: `1px solid ${OW09_COLORS.studioHairline}`,
          backgroundColor: OW09_COLORS.surface,
          color: OW09_COLORS.primary,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          '&:hover': {
            backgroundColor: OW09_COLORS.studioTintedSurface,
          },
          '&:focus-visible': {
            outline: `2px solid ${OW09_COLORS.primary}`,
            outlineOffset: -2,
          },
        }}
      >
        <LanguageIcon fontSize="small" />
      </Box>
    ) : (
      <OwButton
        intent="secondary"
        onClick={(e) => setAnchorEl(e.currentTarget)}
        aria-label={t('languageLabel')}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={testId}
        startIcon={<LanguageIcon fontSize="small" sx={{ color: OW09_COLORS.primary }} />}
        endIcon={<KeyboardArrowDownIcon fontSize="small" />}
        sx={{
          minWidth: compact ? 84 : 112,
          px: compact ? '12px' : '16px',
        }}
      >
        {compact ? activeEntry.shortLabel : activeEntry.displayName}
      </OwButton>
    );

  return (
    <Box
      sx={{
        display: variant === 'sidebar-row' ? 'flex' : 'inline-flex',
        alignItems: 'center',
        width: variant === 'sidebar-row' ? '100%' : 'auto',
      }}
    >
      {trigger}
      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={
          variant === 'default'
            ? { vertical: 'bottom', horizontal: 'right' }
            : { vertical: 'top', horizontal: 'right' }
        }
        transformOrigin={
          variant === 'default'
            ? { vertical: 'top', horizontal: 'right' }
            : { vertical: 'bottom', horizontal: 'left' }
        }
        slotProps={{
          list: {
            'aria-label': t('languageLabel'),
            sx: { py: '6px' },
          },
          paper: {
            sx: {
              ml: variant === 'default' ? 0 : '14px',
              mt: variant === 'default' ? '8px' : 0,
              minWidth: 168,
              borderRadius: '14px',
              border: `1px solid ${OW09_COLORS.studioHairline}`,
              boxShadow: '0 14px 34px rgba(15, 42, 41, 0.14)',
            },
          },
        }}
      >
        {SUPPORTED_LOCALES.map((item) => {
          const selected = item.code === locale;
          return (
            <MenuItem
              key={item.code}
              selected={selected}
              data-testid={`language-option-${item.code}`}
              onClick={() => handleSelect(item.code)}
            >
              <ListItemIcon sx={{ minWidth: 28, color: OW09_COLORS.primary }}>
                {selected ? <CheckIcon fontSize="small" /> : null}
              </ListItemIcon>
              <ListItemText
                primary={item.displayName}
                slotProps={{
                  primary: {
                    sx: {
                      fontWeight: selected ? 600 : 400,
                      color: selected ? OW09_COLORS.primary : OW09_COLORS.mainText,
                    },
                  },
                }}
              />
            </MenuItem>
          );
        })}
      </Menu>
    </Box>
  );
};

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
  'data-testid'?: string;
}

/**
 * Shared Three-Language Selector Component (CMP-LOC-01 — Revision V1.3).
 * Supports English (en), Bangla (bn-BD), and Serbian Cyrillic (sr-Cyrl-RS).
 * Persists selection via LocalizationContext without losing form inputs or session state.
 */
export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  compact = false,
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

  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center' }}>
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
          px: compact ? 2 : 3,
        }}
      >
        {compact ? activeEntry.shortLabel : activeEntry.displayName}
      </OwButton>
      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          list: {
            'aria-label': t('languageLabel'),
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

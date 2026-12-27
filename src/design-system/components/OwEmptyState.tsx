import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import InboxRoundedIcon from '@mui/icons-material/InboxRounded';
import SearchOffRoundedIcon from '@mui/icons-material/SearchOffRounded';
import { OwButton } from './OwButton';
import { OW09_COLORS } from '../tokens/ow09Tokens';
import { OW09_VAR } from '../tokens/workspaceThemes';

export interface OwEmptyStateProps {
  variant?: 'empty' | 'no-results' | 'error';
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * Shared Page & Table State Component (CMP-STA-01).
 * Handles empty, filtered no-results, and error/retry states with calm tonal iconography.
 */
export const OwEmptyState: React.FC<OwEmptyStateProps> = ({
  variant = 'empty',
  title,
  description,
  actionLabel,
  onAction,
}) => {
  const Icon =
    variant === 'error'
      ? ErrorOutlineRoundedIcon
      : variant === 'no-results'
        ? SearchOffRoundedIcon
        : InboxRoundedIcon;

  return (
    <Box
      role={variant === 'error' ? 'alert' : 'status'}
      sx={{
        py: 10,
        px: 6,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
      }}
    >
      <Box
        aria-hidden="true"
        sx={{
          width: 56,
          height: 56,
          borderRadius: '16px',
          backgroundColor:
            variant === 'error' ? OW09_COLORS.statusDangerBg : OW09_VAR.studioTintedSurface,
          border: `1px solid ${variant === 'error' ? '#EBC8C8' : OW09_VAR.studioHairline}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          mb: 3,
        }}
      >
        <Icon
          sx={{
            fontSize: 28,
            color: variant === 'error' ? OW09_COLORS.danger : OW09_VAR.primary,
          }}
        />
      </Box>
      <Typography variant="h3" component="p" sx={{ color: OW09_VAR.mainText }}>
        {title}
      </Typography>
      {description && (
        <Typography
          variant="body2"
          sx={{
            mt: 1.5,
            maxWidth: 480,
            color: OW09_VAR.secondaryText,
          }}
        >
          {description}
        </Typography>
      )}
      {actionLabel && onAction && (
        <Box sx={{ mt: 4.5 }}>
          <OwButton intent={variant === 'error' ? 'primary' : 'secondary'} onClick={onAction}>
            {actionLabel}
          </OwButton>
        </Box>
      )}
    </Box>
  );
};

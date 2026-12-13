import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined';
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined';
import SearchOffIcon from '@mui/icons-material/SearchOff';
import { OwButton } from './OwButton';
import { OW09_COLORS } from '../tokens/ow09Tokens';

export interface OwEmptyStateProps {
  variant?: 'empty' | 'no-results' | 'error';
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * Shared Page & Table State Component (CMP-STA-01).
 * Handles empty, filtered no-results, and error/retry states consistently.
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
      ? ErrorOutlineIcon
      : variant === 'no-results'
        ? SearchOffIcon
        : InboxOutlinedIcon;

  return (
    <Box
      role={variant === 'error' ? 'alert' : 'status'}
      sx={{
        py: 12,
        px: 6,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
      }}
    >
      <Icon
        aria-hidden="true"
        sx={{
          fontSize: 40,
          color: variant === 'error' ? OW09_COLORS.danger : OW09_COLORS.secondaryText,
          mb: 3,
        }}
      />
      <Typography variant="h3" component="p" sx={{ color: OW09_COLORS.mainText }}>
        {title}
      </Typography>
      {description && (
        <Typography
          variant="body2"
          sx={{
            mt: 1.5,
            maxWidth: 480,
            color: OW09_COLORS.secondaryText,
          }}
        >
          {description}
        </Typography>
      )}
      {actionLabel && onAction && (
        <Box sx={{ mt: 5 }}>
          <OwButton intent={variant === 'error' ? 'primary' : 'secondary'} onClick={onAction}>
            {actionLabel}
          </OwButton>
        </Box>
      )}
    </Box>
  );
};

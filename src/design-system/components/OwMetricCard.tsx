import React from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';
import { OW09_COLORS, OW09_RADIUS } from '../tokens/ow09Tokens';

export interface OwMetricCardProps {
  label: string;
  value: string | number;
  helperText?: string;
  tone?: 'default' | 'primary' | 'warning' | 'danger' | 'success';
  active?: boolean;
  loading?: boolean;
  onClick?: () => void;
  'data-testid'?: string;
}

const VALUE_COLOR: Record<NonNullable<OwMetricCardProps['tone']>, string> = {
  default: OW09_COLORS.mainText,
  primary: OW09_COLORS.primary,
  warning: OW09_COLORS.warning,
  danger: OW09_COLORS.danger,
  success: OW09_COLORS.success,
};

/**
 * Shared Dashboard Metric Card (CMP-DSH-01).
 * Identical across Bangladesh Office, Serbia Office, and Super Admin.
 * Uses single-elevation 1px border, tabular numerals, and accessible button semantics when clickable.
 */
export const OwMetricCard: React.FC<OwMetricCardProps> = ({
  label,
  value,
  helperText,
  tone = 'default',
  active = false,
  loading = false,
  onClick,
  'data-testid': testId,
}) => {
  const cardStyles = {
    width: '100%',
    textAlign: 'left' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    p: 5,
    borderRadius: `${OW09_RADIUS.card}px`,
    backgroundColor: active ? OW09_COLORS.primarySoft : OW09_COLORS.surface,
    border: `1px solid ${active ? OW09_COLORS.primary : OW09_COLORS.border}`,
    transition: 'border-color 150ms ease, background-color 150ms ease',
    ...(onClick
      ? {
          cursor: 'pointer',
          '&:hover': {
            borderColor: OW09_COLORS.primary,
          },
          '&:focus-visible': {
            outline: `2px solid ${OW09_COLORS.focus}`,
            outlineOffset: '2px',
          },
        }
      : {}),
  };

  const innerContent = (
    <>
      <Typography
        variant="subtitle2"
        component="span"
        sx={{ color: OW09_COLORS.secondaryText, mb: 2 }}
      >
        {label}
      </Typography>
      {loading ? (
        <Skeleton variant="text" width={72} height={40} />
      ) : (
        <Typography
          component="span"
          className="tabular-nums"
          sx={{
            fontSize: '1.75rem',
            lineHeight: '2.25rem',
            fontWeight: 600,
            color: VALUE_COLOR[tone],
          }}
        >
          {value}
        </Typography>
      )}
      {helperText && (
        <Typography variant="body2" component="span" sx={{ mt: 1.5, color: OW09_COLORS.secondaryText }}>
          {helperText}
        </Typography>
      )}
    </>
  );

  if (onClick) {
    return (
      <ButtonBase
        onClick={onClick}
        data-testid={testId}
        aria-pressed={active}
        sx={cardStyles}
      >
        {innerContent}
      </ButtonBase>
    );
  }

  return (
    <Box data-testid={testId} sx={cardStyles}>
      {innerContent}
    </Box>
  );
};

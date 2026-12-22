import React from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS, OW09_SPACE } from '../tokens/ow09Tokens';

export interface OwMetricCardProps {
  label: string;
  value: string | number;
  helperText?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'primary' | 'warning' | 'danger' | 'success';
  active?: boolean;
  loading?: boolean;
  onClick?: () => void;
  'data-testid'?: string;
}

const TONE_PALETTE: Record<
  NonNullable<OwMetricCardProps['tone']>,
  { valueColor: string; iconBg: string; iconColor: string; activeBg: string }
> = {
  default: {
    valueColor: OW09_COLORS.mainText,
    iconBg: OW09_COLORS.studioTintedSurface,
    iconColor: OW09_COLORS.secondaryText,
    activeBg: OW09_COLORS.studioTintedSurface,
  },
  primary: {
    valueColor: OW09_COLORS.primary,
    iconBg: '#E4F0EF',
    iconColor: OW09_COLORS.primary,
    activeBg: '#EFF6F5',
  },
  warning: {
    valueColor: OW09_COLORS.warning,
    iconBg: '#FBF1DC',
    iconColor: OW09_COLORS.warning,
    activeBg: '#FEF9EE',
  },
  danger: {
    valueColor: OW09_COLORS.danger,
    iconBg: '#FAE8E8',
    iconColor: OW09_COLORS.danger,
    activeBg: '#FDF4F4',
  },
  success: {
    valueColor: OW09_COLORS.success,
    iconBg: '#E4F3EA',
    iconColor: OW09_COLORS.success,
    activeBg: '#F1F9F4',
  },
};

/**
 * Shared Dashboard Metric Card (CMP-DSH-01).
 * Rounded studio surface with optional leading tonal icon badge, tabular numerals, and clickable filter ring.
 */
export const OwMetricCard: React.FC<OwMetricCardProps> = ({
  label,
  value,
  helperText,
  icon,
  tone = 'default',
  active = false,
  loading = false,
  onClick,
  'data-testid': testId,
}) => {
  const palette = TONE_PALETTE[tone];

  const cardStyles = {
    width: '100%',
    textAlign: 'left' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'stretch',
    justifyContent: 'space-between',
    p: OW09_SPACE.cardPad,
    borderRadius: `${OW09_RADIUS.card}px`,
    backgroundColor: active ? palette.activeBg : OW09_COLORS.surface,
    border: `1.5px solid ${active ? OW09_COLORS.primary : OW09_COLORS.studioHairline}`,
    boxShadow: active ? '0 4px 16px rgba(45, 106, 106, 0.10)' : OW09_LAYOUT.cardShadow,
    transition: 'border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease',
    ...(onClick
      ? {
          cursor: 'pointer',
          '&:hover': {
            borderColor: OW09_COLORS.primary,
            boxShadow: '0 6px 20px rgba(45, 106, 106, 0.10)',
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
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: OW09_SPACE.inlineGap,
          mb: '14px',
        }}
      >
        <Typography
          variant="subtitle2"
          component="span"
          sx={{ color: OW09_COLORS.secondaryText, fontWeight: 600 }}
        >
          {label}
        </Typography>
        {icon && (
          <Box
            aria-hidden="true"
            sx={{
              width: 34,
              height: 34,
              borderRadius: '10px',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: palette.iconBg,
              color: palette.iconColor,
              '& svg': { fontSize: 19 },
            }}
          >
            {icon}
          </Box>
        )}
      </Box>

      {loading ? (
        <Skeleton variant="text" width={68} height={38} />
      ) : (
        <Typography
          component="span"
          className="tabular-nums"
          sx={{
            fontSize: '1.875rem',
            lineHeight: '2.25rem',
            fontWeight: 600,
            letterSpacing: '-0.02em',
            color: palette.valueColor,
          }}
        >
          {value}
        </Typography>
      )}

      {helperText && (
        <Typography
          variant="caption"
          component="span"
          sx={{ mt: '8px', color: OW09_COLORS.secondaryText, lineHeight: 1.4 }}
        >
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

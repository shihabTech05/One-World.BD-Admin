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
    flexDirection: 'row' as const,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: OW09_SPACE.controlGap,
    px: { xs: '20px', md: '24px' },
    py: { xs: '18px', md: '20px' },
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
          flexDirection: 'column',
          alignItems: 'flex-start',
          minWidth: 0,
          gap: '4px',
        }}
      >
        {loading ? (
          <Skeleton variant="text" width={58} height={36} />
        ) : (
          <Typography
            component="span"
            className="tabular-nums"
            sx={{
              fontSize: '1.75rem',
              lineHeight: '2.125rem',
              fontWeight: 700,
              letterSpacing: '-0.025em',
              color: active ? palette.valueColor : OW09_COLORS.mainText,
            }}
          >
            {value}
          </Typography>
        )}

        <Typography
          variant="body2"
          component="span"
          sx={{ color: OW09_COLORS.secondaryText, fontWeight: 500, lineHeight: 1.3 }}
        >
          {label}
        </Typography>

        {helperText && (
          <Typography
            variant="caption"
            component="span"
            sx={{ mt: '2px', color: OW09_COLORS.secondaryText, lineHeight: 1.3, opacity: 0.85 }}
          >
            {helperText}
          </Typography>
        )}
      </Box>

      {icon && (
        <Box
          aria-hidden="true"
          sx={{
            width: 44,
            height: 44,
            borderRadius: '12px',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: palette.iconBg,
            color: palette.iconColor,
            '& svg': { fontSize: 22 },
          }}
        >
          {icon}
        </Box>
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

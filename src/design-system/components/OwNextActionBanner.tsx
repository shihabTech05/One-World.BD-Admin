import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import { OwButton } from './OwButton';
import { OW09_COLORS, OW09_RADIUS, OW09_SPACE } from '../tokens/ow09Tokens';
import { OW09_VAR } from '../tokens/workspaceThemes';

export interface OwNextActionBannerProps {
  eyebrow?: string;
  title: string;
  description: string;
  tone?: 'primary' | 'warning' | 'success' | 'neutral';
  icon?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
  actionLoading?: boolean;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  'data-testid'?: string;
}

/**
 * Calm Studio Next-Step Guidance Banner.
 * Gives staff a clear, plain-language prompt telling them what to do next and a direct 1-click action.
 */
export const OwNextActionBanner: React.FC<OwNextActionBannerProps> = ({
  eyebrow,
  title,
  description,
  tone = 'primary',
  icon,
  actionLabel,
  onAction,
  actionDisabled = false,
  actionLoading = false,
  secondaryActionLabel,
  onSecondaryAction,
  'data-testid': testId,
}) => {
  const palette = {
    primary: {
      bg: OW09_VAR.studioGuideBg,
      border: OW09_VAR.studioGuideBorder,
      badgeBg: OW09_VAR.primarySoftAlt,
      accent: OW09_VAR.primary,
    },
    warning: {
      bg: '#FDF7E9',
      border: '#EBD39D',
      badgeBg: '#F9EBC8',
      accent: OW09_COLORS.warning,
    },
    success: {
      bg: '#EFF8F3',
      border: '#C5E2D1',
      badgeBg: '#DBEFE3',
      accent: OW09_COLORS.success,
    },
    neutral: {
      bg: OW09_VAR.studioTintedSurface,
      border: OW09_VAR.studioHairline,
      badgeBg: OW09_VAR.studioBadgeMuted,
      accent: OW09_VAR.secondaryText,
    },
  }[tone];

  const defaultIcon =
    tone === 'success' ? (
      <CheckCircleRoundedIcon sx={{ fontSize: 22 }} />
    ) : tone === 'warning' ? (
      <ErrorOutlineRoundedIcon sx={{ fontSize: 22 }} />
    ) : (
      <AutoAwesomeRoundedIcon sx={{ fontSize: 20 }} />
    );

  return (
    <Box
      data-testid={testId}
      sx={{
        p: OW09_SPACE.cardPad,
        mb: OW09_SPACE.sectionGap,
        borderRadius: `${OW09_RADIUS.card}px`,
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        display: 'flex',
        flexDirection: { xs: 'column', md: 'row' },
        alignItems: { xs: 'flex-start', md: 'center' },
        justifyContent: 'space-between',
        gap: OW09_SPACE.controlGap,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: '14px', minWidth: 0, flex: 1 }}>
        <Box
          sx={{
            width: 42,
            height: 42,
            borderRadius: '12px',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: palette.badgeBg,
            color: palette.accent,
          }}
        >
          {icon ?? defaultIcon}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          {eyebrow && (
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                fontWeight: 600,
                color: palette.accent,
                letterSpacing: '0.02em',
                mb: 0.4,
              }}
            >
              {eyebrow}
            </Typography>
          )}
          <Typography variant="subtitle1" sx={{ color: OW09_VAR.mainText, fontWeight: 600 }}>
            {title}
          </Typography>
          <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText, mt: 0.4 }}>
            {description}
          </Typography>
        </Box>
      </Box>

      {(actionLabel || secondaryActionLabel) && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 2,
            flexShrink: 0,
          }}
        >
          {secondaryActionLabel && onSecondaryAction && (
            <OwButton intent="secondary" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </OwButton>
          )}
          {actionLabel && onAction && (
            <OwButton
              intent="primary"
              disabled={actionDisabled}
              loading={actionLoading}
              endIcon={<ArrowForwardRoundedIcon />}
              onClick={onAction}
            >
              {actionLabel}
            </OwButton>
          )}
        </Box>
      )}
    </Box>
  );
};

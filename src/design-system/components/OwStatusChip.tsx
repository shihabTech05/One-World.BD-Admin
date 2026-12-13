import React from 'react';
import Box from '@mui/material/Box';
import { OW09_COLORS, OW09_RADIUS } from '../tokens/ow09Tokens';

export type OwStatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'orange';

export interface OwStatusChipProps {
  label: string;
  tone?: OwStatusTone;
  size?: 'default' | 'compact';
  'data-testid'?: string;
}

const TONE_STYLES: Record<OwStatusTone, { bg: string; color: string; border: string }> = {
  neutral: {
    bg: OW09_COLORS.statusNeutralBg,
    color: OW09_COLORS.mainText,
    border: '#D5DEE5',
  },
  success: {
    bg: OW09_COLORS.statusSuccessBg,
    color: OW09_COLORS.success,
    border: '#C6E4CE',
  },
  warning: {
    bg: OW09_COLORS.statusWarningBg,
    color: OW09_COLORS.warning,
    border: '#F0D594',
  },
  orange: {
    bg: OW09_COLORS.agingOrangeBg,
    color: OW09_COLORS.agingOrangeText,
    border: '#F2C194',
  },
  danger: {
    bg: OW09_COLORS.statusDangerBg,
    color: OW09_COLORS.danger,
    border: '#F3C5C1',
  },
};

/**
 * Shared Status Indicator (CMP-FBK-01).
 * Uses approved OW09 semantic backgrounds and explicit text labels (never color-only).
 */
export const OwStatusChip: React.FC<OwStatusChipProps> = ({
  label,
  tone = 'neutral',
  size = 'default',
  'data-testid': testId,
}) => {
  const style = TONE_STYLES[tone];

  return (
    <Box
      component="span"
      data-testid={testId}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        px: size === 'compact' ? 2 : 2.5,
        py: size === 'compact' ? 0.5 : 1,
        borderRadius: `${OW09_RADIUS.control}px`,
        backgroundColor: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
        fontSize: '0.875rem',
        lineHeight: '1.25rem',
        fontWeight: 500,
        whiteSpace: 'nowrap',
        verticalAlign: 'middle',
      }}
    >
      {label}
    </Box>
  );
};

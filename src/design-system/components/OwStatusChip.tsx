import React from 'react';
import Box from '@mui/material/Box';
import { OW09_COLORS } from '../tokens/ow09Tokens';

export type OwStatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'orange';

export interface OwStatusChipProps {
  label: string;
  tone?: OwStatusTone;
  size?: 'default' | 'compact';
  'data-testid'?: string;
}

const TONE_STYLES: Record<OwStatusTone, { bg: string; color: string; border: string; dot: string }> = {
  neutral: {
    bg: OW09_COLORS.statusNeutralBg,
    color: OW09_COLORS.mainText,
    border: '#D7E0E9',
    dot: '#64748B',
  },
  success: {
    bg: OW09_COLORS.statusSuccessBg,
    color: OW09_COLORS.success,
    border: '#C3E3CD',
    dot: OW09_COLORS.success,
  },
  warning: {
    bg: OW09_COLORS.statusWarningBg,
    color: OW09_COLORS.warning,
    border: '#F0D594',
    dot: OW09_COLORS.warning,
  },
  orange: {
    bg: OW09_COLORS.agingOrangeBg,
    color: OW09_COLORS.agingOrangeText,
    border: '#F2C194',
    dot: OW09_COLORS.agingOrangeText,
  },
  danger: {
    bg: OW09_COLORS.statusDangerBg,
    color: OW09_COLORS.danger,
    border: '#F3C5C1',
    dot: OW09_COLORS.danger,
  },
};

/**
 * Shared Status Indicator (CMP-FBK-01).
 * Tonal semantic chip with subtle status dot and legible contrast.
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
        gap: 1.25,
        px: size === 'compact' ? 2.25 : 2.75,
        py: size === 'compact' ? 0.5 : 0.875,
        borderRadius: '8px',
        backgroundColor: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
        fontSize: '0.8125rem',
        lineHeight: '1.2rem',
        fontWeight: 600,
        whiteSpace: 'nowrap',
        verticalAlign: 'middle',
      }}
    >
      <Box
        component="span"
        aria-hidden="true"
        sx={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          backgroundColor: style.dot,
          flexShrink: 0,
        }}
      />
      {label}
    </Box>
  );
};

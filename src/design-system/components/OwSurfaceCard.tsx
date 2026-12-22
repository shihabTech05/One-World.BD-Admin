import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS, OW09_SPACE } from '../tokens/ow09Tokens';

export interface OwSurfaceCardProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
  noPadding?: boolean;
  'data-testid'?: string;
}

/**
 * Shared Surface Container (CMP-SUR-01).
 * Soft rounded studio sheet with hairline border and subtle elevation.
 */
export const OwSurfaceCard: React.FC<OwSurfaceCardProps> = ({
  title,
  subtitle,
  icon,
  headerActions,
  children,
  noPadding = false,
  'data-testid': testId,
}) => {
  return (
    <Box
      data-testid={testId}
      sx={{
        backgroundColor: OW09_COLORS.surface,
        border: `1px solid ${OW09_COLORS.studioHairline}`,
        borderRadius: `${OW09_RADIUS.card}px`,
        boxShadow: OW09_LAYOUT.cardShadow,
        overflow: 'hidden',
      }}
    >
      {(title || headerActions) && (
        <Box
          sx={{
            px: OW09_SPACE.cardHeaderX,
            py: OW09_SPACE.cardHeaderY,
            borderBottom: `1px solid ${OW09_COLORS.studioHairline}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: OW09_SPACE.controlGap,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: OW09_SPACE.inlineGap, minWidth: 0, flex: 1 }}>
            {icon && (
              <Box
                aria-hidden="true"
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: '10px',
                  flexShrink: 0,
                  backgroundColor: OW09_COLORS.studioTintedSurface,
                  color: OW09_COLORS.primary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  '& svg': { fontSize: 20 },
                }}
              >
                {icon}
              </Box>
            )}
            <Box sx={{ minWidth: 0 }}>
              {title && (
                <Typography variant="h3" component="h2">
                  {title}
                </Typography>
              )}
              {subtitle && (
                <Typography variant="body2" sx={{ mt: '4px', color: OW09_COLORS.secondaryText }}>
                  {subtitle}
                </Typography>
              )}
            </Box>
          </Box>
          {headerActions && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: OW09_SPACE.inlineGap, maxWidth: '100%' }}>
              {headerActions}
            </Box>
          )}
        </Box>
      )}
      <Box sx={noPadding ? { minWidth: 0 } : { p: OW09_SPACE.cardPad, minWidth: 0 }}>{children}</Box>
    </Box>
  );
};

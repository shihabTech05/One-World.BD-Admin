import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { OW09_COLORS, OW09_RADIUS } from '../tokens/ow09Tokens';

export interface OwSurfaceCardProps {
  title?: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
  noPadding?: boolean;
  'data-testid'?: string;
}

/**
 * Shared Surface Container (CMP-SUR-01).
 * 8px card radius, 1px #DCE2E9 border, #FFFFFF background, single elevation.
 */
export const OwSurfaceCard: React.FC<OwSurfaceCardProps> = ({
  title,
  subtitle,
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
        border: `1px solid ${OW09_COLORS.border}`,
        borderRadius: `${OW09_RADIUS.card}px`,
        overflow: 'hidden',
      }}
    >
      {(title || headerActions) && (
        <Box
          sx={{
            px: { xs: 4, md: 6 },
            py: 4,
            borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            {title && (
              <Typography variant="h3" component="h2">
                {title}
              </Typography>
            )}
            {subtitle && (
              <Typography variant="body2" sx={{ mt: 0.5, color: OW09_COLORS.secondaryText }}>
                {subtitle}
              </Typography>
            )}
          </Box>
          {headerActions && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, maxWidth: '100%' }}>
              {headerActions}
            </Box>
          )}
        </Box>
      )}
      <Box sx={noPadding ? { minWidth: 0 } : { p: { xs: 4, md: 6 }, minWidth: 0 }}>{children}</Box>
    </Box>
  );
};

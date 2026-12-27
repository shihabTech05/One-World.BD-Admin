import React from 'react';
import Box from '@mui/material/Box';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OW09_VAR } from '../../design-system/tokens/workspaceThemes';
import { useLocalization } from '../../localization/LocalizationContext';

export interface OwDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: number | { xs?: number | string; sm?: number | string };
  hideHeader?: boolean;
  surfaceColor?: string;
  bodyPadding?: number | string;
  dataTestId?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Unified One World.BD Right-Side Detail Drawer (ADM-88).
 * Used for company drill-downs, verified employer profiles, inspection history, mobile guides, and audit inspection.
 */
export const OwDrawer: React.FC<OwDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  width = 520,
  hideHeader = false,
  surfaceColor = OW09_VAR.surface,
  bodyPadding,
  dataTestId,
  footer,
  children,
}) => {
  const { t } = useLocalization();
  const resolvedWidth = typeof width === 'number' ? { xs: '100vw', sm: width } : width;

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          ...(dataTestId ? { 'data-testid': dataTestId } : {}),
          sx: {
            width: resolvedWidth,
            maxWidth: '100vw',
            backgroundColor: surfaceColor,
            display: 'flex',
            flexDirection: 'column',
          },
        } as React.ComponentProps<typeof Drawer>['slotProps'] extends { paper?: infer P } ? P : never,
      }}
    >
      {!hideHeader && (
        <Box
          sx={{
            px: OW09_SPACE.overlayX,
            py: OW09_SPACE.overlayHeaderY,
            borderBottom: `1px solid ${OW09_VAR.border}`,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: OW09_SPACE.controlGap,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h2" component="h2" sx={{ color: OW09_VAR.mainText }}>
              {title}
            </Typography>
            {subtitle && (
              <Typography variant="body2" sx={{ mt: '6px', color: OW09_VAR.secondaryText }}>
                {subtitle}
              </Typography>
            )}
          </Box>
          <IconButton aria-label={t('close')} onClick={onClose} size="small">
            <CloseRoundedIcon />
          </IconButton>
        </Box>
      )}

      <Box
        sx={
          bodyPadding !== undefined
            ? { flex: 1, overflowY: 'auto', p: bodyPadding, display: 'flex', flexDirection: 'column' }
            : { flex: 1, overflowY: 'auto', px: OW09_SPACE.overlayX, py: OW09_SPACE.overlayBodyY }
        }
      >
        {children}
      </Box>

      {footer && (
        <Box
          sx={{
            px: OW09_SPACE.overlayX,
            py: '18px',
            borderTop: `1px solid ${OW09_VAR.border}`,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            gap: OW09_SPACE.inlineGap,
          }}
        >
          {footer}
        </Box>
      )}
    </Drawer>
  );
};

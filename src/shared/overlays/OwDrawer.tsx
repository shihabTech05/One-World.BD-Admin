import React from 'react';
import Box from '@mui/material/Box';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';

export interface OwDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: number;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Unified One World.BD Right-Side Detail Drawer (ADM-88).
 * Used for company drill-downs, verified employer profiles, inspection history, and audit inspection.
 */
export const OwDrawer: React.FC<OwDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  width = 520,
  footer,
  children,
}) => {
  const { t } = useLocalization();

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          sx: {
            width: { xs: '100vw', sm: width },
            maxWidth: '100vw',
            backgroundColor: OW09_COLORS.surface,
            display: 'flex',
            flexDirection: 'column',
          },
        },
      }}
    >
      <Box
        sx={{
          px: { xs: 3.5, sm: 6 },
          py: { xs: 3, sm: 4 },
          borderBottom: `1px solid ${OW09_COLORS.border}`,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 3,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h2" component="h2" sx={{ color: OW09_COLORS.mainText }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" sx={{ mt: 0.75, color: OW09_COLORS.secondaryText }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        <IconButton aria-label={t('close')} onClick={onClose} size="small">
          <CloseRoundedIcon />
        </IconButton>
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', px: { xs: 3.5, sm: 6 }, py: { xs: 3.5, sm: 5 } }}>
        {children}
      </Box>

      {footer && (
        <Box
          sx={{
            px: { xs: 3.5, sm: 6 },
            py: { xs: 3, sm: 4 },
            borderTop: `1px solid ${OW09_COLORS.border}`,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            gap: 2,
          }}
        >
          {footer}
        </Box>
      )}
    </Drawer>
  );
};

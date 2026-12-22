import React from 'react';
import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';

export type OwDialogSize = 'small' | 'standard' | 'review';

export interface OwDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: OwDialogSize;
  children: React.ReactNode;
  actions?: React.ReactNode;
  closeLabel?: string;
  disableBackdropClose?: boolean;
}

const MAX_WIDTH_MAP: Record<OwDialogSize, number> = {
  small: OW09_LAYOUT.dialogSmallMaxWidth, // 440px
  standard: OW09_LAYOUT.dialogStandardMaxWidth, // 640px
  review: OW09_LAYOUT.dialogReviewMaxWidth, // 960px
};

/**
 * Shared Overlay Modal System (CMP-OVL-01).
 * Enforces approved OW09 dialog sizes (440/640/960px) and mobile bottom-sheet (<= 90dvh),
 * Escape closing, consistent header/body/footer, and keyboard focus management.
 */
export const OwDialog: React.FC<OwDialogProps> = ({
  open,
  onClose,
  title,
  subtitle,
  size = 'standard',
  children,
  actions,
  closeLabel = 'Close dialog',
  disableBackdropClose = false,
}) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const titleId = React.useId();

  return (
    <Dialog
      open={open}
      onClose={(_event, reason) => {
        if (disableBackdropClose && reason === 'backdropClick') {
          return;
        }
        onClose();
      }}
      aria-labelledby={titleId}
      fullWidth
      maxWidth={false}
      scroll="paper"
      sx={
        isMobile
          ? {
              '& .MuiDialog-container': {
                alignItems: 'flex-end',
              },
            }
          : undefined
      }
      slotProps={{
        paper: {
          sx: isMobile
            ? {
                m: 0,
                width: '100%',
                maxWidth: '100%',
                maxHeight: '90dvh',
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
                borderTopLeftRadius: `${OW09_RADIUS.dialog}px`,
                borderTopRightRadius: `${OW09_RADIUS.dialog}px`,
              }
            : {
                maxWidth: MAX_WIDTH_MAP[size],
                width: '100%',
                maxHeight: '90dvh',
                borderRadius: `${OW09_RADIUS.dialog}px`,
              },
        },
      }}
    >
      <DialogTitle
        id={titleId}
        sx={{
          px: { xs: 4, md: 6 },
          py: 4,
          borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 3,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h3" component="span" sx={{ display: 'block' }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" sx={{ mt: 0.5, color: OW09_COLORS.secondaryText }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        <IconButton
          aria-label={closeLabel}
          onClick={onClose}
          sx={{
            mt: -1,
            mr: -2,
            color: OW09_COLORS.secondaryText,
          }}
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent
        sx={{
          px: { xs: 4, md: 6 },
          py: 5,
        }}
      >
        {children}
      </DialogContent>

      {actions && (
        <DialogActions
          sx={{
            px: { xs: 4, md: 6 },
            py: 4,
            borderTop: `1px solid ${OW09_COLORS.borderSubtle}`,
            gap: 2,
            flexWrap: 'wrap',
          }}
        >
          {actions}
        </DialogActions>
      )}
    </Dialog>
  );
};

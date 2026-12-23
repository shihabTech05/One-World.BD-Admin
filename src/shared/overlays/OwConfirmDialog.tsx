import React, { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { OwButton } from '../../design-system/components/OwButton';
import { OwDialog } from './OwDialog';
import { OwTextField } from '../forms/OwTextField';
import { useLocalization } from '../../localization/LocalizationContext';

export interface OwConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  intent?: 'primary' | 'danger';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  reasonMinLength?: number;
  revisionLabel?: string;
  loading?: boolean;
  errorText?: string;
}

export const OwConfirmDialog: React.FC<OwConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  intent = 'primary',
  requireReason = false,
  reasonLabel = 'Reason for action',
  reasonPlaceholder = 'Enter an operational reason for the audit log',
  reasonMinLength = 10,
  revisionLabel,
  loading = false,
  errorText,
}) => {
  const { t, formatNumber } = useLocalization();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) {
      setReason('');
      setTouched(false);
    }
  }, [open]);

  const trimmed = reason.trim();
  const reasonError =
    requireReason && touched && trimmed.length < reasonMinLength
      ? t('reasonMinLengthError').replace('{count}', formatNumber(reasonMinLength))
      : undefined;

  const handleConfirm = async () => {
    setTouched(true);
    if (requireReason && trimmed.length < reasonMinLength) {
      return;
    }
    await onConfirm(trimmed);
  };

  return (
    <OwDialog
      open={open}
      onClose={onClose}
      title={title}
      size="small"
      disableBackdropClose={loading}
      actions={
        <>
          <OwButton intent="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </OwButton>
          <OwButton intent={intent} onClick={handleConfirm} loading={loading}>
            {confirmLabel}
          </OwButton>
        </>
      }
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <Typography variant="body1">{description}</Typography>
        {revisionLabel && (
          <Typography variant="body2" className="tabular-nums">
            {revisionLabel}
          </Typography>
        )}
        {requireReason && (
          <OwTextField
            id="ow-confirm-dialog-reason"
            label={reasonLabel}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            onBlur={() => setTouched(true)}
            placeholder={reasonPlaceholder}
            required
            multiline
            minRows={3}
            errorText={reasonError}
          />
        )}
        {errorText && <Alert severity="error">{errorText}</Alert>}
      </Box>
    </OwDialog>
  );
};

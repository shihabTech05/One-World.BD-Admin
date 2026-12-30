import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_VAR } from '../../design-system/tokens/workspaceThemes';

interface IntakeActionFooterProps {
  stepLabel: string;
  backLabel: string;
  saveLabel: string;
  backDisabled: boolean;
  busy: boolean;
  onBack: () => void;
  onSave?: () => void;
  children: React.ReactNode;
}

export function IntakeActionFooter({ stepLabel, backLabel, saveLabel, backDisabled, busy, onBack, onSave, children }: IntakeActionFooterProps) {
  return (
    <Box component="footer" sx={{ flexShrink: 0, backgroundColor: OW09_VAR.surface, borderTop: `1px solid ${OW09_VAR.borderSubtle}`, pb: 'env(safe-area-inset-bottom, 0px)' }}>
      <Box sx={{ px: { xs: '16px', sm: '32px' }, py: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.25, flexWrap: 'wrap' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0 }}>
          <OwButton intent="secondary" startIcon={<ArrowBackRoundedIcon />} disabled={busy || backDisabled} onClick={onBack} sx={{ whiteSpace: 'nowrap', minHeight: 40 }}>
            {backLabel}
          </OwButton>
          <Typography variant="body2" sx={{ display: { xs: 'none', md: 'block' }, color: OW09_VAR.secondaryText }}>{stepLabel}</Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1.25, flexWrap: 'wrap', ml: 'auto' }}>
          {onSave && <OwButton intent="secondary" startIcon={<SaveRoundedIcon />} disabled={busy} onClick={onSave} sx={{ whiteSpace: 'nowrap', minHeight: 40 }}>{saveLabel}</OwButton>}
          {children}
        </Box>
      </Box>
    </Box>
  );
}

import React, { useRef, useState } from 'react';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { OwButton } from '../../design-system/components/OwButton';
import { useLocalization } from '../../localization/LocalizationContext';

export function OwPdfPicker({ label, file, disabled, onChange }: {
  label: string; file?: File; disabled?: boolean; onChange: (file?: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const { t } = useLocalization();
  return (
    <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
      <Typography variant="subtitle2">{label}</Typography>
      <input ref={input} type="file" accept=".pdf,application/pdf" hidden disabled={disabled}
        aria-label={label} onChange={(event) => {
          const selected = event.target.files?.[0];
          const valid = Boolean(selected && selected.type === 'application/pdf' &&
            selected.size > 0 && selected.size <= 10485760);
          setInvalid(Boolean(selected && !valid));
          onChange(valid ? selected : undefined);
          event.target.value = '';
        }} />
      <OwButton intent="secondary" disabled={disabled} aria-label={t('officeChoosePdf') + ' — ' + label}
        onClick={() => input.current?.click()}>{t('officeChoosePdf')}</OwButton>
      {file && <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{file.name}</Typography>}
      {invalid && <Typography variant="caption" color="error" role="alert">{t('officePdfInvalid')}</Typography>}
    </Stack>
  );
}

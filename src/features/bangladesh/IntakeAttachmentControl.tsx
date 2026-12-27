import { useRef } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AttachFileRoundedIcon from '@mui/icons-material/AttachFileRounded';
import { OwButton } from '../../design-system/components/OwButton';
import type { OfficeIntakeDocument } from '../../api/office/office-client.mjs';

export const INTAKE_ATTACHMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export const INTAKE_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export function isIntakeAttachmentFile(document: OfficeIntakeDocument | undefined): boolean {
  return Boolean(document && INTAKE_ATTACHMENT_TYPES.some(type => type === document.mimeType));
}

export function isValidIntakeAttachment(file: Pick<File, 'type' | 'size' | 'name'>): boolean {
  return INTAKE_ATTACHMENT_TYPES.some(type => type === file.type) &&
    file.size > 0 && file.size <= INTAKE_ATTACHMENT_MAX_BYTES &&
    file.name.length > 0 && file.name.length <= 255 && !/[\x00-\x1f/\\]/.test(file.name);
}

type Props = {
  fieldLabel: string;
  document?: OfficeIntakeDocument;
  busy: boolean;
  uploading: boolean;
  error?: string;
  translate: (en: string, bn: string) => string;
  onAttach: (file: File) => void;
  onDownload: (document: OfficeIntakeDocument) => void;
  onRemove: (document: OfficeIntakeDocument) => void;
};

export function IntakeAttachmentControl({
  fieldLabel, document, busy, uploading, error, translate: tr, onAttach, onDownload, onRemove,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const attached = isIntakeAttachmentFile(document) ? document : undefined;
  return (
    <Stack spacing={1}>
      <input
        ref={input}
        type="file"
        accept={INTAKE_ATTACHMENT_TYPES.join(',')}
        aria-label={tr('Attach file for','যে নথির ফাইল সংযুক্ত করবেন') + ' ' + fieldLabel}
        hidden
        disabled={busy}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) onAttach(file);
        }}
      />
      {attached && (
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
            {attached.filename}
          </Typography>
          <OwButton intent="text" disabled={busy} onClick={() => onDownload(attached)}>{tr('Download','ডাউনলোড')}</OwButton>
          <OwButton intent="text" disabled={busy} onClick={() => onRemove(attached)}>{tr('Remove','সরান')}</OwButton>
        </Box>
      )}
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
        <OwButton
          intent="secondary"
          startIcon={<AttachFileRoundedIcon />}
          aria-label={(attached ? tr('Replace file for','যে নথির ফাইল প্রতিস্থাপন করবেন') : tr('Attach file for','যে নথির ফাইল সংযুক্ত করবেন')) + ' ' + fieldLabel}
          disabled={busy}
          loading={uploading}
          onClick={() => input.current?.click()}
        >
          {attached ? tr('Replace file','ফাইল প্রতিস্থাপন করুন') : tr('Attach file','ফাইল সংযুক্ত করুন')}
        </OwButton>
        <Typography variant="caption" color="text.secondary">
          {tr('PDF, JPG or PNG, up to 10 MB','PDF, JPG বা PNG, সর্বোচ্চ ১০ MB')}
        </Typography>
      </Box>
      {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
    </Stack>
  );
}

import React from 'react';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import PrintIcon from '@mui/icons-material/Print';
import DownloadIcon from '@mui/icons-material/Download';
import { OwDialog } from '../overlays/OwDialog';
import { BrandIdentity } from '../../design-system/components/BrandIdentity';
import { OwButton } from '../../design-system/components/OwButton';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';

export interface DocumentPreviewMetadata {
  documentId: string;
  title: string;
  documentType: string;
  versionLabel: string;
  verificationLabel: string;
  verificationTone: OwStatusTone;
  contentHash?: string;
  issuedAt?: string;
  sections: Array<{ heading: string; body: string }>;
  canDownload?: boolean;
}

export interface OwDocumentPreviewProps {
  open: boolean;
  onClose: () => void;
  document: DocumentPreviewMetadata | null;
  onDownload?: (documentId: string) => void;
  closeLabel?: string;
  printLabel?: string;
  downloadLabel?: string;
}

/**
 * Shared Authorized Document & Report Preview (CMP-DOC-01).
 * Used for payment receipts, supporting documents, and canonical ten-section verification reports.
 * Never exposes raw private storage paths or unsigned bucket URLs.
 */
export const OwDocumentPreview: React.FC<OwDocumentPreviewProps> = ({
  open,
  onClose,
  document: doc,
  onDownload,
  closeLabel,
  printLabel,
  downloadLabel,
}) => {
  const { t } = useLocalization();
  if (!doc) return null;

  const resolvedCloseLabel = closeLabel ?? t('close');
  const resolvedPrintLabel = printLabel ?? t('docPrintPreview');
  const resolvedDownloadLabel = downloadLabel ?? t('docDownloadCopy');

  const handleDownloadCopy = () => {
    const content = [
      `${doc.title}`,
      `${t('docReferenceLabel')}: ${doc.documentId}`,
      `${doc.documentType} (${doc.versionLabel})`,
      doc.issuedAt ? `${t('docRecordedTimestampLabel')}: ${doc.issuedAt}` : '',
      doc.contentHash ? `${t('docContentDigestLabel')}: ${doc.contentHash}` : '',
      `${doc.verificationLabel}`,
      '',
      ...doc.sections.map((s) => `${s.heading}\n${s.body}\n`),
    ]
      .filter(Boolean)
      .join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${doc.documentId.replace(/[^a-zA-Z0-9._-]/g, '_')}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onDownload?.(doc.documentId);
  };

  return (
    <OwDialog
      open={open}
      onClose={onClose}
      title={doc.title}
      subtitle={`${doc.documentType} · ${doc.versionLabel}`}
      size="review"
      closeLabel={resolvedCloseLabel}
      actions={
        <>
          <OwButton intent="secondary" onClick={onClose}>
            {resolvedCloseLabel}
          </OwButton>
          <OwButton
            intent="secondary"
            startIcon={<PrintIcon fontSize="small" />}
            onClick={() => window.print()}
          >
            {resolvedPrintLabel}
          </OwButton>
          {doc.canDownload && (
            <OwButton
              intent="primary"
              startIcon={<DownloadIcon fontSize="small" />}
              onClick={handleDownloadCopy}
            >
              {resolvedDownloadLabel}
            </OwButton>
          )}
        </>
      }
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <Box
          sx={{
            pb: 3,
            borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 2,
          }}
        >
          <BrandIdentity variant="report" />
          <OwStatusChip label={doc.verificationLabel} tone={doc.verificationTone} />
        </Box>

        <Box
          sx={{
            p: 4,
            borderRadius: `${OW09_RADIUS.control}px`,
            backgroundColor: OW09_COLORS.surfaceSubtle,
            border: `1px solid ${OW09_COLORS.borderSubtle}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 3,
          }}
        >
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            <Box>
              <Typography variant="body2">{t('docReferenceLabel')}</Typography>
              <Typography variant="subtitle1" className="tabular-nums">
                {doc.documentId}
              </Typography>
            </Box>
            {doc.issuedAt && (
              <Box>
                <Typography variant="body2">{t('docRecordedTimestampLabel')}</Typography>
                <Typography variant="subtitle1" className="tabular-nums">
                  {doc.issuedAt}
                </Typography>
              </Box>
            )}
            {doc.contentHash && (
              <Box>
                <Typography variant="body2">{t('docContentDigestLabel')}</Typography>
                <Typography variant="subtitle2" className="tabular-nums">
                  {doc.contentHash}
                </Typography>
              </Box>
            )}
          </Box>
        </Box>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {doc.sections.map((section, idx) => (
            <Box key={`${section.heading}-${idx}`}>
              <Typography variant="subtitle2" sx={{ color: OW09_COLORS.primary, mb: 1 }}>
                {section.heading}
              </Typography>
              <Typography variant="body1" sx={{ whiteSpace: 'pre-line' }}>
                {section.body}
              </Typography>
              {idx < doc.sections.length - 1 && <Divider sx={{ mt: 4 }} />}
            </Box>
          ))}
        </Box>
      </Box>
    </OwDialog>
  );
};

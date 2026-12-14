import React, { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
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
import {
  createTrackedObjectUrl,
  revokeTrackedObjectUrl,
} from '../../utilities/documentCrypto';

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
  /** Authorized binary payload redeemed via A50 + A71 (never fabricated .txt). */
  binaryBlob?: Blob;
  fileName?: string;
  mimeType?: string;
  grantExpiresAt?: string;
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
 * Shared Authorized Document & Report Preview (CMP-DOC-01 / D08 / ADM-91).
 * Renders actual authorized binary PDF/image streams from A50+A71 and downloads
 * genuine verified binary bytes — NEVER fabricates synthetic .txt downloads.
 * Revokes all tracked Blob Object URLs immediately on close, change, or unmount.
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
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !doc?.binaryBlob) {
      setObjectUrl(null);
      return undefined;
    }
    const createdUrl = createTrackedObjectUrl(doc.binaryBlob);
    setObjectUrl(createdUrl);
    return () => {
      revokeTrackedObjectUrl(createdUrl);
      setObjectUrl(null);
    };
  }, [open, doc?.binaryBlob]);

  if (!doc) return null;

  const resolvedCloseLabel = closeLabel ?? t('close');
  const resolvedPrintLabel = printLabel ?? t('docPrintPreview');
  const resolvedDownloadLabel = downloadLabel ?? t('docDownloadCopy');
  const hasAuthorizedBinary = Boolean(doc.binaryBlob);
  const resolvedMime = (doc.mimeType ?? doc.binaryBlob?.type ?? '').toLowerCase();
  const isImageBinary = hasAuthorizedBinary && resolvedMime.startsWith('image/');
  const isPdfBinary = hasAuthorizedBinary && resolvedMime === 'application/pdf';

  const handleDownloadAuthorizedBinary = () => {
    if (!doc.binaryBlob) {
      // D08: Never synthesize a .txt file in place of a real authorized document binary.
      return;
    }
    const downloadUrl = createTrackedObjectUrl(doc.binaryBlob);
    try {
      const link = document.createElement('a');
      link.href = downloadUrl;
      const safeName =
        doc.fileName?.trim() ||
        `${doc.documentId.replace(/[^a-zA-Z0-9._-]/g, '_')}${isPdfBinary ? '.pdf' : isImageBinary ? '.png' : ''}`;
      link.download = safeName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      onDownload?.(doc.documentId);
    } finally {
      window.setTimeout(() => revokeTrackedObjectUrl(downloadUrl), 1000);
    }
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
              disabled={!hasAuthorizedBinary}
              onClick={handleDownloadAuthorizedBinary}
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
              <Box sx={{ maxWidth: '100%' }}>
                <Typography variant="body2">{t('docContentDigestLabel')}</Typography>
                <Typography
                  variant="subtitle2"
                  className="tabular-nums"
                  sx={{ wordBreak: 'break-all' }}
                >
                  {doc.contentHash}
                </Typography>
              </Box>
            )}
          </Box>
        </Box>

        {objectUrl && isImageBinary && (
          <Box
            data-testid="ow-document-binary-image-preview"
            sx={{
              p: 2,
              borderRadius: `${OW09_RADIUS.control}px`,
              border: `1px solid ${OW09_COLORS.border}`,
              backgroundColor: OW09_COLORS.surfaceSubtle,
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <Box
              component="img"
              src={objectUrl}
              alt={doc.fileName ?? doc.title}
              sx={{
                maxWidth: '100%',
                maxHeight: 520,
                objectFit: 'contain',
                borderRadius: `${OW09_RADIUS.control}px`,
              }}
            />
          </Box>
        )}

        {objectUrl && isPdfBinary && (
          <Box
            data-testid="ow-document-binary-pdf-preview"
            sx={{
              borderRadius: `${OW09_RADIUS.control}px`,
              border: `1px solid ${OW09_COLORS.border}`,
              overflow: 'hidden',
              backgroundColor: OW09_COLORS.surfaceSubtle,
            }}
          >
            <Box
              component="iframe"
              src={objectUrl}
              title={doc.fileName ?? doc.title}
              sx={{
                width: '100%',
                height: 460,
                border: 0,
                display: 'block',
              }}
            />
          </Box>
        )}

        {doc.canDownload && !hasAuthorizedBinary && (
          <Alert severity="info">
            Authorized binary document download requires a verified A50/A71 binary file grant.
          </Alert>
        )}

        {doc.sections.length > 0 && (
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
        )}
      </Box>
    </OwDialog>
  );
};

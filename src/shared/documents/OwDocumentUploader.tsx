import React, { useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';
import Typography from '@mui/material/Typography';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { OwButton } from '../../design-system/components/OwButton';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OW09_VAR } from '../../design-system/tokens/workspaceThemes';
import type { StaffSession, UploadedFileSlotRecord } from '../../api/contracts/types';
import { adminApi } from '../../api/endpoints/adminApi';
import { validateDocumentUploadFile } from '../../utilities/validation';
import { computeCompleteSha256Hex } from '../../utilities/documentCrypto';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { resolveLocalizedRecordLabel } from '../../utilities/formatters';
import { OwDocumentPreview, type DocumentPreviewMetadata } from './OwDocumentPreview';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function inferMimeTypeFromFile(file: File): string {
  if (file.type && file.type.trim()) return file.type.trim();
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
}

export interface OwDocumentUploaderProps {
  fieldId: string;
  label: string;
  helperText?: string;
  required?: boolean;
  multiple?: boolean;
  disabled?: boolean;
  caseId?: string;
  attemptId?: string;
  actor: StaffSession;
  files: UploadedFileSlotRecord[];
  labelEn: string;
  labelBn: string;
  errorText?: string;
  onAttached: (record: UploadedFileSlotRecord) => void;
  onRemoved?: (linkId: string) => void;
  onPreviewGrant?: (info: { file: UploadedFileSlotRecord; redeemPath: string; expiresAt: string }) => void;
}

/**
 * Unified One World.BD Document Upload, Replace, Remove & Session-Bound Preview Control
 * (CMP-DOC-02 / D06 / D07 / D08 / ADM-91).
 * - Enforces PDF/JPG/PNG <= 10 MiB and rejects 0-byte files.
 * - Computes complete 64-character lowercase hexadecimal SHA-256 digest over real file bytes.
 * - Stages via A04, uploads actual file bytes to the signed storage URL, and attaches via A05.
 * - Redeems A50 + A71 for real binary preview and verified download via OwDocumentPreview.
 */
export const OwDocumentUploader: React.FC<OwDocumentUploaderProps> = ({
  fieldId,
  label,
  helperText,
  required = false,
  multiple = false,
  disabled = false,
  caseId,
  attemptId,
  actor,
  files,
  labelEn,
  labelBn,
  errorText,
  onAttached,
  onRemoved,
  onPreviewGrant,
}) => {
  const { t, locale, formatNumber, formatDateTime } = useLocalization();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocumentPreviewMetadata | null>(null);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    if (selectedFiles.length === 0) return;

    setLocalError(null);
    setUploading(true);

    try {
      const filesToProcess = multiple ? selectedFiles : [selectedFiles[0]];
      for (const file of filesToProcess) {
        const resolvedMime = inferMimeTypeFromFile(file);
        const validationError = validateDocumentUploadFile({
          name: file.name,
          type: resolvedMime,
          size: file.size,
        });
        if (validationError) {
          setLocalError(validationError);
          continue;
        }
        const sha256 = await computeCompleteSha256Hex(file);
        const res = await adminApi.stageAndAttachFile({
          caseId,
          attemptId,
          fieldId,
          labelEn,
          labelBn,
          fileName: file.name,
          mimeType: resolvedMime,
          sizeBytes: file.size,
          sha256,
          file,
          actor,
        });
        if (res.data) {
          const supersededLinks = !multiple ? [...files] : [];
          onAttached(res.data);
          if (supersededLinks.length > 0 && onRemoved) {
            for (const oldFile of supersededLinks) {
              if (oldFile.linkId !== res.data.linkId) {
                try {
                  await adminApi.removeFileLink(oldFile.linkId);
                  onRemoved(oldFile.linkId);
                } catch {
                  // Retain newly attached file; surface removal failure only if explicit removal fails
                }
              }
            }
          }
        }
      }
    } catch (err) {
      setLocalError(resolveLocalizedErrorMessage(err, t, 'docUploadFailed'));
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const handleRemove = async (file: UploadedFileSlotRecord) => {
    if (disabled || !onRemoved) return;
    setLocalError(null);
    try {
      await adminApi.removeFileLink(file.linkId);
      onRemoved(file.linkId);
    } catch (err) {
      setLocalError(resolveLocalizedErrorMessage(err, t, 'docRemoveFailed'));
    }
  };

  const handlePreview = async (file: UploadedFileSlotRecord) => {
    setLocalError(null);
    setLoadingPreviewId(file.fileId);
    try {
      const normalizedExpectedSha = file.sha256.startsWith('sha256:')
        ? file.sha256.slice(7)
        : file.sha256;
      const authorized = await adminApi.fetchAuthorizedDocumentBytes({
        fileId: file.fileId,
        fileName: file.fileName,
        expectedMimeType: file.mimeType,
        expectedSizeBytes: file.sizeBytes,
        expectedSha256: /^[0-9a-f]{64}$/i.test(normalizedExpectedSha)
          ? normalizedExpectedSha
          : undefined,
      });
      setPreviewDoc({
        documentId: file.fileId,
        title: file.fileName,
        documentType: `${resolveLocalizedRecordLabel(locale, {
          en: file.labelEn,
          bn: file.labelBn,
        })} (${file.fieldId})`,
        versionLabel: `${formatBytes(authorized.sizeBytes)} · ${authorized.mimeType}`,
        verificationLabel: t('docAttachedBadge'),
        verificationTone: 'success',
        contentHash: authorized.sha256,
        issuedAt: formatDateTime(file.uploadedAt, 'Asia/Dhaka'),
        canDownload: true,
        binaryBlob: authorized.blob,
        fileName: authorized.fileName,
        mimeType: authorized.mimeType,
        grantExpiresAt: authorized.expiresAt,
        sections: [],
      });
      onPreviewGrant?.({
        file,
        redeemPath: authorized.redeemPath,
        expiresAt: authorized.expiresAt,
      });
    } catch (err) {
      setLocalError(resolveLocalizedErrorMessage(err, t, 'errorGenericRequestFailed'));
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const hasFiles = files.length > 0;

  return (
    <Box
      sx={{
        p: '20px',
        borderRadius: `${OW09_RADIUS.control}px`,
        border: `1px solid ${errorText || localError ? OW09_COLORS.danger : OW09_VAR.border}`,
        backgroundColor: OW09_VAR.surface,
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: OW09_SPACE.controlGap,
        }}
      >
        <Box>
          <Typography variant="subtitle1" sx={{ color: OW09_VAR.mainText }}>
            {label}
            {required ? ' *' : ''}
          </Typography>
          <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText }}>
            {helperText ?? t('docSupportedFormatsHint')}
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {(hasFiles || required) && (
            <OwStatusChip
              label={
                hasFiles
                  ? `${formatNumber(files.length)} · ${t('docAttachedBadge')}`
                  : t('docMissingRequired')
              }
              tone={hasFiles ? 'success' : 'warning'}
              size="compact"
            />
          )}

          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            multiple={multiple}
            disabled={disabled || uploading}
            onChange={handleFileChange}
            style={{ display: 'none' }}
            aria-label={label}
            data-testid={`file-input-${fieldId}`}
          />

          {!disabled && (
            <OwButton
              intent="secondary"
              startIcon={<CloudUploadOutlinedIcon />}
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              {hasFiles && !multiple ? t('docReplaceFile') : t('docUploadReady')}
            </OwButton>
          )}
        </Box>
      </Box>

      {uploading && <LinearProgress aria-label={t('docUploading')} />}

      {(localError || errorText) && (
        <Alert severity="error" sx={{ py: 0.5 }}>
          {localError ?? errorText}
        </Alert>
      )}

      {hasFiles && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {files.map((file) => (
            <Box
              key={file.linkId}
              sx={{
                p: '14px 16px',
                borderRadius: `${OW09_RADIUS.control}px`,
                backgroundColor: OW09_VAR.surfaceSubtle,
                border: `1px solid ${OW09_VAR.border}`,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: OW09_SPACE.inlineGap,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0 }}>
                <InsertDriveFileOutlinedIcon sx={{ color: OW09_VAR.primary }} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600, color: OW09_VAR.mainText }}>
                    {file.fileName}
                  </Typography>
                  <Typography
                    variant="body2"
                    className="tabular-nums"
                    sx={{ color: OW09_VAR.secondaryText, fontSize: '0.875rem', wordBreak: 'break-all' }}
                  >
                    {formatBytes(file.sizeBytes)} · SHA-256: {file.sha256}
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <OwButton
                  intent="text"
                  loading={loadingPreviewId === file.fileId}
                  startIcon={<VisibilityOutlinedIcon />}
                  onClick={() => handlePreview(file)}
                >
                  {t('docPreviewTitle')}
                </OwButton>
                {!disabled && onRemoved && (
                  <OwButton
                    intent="danger"
                    startIcon={<DeleteOutlineRoundedIcon />}
                    onClick={() => handleRemove(file)}
                  >
                    {t('docRemoveLabel')}
                  </OwButton>
                )}
              </Box>
            </Box>
          ))}
        </Box>
      )}

      <OwDocumentPreview
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        document={previewDoc}
      />
    </Box>
  );
};

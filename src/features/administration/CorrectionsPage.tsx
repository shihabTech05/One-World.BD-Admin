import React, { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import type { CorrectionPreviewResult } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from '../authentication/AuthContext';

/**
 * SC45 — Controlled Corrections and Reopening (FM22 / A56 / A57).
 * Enforces allowlisted fields only, before/after preview digest, server-derived impacts, and mandatory reason.
 */
export const CorrectionsPage: React.FC = () => {
  const { t } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const queryClient = useQueryClient();

  const [caseReference, setCaseReference] = useState('OWBD-2026-00418');
  const [fieldId, setFieldId] = useState('passportNumber');
  const [afterValue, setAfterValue] = useState('');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<CorrectionPreviewResult | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const previewMutation = useMutation({
    mutationFn: () =>
      adminApi.previewCorrection({
        caseReference: caseReference.trim(),
        fieldId,
        afterValue,
      }),
    onSuccess: (res) => {
      setErrorText(null);
      setPreview(res.data ?? null);
    },
    onError: (err) => {
      setPreview(null);
      setErrorText(err instanceof Error ? err.message : 'Unable to preview correction.');
    },
  });

  const commitMutation = useMutation({
    mutationFn: () => {
      if (!preview || !session) throw new Error('Generate a server preview digest first.');
      return adminApi.commitCorrection({
        preview,
        reason,
        actor: session,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['bangladesh-queue'] });
      queryClient.invalidateQueries({ queryKey: ['admin-audit'] });
      notify(
        `Correction committed to Rev ${res.data?.committedRevision ?? ''} (A57). Historical snapshot preserved.`,
        'success',
      );
      setPreview(null);
      setAfterValue('');
      setReason('');
      setErrorText(null);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Unable to commit correction.');
    },
  });

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <OwPageHeader
        title={t('adminCorrectionsTitle')}
        subtitle={t('adminCorrectionsSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration'), to: '/administration' },
          { label: t('navAdminCorrections') },
        ]}
      />

      <OwSurfaceCard
        title="Step 1 — Select locked record and allowlisted field (A56)"
        subtitle="Direct database editing and arbitrary JSON modifications are prohibited. Only allowlisted fields may be revised."
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {errorText && <Alert severity="error">{errorText}</Alert>}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 4 }}>
            <OwSelectField
              id="fm22-case-ref"
              label="Locked case reference"
              value={caseReference}
              onChange={(val) => {
                setCaseReference(val);
                setPreview(null);
              }}
              options={[
                { value: 'OWBD-2026-00418', label: 'OWBD-2026-00418 — Tanvir Ahmed' },
                { value: 'OWBD-2026-00419', label: 'OWBD-2026-00419 — Kamrul Islam' },
                { value: 'OWBD-2026-00412', label: 'OWBD-2026-00412 — Rashedul Karim' },
              ]}
            />
            <OwSelectField
              id="fm22-allowlisted-field"
              label="Allowlisted correction field"
              value={fieldId}
              onChange={(val) => {
                setFieldId(val);
                setPreview(null);
              }}
              options={[
                { value: 'passportNumber', label: 'Passport number (FM03)' },
                { value: 'applicantName', label: 'Applicant full name (FM03)' },
                { value: 'employerDeclaredName', label: 'Declared employer name (FM04)' },
              ]}
            />
            <OwTextField
              id="fm22-after-value"
              label="Corrected value"
              value={afterValue}
              onChange={(e) => {
                setAfterValue(e.target.value);
                setPreview(null);
              }}
              placeholder="Enter verified replacement value"
              required
            />
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <OwButton
              intent="secondary"
              disabled={!afterValue.trim()}
              loading={previewMutation.isPending}
              onClick={() => previewMutation.mutate()}
            >
              Generate preview &amp; digest (A56)
            </OwButton>
          </Box>
        </Box>
      </OwSurfaceCard>

      {preview && (
        <OwSurfaceCard
          title="Step 2 — Verify before/after comparison and server-derived impact (A57)"
          subtitle={`Preview digest: ${preview.previewDigest} · Current revision: ${preview.currentRevision}`}
          data-testid="correction-preview-card"
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
                gap: 4,
              }}
            >
              <Box
                sx={{
                  p: 4,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  backgroundColor: OW09_COLORS.statusDangerBg,
                }}
              >
                <Typography variant="subtitle2" sx={{ color: OW09_COLORS.danger }}>
                  Before (immutable snapshot)
                </Typography>
                <Typography variant="h3" className="tabular-nums" sx={{ mt: 1 }}>
                  {preview.beforeValue}
                </Typography>
              </Box>
              <Box
                sx={{
                  p: 4,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  backgroundColor: OW09_COLORS.statusSuccessBg,
                }}
              >
                <Typography variant="subtitle2" sx={{ color: OW09_COLORS.success }}>
                  After (proposed revision)
                </Typography>
                <Typography variant="h3" className="tabular-nums" sx={{ mt: 1 }}>
                  {preview.afterValue}
                </Typography>
              </Box>
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
                Server-derived consequences
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 5, display: 'flex', flexDirection: 'column', gap: 1 }}>
                {preview.serverDerivedImpacts.map((impact, idx) => (
                  <Typography key={idx} component="li" variant="body2">
                    {impact}
                  </Typography>
                ))}
              </Box>
            </Box>

            <Divider />

            <OwTextField
              id="fm22-mandatory-reason"
              label="Mandatory correction reason (FM22)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              multiline
              minRows={3}
              required
              placeholder="Document the verified justification for modifying a locked record"
            />

            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
              <OwButton intent="secondary" onClick={() => setPreview(null)}>
                {t('cancel')}
              </OwButton>
              <OwButton
                intent="primary"
                loading={commitMutation.isPending}
                onClick={() => commitMutation.mutate()}
              >
                Commit authorized revision (A57)
              </OwButton>
            </Box>
          </Box>
        </OwSurfaceCard>
      )}
    </Box>
  );
};

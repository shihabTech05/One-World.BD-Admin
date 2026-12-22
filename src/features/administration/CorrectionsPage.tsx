import React, { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type {
  CorrectionHistoryRecord,
  CorrectionPreviewResult,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwNextActionBanner } from '../../design-system/components/OwNextActionBanner';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';

function getImpactTone(impact: CorrectionPreviewResult['impactClass']): OwStatusTone {
  if (impact === 'HIGH_REPORT_REISSUE') return 'danger';
  if (impact === 'MODERATE_REVIEW_SYNC') return 'warning';
  return 'neutral';
}

/**
 * SC45 — Controlled Corrections and Reopening (FM22 / A56 / A57).
 * Enforces allowlisted fields only, before/after preview digest, server-derived impacts, mandatory reason, and immutable history.
 */
export const CorrectionsPage: React.FC = () => {
  const { t, locale, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const queryClient = useQueryClient();

  const { data: workspaceRes, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'administration', 'corrections-workspace'),
    queryFn: () => adminApi.getCorrectionsWorkspace(),
  });

  const lockedCases = workspaceRes?.data?.lockedCases ?? [];
  const history = workspaceRes?.data?.history ?? [];

  const [caseReference, setCaseReference] = useState('');
  const [fieldId, setFieldId] = useState('passportNumber');
  const [afterValue, setAfterValue] = useState('');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<CorrectionPreviewResult | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!caseReference && lockedCases.length > 0) {
      setCaseReference(lockedCases[0].reference);
    }
  }, [caseReference, lockedCases]);

  const selectedCase = useMemo(
    () => lockedCases.find((c) => c.reference === caseReference) ?? lockedCases[0],
    [caseReference, lockedCases],
  );

  const previewMutation = useMutation({
    mutationFn: () =>
      adminApi.previewCorrection({
        recordId: selectedCase?.caseId,
        caseReference: (selectedCase?.reference ?? caseReference).trim(),
        fieldId,
        afterValue,
      }),
    onSuccess: (res) => {
      setErrorText(null);
      setPreview(res.data ?? null);
    },
    onError: (err) => {
      setPreview(null);
      setErrorText(resolveLocalizedErrorMessage(err, t));
    },
  });

  const commitMutation = useMutation({
    mutationFn: () => {
      if (!preview || !session) throw new Error('Generate a server preview digest first.');
      return adminApi.commitCorrection({
        recordId: preview.recordId,
        caseReference: preview.caseReference,
        fieldId: preview.fieldId,
        afterValue: preview.afterValue,
        expectedRevision: preview.currentRevision,
        previewDigest: preview.previewDigest,
        reason,
        actor: session,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'corrections-workspace'),
      });
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'bangladesh', 'queue'),
      });
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'audit'),
      });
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
      setErrorText(resolveLocalizedErrorMessage(err, t));
    },
  });

  const historyColumns = useMemo<OwTableColumn<CorrectionHistoryRecord>[]>(
    () => [
      {
        id: 'ref',
        label: 'Case & revision',
        minWidth: 180,
        render: (row) => (
          <Box>
            <Typography variant="subtitle1" className="tabular-nums">
              {row.caseReference}
            </Typography>
            <Typography variant="body2" className="tabular-nums">
              Rev {row.committedRevision} · {row.previewDigest}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'diff',
        label: 'Allowlisted field revision',
        minWidth: 260,
        render: (row) => (
          <Box>
            <Typography variant="subtitle2">{row.fieldId}</Typography>
            <Typography variant="body2" className="tabular-nums">
              {row.beforeValue} → {row.afterValue}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'reason',
        label: 'Mandatory reason',
        minWidth: 240,
        hideOnMobile: true,
        render: (row) => <Typography variant="body2">{row.reason}</Typography>,
      },
      {
        id: 'actor',
        label: 'Committed by',
        minWidth: 180,
        hideOnMobile: true,
        render: (row) => (
          <Box>
            <Typography variant="body1">{row.actorName}</Typography>
            <Typography variant="body2" className="tabular-nums">
              {formatDateTime(row.committedAt, 'Asia/Dhaka')}
            </Typography>
          </Box>
        ),
      },
    ],
    [formatDateTime],
  );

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

      <OwNextActionBanner
        eyebrow={t('navSectionWorkspace')}
        title={t('wfCorrectionsBannerTitle')}
        description={t('wfCorrectionsBannerDesc')}
        tone={preview ? 'warning' : 'primary'}
        icon={<EditNoteRoundedIcon sx={{ fontSize: 22 }} />}
      />

      <OwSurfaceCard
        title="Step 1 — Select locked record and allowlisted field (A56)"
        subtitle="Direct database editing and arbitrary JSON modifications are prohibited. Only allowlisted fields may be revised."
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {errorText && <Alert severity="error">{errorText}</Alert>}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(3, minmax(0, 1fr))' }, gap: 4 }}>
            <OwSelectField
              id="fm22-case-ref"
              label="Locked case reference"
              value={selectedCase?.reference ?? ''}
              onChange={(val) => {
                setCaseReference(val);
                setPreview(null);
              }}
              options={lockedCases.map((c) => ({
                value: c.reference,
                label: `${c.reference} — ${c.applicantName} (Rev ${c.revision})`,
              }))}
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
                { value: 'passportNumber', label: 'Passport number (F-0018)' },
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
              disabled={!afterValue.trim() || !selectedCase}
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
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px' }}>
              <Typography variant="subtitle2">{preview.fieldLabel}</Typography>
              <OwStatusChip
                label={formatStatusLabel(preview.impactClass, locale)}
                tone={getImpactTone(preview.impactClass)}
                size="compact"
              />
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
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

            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '14px' }}>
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

      <Box>
        <Typography variant="h2" sx={{ mb: '20px' }}>
          Committed correction revision history (FM22)
        </Typography>
        <OwDataTable
          data-testid="correction-history-table"
          rows={history}
          columns={historyColumns}
          getRowId={(r) => r.correctionId}
          totalCount={history.length}
          page={0}
          rowsPerPage={10}
          onPageChange={() => undefined}
          loading={isLoading}
          error={error ? resolveLocalizedErrorMessage(error, t) : null}
          onRetry={() => refetch()}
        />
      </Box>
    </Box>
  );
};

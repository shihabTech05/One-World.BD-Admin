import React, { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { isOfficeConflictError } from '../../api/office/officeWorkflow';
import { downloadOfficeFile } from '../../api/office/officeWorkflows';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type { GovernmentDecisionOutcome } from '../../api/contracts/types';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import GavelRoundedIcon from '@mui/icons-material/GavelRounded';
import { OwButton } from '../../design-system/components/OwButton';
import { OwEmptyState } from '../../design-system/components/OwEmptyState';
import { OwNextActionBanner } from '../../design-system/components/OwNextActionBanner';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwDateField } from '../../shared/forms/OwDateField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import { formatDateTime12h, formatStatusLabel } from '../../utilities/formatters';

/**
 * SC59 — Record Simulated Ministry Decision (OW14 N08).
 */
export const GovernmentDecisionPage: React.FC = () => {
  const { caseId = '' } = useParams();
  const { t, locale } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [outcome, setOutcome] = useState<GovernmentDecisionOutcome>('GOV_APPROVED');
  const [provenanceReference, setProvenanceReference] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [sourceDecisionDate, setSourceDecisionDate] = useState('');
  const [evidenceFileName, setEvidenceFileName] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [conflictDetected, setConflictDetected] = useState(false);

  useEffect(() => {
    setOutcome('GOV_APPROVED');
    setProvenanceReference('');
    setEvidenceNote('');
    setSourceDecisionDate('');
    setEvidenceFileName('');
    setConfirmOpen(false);
    setConflictDetected(false);
  }, [caseId]);

  const caseQuery = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'bd-gov-case-detail', { caseId }),
    queryFn: () => adminApi.getSerbiaCase(caseId),
    enabled: Boolean(session && caseId && !adminApi.isOfficeConnected()),
  });

  const caseRec = caseQuery.data?.data ?? null;
  const officeQuery = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'bd-gov-office-view', { caseId }),
    queryFn: () => adminApi.getOfficeReviewView(caseId, 'BD_GOV_RECORDER'),
    enabled: Boolean(session && caseId && adminApi.isOfficeConnected()),
  });
  const office = officeQuery.data?.data;
  const summary = office?.caseSummary;
  const connected = adminApi.isOfficeConnected();
  const canRecordRole = canPerformAction({
    session,
    action: 'BD_RECORD_GOV_DECISION',
    requiredOffice: 'BD',
  });
  
  const recordMutation = useMutation({
    mutationFn: () =>
      adminApi.recordGovernmentDecision({
        caseId,
        expectedRevision: office?.revision ?? caseRec?.revision ?? 0,
        view: office,
        outcome,
        provenanceReference,
        evidenceNote,
        sourceDecisionDate: sourceDecisionDate || undefined,
        evidenceFileName: evidenceFileName.trim() || undefined,
        actor: session!,
      }),
    onSuccess: () => {
      setConfirmOpen(false);
      setConflictDetected(false);
      notify(t('ow14GovRecordAction'), 'success');
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'bd-gov-office-view') });
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'bd-gov-queue') });
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'office-policy-queue') });
      navigate('/bangladesh/referrals');
    },
    onError: (err) => {
      setConfirmOpen(false);
      if (isOfficeConflictError(err)) {
        setConflictDetected(true);
        void (connected ? officeQuery.refetch() : caseQuery.refetch());
      }
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const isDetailLoading = connected ? officeQuery.isLoading : caseQuery.isLoading;
  const isDetailError = caseQuery.isError || officeQuery.isError;
  const locked = Boolean(caseRec?.governmentDecision);
  const officeReadOnly = connected && Boolean(office && !office.allowedActions.includes('N08'));
  const isDoneOrLocked = locked || officeReadOnly || (connected && Boolean(office) && !canRecordRole);

  return (
    <Box>
      <OwPageHeader
        title={t('ow14GovDetailTitle')}
        subtitle={summary ? `${summary.clientReference} · ${summary.applicantName}` :
          caseRec ? `${caseRec.clientReference} · ${caseRec.applicantName}` : t('ow14GovDetailSubtitle')}
        backLabel={t('back')}
        onBack={() => navigate('/bangladesh/referrals')}
        breadcrumbs={[
          { label: t('workspaceBangladesh'), to: '/bangladesh' },
          { label: t('ow14GovQueueTitle'), to: '/bangladesh/referrals' },
          { label: t('ow14GovDetailTitle') },
        ]}
        actions={
          <OwButton intent="secondary" onClick={() => navigate('/bangladesh/referrals')}>
            {t('ow14GovQueueTitle')}
          </OwButton>
        }
      />

      {isDetailLoading && (
        <OwSurfaceCard>
          <Stack spacing={2}>
            <Skeleton variant="text" width="45%" height={32} />
            <Skeleton variant="rectangular" height={120} />
            <Skeleton variant="rectangular" height={180} />
          </Stack>
        </OwSurfaceCard>
      )}

      {isDetailError && (
        <Alert
          severity="warning"
          sx={{ mb: 4 }}
          action={
            <OwButton intent="text" onClick={() => void (connected ? officeQuery.refetch() : caseQuery.refetch())}>
              {t('retry')}
            </OwButton>
          }
        >
          <Typography variant="subtitle2">{t('ow14BackendPendingTitle')}</Typography>
          <Typography variant="body2">{resolveLocalizedErrorMessage(caseQuery.error ?? officeQuery.error, t)}</Typography>
        </Alert>
      )}

      {!isDetailLoading && !isDetailError && !caseRec && !office && (
        <OwSurfaceCard>
          <OwEmptyState
            variant="empty"
            title={t('noRecords')}
            description={t('ow14RecordNotFoundDesc')}
            actionLabel={t('ow14GovQueueTitle')}
            onAction={() => navigate('/bangladesh/referrals')}
          />
        </OwSurfaceCard>
      )}

      {(caseRec || office) && (
        <Stack spacing={4}>
          <OwNextActionBanner
            eyebrow={t('guideNextActionEyebrow')}
            title={isDoneOrLocked ? t('wfGovDoneTitle') : t('wfGovBannerTitle')}
            description={isDoneOrLocked ? t('wfGovDoneDesc') : t('wfGovBannerDesc')}
            tone={isDoneOrLocked ? 'success' : 'primary'}
            icon={<GavelRoundedIcon sx={{ fontSize: 22 }} />}
          />

          <OwSurfaceCard>
            <Typography variant="h6" sx={{ mb: 1.5 }}>
              {t('ow14ReferralTitle')}
            </Typography>
            <Typography variant="body2">
              {office?.referralReason || caseRec?.referralRecord?.reason || '—'}
            </Typography>
            {(office?.banglaText || caseRec?.translationRecord?.banglaText) && (
              <Box sx={{ mt: 2 }}>
                <Typography variant="subtitle2">{t('ow14TranslationBnSection')}</Typography>
                <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                  {office?.banglaText || caseRec?.translationRecord?.banglaText}
                </Typography>
              </Box>
            )}
            {office?.banglaFile && <Box sx={{ mt: 2 }}><OwButton intent="secondary" startIcon={<DownloadRoundedIcon />} onClick={() => {
              const file = office.banglaFile!;
              void downloadOfficeFile(file.fileId, file.fileName, 'BD_GOV_RECORDER')
                .catch(err => notify(resolveLocalizedErrorMessage(err, t), 'error'));
            }}>{t('officeDownloadPdf')}</OwButton></Box>}
            {(office?.legalEnFile || office?.legalSrFile || office?.physicalFile) && (
              <Stack spacing={1} sx={{ mt: 2 }}>
                {office.physicalFile && (
                  <Typography variant="caption" sx={{ fontFamily: 'monospace', color: OW09_COLORS.secondaryText, overflowWrap: 'anywhere' }}>
                    {t('ow14LegalPinnedReport')}: {office.physicalFile.fileName} · {office.physicalFile.sha256}
                  </Typography>
                )}
                {office.legalEnFile && (
                  <Typography variant="caption" sx={{ fontFamily: 'monospace', color: OW09_COLORS.secondaryText, overflowWrap: 'anywhere' }}>
                    {t('ow14TranslationSourceEn')}: {office.legalEnFile.fileName} · {office.legalEnFile.sha256}
                  </Typography>
                )}
                {office.legalSrFile && (
                  <Typography variant="caption" sx={{ fontFamily: 'monospace', color: OW09_COLORS.secondaryText, overflowWrap: 'anywhere' }}>
                    {t('ow14TranslationSourceSr')}: {office.legalSrFile.fileName} · {office.legalSrFile.sha256}
                  </Typography>
                )}
              </Stack>
            )}
          </OwSurfaceCard>

          {conflictDetected && (
            <Alert
              severity="warning"
              action={
                <OwButton
                  size="small"
                  intent="text"
                  onClick={() => {
                    setConflictDetected(false);
                    void (connected ? officeQuery.refetch() : caseQuery.refetch());
                  }}
                >
                  {t('ow14ReloadLatestDraft')}
                </OwButton>
              }
            >
              {t('errorRevisionConflict')}
            </Alert>
          )}

          {locked && caseRec?.governmentDecision ? (
            <OwSurfaceCard>
              <Stack spacing={1.5}>
                <Alert severity="success">{t('ow14GovAlreadyRecorded')}</Alert>
                <OwStatusChip
                  label={formatStatusLabel(caseRec.governmentDecision.outcome, locale)}
                  tone={caseRec.governmentDecision.outcome === 'GOV_APPROVED' ? 'success' : 'danger'}
                />
                <Typography variant="body2">
                  <strong>{t('ow14GovProvenanceLabel')}:</strong>{' '}
                  {caseRec.governmentDecision.provenanceReference}
                </Typography>
                <Typography variant="body2">
                  <strong>{t('ow14GovEvidenceNoteLabel')}:</strong>{' '}
                  {caseRec.governmentDecision.evidenceNote}
                </Typography>
                <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
                  {caseRec.governmentDecision.recordedBy} ·{' '}
                  {formatDateTime12h(caseRec.governmentDecision.recordedAt, locale, 'Asia/Dhaka')}
                </Typography>
              </Stack>
            </OwSurfaceCard>
          ) : officeReadOnly ? (
            <OwSurfaceCard>
              <Alert severity="info">{t('ow14GovConnectedReadOnly')}</Alert>
            </OwSurfaceCard>
          ) : (
            <OwSurfaceCard>
              <Stack spacing={3}>
                <OwSelectField
                  id="sc59-gov-outcome"
                  label={t('ow14GovOutcomeLabel')}
                  value={outcome}
                  onChange={(val) => setOutcome(val as GovernmentDecisionOutcome)}
                  options={[
                    { value: 'GOV_APPROVED', label: t('ow14GovApprove') },
                    { value: 'GOV_REJECTED', label: t('ow14GovReject') },
                  ]}
                />
                <OwTextField
                  id="sc59-gov-provenance"
                  label={t('ow14GovProvenanceLabel')}
                  required
                  value={provenanceReference}
                  onChange={(e) => setProvenanceReference(e.target.value)}
                  placeholder="e.g. MOE-SIM-2026-0441"
                />
                {adminApi.isOfficeConnected() && (
                  <OwDateField
                    id="sc59-gov-source-date"
                    label={t('ow14GovSourceDateLabel')}
                    required
                    value={sourceDecisionDate}
                    onChange={(e) => setSourceDecisionDate(e.target.value)}
                  />
                )}
                <OwTextField
                  id="sc59-gov-note"
                  label={t('ow14GovEvidenceNoteLabel')}
                  required
                  multiline
                  minRows={4}
                  value={evidenceNote}
                  onChange={(e) => setEvidenceNote(e.target.value)}
                />
                <OwTextField
                  id="sc59-gov-file"
                  label={t('ow14GovEvidenceFileLabel')}
                  value={evidenceFileName}
                  onChange={(e) => setEvidenceFileName(e.target.value)}
                  placeholder="ministry-simulated-letter.pdf"
                />
                <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <OwButton
                    intent="primary"
                    startIcon={<GavelRoundedIcon />}
                    disabled={
                      !canRecordRole ||
                      provenanceReference.trim().length < 4 ||
                      evidenceNote.trim().length < 10 ||
                      (connected && !sourceDecisionDate) ||
                      recordMutation.isPending ||
                      (connected && !office?.allowedActions.includes('N08'))
                    }
                    onClick={() => setConfirmOpen(true)}
                  >
                    {t('ow14GovRecordAction')}
                  </OwButton>
                </Box>
              </Stack>
            </OwSurfaceCard>
          )}
        </Stack>
      )}

      <OwConfirmDialog
        open={confirmOpen}
        title={t('ow14GovRecordAction')}
        description={`${t('ow14GovSimulatedNotice')} ${summary ? `${summary.clientReference} · ` : caseRec ? `${caseRec.clientReference} · ` : ''}${outcome === 'GOV_APPROVED' ? t('ow14GovApprove') : t('ow14GovReject')} · ${t('ow14GovProvenanceLabel')}: ${provenanceReference.trim() || '—'}${sourceDecisionDate ? ` · ${sourceDecisionDate}` : ''}`}
        confirmLabel={t('ow14GovRecordAction')}
        cancelLabel={t('cancel')}
        loading={recordMutation.isPending}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => { if (!recordMutation.isPending) recordMutation.mutate(); }}
      />
    </Box>
  );
};

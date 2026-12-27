import React, { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Grid from '@mui/material/Grid';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { isOfficeConflictError } from '../../api/office/officeWorkflow';
import { downloadOfficeFile, officeLocaleFor } from '../../api/office/officeWorkflows';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import TranslateRoundedIcon from '@mui/icons-material/TranslateRounded';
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
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwPdfPicker } from '../../shared/forms/OwPdfPicker';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { useAuth } from '../authentication/AuthContext';
import { formatDateTime12h, formatStatusLabel } from '../../utilities/formatters';

/**
 * SC57 — Bangla Translation Detail Workspace (OW14 N05–N07).
 */
export const TranslationDetailPage: React.FC = () => {
  const { caseId = '' } = useParams();
  const { t, locale } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [banglaText, setBanglaText] = useState('');
  const [banglaFile, setBanglaFile] = useState<File>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loadedRevision, setLoadedRevision] = useState<number | null>(null);
  const [conflictDetected, setConflictDetected] = useState(false);
  const [draftDirty, setDraftDirty] = useState(false);

  const trQuery = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'bd-translation-detail', { caseId, locale }),
    queryFn: () => adminApi.getTranslation(caseId, officeLocaleFor(locale)),
    enabled: Boolean(session && caseId),
  });

  const tr = trQuery.data?.data ?? null;

  useEffect(() => {
    setBanglaText('');
    setBanglaFile(undefined);
    setLoadedRevision(null);
    setConflictDetected(false);
    setDraftDirty(false);
    setConfirmOpen(false);
  }, [caseId]);

  useEffect(() => {
    if (!tr) return;
    if (loadedRevision === null) {
      setBanglaText(tr.banglaText);
      setLoadedRevision(tr.revision);
      setDraftDirty(false);
      return;
    }
    if (tr.revision !== loadedRevision) {
      if (draftDirty || banglaFile) {
        setConflictDetected(true);
      } else {
        setBanglaText(tr.banglaText);
        setLoadedRevision(tr.revision);
        setConflictDetected(false);
      }
    }
  }, [tr?.caseId, tr?.revision, loadedRevision, draftDirty, banglaFile]);

  const reloadLatestDraft = () => {
    if (!tr) return;
    setBanglaText(tr.banglaText);
    setBanglaFile(undefined);
    setLoadedRevision(tr.revision);
    setDraftDirty(false);
    setConflictDetected(false);
  };

  const saveDraftMutation = useMutation({
    mutationFn: () =>
      adminApi.saveTranslationDraft({
        caseId,
        expectedRevision: loadedRevision ?? tr?.revision ?? 0,
        banglaText,
        banglaFile, banglaFileName: banglaFile?.name, view: tr?.officeView,
        actor: session!,
      }),
    onSuccess: (res) => {
      setBanglaFile(undefined);
      setDraftDirty(false);
      setConflictDetected(false);
      if (res?.data) {
        setBanglaText(res.data.banglaText);
        setLoadedRevision(res.data.revision);
      } else {
        setLoadedRevision(null);
      }
      notify(t('ow14TranslationSaveDraft'), 'success');
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'bd-translation-detail') });
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'bd-translation-queue') });
    },
    onError: (err) => {
      if (isOfficeConflictError(err)) {
        setConflictDetected(true);
        void trQuery.refetch();
      }
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      adminApi.submitTranslation({
        caseId,
        expectedRevision: loadedRevision ?? tr?.revision ?? 0,
        expectedSourceEnDigest: tr?.sourceLegalEnDigest ?? '',
        expectedSourceSrDigest: tr?.sourceLegalSrDigest ?? '',
        view: tr?.officeView,
        actor: session!,
      }),
    onSuccess: () => {
      setConfirmOpen(false);
      setDraftDirty(false);
      setConflictDetected(false);
      notify(t('ow14TranslationSubmit'), 'success');
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'bd-translation-detail') });
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'bd-translation-queue') });
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'bd-gov-queue') });
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'office-policy-queue') });
      navigate('/bangladesh/translation');
    },
    onError: (err) => {
      setConfirmOpen(false);
      if (isOfficeConflictError(err)) {
        setConflictDetected(true);
        void trQuery.refetch();
      }
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const isSubmitted = tr?.status === 'SUBMITTED';
  const needsSaveBeforeSubmit = Boolean(
    tr &&
      !isSubmitted &&
      !tr.staleSourceDetected &&
      (!tr.banglaFile ||
        Boolean(banglaFile) ||
        banglaText !== tr.banglaText ||
        banglaText.trim().length < 10),
  );

  return (
    <Box>
      <OwPageHeader
        title={t('ow14TranslationDetailTitle')}
        subtitle={t('ow14TranslationDetailSubtitle')}
        backLabel={t('back')}
        onBack={() => navigate('/bangladesh/translation')}
        breadcrumbs={[
          { label: t('workspaceBangladesh'), to: '/bangladesh' },
          { label: t('ow14TranslationQueueTitle'), to: '/bangladesh/translation' },
          { label: t('ow14TranslationDetailTitle') },
        ]}
        actions={
          <OwButton intent="secondary" onClick={() => navigate('/bangladesh/translation')}>
            {t('ow14TranslationQueueTitle')}
          </OwButton>
        }
      />

      {trQuery.isLoading && (
        <OwSurfaceCard>
          <Stack spacing={2}>
            <Skeleton variant="text" width="45%" height={32} />
            <Skeleton variant="rectangular" height={120} />
            <Skeleton variant="rectangular" height={160} />
          </Stack>
        </OwSurfaceCard>
      )}

      {trQuery.isError && (
        <Alert
          severity="warning"
          sx={{ mb: 4 }}
          action={
            <OwButton intent="text" onClick={() => void trQuery.refetch()}>
              {t('retry')}
            </OwButton>
          }
        >
          <Typography variant="subtitle2">{t('ow14BackendPendingTitle')}</Typography>
          <Typography variant="body2">{resolveLocalizedErrorMessage(trQuery.error, t)}</Typography>
        </Alert>
      )}

      {!trQuery.isLoading && !trQuery.isError && !tr && (
        <OwSurfaceCard>
          <OwEmptyState
            variant="empty"
            title={t('noRecords')}
            description={t('ow14RecordNotFoundDesc')}
            actionLabel={t('ow14TranslationQueueTitle')}
            onAction={() => navigate('/bangladesh/translation')}
          />
        </OwSurfaceCard>
      )}

      {tr && (
        <Stack spacing={4}>
          <OwNextActionBanner
            eyebrow={t('guideNextActionEyebrow')}
            title={isSubmitted ? t('wfTranslationDoneTitle') : t('wfTranslationBannerTitle')}
            description={isSubmitted ? t('wfTranslationDoneDesc') : t('wfTranslationBannerDesc')}
            tone={isSubmitted ? 'success' : 'primary'}
            icon={<TranslateRoundedIcon sx={{ fontSize: 22 }} />}
          />

          {tr.staleSourceDetected && (
            <Alert
              severity="error"
              action={
                <OwButton size="small" intent="text" onClick={() => void trQuery.refetch()}>
                  {t('ow14ReloadLatestDraft')}
                </OwButton>
              }
            >
              {t('ow14TranslationStaleWarning')}
            </Alert>
          )}

          {conflictDetected && (
            <Alert
              severity="warning"
              action={
                <OwButton size="small" intent="text" onClick={reloadLatestDraft}>
                  {t('ow14ReloadLatestDraft')}
                </OwButton>
              }
            >
              {t('connectedVersionConflictNotice')}
            </Alert>
          )}

          <Grid container spacing={3}>
            <Grid size={{ xs: 12, md: 6 }}>
              <OwSurfaceCard>
                <Typography variant="h6" sx={{ mb: 1 }}>
                  {t('ow14TranslationSourceEn')}
                </Typography>
                <Typography variant="body2" sx={{ mb: 1.5 }}>
                  {tr.sourceLegalEnSummary}
                </Typography>
                <Typography variant="caption" sx={{ display: 'block', mb: '14px', fontFamily: 'monospace', color: OW09_COLORS.secondaryText, overflowWrap: 'anywhere' }}>
                  {tr.sourceLegalEnFileName} · {tr.sourceLegalEnDigest}
                </Typography>
                {tr.officeView?.english && <OwButton intent="secondary" startIcon={<DownloadRoundedIcon />} onClick={() =>
                  void downloadOfficeFile(tr.officeView!.english!, tr.sourceLegalEnFileName, 'BD_TRANSLATOR')
                    .catch(err => notify(resolveLocalizedErrorMessage(err, t), 'error'))}>
                  {t('officeDownloadPdf')}</OwButton>}
              </OwSurfaceCard>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <OwSurfaceCard>
                <Typography variant="h6" sx={{ mb: 1 }}>
                  {t('ow14TranslationSourceSr')}
                </Typography>
                <Typography variant="body2" sx={{ mb: 1.5 }}>
                  {tr.sourceLegalSrSummary}
                </Typography>
                <Typography variant="caption" sx={{ display: 'block', mb: '14px', fontFamily: 'monospace', color: OW09_COLORS.secondaryText, overflowWrap: 'anywhere' }}>
                  {tr.sourceLegalSrFileName} · {tr.sourceLegalSrDigest}
                </Typography>
                {tr.officeView?.serbian && <OwButton intent="secondary" startIcon={<DownloadRoundedIcon />} onClick={() =>
                  void downloadOfficeFile(tr.officeView!.serbian!, tr.sourceLegalSrFileName, 'BD_TRANSLATOR')
                    .catch(err => notify(resolveLocalizedErrorMessage(err, t), 'error'))}>
                  {t('officeDownloadPdf')}</OwButton>}
              </OwSurfaceCard>
            </Grid>
          </Grid>

          <OwSurfaceCard>
            <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', mb: '14px' }}>
              <Typography variant="h6">{t('ow14TranslationBnSection')}</Typography>
              <OwStatusChip
                label={formatStatusLabel(tr.status, locale)}
                tone={isSubmitted ? 'success' : 'warning'}
              />
            </Stack>

            <Stack spacing={2.5}>
              <OwTextField
                id="sc57-bn-text"
                label={t('ow14TranslationTextLabel')}
                multiline
                minRows={5}
                value={banglaText}
                disabled={isSubmitted}
                onChange={(e) => { setBanglaText(e.target.value); setDraftDirty(true); }}
              />
              <OwPdfPicker label={t('officeBanglaPdf')} file={banglaFile}
                disabled={isSubmitted} onChange={(f) => { setBanglaFile(f); setDraftDirty(true); }} />
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText, overflowWrap: 'anywhere' }}>
                {tr.banglaFile
                  ? `${tr.banglaFile.fileName} (${tr.banglaFile.sha256})`
                  : t('ow14TranslationNoBnFile')}
              </Typography>
              {tr.officeView && tr.banglaFile && <OwButton intent="secondary" startIcon={<DownloadRoundedIcon />} onClick={() => {
                const file = tr.banglaFile!;
                void downloadOfficeFile(file.fileId, file.fileName, 'BD_TRANSLATOR')
                  .catch(err => notify(resolveLocalizedErrorMessage(err, t), 'error'));
              }}>{t('officeDownloadPdf')}</OwButton>}

              {!isSubmitted && needsSaveBeforeSubmit && (
                <Alert severity="info">{t('ow14SaveDraftFirstHint')}</Alert>
              )}

              {!isSubmitted && (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ justifyContent: 'flex-end' }}>
                  <OwButton
                    intent="secondary"
                    startIcon={<SaveRoundedIcon />}
                    loading={saveDraftMutation.isPending}
                    onClick={() => saveDraftMutation.mutate()}
                  >
                    {t('ow14TranslationSaveDraft')}
                  </OwButton>
                  <OwButton
                    intent="primary"
                    startIcon={<SendRoundedIcon />}
                    disabled={
                      Boolean(tr.staleSourceDetected) ||
                      conflictDetected ||
                      banglaText.trim().length < 10 ||
                      !tr.banglaFile ||
                      Boolean(banglaFile) ||
                      banglaText !== tr.banglaText ||
                      submitMutation.isPending
                    }
                    loading={submitMutation.isPending}
                    onClick={() => setConfirmOpen(true)}
                  >
                    {t('ow14TranslationSubmit')}
                  </OwButton>
                </Stack>
              )}

              <Divider />
              <Typography variant="subtitle2">{t('ow14LegalVersionHistory')}</Typography>
              {tr.history.length === 0 ? (
                <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                  —
                </Typography>
              ) : (
                tr.history.map((v) => (
                  <Typography key={`bn-${v.version}`} variant="caption" sx={{ display: 'block' }}>
                    v{v.version} · {v.fileName} · {formatDateTime12h(v.uploadedAt, locale, 'Asia/Dhaka')}
                  </Typography>
                ))
              )}
            </Stack>
          </OwSurfaceCard>
        </Stack>
      )}

      <OwConfirmDialog
        open={confirmOpen}
        title={t('ow14TranslationSubmit')}
        description={
          tr
            ? `${t('ow14TranslationDetailSubtitle')} EN: ${tr.sourceLegalEnFileName} · SR: ${tr.sourceLegalSrFileName} · BN: ${tr.banglaFile?.fileName ?? '—'}`
            : t('ow14TranslationDetailSubtitle')
        }
        confirmLabel={t('ow14TranslationSubmit')}
        cancelLabel={t('cancel')}
        loading={submitMutation.isPending}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => { if (!submitMutation.isPending) submitMutation.mutate(); }}
      />
    </Box>
  );
};

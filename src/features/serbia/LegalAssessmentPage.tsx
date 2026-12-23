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
import { downloadOfficeFile, officeLocaleFor } from '../../api/office/officeWorkflows';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import BalanceRoundedIcon from '@mui/icons-material/BalanceRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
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
 * SC55 — Serbia Legal Assessment Workspace (OW14 N01–N03).
 */
export const LegalAssessmentPage: React.FC = () => {
  const { caseId = '' } = useParams();
  const { t, locale } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [enSummary, setEnSummary] = useState('');
  const [srSummary, setSrSummary] = useState('');
  const [enFile, setEnFile] = useState<File>();
  const [srFile, setSrFile] = useState<File>();
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);

  const legalQuery = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'rs-legal-detail', { caseId, locale }),
    queryFn: () => adminApi.getLegalAssessment(caseId, officeLocaleFor(locale)),
    enabled: Boolean(session && caseId),
  });

  const caseQuery = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'rs-case-for-legal', { caseId }),
    queryFn: () => adminApi.getSerbiaCase(caseId),
    enabled: Boolean(session && caseId && !adminApi.isOfficeConnected()),
  });

  const legal = legalQuery.data?.data ?? null;
  const caseRec = legalQuery.data?.data?.officeView?.caseSummary ?? caseQuery.data?.data ?? null;

  useEffect(() => {
    setEnSummary('');
    setSrSummary('');
    setEnFile(undefined);
    setSrFile(undefined);
  }, [caseId]);

  useEffect(() => {
    if (legal) {
      setEnSummary(legal.enSummary);
      setSrSummary(legal.srSummary);
    }
  }, [legal?.caseId, legal?.revision]);

  const saveDraftMutation = useMutation({
    mutationFn: () =>
      adminApi.saveLegalDraft({
        caseId,
        expectedRevision: legal?.revision ?? 0,
        enSummary,
        srSummary,
        enFile, srFile, enFileName: enFile?.name, srFileName: srFile?.name, view: legal?.officeView,
        actor: session!,
      }),
    onSuccess: () => {
      setEnFile(undefined);
      setSrFile(undefined);
      notify(t('ow14LegalSaveDraft'), 'success');
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'serbia', 'rs-legal-detail') });
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'serbia', 'rs-legal-queue') });
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      adminApi.submitLegalAssessment({
        caseId,
        expectedRevision: legal?.revision ?? 0,
        view: legal?.officeView,
        actor: session!,
      }),
    onSuccess: () => {
      setConfirmSubmitOpen(false);
      notify(t('ow14LegalSubmitBoth'), 'success');
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'serbia', 'rs-legal-queue') });
      void queryClient.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'serbia', 'rs-case-for-legal') });
      navigate('/serbia/legal');
    },
    onError: (err) => {
      setConfirmSubmitOpen(false);
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const isSubmitted = legal?.status === 'SUBMITTED';
  const canSubmitAtomically = Boolean(
    legal &&
      !isSubmitted &&
      enSummary.trim().length >= 10 &&
      srSummary.trim().length >= 10 &&
      legal.enFile &&
      legal.srFile && !enFile && !srFile && enSummary === legal.enSummary && srSummary === legal.srSummary,
  );

  return (
    <Box>
      <OwPageHeader
        title={t('ow14LegalDetailTitle')}
        subtitle={caseRec ? `${caseRec.clientReference} · ${caseRec.applicantName}` : t('ow14LegalDetailSubtitle')}
        backLabel={t('back')}
        onBack={() => navigate('/serbia/legal')}
        breadcrumbs={[
          { label: t('workspaceSerbia'), to: '/serbia' },
          { label: t('ow14LegalQueueTitle'), to: '/serbia/legal' },
          { label: t('ow14LegalDetailTitle') },
        ]}
        actions={
          <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', maxWidth: '100%' }}>
            <OwButton intent="secondary" onClick={() => navigate('/serbia/legal')}>
              {t('ow14LegalQueueTitle')}
            </OwButton>
            {caseId && (
              <OwButton intent="secondary" onClick={() => navigate(`/serbia/cases/${caseId}`)}>
                {t('navRsDashboard')}
              </OwButton>
            )}
          </Stack>
        }
      />

      {legalQuery.isLoading && (
        <OwSurfaceCard>
          <Stack spacing={2}>
            <Skeleton variant="text" width="45%" height={32} />
            <Skeleton variant="rectangular" height={120} />
            <Skeleton variant="rectangular" height={180} />
          </Stack>
        </OwSurfaceCard>
      )}

      {legalQuery.isError && (
        <Alert
          severity="warning"
          sx={{ mb: 4 }}
          action={
            <OwButton intent="text" onClick={() => void legalQuery.refetch()}>
              {t('retry')}
            </OwButton>
          }
        >
          <Typography variant="subtitle2">{t('ow14BackendPendingTitle')}</Typography>
          <Typography variant="body2">{resolveLocalizedErrorMessage(legalQuery.error, t)}</Typography>
        </Alert>
      )}

      {!legalQuery.isLoading && !legalQuery.isError && !legal && (
        <OwSurfaceCard>
          <OwEmptyState
            variant="empty"
            title={t('noRecords')}
            description={t('ow14RecordNotFoundDesc')}
            actionLabel={t('ow14LegalQueueTitle')}
            onAction={() => navigate('/serbia/legal')}
          />
        </OwSurfaceCard>
      )}

      {legal && (
        <Stack spacing={4}>
          <OwNextActionBanner
            eyebrow={t('guideNextActionEyebrow')}
            title={isSubmitted ? t('wfLegalDoneTitle') : t('wfLegalBannerTitle')}
            description={isSubmitted ? t('wfLegalDoneDesc') : t('wfLegalBannerDesc')}
            tone={isSubmitted ? 'success' : 'primary'}
            icon={<BalanceRoundedIcon sx={{ fontSize: 22 }} />}
          />

          <OwSurfaceCard>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <Box>
                <Typography variant="h6">{t('ow14LegalPinnedReport')}</Typography>
                <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText, mt: 0.5, mb: 1.5 }}>
                  {legal.pinnedPhysicalReportFileName} · Source v{legal.sourceVersion}
                </Typography>
                  {legal.officeView?.physicalFile && (
                    <Box sx={{ mb: 1.5 }}>
                      <OwButton intent="secondary" startIcon={<DownloadRoundedIcon />} onClick={() => {
                        const file = legal.officeView!.physicalFile!;
                        void downloadOfficeFile(file.fileId, file.fileName, 'RS_LEGAL')
                          .catch(err => notify(resolveLocalizedErrorMessage(err, t), 'error'));
                      }}>{t('officeDownloadPdf')}</OwButton>
                    </Box>
                  )}
                <Typography variant="caption" sx={{ display: 'block', fontFamily: 'monospace', color: OW09_COLORS.secondaryText, overflowWrap: 'anywhere' }}>
                  {legal.pinnedPhysicalReportDigest}
                </Typography>
              </Box>
              <OwStatusChip
                label={formatStatusLabel(legal.status, locale)}
                tone={isSubmitted ? 'success' : 'warning'}
              />
            </Stack>
            {caseRec && (
              <Box sx={{ mt: 2 }}>
                <Typography variant="body2">
                  <strong>{t('labelSubmittingCompany')}:</strong>{' '}
                  {caseRec.submittingCompanyName || t('labelNotApplicable')}
                </Typography>
                <Typography variant="body2">
                  <strong>{t('labelVerifiedEmployer')}:</strong>{' '}
                  {caseRec.verifiedEmployerName || caseQuery.data?.data?.employerDeclaredName || t('labelNotApplicable')}
                </Typography>
              </Box>
            )}
          </OwSurfaceCard>

          <Alert severity="info">{t('ow14LegalAtomicWarning')}</Alert>

          <Grid container spacing={3}>
            <Grid size={{ xs: 12, md: 6 }}>
              <OwSurfaceCard>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  {t('ow14LegalEnSection')}
                </Typography>
                <Stack spacing={2.5}>
                  <OwTextField
                    id="sc55-en-summary"
                    label={`${t('ow14LegalSummaryLabel')} (EN)`}
                    multiline
                    minRows={4}
                    value={enSummary}
                    disabled={isSubmitted}
                    onChange={(e) => setEnSummary(e.target.value)}
                  />
                  <OwPdfPicker label={t('officeLegalEnglishPdf')} file={enFile}
                    disabled={isSubmitted} onChange={setEnFile} />
                  <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText, overflowWrap: 'anywhere' }}>
                    {legal.enFile
                      ? `${legal.enFile.fileName} (${legal.enFile.sha256})`
                      : 'No EN legal artifact attached yet.'}
                  </Typography>
                  {legal.officeView && legal.enFile && <OwButton intent="secondary" startIcon={<DownloadRoundedIcon />} onClick={() => {
                    const file = legal.enFile!;
                    void downloadOfficeFile(file.fileId, file.fileName, 'RS_LEGAL')
                      .catch(err => notify(resolveLocalizedErrorMessage(err, t), 'error'));
                  }}>{t('officeDownloadPdf')}</OwButton>}
                  <Divider />
                  <Typography variant="subtitle2">{t('ow14LegalVersionHistory')} (EN)</Typography>
                  {legal.enHistory.length === 0 ? (
                    <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                      —
                    </Typography>
                  ) : (
                    legal.enHistory.map((v) => (
                      <Typography key={`en-${v.version}`} variant="caption" sx={{ display: 'block' }}>
                        v{v.version} · {v.fileName} · {formatDateTime12h(v.uploadedAt, locale, 'Europe/Belgrade')}
                      </Typography>
                    ))
                  )}
                </Stack>
              </OwSurfaceCard>
            </Grid>

            <Grid size={{ xs: 12, md: 6 }}>
              <OwSurfaceCard>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  {t('ow14LegalSrSection')}
                </Typography>
                <Stack spacing={2.5}>
                  <OwTextField
                    id="sc55-sr-summary"
                    label={`${t('ow14LegalSummaryLabel')} (SR)`}
                    multiline
                    minRows={4}
                    value={srSummary}
                    disabled={isSubmitted}
                    onChange={(e) => setSrSummary(e.target.value)}
                  />
                  <OwPdfPicker label={t('officeLegalSerbianPdf')} file={srFile}
                    disabled={isSubmitted} onChange={setSrFile} />
                  <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText, overflowWrap: 'anywhere' }}>
                    {legal.srFile
                      ? `${legal.srFile.fileName} (${legal.srFile.sha256})`
                      : 'No SR legal artifact attached yet.'}
                  </Typography>
                  {legal.officeView && legal.srFile && <OwButton intent="secondary" startIcon={<DownloadRoundedIcon />} onClick={() => {
                    const file = legal.srFile!;
                    void downloadOfficeFile(file.fileId, file.fileName, 'RS_LEGAL')
                      .catch(err => notify(resolveLocalizedErrorMessage(err, t), 'error'));
                  }}>{t('officeDownloadPdf')}</OwButton>}
                  <Divider />
                  <Typography variant="subtitle2">{t('ow14LegalVersionHistory')} (SR)</Typography>
                  {legal.srHistory.length === 0 ? (
                    <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                      —
                    </Typography>
                  ) : (
                    legal.srHistory.map((v) => (
                      <Typography key={`sr-${v.version}`} variant="caption" sx={{ display: 'block' }}>
                        v{v.version} · {v.fileName} · {formatDateTime12h(v.uploadedAt, locale, 'Europe/Belgrade')}
                      </Typography>
                    ))
                  )}
                </Stack>
              </OwSurfaceCard>
            </Grid>
          </Grid>

          {!isSubmitted && !canSubmitAtomically && (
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
                {t('ow14LegalSaveDraft')}
              </OwButton>
              <OwButton
                intent="primary"
                startIcon={<SendRoundedIcon />}
                disabled={!canSubmitAtomically || submitMutation.isPending}
                loading={submitMutation.isPending}
                onClick={() => setConfirmSubmitOpen(true)}
              >
                {t('ow14LegalSubmitBoth')}
              </OwButton>
            </Stack>
          )}
        </Stack>
      )}

      <OwConfirmDialog
        open={confirmSubmitOpen}
        title={t('ow14LegalSubmitBoth')}
        description={t('ow14LegalAtomicWarning')}
        confirmLabel={t('ow14LegalSubmitBoth')}
        cancelLabel={t('cancel')}
        loading={submitMutation.isPending}
        onClose={() => setConfirmSubmitOpen(false)}
        onConfirm={() => submitMutation.mutate()}
      />
    </Box>
  );
};

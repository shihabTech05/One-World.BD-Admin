import {OfficeEvidenceRequests} from '../office/OfficeEvidenceRequests';
import React, { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { isOfficeConflictError } from '../../api/office/officeWorkflow';
import { readOfficeQueue, downloadOfficeFile } from '../../api/office/officeWorkflows';
import type { OfficeQueueRow } from '../../api/office/office-client.mjs';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type { FinalCheckerAction } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { useAuth } from '../authentication/AuthContext';

export function formatPendingDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds >= 3600 && seconds % 3600 === 0) return `${seconds / 3600} h`;
  if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds} s`;
}

export function OfficeFinalQueue() {
  const { session } = useAuth();
  const role = session?.activeRole === 'RS_FINAL' ? 'RS_FINAL' : 'RS_DECIDER';
  const { t, locale } = useLocalization();
  const queueTitle = role === 'RS_FINAL' ? t('ow14FinalCheckerTitle') : t('ow14EvidenceReviewQueueTitle');
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);
  const query = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'office-final-queue', { role }),
    queryFn: ({ signal }) => adminApi.isOfficeConnected()
      ? readOfficeQueue(role, signal)
      : adminApi.getOfficeQueue(role), enabled: Boolean(session),
  });
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (query.data?.data ?? []).filter(row => !q || [row.clientReference, row.applicantName,
      row.submittingCompanyName, row.verifiedEmployerName].some(value => value?.toLowerCase().includes(q)));
  }, [query.data, search]);
  const columns = useMemo<OwTableColumn<OfficeQueueRow>[]>(() => [
    { id: 'reference', label: t('rsColClientRef'), render: row => <Stack>
      <Typography variant="subtitle2">{row.clientReference}</Typography>
      <Typography variant="body2">{row.applicantName}</Typography>
    </Stack> },
    { id: 'company', label: t('labelSubmittingCompany'), hideOnMobile: true,
      render: row => row.submittingCompanyName || t('labelNotApplicable') },
    { id: 'employer', label: t('labelVerifiedEmployer'), hideOnMobile: true,
      render: row => row.verifiedEmployerName || t('labelNotApplicable') },
    { id: 'action', label: t('bdColAction'), align: 'right', render: row =>
      <OwButton size="small" intent="secondary" onClick={e => { e.stopPropagation(); navigate('/serbia/cases/' + row.caseId); }}>
        {queueTitle}</OwButton> },
  ], [t, navigate, locale, queueTitle]);
  return <Box>
    <OwPageHeader title={queueTitle} subtitle={t('navRsDashboard')} />
    <OwDataTable rows={rows.slice(page * size, (page + 1) * size)} columns={columns} getRowId={r => r.caseId}
      totalCount={rows.length} page={page} rowsPerPage={size} onPageChange={setPage}
      onRowsPerPageChange={n => { setSize(n); setPage(0); }}
      searchValue={search} onSearchChange={v => { setSearch(v); setPage(0); }}
      loading={query.isLoading} error={query.isError ? resolveLocalizedErrorMessage(query.error, t) : null}
      onRetry={() => void query.refetch()} onRowClick={row => navigate('/serbia/cases/' + row.caseId)} />
  </Box>;
}

export function OfficeFinalReview() {
  const { caseId = '' } = useParams();
  const { session } = useAuth();
  const role = session?.activeRole === 'RS_FINAL' ? 'RS_FINAL' : 'RS_DECIDER';
  const { t, formatDateTime } = useLocalization();
  const pageTitle = role === 'RS_FINAL' ? t('ow14FinalCheckerTitle') : t('ow14EvidenceReviewQueueTitle');
  const { notify } = useNotification();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [action, setAction] = useState<FinalCheckerAction>('ACCEPT');
  const [comment, setComment] = useState('');
  const [policy, setPolicy] = useState('');
  const [reason, setReason] = useState('');
  const [confirmDecisionOpen, setConfirmDecisionOpen] = useState(false);
  const [confirmReferralOpen, setConfirmReferralOpen] = useState(false);
  const [conflictDetected, setConflictDetected] = useState(false);
  useEffect(() => {
    setAction('ACCEPT');
    setComment('');
    setPolicy('');
    setReason('');
    setConfirmDecisionOpen(false);
    setConfirmReferralOpen(false);
    setConflictDetected(false);
  }, [caseId]);
  const query = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'office-final-view', { caseId, role }),
    queryFn: () => adminApi.getOfficeReviewView(caseId, role), enabled: Boolean(session && caseId),
  });
  const view = query.data?.data;
  const finish = (referred = false) => {
    void cache.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'serbia', 'office-final-queue') });
    void cache.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'serbia', 'office-final-view') });
    void cache.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'serbia', 'office-pending-notices') });
    void cache.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'serbia', 'clock-notices') });
    void cache.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'serbia', 'office-policy-queue') });
    if (referred) {
      void cache.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'bd-gov-queue') });
      void cache.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'bd-translation-queue') });
      void cache.invalidateQueries({ queryKey: createScopedQueryPrefix(session, 'bangladesh', 'office-policy-queue') });
    }
    navigate('/serbia');
  };
  const decide = useMutation({
    mutationFn: () => {
      if (!session || !view) throw Error('Missing office view');
      return adminApi.submitFinalCheckerDecision({ caseId, expectedRevision: view.revision, view, action,
        comment, pendingOptionId: action === 'PENDING' ? policy : undefined, actor: session });
    },
    onSuccess: () => {
      setConfirmDecisionOpen(false);
      setConflictDetected(false);
      notify(t('ow14FinalCheckerSubmit'), 'success');
      finish(false);
    },
    onError: err => {
      setConfirmDecisionOpen(false);
      if (isOfficeConflictError(err)) {
        setConflictDetected(true);
        void query.refetch();
      }
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });
  const refer = useMutation({
    mutationFn: () => {
      if (!session || !view) throw Error('Missing office view');
      return adminApi.submitCaseReferral({ caseId, expectedRevision: view.revision, view, reason, actor: session });
    },
    onSuccess: () => {
      setConfirmReferralOpen(false);
      setConflictDetected(false);
      notify(t('ow14ReferralSubmit'), 'success');
      finish(true);
    },
    onError: err => {
      setConfirmReferralOpen(false);
      if (isOfficeConflictError(err)) {
        setConflictDetected(true);
        void query.refetch();
      }
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });
  const download = (file?: { fileId: string; fileName: string } | null) => file && (
    <OwButton intent="secondary" onClick={() => void downloadOfficeFile(file.fileId, file.fileName, role)
      .catch(err => notify(resolveLocalizedErrorMessage(err, t), 'error'))}>{t('officeDownloadPdf')}</OwButton>
  );
  const caseLabel = view?.caseSummary ? `${view.caseSummary.clientReference} · ${view.caseSummary.applicantName}` : caseId;
  const packagePreview = view
    ? `EN: ${view.legalEnFile?.fileName ?? '—'} · SR: ${view.legalSrFile?.fileName ?? '—'} · ${t('ow14LegalPinnedReport')}: ${view.physicalFile?.fileName ?? '—'}`
    : '';
  const selectedPolicy = view?.options?.find(o => o.id === policy);
  const actionLabel = action === 'ACCEPT' ? t('ow14FinalCheckerAccept') : action === 'REJECT' ? t('ow14FinalCheckerReject') : t('ow14FinalCheckerPending');
  return <Box>
    <OwPageHeader title={pageTitle}
      subtitle={view?.caseSummary ? view.caseSummary.clientReference + ' · ' + view.caseSummary.applicantName : undefined}
      actions={<OwButton intent="secondary" onClick={() => navigate('/serbia')}>{t('navRsDashboard')}</OwButton>} />
    {query.isError && <Alert severity="error" action={<OwButton intent="text" onClick={() => void query.refetch()}>{t('retry')}</OwButton>}>
      {resolveLocalizedErrorMessage(query.error, t)}
    </Alert>}
    {conflictDetected && <Alert severity="warning" sx={{ mb: 2 }} action={<OwButton size="small" intent="text" onClick={() => { setConflictDetected(false); void query.refetch(); }}>{t('ow14ReloadLatestDraft')}</OwButton>}>
      {t('errorRevisionConflict')}
    </Alert>}
    {view && <Stack spacing={3}>
      <OwSurfaceCard title={t('ow14LegalDetailTitle')}>
        <Stack spacing={2}>
          {view.physicalFile && <><Typography>{view.physicalFile.fileName}</Typography>
            <Typography variant="caption" sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}>{view.physicalFile.sha256}</Typography>
            {download(view.physicalFile)}</>}
          {view.legalEnFile && <><Typography variant="subtitle2">EN · {view.legalEnFile.fileName}</Typography>
            <Typography variant="caption" sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}>{view.legalEnFile.sha256}</Typography>
            <Typography>{view.enSummary}</Typography>{download(view.legalEnFile)}</>}
          {view.legalSrFile && <><Typography variant="subtitle2">SR · {view.legalSrFile.fileName}</Typography>
            <Typography variant="caption" sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}>{view.legalSrFile.sha256}</Typography>
            <Typography>{view.srSummary}</Typography>{download(view.legalSrFile)}</>}
        </Stack>
      </OwSurfaceCard>
      {role !== 'RS_FINAL' && <OfficeEvidenceRequests caseId={caseId} role="RS_DECIDER"/>}
      {view.dueAt && <Alert severity="info">{t('ow14FinalCheckerPendingDeadlineLabel')}: {formatDateTime(view.dueAt, 'Europe/Belgrade')}</Alert>}
      {role === 'RS_FINAL' && view.allowedActions.includes('A42') && <OwSurfaceCard title={t('ow14FinalCheckerTitle')}>
        <Stack spacing={2}>
          <OwSelectField id="office-final-action" label={t('ow14FinalCheckerTitle')} value={action}
            onChange={v => setAction(v as FinalCheckerAction)} options={[
              { value: 'ACCEPT', label: t('ow14FinalCheckerAccept') },
              { value: 'REJECT', label: t('ow14FinalCheckerReject') },
              { value: 'PENDING', label: t('ow14FinalCheckerPending'), disabled: !view.options?.length },
            ]} />
          {!view.options?.length && <Alert severity="info">{t('ow14FinalCheckerPendingUnavailable')}</Alert>}
          {action === 'PENDING' && Boolean(view.options?.length) && <OwSelectField id="office-pending-policy"
            label={t('ow14FinalCheckerPendingOptionLabel')} value={policy} onChange={setPolicy}
            options={(view.options ?? []).map(o => ({ value: o.id, label: `${o.code} · ${formatPendingDuration(o.seconds)}` }))} />}
          <OwTextField id="office-final-comment" label={t('ow14FinalCheckerCommentLabel')}
            required={action === 'REJECT'} multiline minRows={3} value={comment} onChange={e => setComment(e.target.value)} />
          <OwButton loading={decide.isPending} disabled={(action === 'REJECT' && !comment.trim()) ||
            (action === 'PENDING' && !view.options?.some(o => o.id === policy)) || decide.isPending}
            onClick={() => setConfirmDecisionOpen(true)}>{t('ow14FinalCheckerSubmit')}</OwButton>
        </Stack>
      </OwSurfaceCard>}
      {role === 'RS_FINAL' && view.allowedActions.includes('N04') && <OwSurfaceCard title={t('ow14ReferralTitle')}>
        <Stack spacing={2}>
          <OwTextField id="office-referral-reason" label={t('ow14ReferralReasonLabel')} required multiline
            minRows={2} value={reason} onChange={e => setReason(e.target.value)} />
          <OwButton intent="secondary" loading={refer.isPending} disabled={!reason.trim() || refer.isPending}
            onClick={() => setConfirmReferralOpen(true)}>{t('ow14ReferralSubmit')}</OwButton>
        </Stack>
      </OwSurfaceCard>}
    </Stack>}
    <OwConfirmDialog
      open={confirmDecisionOpen}
      title={t('ow14FinalCheckerSubmit')}
      description={`${caseLabel} · ${actionLabel}${selectedPolicy ? ` (${selectedPolicy.code} · ${formatPendingDuration(selectedPolicy.seconds)})` : ''}${packagePreview ? ` · ${packagePreview}` : ''}`}
      confirmLabel={t('ow14FinalCheckerSubmit')}
      cancelLabel={t('cancel')}
      loading={decide.isPending}
      onClose={() => setConfirmDecisionOpen(false)}
      onConfirm={() => { if (!decide.isPending) decide.mutate(); }}
    />
    <OwConfirmDialog
      open={confirmReferralOpen}
      title={t('ow14ReferralSubmit')}
      description={`${caseLabel} · ${reason.trim()}${packagePreview ? ` · ${packagePreview}` : ''}`}
      confirmLabel={t('ow14ReferralSubmit')}
      cancelLabel={t('cancel')}
      loading={refer.isPending}
      onClose={() => setConfirmReferralOpen(false)}
      onConfirm={() => { if (!refer.isPending) refer.mutate(); }}
    />
  </Box>;
}

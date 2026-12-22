import { OfficeEscalationsPanel } from '../office/OfficeEscalationsPanel';
import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import FolderSharedRoundedIcon from '@mui/icons-material/FolderSharedRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import NotificationImportantRoundedIcon from '@mui/icons-material/NotificationImportantRounded';
import PendingActionsRoundedIcon from '@mui/icons-material/PendingActionsRounded';
import PolicyRoundedIcon from '@mui/icons-material/PolicyRounded';
import RuleFolderRoundedIcon from '@mui/icons-material/RuleFolderRounded';
import SyncProblemRoundedIcon from '@mui/icons-material/SyncProblemRounded';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type { EscalationTaskRecord } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OwWorkflowJourneyBar } from '../../design-system/components/OwWorkflowJourneyBar';
import { OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OwAuditTimeline } from '../../shared/case-components/OwAuditTimeline';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canAccessWorkspace, canPerformAction } from '../authentication/permissions';
import { getAgingLabel, getAgingTone } from '../serbia/SerbiaDashboardPage';

interface FailedDeliveryRow {
  caseId: string;
  clientReference: string;
  deliveryId: string;
  recipientCategory: string;
  failureReason?: string;
}

/**
 * SC44 — Super Admin Operations Overview (A60 / A67 / A53 / A54).
 * Operational oversight across Bangladesh Office, Serbia Office, failed deliveries, and policies.
 */
export const SuperAdminDashboardPage: React.FC = () => {
  const { t, locale, formatNumber, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [ackTarget, setAckTarget] = useState<EscalationTaskRecord | null>(null);
  const [selectedDelivery, setSelectedDelivery] = useState<FailedDeliveryRow | null>(null);

  const canOpenSerbiaCase = canAccessWorkspace(session, 'serbia');
  const canRetryDelivery = canPerformAction({
    session,
    action: 'RS_RETRY_DISTRIBUTION',
    requiredOffice: 'GLOBAL',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'administration', 'overview'),
    queryFn: () => adminApi.getSuperAdminOverview(locale),
  });

  const payload = data?.data;
  const metrics = payload?.metrics;
  const escalations = payload?.escalations ?? [];
  const recentAudit = payload?.recentAudit ?? [];
  const failedDeliveries = payload?.failedDeliveries;
  const metricValue = (value: number | null | undefined) =>
    typeof value === 'number' ? formatNumber(value) : '—';

  const ackMutation = useMutation({
    mutationFn: (note: string) => {
      if (!ackTarget || !session) throw new Error('Missing escalation context.');
      return adminApi.acknowledgeEscalation({
        taskId: ackTarget.taskId,
        expectedRevision: ackTarget.revision,
        note,
        actor: session,
      });
    },
    onSuccess: () => {
      setAckTarget(null);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'overview'),
      });
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'serbia', 'escalations'),
      });
      notify('Escalation task acknowledged (A54).', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const retryDeliveryMutation = useMutation({
    mutationFn: (row: FailedDeliveryRow) => {
      if (!session) throw new Error('Authorized staff session required.');
      return adminApi.retryReportDistribution({
        caseId: row.caseId,
        deliveryId: row.deliveryId,
        actor: session,
      });
    },
    onSuccess: (_res, row) => {
      setSelectedDelivery(null);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'overview'),
      });
      queryClient.invalidateQueries({
        queryKey: createScopedQueryKey(session, 'serbia', 'case', row.caseId),
      });
      notify(`Re-queued failed delivery ${row.deliveryId} (A52).`, 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const escalationColumns = useMemo<OwTableColumn<EscalationTaskRecord>[]>(
    () => [
      {
        id: 'ref',
        label: t('rsColClientRef'),
        minWidth: 165,
        render: (row) => (
          <Box>
            <Typography variant="subtitle1" className="tabular-nums">
              {row.caseRef ?? row.clientReference}
            </Typography>
            <Typography variant="body2" className="tabular-nums">
              {row.taskId} · {formatStatusLabel(row.office, locale)}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'applicant',
        label: t('rsColApplicant'),
        minWidth: 160,
        render: (row) => <Typography variant="body1">{row.applicantName ?? '—'}</Typography>,
      },
      {
        id: 'aging',
        label: t('rsColAgeBand'),
        minWidth: 200,
        render: (row) => (
          <OwStatusChip
            label={getAgingLabel(row.agingBand, row.ageDays, locale)}
            tone={getAgingTone(row.agingBand)}
            size="compact"
          />
        ),
      },
      {
        id: 'ack',
        label: 'Acknowledgement',
        minWidth: 170,
        render: (row) =>
          row.acknowledged ? (
            <OwStatusChip
              label={`Ack · ${row.acknowledgedBy ?? 'Staff'}`}
              tone="success"
              size="compact"
            />
          ) : (
            <OwStatusChip label="Action required" tone="danger" size="compact" />
          ),
      },
      {
        id: 'actions',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 150,
        render: (row) =>
          row.acknowledged ? (
            <Typography variant="body2" className="tabular-nums">
              Rev {row.revision}
            </Typography>
          ) : (
            row.allowedActions?.includes('A54') ? (
              <OwButton intent="secondary" onClick={() => setAckTarget(row)}>
                Acknowledge (A54)
              </OwButton>
            ) : (
              <Typography variant="body2">No server action permitted</Typography>
            )
          ),
      },
    ],
    [locale, t],
  );

  const deliveryColumns = useMemo<OwTableColumn<FailedDeliveryRow>[]>(
    () => [
      {
        id: 'ref',
        label: 'Case reference',
        minWidth: 160,
        render: (row) => (
          <Typography variant="subtitle1" className="tabular-nums">
            {row.clientReference}
          </Typography>
        ),
      },
      {
        id: 'category',
        label: 'Recipient category',
        minWidth: 180,
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.recipientCategory, locale)}
            tone="warning"
            size="compact"
          />
        ),
      },
      {
        id: 'reason',
        label: 'Delivery failure reason',
        minWidth: 260,
        render: (row) => (
          <Typography variant="body2">
            {row.failureReason ?? '—'}
          </Typography>
        ),
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 165,
        render: (row) => (
          <OwButton
            intent="secondary"
            data-testid={`inspect-delivery-${row.deliveryId}`}
            onClick={() => setSelectedDelivery(row)}
          >
            Inspect & retry
          </OwButton>
        ),
      },
    ],
    [locale, t],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
      <OwPageHeader
        title={t('adminOverviewTitle')}
        subtitle={t('adminOverviewSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration') },
          { label: t('navAdminOverview') },
        ]}
      />

      {adminApi.isOfficeConnected()&&session?.activeRole==='SUPER_ADMIN'&&<OfficeEscalationsPanel mode="ADMIN"/>}

      <OwWorkflowJourneyBar
        data-testid="admin-governance-studio"
        title={t('wfAdminStudioTitle')}
        steps={[
          {
            id: 'gov-staff',
            label: t('wfAdminStep1'),
            status: 'active',
            icon: <BadgeRoundedIcon sx={{ fontSize: 16 }} />,
            onSelect: () => navigate('/administration/staff'),
          },
          {
            id: 'gov-corrections',
            label: t('wfAdminStep2'),
            status: 'pending',
            icon: <EditNoteRoundedIcon sx={{ fontSize: 16 }} />,
            onSelect: () => navigate('/administration/corrections'),
          },
          {
            id: 'gov-policies',
            label: t('wfAdminStep3'),
            status: 'pending',
            icon: <RuleFolderRoundedIcon sx={{ fontSize: 16 }} />,
            onSelect: () => navigate('/administration/policies'),
          },
          {
            id: 'gov-audit',
            label: t('wfAdminStep4'),
            status: 'completed',
            icon: <HistoryRoundedIcon sx={{ fontSize: 16 }} />,
            onSelect: () => navigate('/administration/audit'),
          },
        ]}
      />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' },
          gap: OW09_SPACE.gridGap,
        }}
      >
        <OwMetricCard
          label={t('adminMetricCases')}
          value={metricValue(metrics?.activeCases)}
          icon={<FolderSharedRoundedIcon />}
          tone="primary"
          loading={isLoading}
        />
        <OwMetricCard
          label={t('adminMetricTasks')}
          value={metricValue(metrics?.pendingTasks)}
          icon={<PendingActionsRoundedIcon />}
          tone="default"
          loading={isLoading}
        />
        <OwMetricCard
          label={t('adminMetricEscalations')}
          value={metricValue(metrics?.escalations)}
          icon={<NotificationImportantRoundedIcon />}
          tone="danger"
          loading={isLoading}
        />
        <OwMetricCard
          label={t('adminMetricFailedDeliveries')}
          value={metricValue(metrics?.failedDeliveries)}
          icon={<SyncProblemRoundedIcon />}
          tone="warning"
          loading={isLoading}
          onClick={() => navigate('/administration/audit')}
        />
        <OwMetricCard
          label={t('adminMetricPolicies')}
          value={metricValue(metrics?.activePolicyVersions)}
          icon={<PolicyRoundedIcon />}
          tone="success"
          loading={isLoading}
          onClick={() => navigate('/administration/policies')}
        />
        <OwMetricCard
          label="Retention policies staged"
          value={metricValue(metrics?.retentionPendingReview)}
          icon={<RuleFolderRoundedIcon />}
          tone="default"
          loading={isLoading}
          onClick={() => navigate('/administration/policies')}
        />
      </Box>

      <Box>
        <Typography variant="h2" sx={{ mb: '14px' }}>
          Priority aging and escalation watch (A53 / A54)
        </Typography>
        <OwDataTable
          data-testid="super-admin-escalations-table"
          rows={escalations}
          columns={escalationColumns}
          getRowId={(r) => r.taskId}
          totalCount={escalations.length}
          page={0}
          rowsPerPage={10}
          onPageChange={() => undefined}
          loading={isLoading}
          error={error ? resolveLocalizedErrorMessage(error, t) : null}
          onRetry={() => refetch()}
        />
      </Box>

      <Box>
        <Box sx={{ mb: '14px' }}>
          <Typography variant="h2">Failed report distribution oversight (ADM-86)</Typography>
          <Typography variant="body2" sx={{ mt: 0.5 }}>
            Operational visibility into failed report deliveries across recipient categories.
          </Typography>
        </Box>
        {failedDeliveries == null ? (
          <Alert severity="info">
            Failed delivery records are not exposed by the current authorized Admin API register. The dashboard does not treat missing data as zero.
          </Alert>
        ) : failedDeliveries.length === 0 ? (
          <Alert severity="success">
            No failed report distribution deliveries are currently pending retry.
          </Alert>
        ) : (
          <OwDataTable
            rows={failedDeliveries}
            columns={deliveryColumns}
            getRowId={(r) => r.deliveryId}
            totalCount={failedDeliveries.length}
            page={0}
            rowsPerPage={10}
            onPageChange={() => undefined}
          />
        )}
      </Box>

      <OwSurfaceCard
        icon={<HistoryRoundedIcon />}
        title="Recent redacted audit activity (A60)"
        subtitle="Read-only operational timeline across workspaces."
      >
        <OwAuditTimeline
          emptyLabel={t('noRecords')}
          items={recentAudit.map((item) => ({
            id: item.activityId,
            timestamp: formatDateTime(item.timestamp, 'Asia/Dhaka'),
            actor: item.actorName ?? item.actorRef ?? '—',
            role: item.actorRole ?? '—',
            action: item.action,
            category: formatStatusLabel(item.category, locale),
            summary: item.summary ?? item.action,
            revisionLabel: item.revisionLabel,
          }))}
        />
      </OwSurfaceCard>

      <OwConfirmDialog
        open={Boolean(ackTarget)}
        onClose={() => setAckTarget(null)}
        onConfirm={async (note) => {
          await ackMutation.mutateAsync(note);
        }}
        title="Acknowledge escalation task (A54)"
        description={
          ackTarget
            ? `Acknowledge ${ackTarget.taskId} for ${ackTarget.clientReference} (${ackTarget.applicantName}).`
            : ''
        }
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        requireReason
        reasonLabel="Oversight acknowledgement note"
        revisionLabel={ackTarget ? `Expected revision: ${ackTarget.revision}` : undefined}
        loading={ackMutation.isPending}
      />

      <OwDrawer
        open={Boolean(selectedDelivery)}
        onClose={() => setSelectedDelivery(null)}
        title={
          selectedDelivery
            ? `Failed delivery ${selectedDelivery.deliveryId}`
            : 'Failed delivery'
        }
        subtitle={selectedDelivery?.clientReference}
        footer={
          selectedDelivery ? (
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 2 }}>
              <Box>
                {canOpenSerbiaCase && (
                  <OwButton
                    intent="text"
                    onClick={() => {
                      const cid = selectedDelivery.caseId;
                      setSelectedDelivery(null);
                      navigate(`/serbia/cases/${cid}`);
                    }}
                  >
                    Open Serbia case
                  </OwButton>
                )}
              </Box>
              <Box sx={{ display: 'flex', gap: 2 }}>
                <OwButton intent="text" onClick={() => setSelectedDelivery(null)}>
                  {t('close')}
                </OwButton>
                {canRetryDelivery && (
                  <OwButton
                    intent="primary"
                    loading={retryDeliveryMutation.isPending}
                    onClick={() => retryDeliveryMutation.mutate(selectedDelivery)}
                  >
                    Retry failed delivery (A52)
                  </OwButton>
                )}
              </Box>
            </Box>
          ) : undefined
        }
      >
        {selectedDelivery && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="body2">Case reference</Typography>
              <Typography variant="subtitle1" className="tabular-nums">
                {selectedDelivery.clientReference}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="body2">Recipient category</Typography>
              <OwStatusChip
                label={formatStatusLabel(selectedDelivery.recipientCategory, locale)}
                tone="warning"
                size="compact"
              />
            </Box>
            <Divider />
            <Box>
              <Typography variant="caption" color="text.secondary">
                Delivery failure reason
              </Typography>
              <Typography variant="body1" sx={{ mt: 0.5 }}>
                {selectedDelivery.failureReason ??
                  'Transient recipient channel error — eligible for non-destructive retry via A52.'}
              </Typography>
            </Box>
          </Box>
        )}
      </OwDrawer>
    </Box>
  );
};

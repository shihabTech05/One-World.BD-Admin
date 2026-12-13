import React, { useMemo } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OwAuditTimeline } from '../../shared/case-components/OwAuditTimeline';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import type { SerbiaCaseRecord } from '../../api/contracts/types';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';
import { getAgingLabel, getAgingTone } from '../serbia/SerbiaDashboardPage';

/**
 * SC44 — Super Admin Operations Overview (A60 / A67 / A53).
 * Uses the exact same dashboard card and table architecture as Bangladesh and Serbia offices.
 */
export const SuperAdminDashboardPage: React.FC = () => {
  const { t, locale, formatNumber, formatDateTime } = useLocalization();
  const navigate = useNavigate();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['super-admin-overview'],
    queryFn: () => adminApi.getSuperAdminOverview(),
  });

  const payload = data?.data;
  const metrics = payload?.metrics;
  const escalations = payload?.escalations ?? [];
  const recentAudit = payload?.recentAudit ?? [];

  const columns = useMemo<OwTableColumn<SerbiaCaseRecord>[]>(
    () => [
      {
        id: 'ref',
        label: t('rsColClientRef'),
        minWidth: 160,
        render: (row) => (
          <Typography variant="subtitle1" className="tabular-nums">
            {row.clientReference}
          </Typography>
        ),
      },
      {
        id: 'applicant',
        label: t('rsColApplicant'),
        minWidth: 160,
        render: (row) => <Typography variant="body1">{row.applicantName}</Typography>,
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
        id: 'status',
        label: t('rsColStatus'),
        minWidth: 180,
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.status, locale)}
            tone={row.status === 'REPORT_RELEASED' ? 'success' : 'neutral'}
            size="compact"
          />
        ),
      },
    ],
    [locale, t],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <OwPageHeader
        title={t('adminOverviewTitle')}
        subtitle={t('adminOverviewSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration') },
          { label: t('navAdminOverview') },
        ]}
      />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(5, 1fr)' },
          gap: 4,
        }}
      >
        <OwMetricCard
          label={t('adminMetricCases')}
          value={metrics ? formatNumber(metrics.activeCases) : '—'}
          tone="primary"
          loading={isLoading}
        />
        <OwMetricCard
          label={t('adminMetricTasks')}
          value={metrics ? formatNumber(metrics.pendingTasks) : '—'}
          tone="default"
          loading={isLoading}
        />
        <OwMetricCard
          label={t('adminMetricEscalations')}
          value={metrics ? formatNumber(metrics.escalations) : '—'}
          tone="danger"
          loading={isLoading}
        />
        <OwMetricCard
          label={t('adminMetricFailedDeliveries')}
          value={metrics ? formatNumber(metrics.failedDeliveries) : '—'}
          tone="warning"
          loading={isLoading}
          onClick={() => navigate('/administration/audit')}
        />
        <OwMetricCard
          label={t('adminMetricPolicies')}
          value={metrics ? formatNumber(metrics.activePolicyVersions) : '—'}
          tone="success"
          loading={isLoading}
          onClick={() => navigate('/administration/policies')}
        />
      </Box>

      <Box>
        <Typography variant="h2" sx={{ mb: 3 }}>
          Priority aging and escalation watch (A53)
        </Typography>
        <OwDataTable
          data-testid="super-admin-escalations-table"
          rows={escalations}
          columns={columns}
          getRowId={(r) => r.caseId}
          totalCount={escalations.length}
          page={0}
          rowsPerPage={10}
          onPageChange={() => undefined}
          loading={isLoading}
          error={error instanceof Error ? error.message : null}
          onRetry={() => refetch()}
        />
      </Box>

      <OwSurfaceCard
        title="Recent redacted audit activity (A60)"
        subtitle="Read-only operational timeline across workspaces."
      >
        <OwAuditTimeline
          emptyLabel={t('noRecords')}
          items={recentAudit.map((item) => ({
            id: item.activityId,
            timestamp: formatDateTime(item.timestamp, 'Asia/Dhaka'),
            actor: item.actorName,
            role: item.actorRole,
            action: item.action,
            category: formatStatusLabel(item.category, locale),
            summary: item.summary,
            revisionLabel: item.revisionLabel,
          }))}
        />
      </OwSurfaceCard>
    </Box>
  );
};

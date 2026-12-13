import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi, type BangladeshQueueQuery } from '../../api/endpoints/adminApi';
import type { BangladeshApplicationRecord } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';

function getPaidTone(status: BangladeshApplicationRecord['paidStatus']): OwStatusTone {
  if (status === 'PAID') return 'success';
  if (status === 'FAILED') return 'danger';
  if (status === 'PENDING') return 'warning';
  return 'neutral';
}

function getReviewTone(status: BangladeshApplicationRecord['reviewStatus']): OwStatusTone {
  switch (status) {
    case 'TRANSFERRED':
    case 'READY_FOR_TRANSFER':
      return 'success';
    case 'EVIDENCE_REQUESTED':
      return 'warning';
    case 'IN_REVIEW':
    case 'PENDING_REVIEW':
      return 'neutral';
    default:
      return 'neutral';
  }
}

/**
 * SC21 / OW13-S10 — Bangladesh Office Dashboard and Queue (A21).
 */
export const BangladeshDashboardPage: React.FC = () => {
  const { t, locale, formatDate, formatNumber } = useLocalization();
  const { session } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [metricFilter, setMetricFilter] =
    useState<BangladeshQueueQuery['metricFilter']>('ALL');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  const queryParams: BangladeshQueueQuery = {
    search,
    source: sourceFilter,
    reviewStatus: statusFilter,
    submittingCompanyId: companyFilter,
    metricFilter,
    page,
    pageSize: rowsPerPage,
  };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['bangladesh-queue', queryParams],
    queryFn: () => adminApi.getBangladeshQueue(queryParams),
  });

  const payload = data?.data;
  const metrics = payload?.metrics;
  const rows = payload?.queue.items ?? [];
  const totalCount = payload?.queue.total ?? 0;
  const companies = payload?.companies ?? [];

  const canCreateAssisted =
    session?.authorizedRoles.includes('BD_INTAKE') ||
    session?.activeRole === 'BD_INTAKE' ||
    session?.activeRole === 'BD_LEAD';

  const formatSourceLabel = (source: BangladeshApplicationRecord['source']) => {
    if (source === 'SELF_SERVICE') return t('sourceSelfService');
    if (source === 'BD_ASSISTED') return t('sourceBdAssisted');
    return t('sourceCompanyAssisted');
  };

  const formatPaidLabel = (status: BangladeshApplicationRecord['paidStatus']) => {
    if (status === 'PAID') return t('paidPaid');
    if (status === 'PENDING') return t('paidPending');
    if (status === 'FAILED') return t('paidFailed');
    return t('paidUnpaid');
  };

  const columns = useMemo<OwTableColumn<BangladeshApplicationRecord>[]>(
    () => [
      {
        id: 'reference',
        label: t('bdColReference'),
        minWidth: 140,
        render: (row) => (
          <Box>
            <Typography
              variant="subtitle1"
              className="tabular-nums"
              sx={{ whiteSpace: 'nowrap', fontSize: '0.9375rem' }}
            >
              {row.reference}
            </Typography>
            <Typography variant="body2" className="tabular-nums" sx={{ whiteSpace: 'nowrap' }}>
              v{row.applicationVersion} · Rev {row.revision}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'applicant',
        label: t('bdColApplicant'),
        minWidth: 138,
        render: (row) => (
          <Box>
            <Typography variant="body1">{row.applicantName}</Typography>
            <Typography variant="body2">{row.employerDeclaredName}</Typography>
          </Box>
        ),
      },
      {
        id: 'submittedAt',
        label: t('bdColSubmitted'),
        minWidth: 96,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2" className="tabular-nums" sx={{ whiteSpace: 'nowrap' }}>
            {formatDate(row.submittedAt, 'Asia/Dhaka')}
          </Typography>
        ),
      },
      {
        id: 'paidStatus',
        label: t('bdColPaidStatus'),
        minWidth: 82,
        render: (row) => (
          <OwStatusChip
            label={formatPaidLabel(row.paidStatus)}
            tone={getPaidTone(row.paidStatus)}
            size="compact"
          />
        ),
      },
      {
        id: 'reviewStatus',
        label: t('bdColReviewStatus'),
        minWidth: 152,
        render: (row) => (
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.75 }}>
            <OwStatusChip
              label={formatStatusLabel(row.reviewStatus, locale)}
              tone={getReviewTone(row.reviewStatus)}
              size="compact"
            />
            <Typography variant="body2">
              {row.routing === 'DIRECT_DEFAULT' ? t('routingDirect') : t('routingOptionalReview')}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'source',
        label: t('bdColSource'),
        minWidth: 136,
        hideOnMobile: true,
        render: (row) => (
          <Box>
            <Typography variant="body2">{formatSourceLabel(row.source)}</Typography>
            {row.submittingCompanyName && (
              <Typography variant="body2" sx={{ fontWeight: 500 }}>
                {row.submittingCompanyName}
              </Typography>
            )}
          </Box>
        ),
      },
      {
        id: 'assignee',
        label: t('bdColAssignee'),
        minWidth: 96,
        hideOnMobile: true,
        render: (row) => <Typography variant="body2">{row.assigneeName ?? 'Unassigned'}</Typography>,
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 102,
        render: (row) => (
          <OwButton
            intent="secondary"
            sx={{ px: 2.5 }}
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/bangladesh/cases/${row.caseId}`);
            }}
          >
            {t('viewDetails')}
          </OwButton>
        ),
      },
    ],
    [formatDate, locale, navigate, t],
  );

  const hasActiveFilters =
    sourceFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    companyFilter !== 'ALL' ||
    metricFilter !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setSourceFilter('ALL');
    setStatusFilter('ALL');
    setCompanyFilter('ALL');
    setMetricFilter('ALL');
    setPage(0);
  };

  return (
    <Box>
      <OwPageHeader
        title={t('bdPageTitle')}
        subtitle={t('bdPageSubtitle')}
        breadcrumbs={[
          { label: t('workspaceBangladesh') },
          { label: t('navBdDashboard') },
        ]}
        actions={
          canCreateAssisted ? (
            <OwButton
              intent="primary"
              startIcon={<AddIcon />}
              onClick={() => navigate('/bangladesh/assisted-intake')}
            >
              {t('bdStartAssistedIntake')}
            </OwButton>
          ) : undefined
        }
      />

      {/* Unified Dashboard Metric Strip — 3 approved Bangladesh metrics */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
          gap: 4,
          mb: 6,
        }}
      >
        <OwMetricCard
          label={t('bdMetricDraftUnpaid')}
          value={metrics ? formatNumber(metrics.draftUnpaid) : '—'}
          tone="warning"
          loading={isLoading}
          active={metricFilter === 'DRAFT_UNPAID'}
          onClick={() => {
            setMetricFilter((prev) => (prev === 'DRAFT_UNPAID' ? 'ALL' : 'DRAFT_UNPAID'));
            setPage(0);
          }}
          data-testid="bd-metric-draft-unpaid"
        />
        <OwMetricCard
          label={t('bdMetricPaidReview')}
          value={metrics ? formatNumber(metrics.paidReview) : '—'}
          tone="primary"
          loading={isLoading}
          active={metricFilter === 'PAID_REVIEW'}
          onClick={() => {
            setMetricFilter((prev) => (prev === 'PAID_REVIEW' ? 'ALL' : 'PAID_REVIEW'));
            setPage(0);
          }}
          data-testid="bd-metric-paid-review"
        />
        <OwMetricCard
          label={t('bdMetricReadyTransferred')}
          value={metrics ? formatNumber(metrics.readyTransferred) : '—'}
          tone="success"
          loading={isLoading}
          active={metricFilter === 'READY_TRANSFERRED'}
          onClick={() => {
            setMetricFilter((prev) => (prev === 'READY_TRANSFERRED' ? 'ALL' : 'READY_TRANSFERRED'));
            setPage(0);
          }}
          data-testid="bd-metric-ready-transferred"
        />
      </Box>

      <OwDataTable
        data-testid="bangladesh-applications-table"
        rows={rows}
        columns={columns}
        getRowId={(row) => row.caseId}
        totalCount={totalCount}
        page={page}
        rowsPerPage={rowsPerPage}
        onPageChange={setPage}
        onRowsPerPageChange={(next) => {
          setRowsPerPage(next);
          setPage(0);
        }}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(0);
        }}
        searchLabel={t('searchLabel')}
        searchPlaceholder={t('searchPlaceholder')}
        loading={isLoading}
        error={error instanceof Error ? error.message : null}
        onRetry={() => refetch()}
        retryLabel={t('retry')}
        emptyTitle={t('noRecords')}
        noResultsTitle={t('noMatchingRecords')}
        resetFiltersLabel={t('clearFilters')}
        rowsPerPageLabel={t('rowsPerPage')}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
        onRowClick={(row) => navigate(`/bangladesh/cases/${row.caseId}`)}
        filterSlot={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 3, alignItems: 'flex-end' }}>
            <OwSelectField
              id="bd-filter-source"
              label={t('bdColSource')}
              value={sourceFilter}
              onChange={(val) => {
                setSourceFilter(val);
                setPage(0);
              }}
              fullWidth={false}
              minWidth={190}
              options={[
                { value: 'ALL', label: t('bdFilterAllSources') },
                { value: 'SELF_SERVICE', label: t('sourceSelfService') },
                { value: 'BD_ASSISTED', label: t('sourceBdAssisted') },
                { value: 'COMPANY_ASSISTED', label: t('sourceCompanyAssisted') },
              ]}
            />
            <OwSelectField
              id="bd-filter-company"
              label={t('labelSubmittingCompany')}
              value={companyFilter}
              onChange={(val) => {
                setCompanyFilter(val);
                setPage(0);
              }}
              fullWidth={false}
              minWidth={230}
              options={[
                { value: 'ALL', label: t('bdFilterAllCompanies') },
                ...companies.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
            <OwSelectField
              id="bd-filter-status"
              label={t('bdColReviewStatus')}
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(0);
              }}
              fullWidth={false}
              minWidth={190}
              options={[
                { value: 'ALL', label: t('bdFilterAllStatuses') },
                { value: 'AWAITING_PAYMENT', label: 'Awaiting payment' },
                { value: 'IN_REVIEW', label: 'In review' },
                { value: 'EVIDENCE_REQUESTED', label: 'Evidence requested' },
                { value: 'READY_FOR_TRANSFER', label: 'Ready for transfer' },
                { value: 'TRANSFERRED', label: 'Transferred' },
              ]}
            />
          </Box>
        }
      />
    </Box>
  );
};

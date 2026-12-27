import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DraftsRoundedIcon from '@mui/icons-material/DraftsRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ConnectedBangladeshQueue } from './ConnectedBangladeshQueue';
import { adminApi, type BangladeshQueueQuery } from '../../api/endpoints/adminApi';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import type { BangladeshApplicationRecord } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';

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
    case 'CANCELLED_DRAFT':
      return 'danger';
    default:
      return 'neutral';
  }
}

/**
 * SC21 / OW13-S10 — Bangladesh Office Dashboard, Queue, and Submitting Company Drill-Down (ADM-11–ADM-13).
 */
export const BangladeshDashboardPage: React.FC = () => {
  const { session } = useAuth();
  const role = session?.activeRole;
  if (adminApi.isOfficeConnected() && (role === 'BD_INTAKE' || role === 'BD_REVIEWER' || role === 'BD_LEAD'))
    return <ConnectedBangladeshQueue role={role} />;
  return <BangladeshDashboardLegacy />;
};

const BangladeshDashboardLegacy: React.FC = () => {
  const { t, locale, formatDate, formatNumber } = useLocalization();
  const { session } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [metricFilter, setMetricFilter] =
    useState<BangladeshQueueQuery['metricFilter']>('ALL');
  const [summaryVisible, setSummaryVisible] = useState(true);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  // Submitting company drill-down drawer (ADM-12)
  const [drilldownCompany, setDrilldownCompany] = useState<{
    id: string;
    name: string;
  } | null>(null);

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
    queryKey: createScopedQueryKey(session, 'bangladesh', 'queue', queryParams),
    queryFn: () => adminApi.getBangladeshQueue(queryParams),
    enabled: Boolean(session),
    refetchOnMount: 'always',
  });

  const {
    data: companyCasesData,
    isLoading: companyCasesLoading,
    error: companyCasesError,
    refetch: refetchCompanyCases,
  } = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'company-drilldown', drilldownCompany?.id),
    queryFn: () =>
      adminApi.getBangladeshQueue({
        submittingCompanyId: drilldownCompany?.id,
        page: 0,
        pageSize: 50,
      }),
    enabled: Boolean(session) && Boolean(drilldownCompany?.id),
  });

  const payload = data?.data;
  const metrics = payload?.metrics;
  const rows = payload?.queue.items ?? [];
  const totalCount = payload?.queue.total ?? 0;
  const companies = payload?.companies ?? [];
  const companyCases = companyCasesData?.data?.queue.items ?? [];

  const canCreateAssisted = canPerformAction({
    session,
    action: 'BD_ASSISTED_CREATE',
    requiredOffice: 'BD',
  });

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
        minWidth: 148,
        render: (row) => (
          <Box>
            <Typography
              variant="subtitle2"
              className="tabular-nums"
              sx={{ whiteSpace: 'nowrap', fontSize: '0.875rem', fontWeight: 600, color: OW09_COLORS.mainText }}
            >
              {row.reference}
            </Typography>
            <Typography variant="caption" className="tabular-nums" sx={{ whiteSpace: 'nowrap', color: OW09_COLORS.secondaryText }}>
              v{row.applicationVersion} · Rev {row.revision}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'applicant',
        label: t('bdColApplicant'),
        minWidth: 196,
        render: (row) => (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, color: OW09_COLORS.mainText, lineHeight: 1.35 }}>
              {row.applicantName}
            </Typography>
            <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText, lineHeight: 1.35 }}>
              {row.employerDeclaredName}
            </Typography>
            {row.submittingCompanyId && row.submittingCompanyName && (
              <ButtonBase
                onClick={(e) => {
                  e.stopPropagation();
                  setDrilldownCompany({
                    id: row.submittingCompanyId!,
                    name: row.submittingCompanyName!,
                  });
                }}
                sx={{
                  alignSelf: { xs: 'flex-end', md: 'flex-start' },
                  textAlign: { xs: 'right', md: 'left' },
                  color: OW09_COLORS.primary,
                  fontWeight: 500,
                  fontSize: '0.78125rem',
                  lineHeight: 1.3,
                  textDecoration: 'underline',
                  textUnderlineOffset: '2px',
                  mt: '2px',
                }}
              >
                {row.submittingCompanyName}
              </ButtonBase>
            )}
          </Box>
        ),
      },
      {
        id: 'submittedAt',
        label: t('bdColSubmitted'),
        minWidth: 112,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2" className="tabular-nums" sx={{ whiteSpace: 'nowrap', color: OW09_COLORS.mainText }}>
            {formatDate(row.submittedAt, 'Asia/Dhaka')}
          </Typography>
        ),
      },
      {
        id: 'paidStatus',
        label: t('bdColPaidStatus'),
        minWidth: 96,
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
        minWidth: 158,
        render: (row) => (
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: { xs: 'flex-end', md: 'flex-start' },
              gap: '4px',
            }}
          >
            <OwStatusChip
              label={formatStatusLabel(row.reviewStatus, locale)}
              tone={getReviewTone(row.reviewStatus)}
              size="compact"
            />
            <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText, whiteSpace: 'nowrap' }}>
              {formatSourceLabel(row.source)}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 132,
        render: (row) => (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            {row.reviewStatus === 'DRAFT' && !row.locked && canCreateAssisted ? (
              <OwButton
                intent="primary"
                size="small"
                sx={{ px: '14px', whiteSpace: 'nowrap' }}
                onClick={(e) => {
                  e.stopPropagation();
                  const modeSegment =
                    row.submittingCompanyId || row.submissionMode === 'COMPANY_REPRESENTATIVE'
                      ? 'company'
                      : 'individual';
                  navigate(`/bangladesh/assisted-intake/${modeSegment}/${row.caseId}`);
                }}
              >
                {t('resumeDraft')}
              </OwButton>
            ) : (
              <OwButton
                intent="secondary"
                size="small"
                startIcon={<VisibilityOutlinedIcon sx={{ fontSize: '16px !important' }} />}
                sx={{ px: '14px', whiteSpace: 'nowrap' }}
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/bangladesh/cases/${row.caseId}`);
                }}
              >
                {t('viewDetails')}
              </OwButton>
            )}
          </Box>
        ),
      },
    ],
    [canCreateAssisted, formatDate, locale, navigate, t],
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

  const statusTabs = useMemo(
    () => [
      {
        value: 'ALL',
        label: t('tabAll'),
        count: statusFilter === 'ALL' && !isLoading ? totalCount : undefined,
        'data-testid': 'bd-tab-all',
      },
      { value: 'DRAFT', label: formatStatusLabel('DRAFT', locale), 'data-testid': 'bd-tab-draft' },
      {
        value: 'AWAITING_PAYMENT',
        label: formatStatusLabel('AWAITING_PAYMENT', locale),
        'data-testid': 'bd-tab-awaiting-payment',
      },
      {
        value: 'IN_REVIEW',
        label: formatStatusLabel('IN_REVIEW', locale),
        'data-testid': 'bd-tab-in-review',
      },
      {
        value: 'EVIDENCE_REQUESTED',
        label: formatStatusLabel('EVIDENCE_REQUESTED', locale),
        'data-testid': 'bd-tab-evidence',
      },
      {
        value: 'READY_FOR_TRANSFER',
        label: formatStatusLabel('READY_FOR_TRANSFER', locale),
        'data-testid': 'bd-tab-ready',
      },
      {
        value: 'TRANSFERRED',
        label: formatStatusLabel('TRANSFERRED', locale),
        'data-testid': 'bd-tab-transferred',
      },
      {
        value: 'CANCELLED_DRAFT',
        label: formatStatusLabel('CANCELLED_DRAFT', locale),
        'data-testid': 'bd-tab-cancelled',
      },
    ],
    [isLoading, locale, statusFilter, t, totalCount],
  );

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
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: OW09_SPACE.inlineGap }}>
            {canCreateAssisted && (
              <OwButton
                intent="primary"
                startIcon={<AddRoundedIcon />}
                onClick={() => navigate('/bangladesh/assisted-intake')}
                sx={{ display: { xs: 'inline-flex', lg: 'none' } }}
              >
                {t('bdStartAssistedIntake')}
              </OwButton>
            )}
            <OwButton
              data-testid="bd-toggle-summary-btn"
              intent="text"
              startIcon={
                summaryVisible ? (
                  <KeyboardArrowUpRoundedIcon fontSize="small" />
                ) : (
                  <KeyboardArrowDownRoundedIcon fontSize="small" />
                )
              }
              onClick={() => setSummaryVisible((prev) => !prev)}
              sx={{ color: OW09_COLORS.secondaryText, fontWeight: 500 }}
            >
              {summaryVisible ? t('hideSummary') : t('showSummary')}
            </OwButton>
          </Box>
        }
      />

      {/* Compact Horizontal KPI Summary Strip — collapsible */}
      <Collapse in={summaryVisible}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
            gap: OW09_SPACE.gridGap,
            mb: OW09_SPACE.sectionGap,
          }}
        >
          <OwMetricCard
            label={t('bdMetricDraftUnpaid')}
            value={metrics ? formatNumber(metrics.draftUnpaid) : '—'}
            icon={<DraftsRoundedIcon />}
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
            icon={<FactCheckRoundedIcon />}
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
            icon={<SendRoundedIcon />}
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
      </Collapse>

      <OwDataTable
        data-testid="bangladesh-applications-table"
        title={t('tableApplicationsTitle')}
        countLabel={
          locale === 'en' && totalCount === 1
            ? '1 application'
            : `${formatNumber(totalCount)} ${t('applicationsCountLabel')}`
        }
        tabs={statusTabs}
        activeTab={statusFilter}
        onTabChange={(val) => {
          setStatusFilter(val);
          setPage(0);
        }}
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
        error={error ? resolveLocalizedErrorMessage(error, t) : null}
        onRetry={() => refetch()}
        retryLabel={t('retry')}
        emptyTitle={t('noRecords')}
        noResultsTitle={t('noMatchingRecords')}
        resetFiltersLabel={t('clearFilters')}
        rowsPerPageLabel={t('rowsPerPage')}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
        onRowClick={(row) => navigate(`/bangladesh/cases/${row.caseId}`)}
        filters={[
          {
            id: 'bd-filter-source',
            label: t('bdColSource'),
            value: sourceFilter,
            onChange: (val) => {
              setSourceFilter(val);
              setPage(0);
            },
            options: [
              { value: 'ALL', label: t('bdFilterAllSources') },
              { value: 'SELF_SERVICE', label: t('sourceSelfService') },
              { value: 'BD_ASSISTED', label: t('sourceBdAssisted') },
              { value: 'COMPANY_ASSISTED', label: t('sourceCompanyAssisted') },
            ],
          },
          {
            id: 'bd-filter-company',
            label: t('labelSubmittingCompany'),
            value: companyFilter,
            onChange: (val) => {
              setCompanyFilter(val);
              setPage(0);
            },
            options: [
              { value: 'ALL', label: t('bdFilterAllCompanies') },
              ...companies.map((c) => ({
                value: c.id,
                label: `${c.name} (${formatNumber(c.count)})`,
              })),
            ],
          },
        ]}
      />

      {/* Submitting Company Drill-Down Drawer (OW13-S10 / ADM-12) */}
      <OwDrawer
        open={Boolean(drilldownCompany)}
        onClose={() => setDrilldownCompany(null)}
        title={drilldownCompany?.name ?? t('bdCompanyDrilldown')}
        subtitle={t('bdCompanyDrawerSubtitle')}
        footer={
          <>
            <OwButton
              intent="secondary"
              onClick={() => {
                if (drilldownCompany) {
                  setCompanyFilter(drilldownCompany.id);
                  setPage(0);
                }
                setDrilldownCompany(null);
              }}
            >
              {t('bdFilterByCompany')}
            </OwButton>
            <OwButton intent="primary" onClick={() => setDrilldownCompany(null)}>
              {t('close')}
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
            {companyCasesLoading
              ? t('loadingCompanyApplications')
              : `${formatNumber(companyCases.length)} ${t('companyApplicationsCount')}`}
          </Typography>
          <Divider />
          {companyCasesError && (
            <Alert
              severity="error"
              action={
                <OwButton intent="text" onClick={() => refetchCompanyCases()}>
                  {t('retry')}
                </OwButton>
              }
            >
              {resolveLocalizedErrorMessage(companyCasesError, t)}
            </Alert>
          )}
          <Box sx={{ borderTop: `1px solid ${OW09_COLORS.borderSubtle}` }}>
            {companyCases.map((item) => (
              <Box
                key={item.caseId}
                sx={{
                  py: 2.5,
                  borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1.25,
                }}
              >
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                  <Typography variant="subtitle1" className="tabular-nums" sx={{ fontWeight: 700 }}>
                    {item.reference}
                  </Typography>
                  <OwStatusChip
                    label={formatStatusLabel(item.reviewStatus, locale)}
                    tone={getReviewTone(item.reviewStatus)}
                    size="compact"
                  />
                </Box>
                <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                  {item.applicantName} · {item.employerDeclaredName}
                </Typography>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 0.5 }}>
                  <OwStatusChip
                    label={formatPaidLabel(item.paidStatus)}
                    tone={getPaidTone(item.paidStatus)}
                    size="compact"
                  />
                  <OwButton
                    size="small"
                    intent="secondary"
                    onClick={() => {
                      setDrilldownCompany(null);
                      navigate(`/bangladesh/cases/${item.caseId}`);
                    }}
                  >
                    {t('viewDetails')}
                  </OwButton>
                </Box>
              </Box>
            ))}
          </Box>
        </Box>
      </OwDrawer>
    </Box>
  );
};

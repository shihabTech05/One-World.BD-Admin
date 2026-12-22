import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ConnectedBangladeshQueue } from './ConnectedBangladeshQueue';
import { adminApi, type BangladeshQueueQuery } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type {
  BangladeshApplicationRecord,
  CompanyRegistryRecord,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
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
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [metricFilter, setMetricFilter] =
    useState<BangladeshQueueQuery['metricFilter']>('ALL');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  // Submitting company drill-down drawer (ADM-12)
  const [drilldownCompany, setDrilldownCompany] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // Staff-only Company Registry drawer (OW14 N09 / OW13-S02..S05)
  const [registryOpen, setRegistryOpen] = useState(false);
  const [registrySearch, setRegistrySearch] = useState('');
  const [selectedRosterCompany, setSelectedRosterCompany] =
    useState<CompanyRegistryRecord | null>(null);
  const [editingCompanyId, setEditingCompanyId] = useState<string | undefined>(undefined);
  const [companyFormOpen, setCompanyFormOpen] = useState(false);
  const [companyForm, setCompanyForm] = useState({
    legalName: '',
    registrationCode: '',
    tradeLicenseNumber: '',
    recruitingLicenseNumber: '',
    contactPerson: '',
    contactEmail: '',
    contactPhone: '',
    address: '',
    district: 'Dhaka',
  });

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

  const {
    data: registryData,
    isLoading: registryLoading,
    error: registryError,
    refetch: refetchRegistry,
  } = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'company-registry', registrySearch),
    queryFn: () => adminApi.listBangladeshCompanies(registrySearch),
    enabled: Boolean(session) && registryOpen,
  });

  const {
    data: rosterData,
    isLoading: rosterLoading,
    error: rosterError,
  } = useQuery({
    queryKey: createScopedQueryKey(
      session,
      'bangladesh',
      'company-roster',
      selectedRosterCompany?.companyId ?? '',
    ),
    queryFn: () => adminApi.getBangladeshCompanyRoster(selectedRosterCompany!.companyId),
    enabled: Boolean(session) && registryOpen && Boolean(selectedRosterCompany?.companyId),
  });

  const saveCompanyMutation = useMutation({
    mutationFn: () => {
      if (!session) throw new Error('Authorized session required.');
      return adminApi.saveBangladeshCompany({
        companyId: editingCompanyId,
        ...companyForm,
        actor: session,
      });
    },
    onSuccess: () => {
      setCompanyFormOpen(false);
      setEditingCompanyId(undefined);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'bangladesh', 'company-registry'),
      });
      notify(editingCompanyId ? 'Company updated.' : 'Company registered.', 'success');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error');
    },
  });

  const openNewCompanyForm = () => {
    setEditingCompanyId(undefined);
    setSelectedRosterCompany(null);
    setCompanyForm({
      legalName: '',
      registrationCode: '',
      tradeLicenseNumber: '',
      recruitingLicenseNumber: '',
      contactPerson: '',
      contactEmail: '',
      contactPhone: '',
      address: '',
      district: 'Dhaka',
    });
    setCompanyFormOpen(true);
  };

  const openEditCompanyForm = (company: CompanyRegistryRecord) => {
    setEditingCompanyId(company.companyId);
    setSelectedRosterCompany(null);
    setCompanyForm({
      legalName: company.legalName,
      registrationCode: company.registrationCode,
      tradeLicenseNumber: company.tradeLicenseNumber,
      recruitingLicenseNumber: company.recruitingLicenseNumber,
      contactPerson: company.contactPerson,
      contactEmail: company.contactEmail,
      contactPhone: company.contactPhone,
      address: company.address,
      district: company.district,
    });
    setCompanyFormOpen(true);
  };

  const registryCompanies = registryData?.data ?? [];
  const rosterItems = rosterData?.data ?? [];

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
        minWidth: 148,
        hideOnMobile: true,
        render: (row) => (
          <Box>
            <Typography variant="body2">{formatSourceLabel(row.source)}</Typography>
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
                  textAlign: 'left',
                  color: OW09_COLORS.primary,
                  fontWeight: 500,
                  fontSize: '0.875rem',
                  textDecoration: 'underline',
                  mt: 0.25,
                }}
              >
                {row.submittingCompanyName}
              </ButtonBase>
            )}
          </Box>
        ),
      },
      {
        id: 'assignee',
        label: t('bdColAssignee'),
        minWidth: 96,
        hideOnMobile: true,
        render: (row) => <Typography variant="body2">{row.assigneeName ?? t('unassigned')}</Typography>,
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 118,
        render: (row) => (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
            {row.reviewStatus === 'DRAFT' && !row.locked && canCreateAssisted ? (
              <OwButton
                intent="primary"
                sx={{ px: 2.5 }}
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/bangladesh/assisted-intake/${row.caseId}`);
                }}
              >
                {t('resumeDraft')}
              </OwButton>
            ) : (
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
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
            <OwButton
              data-testid="bd-open-company-registry"
              intent="secondary"
              startIcon={<BusinessOutlinedIcon />}
              onClick={() => {
                setSelectedRosterCompany(null);
                setCompanyFormOpen(false);
                setRegistryOpen(true);
              }}
            >
              {t('ow14OpenCompanyRegistry')}
            </OwButton>
            {canCreateAssisted && (
              <OwButton
                intent="primary"
                startIcon={<AddIcon />}
                onClick={() => navigate('/bangladesh/assisted-intake')}
              >
                {t('bdStartAssistedIntake')}
              </OwButton>
            )}
          </Box>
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

      {/* Submitting Company quick-access strip (OW13-S10 / ADM-12) */}
      {companies.length > 0 && (
        <Box
          sx={{
            mb: 5,
            p: 4,
            backgroundColor: OW09_COLORS.surface,
            border: `1px solid ${OW09_COLORS.border}`,
            borderRadius: `${OW09_RADIUS.card}px`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 2.5,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mr: 2 }}>
            <BusinessOutlinedIcon sx={{ color: OW09_COLORS.primary }} />
            <Typography variant="subtitle2" sx={{ color: OW09_COLORS.mainText }}>
              {t('labelSubmittingCompany')}:
            </Typography>
          </Box>
          {companies.map((c) => (
            <OwButton
              key={c.id}
              intent={companyFilter === c.id ? 'primary' : 'secondary'}
              onClick={() => setDrilldownCompany({ id: c.id, name: c.name })}
            >
              {c.name} ({c.count})
            </OwButton>
          ))}
        </Box>
      )}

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
                { value: 'DRAFT', label: formatStatusLabel('DRAFT', locale) },
                { value: 'AWAITING_PAYMENT', label: formatStatusLabel('AWAITING_PAYMENT', locale) },
                { value: 'IN_REVIEW', label: formatStatusLabel('IN_REVIEW', locale) },
                { value: 'EVIDENCE_REQUESTED', label: formatStatusLabel('EVIDENCE_REQUESTED', locale) },
                { value: 'READY_FOR_TRANSFER', label: formatStatusLabel('READY_FOR_TRANSFER', locale) },
                { value: 'TRANSFERRED', label: formatStatusLabel('TRANSFERRED', locale) },
                { value: 'CANCELLED_DRAFT', label: formatStatusLabel('CANCELLED_DRAFT', locale) },
              ]}
            />
          </Box>
        }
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
          {companyCases.map((item) => (
            <Box
              key={item.caseId}
              sx={{
                p: 4,
                borderRadius: `${OW09_RADIUS.control}px`,
                border: `1px solid ${OW09_COLORS.border}`,
                backgroundColor: OW09_COLORS.surfaceSubtle,
                display: 'flex',
                flexDirection: 'column',
                gap: 1.5,
              }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                <Typography variant="subtitle1" className="tabular-nums">
                  {item.reference}
                </Typography>
                <OwStatusChip
                  label={formatStatusLabel(item.reviewStatus, locale)}
                  tone={getReviewTone(item.reviewStatus)}
                  size="compact"
                />
              </Box>
              <Typography variant="body2">
                {item.applicantName} · {item.employerDeclaredName}
              </Typography>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1 }}>
                <OwStatusChip
                  label={formatPaidLabel(item.paidStatus)}
                  tone={getPaidTone(item.paidStatus)}
                  size="compact"
                />
                <OwButton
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
      </OwDrawer>

      {/* Staff-Only Company Registry Drawer (OW14 N09 / OW13-S02..S05) */}
      <OwDrawer
        open={registryOpen}
        onClose={() => {
          setRegistryOpen(false);
          setSelectedRosterCompany(null);
          setCompanyFormOpen(false);
        }}
        title={t('ow14CompanyRegistryTitle')}
        subtitle={t('ow14CompanyRegistrySubtitle')}
        width={720}
        footer={
          <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 2 }}>
            <OwButton intent="secondary" onClick={openNewCompanyForm}>
              {t('ow14AddCompany')}
            </OwButton>
            <OwButton
              intent="primary"
              onClick={() => {
                setRegistryOpen(false);
                setSelectedRosterCompany(null);
                setCompanyFormOpen(false);
              }}
            >
              {t('close')}
            </OwButton>
          </Box>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Alert severity="info">{t('ow14BackendPendingNotice')}</Alert>
          <OwTextField
            id="bd-company-registry-search"
            label={t('searchLabel')}
            value={registrySearch}
            onChange={(e) => {
              setRegistrySearch(e.target.value);
              setSelectedRosterCompany(null);
            }}
            placeholder="Search legal name, registration code, or RL license"
          />

          {registryError && (
            <Alert
              severity="error"
              action={
                <OwButton intent="text" onClick={() => refetchRegistry()}>
                  {t('retry')}
                </OwButton>
              }
            >
              {resolveLocalizedErrorMessage(registryError, t)}
            </Alert>
          )}

          {companyFormOpen && (
            <Box
              sx={{
                p: 4,
                borderRadius: `${OW09_RADIUS.control}px`,
                border: `1px solid ${OW09_COLORS.border}`,
                backgroundColor: OW09_COLORS.surfaceSubtle,
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
              }}
            >
              <Typography variant="subtitle1">
                {editingCompanyId ? t('ow14EditCompany') : t('ow14AddCompany')}
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 3 }}>
                <OwTextField
                  id="comp-legal-name"
                  label="Legal company name"
                  value={companyForm.legalName}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, legalName: e.target.value }))}
                  required
                />
                <OwTextField
                  id="comp-reg-code"
                  label="Registration code"
                  value={companyForm.registrationCode}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, registrationCode: e.target.value }))}
                  required
                />
                <OwTextField
                  id="comp-trade-license"
                  label="Trade license number"
                  value={companyForm.tradeLicenseNumber}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, tradeLicenseNumber: e.target.value }))}
                  required
                />
                <OwTextField
                  id="comp-rl-license"
                  label="Recruiting agency license (RL)"
                  value={companyForm.recruitingLicenseNumber}
                  onChange={(e) =>
                    setCompanyForm((p) => ({ ...p, recruitingLicenseNumber: e.target.value }))
                  }
                  required
                />
                <OwTextField
                  id="comp-contact-person"
                  label="Contact person"
                  value={companyForm.contactPerson}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, contactPerson: e.target.value }))}
                  required
                />
                <OwTextField
                  id="comp-contact-email"
                  label="Contact email"
                  value={companyForm.contactEmail}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, contactEmail: e.target.value }))}
                  required
                />
                <OwTextField
                  id="comp-contact-phone"
                  label="Contact phone"
                  value={companyForm.contactPhone}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, contactPhone: e.target.value }))}
                  required
                />
                <OwTextField
                  id="comp-district"
                  label="District"
                  value={companyForm.district}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, district: e.target.value }))}
                  required
                />
              </Box>
              <OwTextField
                id="comp-address"
                label="Registered office address"
                value={companyForm.address}
                onChange={(e) => setCompanyForm((p) => ({ ...p, address: e.target.value }))}
                required
              />
              <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
                <OwButton intent="secondary" onClick={() => setCompanyFormOpen(false)}>
                  {t('cancel')}
                </OwButton>
                <OwButton
                  intent="primary"
                  loading={saveCompanyMutation.isPending}
                  onClick={() => saveCompanyMutation.mutate()}
                >
                  {t('save')}
                </OwButton>
              </Box>
            </Box>
          )}

          {registryLoading ? (
            <Typography variant="body2">{t('loadingOptions')}</Typography>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {registryCompanies.map((comp) => (
                <Box
                  key={comp.companyId}
                  sx={{
                    p: 4,
                    borderRadius: `${OW09_RADIUS.control}px`,
                    border: `1px solid ${OW09_COLORS.border}`,
                    backgroundColor: OW09_COLORS.surface,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1.5,
                  }}
                >
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                    <Typography variant="subtitle1">{comp.legalName}</Typography>
                    <OwStatusChip
                      label={formatStatusLabel(comp.status, locale)}
                      tone={comp.status === 'ACTIVE' ? 'success' : 'warning'}
                      size="compact"
                    />
                  </Box>
                  <Typography variant="body2" className="tabular-nums">
                    Reg: {comp.registrationCode} · RL: {comp.recruitingLicenseNumber} · Trade: {comp.tradeLicenseNumber}
                  </Typography>
                  <Typography variant="body2">
                    {comp.contactPerson} · {comp.contactPhone} · {comp.district}
                  </Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mt: 1 }}>
                    <OwButton intent="secondary" onClick={() => openEditCompanyForm(comp)}>
                      {t('ow14EditCompany')}
                    </OwButton>
                    <OwButton
                      intent={selectedRosterCompany?.companyId === comp.companyId ? 'primary' : 'secondary'}
                      onClick={() => {
                        setCompanyFormOpen(false);
                        setSelectedRosterCompany(comp);
                      }}
                    >
                      {t('ow14ViewRoster')} ({formatNumber(comp.linkedApplicationCount)})
                    </OwButton>
                  </Box>
                </Box>
              ))}
            </Box>
          )}

          {selectedRosterCompany && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
              <Divider />
              <Typography variant="subtitle1">
                {selectedRosterCompany.legalName} — {t('ow14ViewRoster')}
              </Typography>
              {rosterError && (
                <Alert severity="error">{resolveLocalizedErrorMessage(rosterError, t)}</Alert>
              )}
              {rosterLoading ? (
                <Typography variant="body2">{t('loadingCompanyApplications')}</Typography>
              ) : rosterItems.length === 0 ? (
                <Typography variant="body2">{t('noRecords')}</Typography>
              ) : (
                rosterItems.map((item) => (
                  <Box
                    key={item.caseId}
                    sx={{
                      p: 3,
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px solid ${OW09_COLORS.borderSubtle}`,
                      backgroundColor: OW09_COLORS.surfaceSubtle,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 2,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle2" className="tabular-nums">
                        {item.reference} · {item.applicantName}
                      </Typography>
                      <Typography variant="body2" className="tabular-nums">
                        {item.passportNumber} · {formatDate(item.submittedAt, 'Asia/Dhaka')}
                      </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
                      <OwStatusChip
                        label={formatStatusLabel(item.reviewStatus, locale)}
                        tone={getReviewTone(item.reviewStatus)}
                        size="compact"
                      />
                      <OwButton
                        intent="secondary"
                        onClick={() => {
                          setRegistryOpen(false);
                          navigate(`/bangladesh/cases/${item.caseId}`);
                        }}
                      >
                        {t('viewDetails')}
                      </OwButton>
                    </Box>
                  </Box>
                ))
              )}
            </Box>
          )}
        </Box>
      </OwDrawer>
    </Box>
  );
};

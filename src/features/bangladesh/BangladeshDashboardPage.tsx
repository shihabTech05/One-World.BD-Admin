import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import DraftsRoundedIcon from '@mui/icons-material/DraftsRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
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
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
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
import { CompanyRosterPanel } from './CompanyRosterPanel';
import {
  type CompanyRegistryFieldErrors,
  type CompanyRegistryFormValues,
  hasCompanyRegistryErrors,
  validateCompanyRegistryForm,
} from './companyRegistryValidation';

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
  const [summaryVisible, setSummaryVisible] = useState(true);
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
  const [companyFieldErrors, setCompanyFieldErrors] = useState<CompanyRegistryFieldErrors>({});
  const [companyFormError, setCompanyFormError] = useState<string | null>(null);
  const [companyForm, setCompanyForm] = useState<CompanyRegistryFormValues>({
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
      setCompanyFieldErrors({});
      setCompanyFormError(null);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'bangladesh', 'company-registry'),
      });
      notify(editingCompanyId ? t('companySavedUpdated') : t('companySavedCreated'), 'success');
    },
    onError: (err) => {
      const msg = resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed');
      setCompanyFormError(msg);
      notify(msg, 'error');
    },
  });

  const getCompanyFieldErrorText = (
    field: keyof CompanyRegistryFormValues,
  ): string | undefined => {
    const code = companyFieldErrors[field];
    if (!code) return undefined;
    if (code === 'emailInvalid') return t('companyEmailInvalid');
    if (code === 'phoneInvalid') return t('companyPhoneInvalid');
    return t('companyFieldRequired');
  };

  const handleSaveCompany = () => {
    const errs = validateCompanyRegistryForm(companyForm);
    setCompanyFieldErrors(errs);
    if (hasCompanyRegistryErrors(errs)) {
      setCompanyFormError(t('errorValidationFailed'));
      return;
    }
    setCompanyFormError(null);
    saveCompanyMutation.mutate();
  };

  const openNewCompanyForm = () => {
    setEditingCompanyId(undefined);
    setSelectedRosterCompany(null);
    setCompanyFieldErrors({});
    setCompanyFormError(null);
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
    setCompanyFieldErrors({});
    setCompanyFormError(null);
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
            <OwButton
              data-testid="bd-open-company-registry"
              intent="secondary"
              startIcon={<BusinessRoundedIcon />}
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
                p: OW09_SPACE.cardPad,
                borderRadius: `${OW09_RADIUS.control}px`,
                border: `1px solid ${OW09_COLORS.border}`,
                backgroundColor: OW09_COLORS.surfaceSubtle,
                display: 'flex',
                flexDirection: 'column',
                gap: OW09_SPACE.controlGap,
              }}
            >
              <Typography variant="subtitle1">
                {editingCompanyId ? t('ow14EditCompany') : t('ow14AddCompany')}
              </Typography>
              {companyFormError && <Alert severity="error">{companyFormError}</Alert>}
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: OW09_SPACE.controlGap }}>
                <OwTextField
                  id="comp-legal-name"
                  label={t('companyLegalNameLabel')}
                  value={companyForm.legalName}
                  onChange={(e) => {
                    setCompanyForm((p) => ({ ...p, legalName: e.target.value }));
                    setCompanyFieldErrors((prev) => ({ ...prev, legalName: undefined }));
                  }}
                  errorText={getCompanyFieldErrorText('legalName')}
                  required
                />
                <OwTextField
                  id="comp-reg-code"
                  label={t('companyRegCodeLabel')}
                  value={companyForm.registrationCode}
                  onChange={(e) => {
                    setCompanyForm((p) => ({ ...p, registrationCode: e.target.value }));
                    setCompanyFieldErrors((prev) => ({ ...prev, registrationCode: undefined }));
                  }}
                  errorText={getCompanyFieldErrorText('registrationCode')}
                  required
                />
                <OwTextField
                  id="comp-trade-license"
                  label={t('companyTradeLicenseLabel')}
                  value={companyForm.tradeLicenseNumber}
                  onChange={(e) => {
                    setCompanyForm((p) => ({ ...p, tradeLicenseNumber: e.target.value }));
                    setCompanyFieldErrors((prev) => ({ ...prev, tradeLicenseNumber: undefined }));
                  }}
                  errorText={getCompanyFieldErrorText('tradeLicenseNumber')}
                  required
                />
                <OwTextField
                  id="comp-rl-license"
                  label={t('companyRlLicenseLabel')}
                  value={companyForm.recruitingLicenseNumber}
                  onChange={(e) => {
                    setCompanyForm((p) => ({ ...p, recruitingLicenseNumber: e.target.value }));
                    setCompanyFieldErrors((prev) => ({ ...prev, recruitingLicenseNumber: undefined }));
                  }}
                  errorText={getCompanyFieldErrorText('recruitingLicenseNumber')}
                  required
                />
                <OwTextField
                  id="comp-contact-person"
                  label={t('companyContactPersonLabel')}
                  value={companyForm.contactPerson}
                  onChange={(e) => {
                    setCompanyForm((p) => ({ ...p, contactPerson: e.target.value }));
                    setCompanyFieldErrors((prev) => ({ ...prev, contactPerson: undefined }));
                  }}
                  errorText={getCompanyFieldErrorText('contactPerson')}
                  required
                />
                <OwTextField
                  id="comp-contact-email"
                  label={t('companyContactEmailLabel')}
                  type="email"
                  value={companyForm.contactEmail}
                  onChange={(e) => {
                    setCompanyForm((p) => ({ ...p, contactEmail: e.target.value }));
                    setCompanyFieldErrors((prev) => ({ ...prev, contactEmail: undefined }));
                  }}
                  errorText={getCompanyFieldErrorText('contactEmail')}
                  required
                />
                <OwTextField
                  id="comp-contact-phone"
                  label={t('companyContactPhoneLabel')}
                  value={companyForm.contactPhone}
                  onChange={(e) => {
                    setCompanyForm((p) => ({ ...p, contactPhone: e.target.value }));
                    setCompanyFieldErrors((prev) => ({ ...prev, contactPhone: undefined }));
                  }}
                  errorText={getCompanyFieldErrorText('contactPhone')}
                  required
                />
                <OwTextField
                  id="comp-district"
                  label={t('companyDistrictLabel')}
                  value={companyForm.district}
                  onChange={(e) => {
                    setCompanyForm((p) => ({ ...p, district: e.target.value }));
                    setCompanyFieldErrors((prev) => ({ ...prev, district: undefined }));
                  }}
                  errorText={getCompanyFieldErrorText('district')}
                  required
                />
              </Box>
              <OwTextField
                id="comp-address"
                label={t('companyAddressLabel')}
                value={companyForm.address}
                onChange={(e) => {
                  setCompanyForm((p) => ({ ...p, address: e.target.value }));
                  setCompanyFieldErrors((prev) => ({ ...prev, address: undefined }));
                }}
                errorText={getCompanyFieldErrorText('address')}
                required
              />
              <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
                <OwButton
                  intent="secondary"
                  onClick={() => {
                    setCompanyFormOpen(false);
                    setCompanyFieldErrors({});
                    setCompanyFormError(null);
                  }}
                >
                  {t('cancel')}
                </OwButton>
                <OwButton
                  intent="primary"
                  loading={saveCompanyMutation.isPending}
                  onClick={handleSaveCompany}
                >
                  {t('save')}
                </OwButton>
              </Box>
            </Box>
          )}

          {registryLoading ? (
            <Typography variant="body2">{t('loadingOptions')}</Typography>
          ) : (
            <Box sx={{ borderTop: `1px solid ${OW09_COLORS.borderSubtle}` }}>
              {registryCompanies.map((comp) => (
                <Box
                  key={comp.companyId}
                  sx={{
                    py: 2.5,
                    borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1,
                  }}
                >
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{comp.legalName}</Typography>
                    <OwStatusChip
                      label={formatStatusLabel(comp.status, locale)}
                      tone={comp.status === 'ACTIVE' ? 'success' : 'warning'}
                      size="compact"
                    />
                  </Box>
                  <Typography variant="body2" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText }}>
                    Reg: {comp.registrationCode} · RL: {comp.recruitingLicenseNumber} · Trade: {comp.tradeLicenseNumber}
                  </Typography>
                  <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                    {comp.contactPerson} · {comp.contactPhone} · {comp.district}
                  </Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 0.75 }}>
                    <OwButton size="small" intent="secondary" onClick={() => openEditCompanyForm(comp)}>
                      {t('ow14EditCompany')}
                    </OwButton>
                    <OwButton
                      size="small"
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
            <CompanyRosterPanel
              companyName={selectedRosterCompany.legalName}
              registrationCode={selectedRosterCompany.registrationCode}
              recruitingLicenseNumber={selectedRosterCompany.recruitingLicenseNumber}
              items={rosterItems}
              loading={rosterLoading}
              errorMessage={rosterError ? resolveLocalizedErrorMessage(rosterError, t) : null}
              onRetry={() => void refetchRegistry()}
              onSelectCase={(item) => {
                setRegistryOpen(false);
                if (item.reviewStatus === 'DRAFT' && canCreateAssisted) {
                  navigate(`/bangladesh/assisted-intake/company/${item.caseId}`);
                } else {
                  navigate(`/bangladesh/cases/${item.caseId}`);
                }
              }}
              onAddApplicant={
                canCreateAssisted
                  ? () => {
                      const targetId = selectedRosterCompany.companyId;
                      setRegistryOpen(false);
                      navigate(`/bangladesh/assisted-intake/company?companyId=${targetId}`, {
                        state: { selectedCompanyId: targetId },
                      });
                    }
                  : undefined
              }
            />
          )}
        </Box>
      </OwDrawer>
    </Box>
  );
};

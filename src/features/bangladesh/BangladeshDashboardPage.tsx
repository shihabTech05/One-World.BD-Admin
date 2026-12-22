import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import DraftsRoundedIcon from '@mui/icons-material/DraftsRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded';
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
import { OwWorkflowJourneyBar } from '../../design-system/components/OwWorkflowJourneyBar';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel, resolveLocalizedRecordLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import { CompanyRosterPanel } from './CompanyRosterPanel';
import { buildSerbiaHandoffProjection, SERBIA_DOWNSTREAM_SEQUENCE } from './intakePaymentRules';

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
        minWidth: 126,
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
        minWidth: 120,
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
        minWidth: 88,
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
        minWidth: 74,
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
        minWidth: 132,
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
        minWidth: 126,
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
        minWidth: 88,
        hideOnMobile: true,
        render: (row) => <Typography variant="body2">{row.assigneeName ?? t('unassigned')}</Typography>,
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 108,
        render: (row) => (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
            {row.reviewStatus === 'DRAFT' && !row.locked && canCreateAssisted ? (
              <OwButton
                intent="primary"
                sx={{ px: 2.25, whiteSpace: 'nowrap' }}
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
                sx={{ px: 2.25, whiteSpace: 'nowrap' }}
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
              >
                {t('bdStartAssistedIntake')}
              </OwButton>
            )}
          </Box>
        }
      />

      <OwWorkflowJourneyBar
        data-testid="bd-workflow-journey"
        title={t('wfBdJourneyTitle')}
        steps={[
          {
            id: 'bd-step-intake',
            label: t('wfBdStage1'),
            caption: t('wfBdStage1Sub'),
            status: metricFilter === 'DRAFT_UNPAID' ? 'active' : 'pending',
            icon: <DraftsRoundedIcon sx={{ fontSize: 16 }} />,
            onSelect: () => {
              setStatusFilter('ALL');
              setMetricFilter((prev) => (prev === 'DRAFT_UNPAID' ? 'ALL' : 'DRAFT_UNPAID'));
              setPage(0);
            },
          },
          {
            id: 'bd-step-review',
            label: t('wfBdStage2'),
            caption: t('wfBdStage2Sub'),
            status:
              metricFilter === 'PAID_REVIEW' || statusFilter === 'IN_REVIEW'
                ? 'active'
                : 'pending',
            icon: <FactCheckRoundedIcon sx={{ fontSize: 16 }} />,
            onSelect: () => {
              setStatusFilter('ALL');
              setMetricFilter((prev) => (prev === 'PAID_REVIEW' ? 'ALL' : 'PAID_REVIEW'));
              setPage(0);
            },
          },
          {
            id: 'bd-step-evidence',
            label: t('wfBdStage3'),
            caption: t('wfBdStage3Sub'),
            status: statusFilter === 'EVIDENCE_REQUESTED' ? 'attention' : 'pending',
            icon: <VerifiedRoundedIcon sx={{ fontSize: 16 }} />,
            onSelect: () => {
              setMetricFilter('ALL');
              setStatusFilter((prev) =>
                prev === 'EVIDENCE_REQUESTED' ? 'ALL' : 'EVIDENCE_REQUESTED',
              );
              setPage(0);
            },
          },
          {
            id: 'bd-step-transfer',
            label: t('wfBdStage4'),
            caption: t('wfBdStage4Sub'),
            status: metricFilter === 'READY_TRANSFERRED' ? 'active' : 'completed',
            icon: <SendRoundedIcon sx={{ fontSize: 16 }} />,
            onSelect: () => {
              setStatusFilter('ALL');
              setMetricFilter((prev) =>
                prev === 'READY_TRANSFERRED' ? 'ALL' : 'READY_TRANSFERRED',
              );
              setPage(0);
            },
          },
        ]}
      />

      {/* Unified Dashboard Metric Strip — 3 approved Bangladesh metrics */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
          gap: 3.5,
          mb: 4,
        }}
      >
        <OwMetricCard
          label={t('bdMetricDraftUnpaid')}
          value={metrics ? formatNumber(metrics.draftUnpaid) : '—'}
          helperText={t('guideMetricHelperFilter')}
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
          helperText={t('guideMetricHelperFilter')}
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
          helperText={t('guideMetricHelperFilter')}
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

      {/* Paid Cases Queued for Serbia Handoff (independent applicant status + preserved workflow sequence) */}
      {rows.some((r) => buildSerbiaHandoffProjection(r).eligibleForSerbiaQueue) && (
        <Box
          data-testid="bd-serbia-queued-summary"
          sx={{
            mb: 4,
            px: 4,
            py: 3,
            backgroundColor: OW09_COLORS.surface,
            border: `1px solid ${OW09_COLORS.studioHairline}`,
            borderRadius: `${OW09_RADIUS.card}px`,
            boxShadow: OW09_LAYOUT.cardShadow,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2 }}>
            <Box sx={{ flex: 1, minWidth: 260 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                {t('serbiaQueuedSummaryTitle')} ({formatNumber(rows.filter((r) => r.paidStatus === 'PAID').length)})
              </Typography>
              <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: OW09_COLORS.secondaryText }}>
                {SERBIA_DOWNSTREAM_SEQUENCE.map((s) =>
                  resolveLocalizedRecordLabel(locale, { en: s.labelEn, bn: s.labelBn, sr: s.labelSr }),
                ).join(' → ')}
              </Typography>
            </Box>
            <OwButton
              size="small"
              intent="secondary"
              onClick={() => {
                setMetricFilter('READY_TRANSFERRED');
                setPage(0);
              }}
            >
              {t('bdMetricReadyTransferred')}
            </OwButton>
          </Box>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' },
              gap: 1.5,
            }}
          >
            {rows
              .filter((r) => r.paidStatus === 'PAID')
              .slice(0, 8)
              .map((paidCase) => (
                <Box
                  component="button"
                  key={paidCase.caseId}
                  type="button"
                  onClick={() => navigate(`/bangladesh/cases/${paidCase.caseId}`)}
                  sx={{
                    textAlign: 'left',
                    px: 2.25,
                    py: 1.75,
                    borderRadius: `${OW09_RADIUS.control}px`,
                    border: `1px solid transparent`,
                    backgroundColor: OW09_COLORS.surfaceSubtle,
                    cursor: 'pointer',
                    color: 'inherit',
                    font: 'inherit',
                    transition: 'border-color 140ms ease, background-color 140ms ease',
                    '&:hover': {
                      borderColor: OW09_COLORS.primary,
                      backgroundColor: OW09_COLORS.studioGuideBg,
                    },
                  }}
                >
                  <Typography variant="caption" className="tabular-nums" sx={{ display: 'block', fontWeight: 700, color: OW09_COLORS.mainText }}>
                    {paidCase.reference}
                  </Typography>
                  <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                    {paidCase.applicantName}
                  </Typography>
                  <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
                    {formatStatusLabel(paidCase.reviewStatus, locale)}
                  </Typography>
                </Box>
              ))}
          </Box>
        </Box>
      )}

      {/* Submitting Company quick-access strip (OW13-S10 / ADM-12) */}
      {companies.length > 0 && (
        <Box
          sx={{
            mb: 4,
            px: 4,
            py: 3,
            backgroundColor: OW09_COLORS.surface,
            border: `1px solid ${OW09_COLORS.studioHairline}`,
            borderRadius: `${OW09_RADIUS.card}px`,
            boxShadow: OW09_LAYOUT.cardShadow,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <Box
              sx={{
                width: 28,
                height: 28,
                borderRadius: '8px',
                backgroundColor: OW09_COLORS.studioGuideBg,
                color: OW09_COLORS.primary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <BusinessRoundedIcon sx={{ fontSize: 16 }} />
            </Box>
            <Typography variant="subtitle2" sx={{ color: OW09_COLORS.mainText, fontWeight: 700 }}>
              {t('labelSubmittingCompany')}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5 }}>
            {companies.map((c) => (
              <OwButton
                key={c.id}
                size="small"
                intent={companyFilter === c.id ? 'primary' : 'secondary'}
                onClick={() => setDrilldownCompany({ id: c.id, name: c.name })}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {c.name} ({formatNumber(c.count)})
              </OwButton>
            ))}
          </Box>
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
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2.5, alignItems: 'flex-end' }}>
            <OwSelectField
              id="bd-filter-source"
              label={t('bdColSource')}
              value={sourceFilter}
              onChange={(val) => {
                setSourceFilter(val);
                setPage(0);
              }}
              fullWidth={false}
              minWidth={155}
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
              minWidth={195}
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
              minWidth={165}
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
                  navigate(`/bangladesh/assisted-intake/${item.caseId}`);
                } else {
                  navigate(`/bangladesh/cases/${item.caseId}`);
                }
              }}
              onAddApplicant={
                canCreateAssisted
                  ? () => {
                      const targetId = selectedRosterCompany.companyId;
                      setRegistryOpen(false);
                      navigate(`/bangladesh/assisted-intake?companyId=${targetId}`);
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

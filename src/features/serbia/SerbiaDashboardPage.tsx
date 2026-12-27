import { OfficeEscalationsPanel } from '../office/OfficeEscalationsPanel';
import { OfficeLeadCases } from './OfficeLeadCases';
import { OfficePolicyQueue } from '../office/OfficePolicyQueue';
import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import DomainVerificationRoundedIcon from '@mui/icons-material/DomainVerificationRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import GavelRoundedIcon from '@mui/icons-material/GavelRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import MarkEmailReadRoundedIcon from '@mui/icons-material/MarkEmailReadRounded';
import NotificationImportantRoundedIcon from '@mui/icons-material/NotificationImportantRounded';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi, type SerbiaQueueQuery } from '../../api/endpoints/adminApi';
import { OfficeFinalQueue } from './OfficeFinalReview';
import { OfficePendingNotices } from './OfficePendingNotices';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type { AgingBand, SerbiaCaseRecord } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OW09_VAR } from '../../design-system/tokens/workspaceThemes';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel, toLocaleDigits } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import type { AppLocale } from '../../design-system/tokens/ow09Tokens';

export function getAgingTone(band: AgingBand): OwStatusTone {
  switch (band) {
    case 'ESCALATED_31_PLUS':
    case 'RED_15_30':
      return 'danger';
    case 'ORANGE_10_14':
      return 'orange';
    case 'YELLOW_1_9':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function getAgingLabel(
  band: AgingBand,
  ageDays: number,
  locale: AppLocale | 'bn' = 'en',
): string {
  const daysText = toLocaleDigits(String(ageDays), locale);
  if (locale === 'bn-BD' || locale === 'bn') {
    switch (band) {
      case 'ESCALATED_31_PLUS':
        return `দিন ${daysText} · এসকালেটেড`;
      case 'RED_15_30':
        return `দিন ${daysText} · লাল`;
      case 'ORANGE_10_14':
        return `দিন ${daysText} · কমলা`;
      case 'YELLOW_1_9':
        return `দিন ${daysText} · হলুদ`;
      default:
        return `দিন ${daysText}`;
    }
  }
  if (locale === 'sr-Cyrl-RS') {
    switch (band) {
      case 'ESCALATED_31_PLUS':
        return `Дан ${daysText} · Ескалирано`;
      case 'RED_15_30':
        return `Дан ${daysText} · Црвено`;
      case 'ORANGE_10_14':
        return `Дан ${daysText} · Наранџасто`;
      case 'YELLOW_1_9':
        return `Дан ${daysText} · Жуто`;
      default:
        return `Дан ${daysText}`;
    }
  }
  switch (band) {
    case 'ESCALATED_31_PLUS':
      return `Day ${daysText} · Escalated`;
    case 'RED_15_30':
      return `Day ${daysText} · Red`;
    case 'ORANGE_10_14':
      return `Day ${daysText} · Orange`;
    case 'YELLOW_1_9':
      return `Day ${daysText} · Yellow`;
    default:
      return `Day ${daysText}`;
  }
}

/**
 * SC25 / OW13-S11 — Serbia Office Queue, Separate Company Filter/Drill-Down,
 * Transfer Receipt (A30), and Verified Employer Linking (A32) (ADM-31, ADM-33, ADM-34, ADM-37).
 */
export const SerbiaDashboardPage: React.FC = () => {
  const { session } = useAuth();
  const connected = adminApi.isOfficeConnected();
  if (connected && session?.activeRole === 'RS_LEAD') return <>
    <OfficePendingNotices /><OfficeEscalationsPanel mode="LEAD" /><OfficePolicyQueue kind="transfer"/><OfficeLeadCases />
    <OfficePolicyQueue kind="referral" role="RS_LEAD"/>
  </>;
  if(connected&&session?.activeRole==='RS_INTAKE')return <OfficePolicyQueue kind="transfer"/>;
  if(connected&&session?.activeRole==='RS_INSPECTOR')return <OfficePolicyQueue kind="physical"/>;
  if(connected&&session?.activeRole==='RS_RELEASER')return <OfficePolicyQueue kind="release"/>;
  return <>
    {connected && session?.activeRole==='RS_DECIDER'&&<OfficePolicyQueue kind="referral" role="RS_DECIDER"/>}
    {connected && (session?.activeRole === 'RS_DECIDER' || session?.activeRole === 'RS_FINAL' || session?.activeRole === 'RS_LEAD') && <OfficePendingNotices />}
    {connected && (session?.activeRole === 'RS_DECIDER' || session?.activeRole === 'RS_FINAL')
      ? <OfficeFinalQueue /> : <SerbiaDashboardLegacy />}
  </>;
};

const SerbiaDashboardLegacy: React.FC = () => {
  const { t, locale, formatDate, formatNumber } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [agingFilter, setAgingFilter] = useState('ALL');
  const [employerFilter, setEmployerFilter] =
    useState<SerbiaQueueQuery['employerFilter']>('ALL');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [summaryVisible, setSummaryVisible] = useState(true);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  // Separate Submitting Company Drill-Down Drawer (ADM-33)
  const [drilldownCompany, setDrilldownCompany] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // A32 Link Verified Employer Modal (registry authority + code + employerCheckId)
  const [linkCase, setLinkCase] = useState<SerbiaCaseRecord | null>(null);
  const [selectedEmployerId, setSelectedEmployerId] = useState('');
  const [employerCheckId, setEmployerCheckId] = useState('');

  const queryParams: SerbiaQueueQuery = {
    search,
    status: statusFilter,
    agingBand: agingFilter,
    employerFilter,
    submittingCompanyId: companyFilter,
    page,
    pageSize: rowsPerPage,
  };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'queue', queryParams),
    queryFn: () => adminApi.getSerbiaQueue(queryParams),
    enabled: Boolean(session),
  });

  const { data: companyDrilldownData } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'company-drilldown', drilldownCompany?.id),
    queryFn: () =>
      adminApi.getSerbiaQueue({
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
  const employers = payload?.employers ?? [];
  const companies = payload?.companies ?? [];
  const companyCases = companyDrilldownData?.data?.queue.items ?? [];

  const receiveMutation = useMutation({
    mutationFn: (row: SerbiaCaseRecord) => {
      if (!session) throw new Error('Authorized session required.');
      return adminApi.receiveSerbiaTransfer({
        caseId: row.caseId,
        transferId: row.transferId,
        expectedRevision: row.revision,
        actor: session,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'serbia', 'queue'),
      });
      notify(`Transfer receipt acknowledged for ${res.data?.clientReference ?? ''}.`, 'success');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const linkMutation = useMutation({
    mutationFn: () => {
      if (!linkCase || !selectedEmployerId || !session) {
        throw new Error('Select a verified Serbian employer.');
      }
      const chosen = employers.find((e) => e.employerId === selectedEmployerId);
      return adminApi.linkVerifiedEmployer({
        caseId: linkCase.caseId,
        expectedRevision: linkCase.revision,
        employerId: selectedEmployerId,
        employerCheckId: employerCheckId.trim() || undefined,
        registryAuthority: chosen?.registryAuthority,
        registryCode: chosen?.registryCode,
        actor: session,
      });
    },
    onSuccess: () => {
      setLinkCase(null);
      setSelectedEmployerId('');
      setEmployerCheckId('');
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'serbia', 'queue'),
      });
      notify('Case linked to verified Serbian employer identity.', 'success');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error');
    },
  });

  const columns = useMemo<OwTableColumn<SerbiaCaseRecord>[]>(
    () => [
      {
        id: 'clientRef',
        label: t('rsColClientRef'),
        minWidth: 132,
        render: (row) => (
          <Box>
            <Typography
              variant="subtitle2"
              className="tabular-nums"
              sx={{ whiteSpace: 'nowrap', fontSize: '0.84375rem', fontWeight: 600, color: OW09_VAR.mainText }}
            >
              {row.clientReference}
            </Typography>
            <Typography variant="caption" className="tabular-nums" sx={{ whiteSpace: 'nowrap', color: OW09_VAR.secondaryText }}>
              Rev {row.revision} · {formatDate(row.receivedAt, 'Europe/Belgrade')}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'applicant',
        label: t('rsColApplicant'),
        minWidth: 128,
        render: (row) => (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <Typography variant="body2" sx={{ fontWeight: 600, color: OW09_VAR.mainText, lineHeight: 1.35 }}>
              {row.applicantName}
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
                  color: OW09_VAR.primary,
                  fontWeight: 500,
                  fontSize: '0.75rem',
                  lineHeight: 1.3,
                  textDecoration: 'underline',
                  textUnderlineOffset: '2px',
                }}
              >
                {row.submittingCompanyName}
              </ButtonBase>
            )}
          </Box>
        ),
      },
      {
        id: 'employerGroup',
        label: t('rsColEmployerGroup'),
        minWidth: 180,
        render: (row) =>
          row.verifiedEmployerName ? (
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 500, color: OW09_VAR.mainText, lineHeight: 1.35 }}>
                {row.verifiedEmployerName}
              </Typography>
              <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_VAR.secondaryText }}>
                {row.verifiedEmployerRegistryCode}
              </Typography>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <OwStatusChip label={t('rsUnlinkedEmployerChip')} tone="warning" size="compact" />
              {row.transferReceived &&
                canPerformAction({
                  session,
                  action: 'RS_LINK_EMPLOYER',
                  requiredOffice: 'RS',
                  recordAllowedActions: row.allowedActions,
                }) && (
                  <OwButton
                    intent="text"
                    size="small"
                    sx={{ px: '8px', minHeight: 28, fontSize: '0.8125rem' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setLinkCase(row);
                      setSelectedEmployerId(employers[0]?.employerId ?? '');
                      setEmployerCheckId(`APR-CHK-${row.clientReference.slice(-4)}`);
                    }}
                  >
                    {t('rsLinkEmployerAction')}
                  </OwButton>
                )}
            </Box>
          ),
      },
      {
        id: 'status',
        label: t('rsColStatus'),
        minWidth: 156,
        render: (row) => (
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: { xs: 'flex-end', md: 'flex-start' }, gap: '5px' }}>
            <OwStatusChip
              label={formatStatusLabel(row.status, locale)}
              tone={
                row.status === 'REPORT_RELEASED'
                  ? 'success'
                  : row.status === 'PENDING_RECEIPT'
                    ? 'warning'
                    : 'neutral'
              }
              size="compact"
            />
            <OwStatusChip
              label={getAgingLabel(row.agingBand, row.ageDays, locale)}
              tone={getAgingTone(row.agingBand)}
              size="compact"
            />
            <Typography variant="caption" sx={{ color: OW09_VAR.secondaryText, whiteSpace: 'nowrap' }}>
              {formatStatusLabel(row.source, locale)}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 112,
        render: (row) =>
          row.status === 'PENDING_RECEIPT' &&
          canPerformAction({
            session,
            action: 'RS_RECEIVE_TRANSFER',
            requiredOffice: 'RS',
            recordAllowedActions: row.allowedActions,
          }) ? (
            <OwButton
              data-testid={`rs-receive-${row.caseId}`}
              intent="primary"
              size="small"
              sx={{ px: '12px', whiteSpace: 'nowrap' }}
              loading={receiveMutation.isPending}
              onClick={(e) => {
                e.stopPropagation();
                receiveMutation.mutate(row);
              }}
            >
              {t('rsReceiveTransfer')}
            </OwButton>
          ) : (
            <OwButton
              intent="secondary"
              size="small"
              startIcon={<VisibilityOutlinedIcon sx={{ fontSize: '15px !important' }} />}
              sx={{ px: '10px', whiteSpace: 'nowrap', fontSize: '0.8125rem' }}
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/serbia/cases/${row.caseId}`);
              }}
            >
              {t('viewDetails')}
            </OwButton>
          ),
      },
    ],
    [employers, formatDate, locale, navigate, receiveMutation, session, t],
  );

  const hasActiveFilters =
    statusFilter !== 'ALL' ||
    agingFilter !== 'ALL' ||
    employerFilter !== 'ALL' ||
    companyFilter !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setAgingFilter('ALL');
    setEmployerFilter('ALL');
    setCompanyFilter('ALL');
    setPage(0);
  };

  const statusTabs = useMemo(
    () => [
      {
        value: 'ALL',
        label: t('tabAll'),
        count: statusFilter === 'ALL' && !isLoading ? totalCount : undefined,
      },
      { value: 'PENDING_RECEIPT', label: formatStatusLabel('PENDING_RECEIPT', locale) },
      { value: 'UNLINKED_EMPLOYER', label: formatStatusLabel('UNLINKED_EMPLOYER', locale) },
      { value: 'INSPECTION_IN_PROGRESS', label: formatStatusLabel('INSPECTION_IN_PROGRESS', locale) },
      { value: 'DECISION_PENDING', label: formatStatusLabel('DECISION_PENDING', locale) },
      { value: 'REPORT_RELEASED', label: formatStatusLabel('REPORT_RELEASED', locale) },
    ],
    [isLoading, locale, statusFilter, t, totalCount],
  );

  return (
    <Box>
      <OwPageHeader
        title={t('rsPageTitle')}
        subtitle={t('rsPageSubtitle')}
        breadcrumbs={[{ label: t('workspaceSerbia') }, { label: t('navRsDashboard') }]}
        actions={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: OW09_SPACE.inlineGap }}>
            {canPerformAction({
              session,
              action: 'RS_LEGAL_EDIT',
              requiredOffice: 'RS',
            }) && (
              <OwButton intent="secondary" startIcon={<GavelRoundedIcon />} onClick={() => navigate('/serbia/legal')}>
                {t('navRsLegalQueue')}
              </OwButton>
            )}
            <OwButton
              data-testid="rs-toggle-summary-btn"
              intent="text"
              startIcon={
                summaryVisible ? (
                  <KeyboardArrowUpRoundedIcon fontSize="small" />
                ) : (
                  <KeyboardArrowDownRoundedIcon fontSize="small" />
                )
              }
              onClick={() => setSummaryVisible((prev) => !prev)}
              sx={{ color: OW09_VAR.secondaryText, fontWeight: 500 }}
            >
              {summaryVisible ? t('hideSummary') : t('showSummary')}
            </OwButton>
          </Box>
        }
      />

      <Collapse in={summaryVisible}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: '1fr',
              sm: 'repeat(2, minmax(0, 1fr))',
              xl: 'repeat(4, minmax(0, 1fr))',
            },
            gap: OW09_SPACE.gridGap,
            mb: OW09_SPACE.sectionGap,
          }}
        >
          <OwMetricCard
            label={t('rsMetricPending')}
            value={metrics ? formatNumber(metrics.pending) : '—'}
            icon={<MarkEmailReadRoundedIcon />}
            tone="warning"
            loading={isLoading}
            active={statusFilter === 'PENDING_RECEIPT'}
            onClick={() => {
              setEmployerFilter('ALL');
              setStatusFilter((prev) => (prev === 'PENDING_RECEIPT' ? 'ALL' : 'PENDING_RECEIPT'));
            }}
          />
          <OwMetricCard
            label={t('rsMetricProcessing')}
            value={metrics ? formatNumber(metrics.processing) : '—'}
            icon={<FactCheckRoundedIcon />}
            tone="primary"
            loading={isLoading}
            active={statusFilter === 'INSPECTION_IN_PROGRESS'}
            onClick={() => {
              setStatusFilter((prev) =>
                prev === 'INSPECTION_IN_PROGRESS' ? 'ALL' : 'INSPECTION_IN_PROGRESS',
              );
            }}
          />
          <OwMetricCard
            label={t('rsMetricEscalations')}
            value={metrics ? formatNumber(metrics.escalations) : '—'}
            icon={<NotificationImportantRoundedIcon />}
            tone="danger"
            loading={isLoading}
            active={agingFilter === 'ESCALATED_31_PLUS'}
            onClick={() => {
              setAgingFilter((prev) => (prev === 'ESCALATED_31_PLUS' ? 'ALL' : 'ESCALATED_31_PLUS'));
            }}
          />
          <OwMetricCard
            label={t('rsMetricUnlinked')}
            value={metrics ? formatNumber(metrics.unlinkedEmployers) : '—'}
            icon={<DomainVerificationRoundedIcon />}
            tone="default"
            loading={isLoading}
            active={employerFilter === 'UNLINKED'}
            onClick={() => {
              setEmployerFilter((prev) => (prev === 'UNLINKED' ? 'ALL' : 'UNLINKED'));
            }}
          />
        </Box>
      </Collapse>

      <OwDataTable
        data-testid="serbia-cases-table"
        title={t('tableSerbiaCasesTitle')}
        countLabel={
          locale === 'en' && totalCount === 1
            ? '1 case'
            : `${formatNumber(totalCount)} ${t('casesCountLabel')}`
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
        onRowClick={(row) => navigate(`/serbia/cases/${row.caseId}`)}
        filters={[
          {
            id: 'rs-filter-aging',
            label: t('rsColAgeBand'),
            value: agingFilter,
            onChange: (val) => {
              setAgingFilter(val);
              setPage(0);
            },
            options: [
              { value: 'ALL', label: t('rsFilterAllAgeBands') },
              { value: 'YELLOW_1_9', label: t('rsAgeBandYellow') },
              { value: 'ORANGE_10_14', label: t('rsAgeBandOrange') },
              { value: 'RED_15_30', label: t('rsAgeBandRed') },
              { value: 'ESCALATED_31_PLUS', label: t('rsAgeBandEscalated') },
            ],
          },
          {
            id: 'rs-filter-employer',
            label: t('rsColEmployerGroup'),
            value: employerFilter ?? 'ALL',
            onChange: (val) => {
              setEmployerFilter(val as SerbiaQueueQuery['employerFilter']);
              setPage(0);
            },
            options: [
              { value: 'ALL', label: t('rsFilterAllCases') },
              { value: 'LINKED', label: t('rsFilterEmployerLinked') },
              { value: 'UNLINKED', label: t('rsFilterEmployerUnlinked') },
            ],
          },
          {
            id: 'rs-filter-company',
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

      {/* Link Verified Employer Dialog (A32 / ADM-37) */}
      <OwDialog
        open={Boolean(linkCase)}
        onClose={() => setLinkCase(null)}
        title="Link verified Serbian employer"
        subtitle={
          linkCase
            ? `${linkCase.clientReference} · ${linkCase.applicantName} (Submitting company remains separate)`
            : undefined
        }
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setLinkCase(null)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={linkMutation.isPending}
              disabled={!selectedEmployerId}
              onClick={() => linkMutation.mutate()}
            >
              Confirm employer linkage
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Typography variant="body2">
            Cases are never grouped solely by employer name. Select an APR-verified Serbian employer identity backed by an employer check record.
          </Typography>
          <OwSelectField
            id="a32-verified-employer"
            label="Verified Serbian employer"
            value={selectedEmployerId}
            onChange={setSelectedEmployerId}
            required
            options={employers.map((emp) => ({
              value: emp.employerId,
              label: `${emp.legalName} (${emp.registryCode})`,
            }))}
          />
          <OwTextField
            id="a32-employer-check-id"
            label="Employer registry check reference"
            value={employerCheckId}
            onChange={(e) => setEmployerCheckId(e.target.value)}
            placeholder="e.g. APR-CHK-0321"
            required
          />
        </Box>
      </OwDialog>

      {/* Separate Submitting Company Drill-Down Drawer (OW13-S11 / ADM-33) */}
      <OwDrawer
        open={Boolean(drilldownCompany)}
        onClose={() => setDrilldownCompany(null)}
        title={drilldownCompany?.name ?? t('labelSubmittingCompany')}
        subtitle="Applicant-side submitting company (kept strictly separate from destination Serbian employers)"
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
              Filter queue by company
            </OwButton>
            <OwButton intent="primary" onClick={() => setDrilldownCompany(null)}>
              {t('close')}
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <Typography variant="body2" sx={{ color: OW09_VAR.secondaryText }}>
            {companyCases.length} Serbia verification case(s) submitted by this Bangladesh recruiting company. Each case retains independent inspection and decision lifecycle.
          </Typography>
          <Divider />
          {companyCases.map((item) => (
            <Box
              key={item.caseId}
              sx={{
                p: '18px 20px',
                borderRadius: `${OW09_RADIUS.control}px`,
                border: `1px solid ${OW09_VAR.border}`,
                backgroundColor: OW09_VAR.surfaceSubtle,
                display: 'flex',
                flexDirection: 'column',
                gap: OW09_SPACE.inlineGap,
              }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                <Typography variant="subtitle1" className="tabular-nums">
                  {item.clientReference}
                </Typography>
                <OwStatusChip
                  label={formatStatusLabel(item.status, locale)}
                  tone={item.status === 'REPORT_RELEASED' ? 'success' : 'neutral'}
                  size="compact"
                />
              </Box>
              <Typography variant="body2">
                Applicant: {item.applicantName}
              </Typography>
              <Typography variant="body2">
                Serbian employer: {item.verifiedEmployerName ?? item.employerDeclaredName ?? 'Unlinked'}
              </Typography>
              <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
                <OwButton
                  intent="secondary"
                  onClick={() => {
                    setDrilldownCompany(null);
                    navigate(`/serbia/cases/${item.caseId}`);
                  }}
                >
                  {t('viewDetails')}
                </OwButton>
              </Box>
            </Box>
          ))}
        </Box>
      </OwDrawer>
    </Box>
  );
};

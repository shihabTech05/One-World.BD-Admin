import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi, type SerbiaQueueQuery } from '../../api/endpoints/adminApi';
import type { AgingBand, SerbiaCaseRecord } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel, toLocaleDigits } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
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
  locale: AppLocale = 'en',
): string {
  const daysText = toLocaleDigits(String(ageDays), locale);
  if (locale === 'bn') {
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
 * SC25 / OW13-S11 — Serbia Office Queue and Dashboard (A31).
 */
export const SerbiaDashboardPage: React.FC = () => {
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
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  // A32 Link Verified Employer Modal
  const [linkCase, setLinkCase] = useState<SerbiaCaseRecord | null>(null);
  const [selectedEmployerId, setSelectedEmployerId] = useState('');

  const queryParams: SerbiaQueueQuery = {
    search,
    status: statusFilter,
    agingBand: agingFilter,
    employerFilter,
    page,
    pageSize: rowsPerPage,
  };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['serbia-queue', queryParams],
    queryFn: () => adminApi.getSerbiaQueue(queryParams),
  });

  const payload = data?.data;
  const metrics = payload?.metrics;
  const rows = payload?.queue.items ?? [];
  const totalCount = payload?.queue.total ?? 0;
  const employers = payload?.employers ?? [];

  const linkMutation = useMutation({
    mutationFn: () => {
      if (!linkCase || !selectedEmployerId || !session) {
        throw new Error('Select a verified Serbian employer.');
      }
      return adminApi.linkVerifiedEmployer({
        caseId: linkCase.caseId,
        employerId: selectedEmployerId,
        actor: session,
      });
    },
    onSuccess: () => {
      setLinkCase(null);
      setSelectedEmployerId('');
      queryClient.invalidateQueries({ queryKey: ['serbia-queue'] });
      notify('Case linked to verified Serbian employer identity (A32).', 'success');
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Employer linkage failed.', 'error');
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
              variant="subtitle1"
              className="tabular-nums"
              sx={{ whiteSpace: 'nowrap', fontSize: '0.9375rem' }}
            >
              {row.clientReference}
            </Typography>
            <Typography variant="body2" className="tabular-nums" sx={{ whiteSpace: 'nowrap' }}>
              Rev {row.revision} · {formatDate(row.receivedAt, 'Europe/Belgrade')}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'applicant',
        label: t('rsColApplicant'),
        minWidth: 108,
        render: (row) => <Typography variant="body1">{row.applicantName}</Typography>,
      },
      {
        id: 'agingBand',
        label: t('rsColAgeBand'),
        minWidth: 126,
        render: (row) => (
          <OwStatusChip
            label={getAgingLabel(row.agingBand, row.ageDays, locale)}
            tone={getAgingTone(row.agingBand)}
            size="compact"
          />
        ),
      },
      {
        id: 'employerGroup',
        label: t('rsColEmployerGroup'),
        minWidth: 152,
        render: (row) =>
          row.verifiedEmployerName ? (
            <Box>
              <Typography variant="body1">{row.verifiedEmployerName}</Typography>
              <Typography variant="body2" className="tabular-nums">
                {row.verifiedEmployerRegistryCode}
              </Typography>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <OwStatusChip label="Unlinked employer" tone="warning" size="compact" />
              <OwButton
                intent="text"
                sx={{ px: 1.5, minHeight: 32 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setLinkCase(row);
                  setSelectedEmployerId(employers[0]?.employerId ?? '');
                }}
              >
                Link (A32)
              </OwButton>
            </Box>
          ),
      },
      {
        id: 'source',
        label: t('rsColSource'),
        minWidth: 122,
        hideOnMobile: true,
        render: (row) => (
          <Box>
            <Typography variant="body2">{formatStatusLabel(row.source, locale)}</Typography>
            {row.submittingCompanyName && (
              <Typography variant="body2" sx={{ fontWeight: 500 }}>
                {row.submittingCompanyName}
              </Typography>
            )}
          </Box>
        ),
      },
      {
        id: 'status',
        label: t('rsColStatus'),
        minWidth: 132,
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.status, locale)}
            tone={row.status === 'REPORT_RELEASED' ? 'success' : 'neutral'}
            size="compact"
          />
        ),
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 96,
        render: (row) => (
          <OwButton
            intent="secondary"
            sx={{ px: 2.5 }}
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
    [employers, formatDate, locale, navigate, t],
  );

  const hasActiveFilters =
    statusFilter !== 'ALL' || agingFilter !== 'ALL' || employerFilter !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setAgingFilter('ALL');
    setEmployerFilter('ALL');
    setPage(0);
  };

  return (
    <Box>
      <OwPageHeader
        title={t('rsPageTitle')}
        subtitle={t('rsPageSubtitle')}
        breadcrumbs={[{ label: t('workspaceSerbia') }, { label: t('navRsDashboard') }]}
      />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' },
          gap: 4,
          mb: 6,
        }}
      >
        <OwMetricCard
          label={t('rsMetricPending')}
          value={metrics ? formatNumber(metrics.pending) : '—'}
          tone="warning"
          loading={isLoading}
          onClick={() => {
            setEmployerFilter('ALL');
            setStatusFilter((prev) => (prev === 'UNLINKED_EMPLOYER' ? 'ALL' : 'UNLINKED_EMPLOYER'));
          }}
        />
        <OwMetricCard
          label={t('rsMetricProcessing')}
          value={metrics ? formatNumber(metrics.processing) : '—'}
          tone="primary"
          loading={isLoading}
          onClick={() => {
            setStatusFilter((prev) =>
              prev === 'INSPECTION_IN_PROGRESS' ? 'ALL' : 'INSPECTION_IN_PROGRESS',
            );
          }}
        />
        <OwMetricCard
          label={t('rsMetricEscalations')}
          value={metrics ? formatNumber(metrics.escalations) : '—'}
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
          tone="default"
          loading={isLoading}
          active={employerFilter === 'UNLINKED'}
          onClick={() => {
            setEmployerFilter((prev) => (prev === 'UNLINKED' ? 'ALL' : 'UNLINKED'));
          }}
        />
      </Box>

      <OwDataTable
        data-testid="serbia-cases-table"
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
        onRowClick={(row) => navigate(`/serbia/cases/${row.caseId}`)}
        filterSlot={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
            <OwSelectField
              id="rs-filter-aging"
              label={t('rsColAgeBand')}
              value={agingFilter}
              onChange={(val) => {
                setAgingFilter(val);
                setPage(0);
              }}
              fullWidth={false}
              minWidth={200}
              options={[
                { value: 'ALL', label: 'All age bands' },
                { value: 'YELLOW_1_9', label: 'Days 1–9 (Yellow)' },
                { value: 'ORANGE_10_14', label: 'Days 10–14 (Orange)' },
                { value: 'RED_15_30', label: 'Days 15–30 (Red)' },
                { value: 'ESCALATED_31_PLUS', label: 'Day 31+ (Escalated)' },
              ]}
            />
            <OwSelectField
              id="rs-filter-employer"
              label={t('rsColEmployerGroup')}
              value={employerFilter ?? 'ALL'}
              onChange={(val) => {
                setEmployerFilter(val as SerbiaQueueQuery['employerFilter']);
                setPage(0);
              }}
              fullWidth={false}
              minWidth={190}
              options={[
                { value: 'ALL', label: 'All cases' },
                { value: 'LINKED', label: 'Verified employer linked' },
                { value: 'UNLINKED', label: 'Unlinked employer queue' },
              ]}
            />
          </Box>
        }
      />

      <OwDialog
        open={Boolean(linkCase)}
        onClose={() => setLinkCase(null)}
        title="Link verified Serbian employer (A32)"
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
            Cases are never grouped solely by employer name. Select an APR-verified Serbian employer identity.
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
        </Box>
      </OwDialog>
    </Box>
  );
};

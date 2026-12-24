import { OfficePolicyQueue } from '../office/OfficePolicyQueue';
import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { readOfficeQueue } from '../../api/office/officeWorkflows';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import type { OfficeQueueRow } from '../../api/office/office-client.mjs';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useAuth } from '../authentication/AuthContext';
import { formatStatusLabel } from '../../utilities/formatters';

/**
 * SC56 — Bangladesh Bangla Translation Queue (OW14 N05).
 */
export const TranslationQueuePage: React.FC = () => {
  const {session}=useAuth();
  if(adminApi.isOfficeConnected()&&session?.activeRole==='BD_TRANSLATOR')return <>
    <OfficePolicyQueue kind="referral" role="BD_TRANSLATOR"/>
    <LegacyQueue/>
  </>;
  return <LegacyQueue/>;
};
const LegacyQueue: React.FC = () => {
  const { t, locale } = useLocalization();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [search, setSearch] = useState('');

  const queueQuery = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'bd-translation-queue', { page, rowsPerPage }),
    queryFn: ({ signal }) => adminApi.isOfficeConnected()
      ? readOfficeQueue('BD_TRANSLATOR', signal)
      : adminApi.getOfficeQueue('BD_TRANSLATOR'),
    enabled: Boolean(session),
  });

  const filtered = useMemo(() => {
    const list = queueQuery.data?.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.clientReference.toLowerCase().includes(q) ||
        c.applicantName.toLowerCase().includes(q),
    );
  }, [queueQuery.data, search]);

  const paginated = useMemo(
    () => filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [filtered, page, rowsPerPage],
  );

  const columns = useMemo<OwTableColumn<OfficeQueueRow>[]>(
    () => [
      {
        id: 'ref',
        label: t('rsColClientRef'),
        render: (row) => (
          <Stack spacing={0.5}>
            <Typography variant="subtitle2" className="tabular-nums">
              {row.clientReference}
            </Typography>
            <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
              {row.applicantName}
            </Typography>
          </Stack>
        ),
      },
      {
        id: 'enFile',
        label: t('colEnSource'),
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2" noWrap sx={{ maxWidth: 180 }}>
            {row.legalEnFileName || '—'}
          </Typography>
        ),
      },
      {
        id: 'srFile',
        label: t('colSrSource'),
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2" noWrap sx={{ maxWidth: 180 }}>
            {row.legalSrFileName || '—'}
          </Typography>
        ),
      },
      {
        id: 'status',
        label: t('bdColReviewStatus'),
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.translationStatus || row.stage, locale)}
            tone={row.translationStatus === 'SUBMITTED' ? 'success' : 'warning'}
          />
        ),
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        render: (row) => (
          <OwButton
            size="small"
            intent="secondary"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/bangladesh/cases/${row.caseId}/translation`);
            }}
          >
            {t('ow14TranslationDetailTitle')}
          </OwButton>
        ),
      },
    ],
    [locale, navigate, t],
  );

  return (
    <Box>
      <OwPageHeader
        title={t('ow14TranslationQueueTitle')}
        subtitle={t('ow14TranslationQueueSubtitle')}
        breadcrumbs={[
          { label: t('workspaceBangladesh'), to: '/bangladesh' },
          { label: t('navBdTranslationQueue') },
        ]}
        actions={
          <OwButton intent="secondary" onClick={() => navigate('/bangladesh')}>
            {t('navBdDashboard')}
          </OwButton>
        }
      />

      {queueQuery.isError && (
        <Alert
          severity="warning"
          sx={{ mb: '24px' }}
          action={
            <OwButton size="small" intent="text" onClick={() => void queueQuery.refetch()}>
              {t('retry')}
            </OwButton>
          }
        >
          <Typography variant="subtitle2">{t('ow14BackendPendingTitle')}</Typography>
          <Typography variant="body2">{resolveLocalizedErrorMessage(queueQuery.error, t)}</Typography>
        </Alert>
      )}

      <OwDataTable
        title={t('tableTranslationTitle')}
        countLabel={locale === 'en' && filtered.length === 1 ? '1 case' : `${filtered.length} ${t('casesCountLabel')}`}
        rows={paginated}
        columns={columns}
        getRowId={(row) => row.caseId}
        totalCount={filtered.length}
        page={page}
        rowsPerPage={rowsPerPage}
        onPageChange={setPage}
        onRowsPerPageChange={(next) => {
          setRowsPerPage(Math.min(50, next));
          setPage(0);
        }}
        loading={queueQuery.isLoading}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(0);
        }}
        searchLabel={t('searchLabel')}
        searchPlaceholder={t('searchPlaceholder')}
        hasActiveFilters={search.trim().length > 0}
        onResetFilters={() => {
          setSearch('');
          setPage(0);
        }}
        resetFiltersLabel={t('clearFilters')}
        noResultsTitle={t('noMatchingRecords')}
        rowsPerPageLabel={t('rowsPerPage')}
        retryLabel={t('retry')}
        onRowClick={(row) => navigate(`/bangladesh/cases/${row.caseId}/translation`)}
        emptyTitle={t('ow14TranslationQueueTitle')}
        emptyDescription={t('ow14TranslationQueueSubtitle')}
      />
    </Box>
  );
};

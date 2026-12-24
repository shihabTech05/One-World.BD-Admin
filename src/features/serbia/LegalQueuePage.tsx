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
import { formatDateTime12h, formatStatusLabel } from '../../utilities/formatters';

/**
 * SC54 — Serbia Legal Assessment Queue.
 * Lists cases with locked F-0279 physical inspection reports pending dual EN/SR legal assessment.
 */
export const LegalQueuePage: React.FC = () => {
  const { t, locale } = useLocalization();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [search, setSearch] = useState('');

  const queueQuery = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'rs-legal-queue', { page, rowsPerPage }),
    queryFn: ({ signal }) => adminApi.isOfficeConnected()
      ? readOfficeQueue('RS_LEGAL', signal)
      : adminApi.getOfficeQueue('RS_LEGAL'),
    enabled: Boolean(session),
  });

  const filtered = useMemo(() => {
    const list = queueQuery.data?.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.clientReference.toLowerCase().includes(q) ||
        c.applicantName.toLowerCase().includes(q) ||
        (c.submittingCompanyName ?? '').toLowerCase().includes(q) ||
        (c.verifiedEmployerName ?? c.employerDeclaredName ?? '').toLowerCase().includes(q),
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
        id: 'company',
        label: t('labelSubmittingCompany'),
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2">
            {row.submittingCompanyName || t('labelNotApplicable')}
          </Typography>
        ),
      },
      {
        id: 'employer',
        label: t('labelVerifiedEmployer'),
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2">
            {row.verifiedEmployerName || row.employerDeclaredName}
          </Typography>
        ),
      },
      {
        id: 'report',
        label: t('colInspectionReport'),
        render: (row) => (
          <Typography variant="body2" noWrap sx={{ maxWidth: 180 }}>
            {row.physicalReportFileName || t('ow14F0279Required')}
          </Typography>
        ),
      },
      {
        id: 'status',
        label: t('bdColReviewStatus'),
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.legalStatus || row.stage, locale)}
            tone={row.legalStatus === 'SUBMITTED' ? 'success' : 'warning'}
          />
        ),
      },
      {
        id: 'updated',
        label: t('bdColSubmitted'),
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2" className="tabular-nums">
            {formatDateTime12h(row.receivedAt, locale, 'Europe/Belgrade')}
          </Typography>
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
              navigate(`/serbia/cases/${row.caseId}/legal`);
            }}
          >
            {t('ow14LegalDetailTitle')}
          </OwButton>
        ),
      },
    ],
    [locale, navigate, t],
  );

  return (
    <Box>
      <OwPageHeader
        title={t('ow14LegalQueueTitle')}
        subtitle={t('ow14LegalQueueSubtitle')}
        breadcrumbs={[
          { label: t('workspaceSerbia'), to: '/serbia' },
          { label: t('navRsLegalQueue') },
        ]}
        actions={
          <OwButton intent="secondary" onClick={() => navigate('/serbia')}>
            {t('navRsDashboard')}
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
          <Typography variant="body2">
            {resolveLocalizedErrorMessage(queueQuery.error, t)}
          </Typography>
        </Alert>
      )}

      <OwDataTable
        title={t('navRsLegalQueue')}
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
        onRowClick={(row) => navigate(`/serbia/cases/${row.caseId}/legal`)}
        emptyTitle={t('ow14LegalQueueTitle')}
        emptyDescription={t('ow14LegalQueueSubtitle')}
      />
    </Box>
  );
};

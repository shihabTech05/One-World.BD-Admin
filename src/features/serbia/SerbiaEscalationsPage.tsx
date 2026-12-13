import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import type { SerbiaCaseRecord } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';
import { getAgingLabel, getAgingTone } from './SerbiaDashboardPage';

/**
 * SC41 — Aging, Reminders and Escalations (A53 / A54).
 * Server-derived aging only; UI never runs its own reminder scheduler.
 */
export const SerbiaEscalationsPage: React.FC = () => {
  const { t, locale, formatDate } = useLocalization();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['serbia-escalations'],
    queryFn: () => adminApi.getSerbiaQueue({ page: 0, pageSize: 50 }),
  });

  const rows = useMemo(() => {
    const items = data?.data?.queue.items ?? [];
    return [...items].sort((a, b) => b.ageDays - a.ageDays);
  }, [data]);

  const columns = useMemo<OwTableColumn<SerbiaCaseRecord>[]>(
    () => [
      {
        id: 'ref',
        label: t('rsColClientRef'),
        minWidth: 160,
        render: (row) => (
          <Typography variant="subtitle1" className="tabular-nums" sx={{ whiteSpace: 'nowrap' }}>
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
        id: 'received',
        label: t('rsColReceived'),
        minWidth: 140,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body1" className="tabular-nums">
            {formatDate(row.receivedAt, 'Europe/Belgrade')}
          </Typography>
        ),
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
        minWidth: 160,
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.status, locale)}
            tone={row.status === 'REPORT_RELEASED' ? 'success' : 'neutral'}
            size="compact"
          />
        ),
      },
      {
        id: 'open',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 112,
        render: (row) => (
          <OwButton intent="secondary" onClick={() => navigate(`/serbia/cases/${row.caseId}`)}>
            {t('viewDetails')}
          </OwButton>
        ),
      },
    ],
    [formatDate, locale, navigate, t],
  );

  return (
    <Box>
      <OwPageHeader
        title={t('rsEscalationsTitle')}
        subtitle={t('rsEscalationsSubtitle')}
        breadcrumbs={[
          { label: t('workspaceSerbia'), to: '/serbia' },
          { label: t('navRsEscalations') },
        ]}
      />

      <Alert severity="info" sx={{ mb: 5 }}>
        Policy bands: Days 1–9 yellow warning · Days 10–14 orange working-day reminder · Days 15–30 red 3-working-hour reminder · Day 31+ Admin escalation. Reminders stop upon committed decision.
      </Alert>

      <OwDataTable
        rows={rows}
        columns={columns}
        getRowId={(row) => row.caseId}
        totalCount={rows.length}
        page={page}
        rowsPerPage={10}
        onPageChange={setPage}
        loading={isLoading}
        error={error instanceof Error ? error.message : null}
        onRetry={() => refetch()}
      />
    </Box>
  );
};

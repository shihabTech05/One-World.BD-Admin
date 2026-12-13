import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import type { AuditActivityRecord } from '../../api/contracts/types';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';

/**
 * SC50 — Activity and Audit Ledger (A60).
 * Strictly read-only, redacted projection with zero audit deletion controls.
 */
export const ActivityAuditPage: React.FC = () => {
  const { t, locale, formatDateTime } = useLocalization();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-audit', { search, category, page, rowsPerPage }],
    queryFn: () => adminApi.getAuditActivity({ search, category, page, pageSize: rowsPerPage }),
  });

  const rows = data?.data?.items ?? [];
  const totalCount = data?.data?.total ?? 0;

  const columns = useMemo<OwTableColumn<AuditActivityRecord>[]>(
    () => [
      {
        id: 'timestamp',
        label: 'Timestamp',
        minWidth: 185,
        render: (row) => (
          <Typography variant="body2" className="tabular-nums">
            {formatDateTime(row.timestamp, 'Asia/Dhaka')}
          </Typography>
        ),
      },
      {
        id: 'category',
        label: 'Category',
        minWidth: 130,
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.category, locale)}
            tone="neutral"
            size="compact"
          />
        ),
      },
      {
        id: 'action',
        label: 'Action & summary',
        minWidth: 320,
        render: (row) => (
          <Box>
            <Typography variant="subtitle1">{row.action}</Typography>
            <Typography variant="body2">{row.summary}</Typography>
          </Box>
        ),
      },
      {
        id: 'target',
        label: 'Target reference',
        minWidth: 160,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body1" className="tabular-nums">
            {row.targetReference}
          </Typography>
        ),
      },
      {
        id: 'actor',
        label: 'Actor & role',
        minWidth: 180,
        hideOnMobile: true,
        render: (row) => (
          <Box>
            <Typography variant="body1">{row.actorName}</Typography>
            <Typography variant="body2">{row.actorRole}</Typography>
          </Box>
        ),
      },
    ],
    [formatDateTime, locale],
  );

  return (
    <Box>
      <OwPageHeader
        title={t('adminAuditTitle')}
        subtitle={t('adminAuditSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration'), to: '/administration' },
          { label: t('navAdminAudit') },
        ]}
      />

      <OwDataTable
        data-testid="audit-activity-table"
        rows={rows}
        columns={columns}
        getRowId={(r) => r.activityId}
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
        searchPlaceholder="Search actor, target reference, or operation"
        loading={isLoading}
        error={error instanceof Error ? error.message : null}
        onRetry={() => refetch()}
        hasActiveFilters={category !== 'ALL'}
        onResetFilters={() => {
          setSearch('');
          setCategory('ALL');
          setPage(0);
        }}
        filterSlot={
          <OwSelectField
            id="audit-category-filter"
            label="Activity category"
            value={category}
            onChange={(val) => {
              setCategory(val);
              setPage(0);
            }}
            fullWidth={false}
            minWidth={180}
            options={[
              { value: 'ALL', label: 'All categories' },
              { value: 'AUTH', label: 'Authentication' },
              { value: 'REVIEW', label: 'Evidence review' },
              { value: 'TRANSFER', label: 'Transfer' },
              { value: 'INSPECTION', label: 'Inspection' },
              { value: 'DECISION', label: 'Decision' },
              { value: 'REPORT', label: 'Report & distribution' },
              { value: 'GOVERNANCE', label: 'Governance' },
            ]}
          />
        }
      />
    </Box>
  );
};

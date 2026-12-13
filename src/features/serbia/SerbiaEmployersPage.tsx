import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import type { VerifiedEmployerGroup } from '../../api/contracts/types';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';

/**
 * SC26 — Verified Serbian Employer Groups Register.
 */
export const SerbiaEmployersPage: React.FC = () => {
  const { t, formatDate, formatNumber } = useLocalization();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['serbia-employers'],
    queryFn: () => adminApi.getSerbiaQueue({ page: 0, pageSize: 50 }),
  });

  const allEmployers = data?.data?.employers ?? [];
  const filtered = useMemo(() => {
    if (!search.trim()) return allEmployers;
    const q = search.trim().toLowerCase();
    return allEmployers.filter(
      (emp) =>
        emp.legalName.toLowerCase().includes(q) ||
        emp.registryCode.toLowerCase().includes(q) ||
        emp.municipality.toLowerCase().includes(q),
    );
  }, [allEmployers, search]);

  const columns = useMemo<OwTableColumn<VerifiedEmployerGroup>[]>(
    () => [
      {
        id: 'legalName',
        label: 'Verified Serbian employer',
        minWidth: 220,
        render: (row) => <Typography variant="subtitle1">{row.legalName}</Typography>,
      },
      {
        id: 'registryCode',
        label: 'Registry identity',
        minWidth: 200,
        render: (row) => (
          <Box>
            <Typography variant="body1" className="tabular-nums">
              {row.registryCode}
            </Typography>
            <Typography variant="body2">{row.registryAuthority}</Typography>
          </Box>
        ),
      },
      {
        id: 'municipality',
        label: 'Municipality',
        minWidth: 160,
        hideOnMobile: true,
        render: (row) => <Typography variant="body1">{row.municipality}</Typography>,
      },
      {
        id: 'linkedCases',
        label: 'Linked independent cases',
        align: 'right',
        minWidth: 160,
        render: (row) => (
          <OwStatusChip
            label={`${formatNumber(row.linkedCaseCount)} cases`}
            tone="neutral"
            size="compact"
          />
        ),
      },
      {
        id: 'verifiedAt',
        label: 'Verified date',
        minWidth: 140,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body1" className="tabular-nums">
            {formatDate(row.verifiedAt, 'Europe/Belgrade')}
          </Typography>
        ),
      },
    ],
    [formatDate, formatNumber],
  );

  return (
    <Box>
      <OwPageHeader
        title={t('rsEmployersTitle')}
        subtitle={t('rsEmployersSubtitle')}
        breadcrumbs={[{ label: t('workspaceSerbia'), to: '/serbia' }, { label: t('navRsEmployers') }]}
      />

      <Alert severity="info" sx={{ mb: 5 }}>
        Employer groups organize field work only. Every Citizen case remains independent—no blanket case approval or shared decisions are permitted.
      </Alert>

      <OwDataTable
        rows={filtered}
        columns={columns}
        getRowId={(r) => r.employerId}
        totalCount={filtered.length}
        page={page}
        rowsPerPage={10}
        onPageChange={setPage}
        searchValue={search}
        onSearchChange={setSearch}
        searchLabel={t('searchLabel')}
        searchPlaceholder="Search verified Serbian employer or registry code"
        loading={isLoading}
        error={error instanceof Error ? error.message : null}
        onRetry={() => refetch()}
      />
    </Box>
  );
};

import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import type { VerifiedEmployerGroup } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';

/**
 * SC26 — Verified Serbian Employer Groups Register with Independent Case Drill-Down (ADM-32).
 */
export const SerbiaEmployersPage: React.FC = () => {
  const { t, locale, formatDate, formatNumber } = useLocalization();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selectedEmployer, setSelectedEmployer] = useState<VerifiedEmployerGroup | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'employers'),
    queryFn: () => adminApi.getSerbiaQueue({ page: 0, pageSize: 50 }),
    enabled: Boolean(session),
  });

  const {
    data: employerCasesData,
    isLoading: employerCasesLoading,
    error: employerCasesError,
    refetch: refetchEmployerCases,
  } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'employer-cases', selectedEmployer?.employerId),
    queryFn: () =>
      adminApi.getSerbiaQueue({
        verifiedEmployerId: selectedEmployer?.employerId,
        page: 0,
        pageSize: 50,
      }),
    enabled: Boolean(session) && Boolean(selectedEmployer?.employerId),
  });

  const allEmployers = data?.data?.employers ?? [];
  const linkedCases = employerCasesData?.data?.queue.items ?? [];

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
        minWidth: 150,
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
        minWidth: 130,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body1" className="tabular-nums">
            {formatDate(row.verifiedAt, 'Europe/Belgrade')}
          </Typography>
        ),
      },
      {
        id: 'actions',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 120,
        render: (row) => (
          <OwButton
            intent="secondary"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedEmployer(row);
            }}
          >
            View cases
          </OwButton>
        ),
      },
    ],
    [formatDate, formatNumber, t],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
      <OwPageHeader
        title={t('rsEmployersTitle')}
        subtitle={t('rsEmployersSubtitle')}
        breadcrumbs={[{ label: t('workspaceSerbia'), to: '/serbia' }, { label: t('navRsEmployers') }]}
        disableBottomMargin
      />

      <Alert severity="info">
        Employer groups organize field work only. Every Citizen case remains independent—no blanket case approval or shared decisions are permitted.
      </Alert>

      <OwDataTable
        title="Verified employers"
        countLabel={filtered.length === 1 ? '1 employer' : `${formatNumber(filtered.length)} employers`}
        rows={filtered.slice(page * 10, page * 10 + 10)}
        columns={columns}
        getRowId={(r) => r.employerId}
        totalCount={filtered.length}
        page={page}
        rowsPerPage={10}
        onPageChange={setPage}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(0);
        }}
        searchLabel={t('searchLabel')}
        searchPlaceholder="Search verified Serbian employer or registry code"
        loading={isLoading}
        error={error ? resolveLocalizedErrorMessage(error, t) : null}
        onRetry={() => refetch()}
        onRowClick={(row) => setSelectedEmployer(row)}
      />

      {/* Verified Employer Group Drill-Down Drawer (ADM-32) */}
      <OwDrawer
        open={Boolean(selectedEmployer)}
        onClose={() => setSelectedEmployer(null)}
        title={selectedEmployer?.legalName ?? ''}
        subtitle={
          selectedEmployer
            ? `${selectedEmployer.registryAuthority} · ${selectedEmployer.registryCode} · ${selectedEmployer.municipality}`
            : undefined
        }
        footer={
          <OwButton intent="primary" onClick={() => setSelectedEmployer(null)}>
            {t('close')}
          </OwButton>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <Alert severity="info">
            Cases linked to this verified employer are evaluated individually. No bulk approval or shared decision is permitted.
          </Alert>
          <Divider />
          {employerCasesError ? (
            <Alert
              severity="error"
              action={
                <OwButton intent="text" onClick={() => refetchEmployerCases()}>
                  {t('retry')}
                </OwButton>
              }
            >
              {resolveLocalizedErrorMessage(employerCasesError, t)}
            </Alert>
          ) : employerCasesLoading ? (
            <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
              {t('loadingOptions')}
            </Typography>
          ) : linkedCases.length === 0 ? (
            <Typography variant="body2">No cases are currently linked to this employer.</Typography>
          ) : (
            linkedCases.map((c) => (
              <Box
                key={c.caseId}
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
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="subtitle1" className="tabular-nums">
                    {c.clientReference}
                  </Typography>
                  <OwStatusChip
                    label={formatStatusLabel(c.status, locale)}
                    tone={c.status === 'REPORT_RELEASED' ? 'success' : 'neutral'}
                    size="compact"
                  />
                </Box>
                <Typography variant="body2">Applicant: {c.applicantName}</Typography>
                {c.submittingCompanyName && (
                  <Typography variant="body2">
                    Submitting company (separate): {c.submittingCompanyName}
                  </Typography>
                )}
                <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
                  <OwButton
                    intent="secondary"
                    onClick={() => {
                      setSelectedEmployer(null);
                      navigate(`/serbia/cases/${c.caseId}`);
                    }}
                  >
                    {t('viewDetails')}
                  </OwButton>
                </Box>
              </Box>
            ))
          )}
        </Box>
      </OwDrawer>
    </Box>
  );
};

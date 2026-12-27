import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PeopleOutlineRoundedIcon from '@mui/icons-material/PeopleOutlineRounded';
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type { CompanyRegistryRecord } from '../../api/contracts/types';
import { readBangladeshIntakeQueue } from '../../api/office/bangladesh-intake-queue';
import type {
  BangladeshIntakeRole,
  OfficeCompany,
  OfficeIntakeDocument,
} from '../../api/office/office-client.mjs';
import { createConnectedOfficeWorkflow, runOffice } from '../../api/office/officeWorkflow';
import { OwButton } from '../../design-system/components/OwButton';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { intakeText } from '../../localization/connectedIntake';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { useLocalization } from '../../localization/LocalizationContext';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { paginateRows } from '../../shared/tables/pagination';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import { CompanyRegistryDrawer } from './CompanyRegistryDrawer';
import { CompanyRosterPanel } from './CompanyRosterPanel';
import { connectedIntakeRows } from './ConnectedAssistedIntakePage';
import { canUseConnectedIntake } from './connectedIntakeAccess';
import { mergeConnectedRosterItems } from './connectedQueueMappers';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const BangladeshCompaniesPage: React.FC = () => {
  if (adminApi.isOfficeConnected()) {
    return <ConnectedCompaniesRegistry />;
  }
  return <LegacyCompaniesRegistry />;
};

const LegacyCompaniesRegistry: React.FC = () => {
  const { t, locale, formatDateTime, formatNumber } = useLocalization();
  const { session } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<'ALL' | 'ACTIVE' | 'OTHER'>('ALL');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<CompanyRegistryRecord | null>(null);
  const [selectedRosterCompany, setSelectedRosterCompany] =
    useState<CompanyRegistryRecord | null>(null);

  const canManageCompanies = canPerformAction({
    session,
    action: 'BD_MANAGE_COMPANIES',
    requiredOffice: 'BD',
  });
  const canCreateAssisted = canPerformAction({
    session,
    action: 'BD_ASSISTED_CREATE',
    requiredOffice: 'BD',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'company-registry', search),
    queryFn: () => adminApi.listBangladeshCompanies(search),
    enabled: Boolean(session),
    refetchOnMount: 'always',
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
    enabled: Boolean(session) && Boolean(selectedRosterCompany?.companyId),
  });

  const allCompanies = data?.data ?? [];
  const filteredCompanies = useMemo(() => {
    if (statusTab === 'ALL') return allCompanies;
    if (statusTab === 'ACTIVE') return allCompanies.filter((c) => c.status === 'ACTIVE');
    return allCompanies.filter((c) => c.status !== 'ACTIVE');
  }, [allCompanies, statusTab]);

  const paged = useMemo(
    () => paginateRows(filteredCompanies, page, rowsPerPage),
    [filteredCompanies, page, rowsPerPage],
  );

  const totalLinkedCases = useMemo(
    () => allCompanies.reduce((sum, company) => sum + company.linkedApplicationCount, 0),
    [allCompanies],
  );
  const activeCount = useMemo(
    () => allCompanies.filter((company) => company.status === 'ACTIVE').length,
    [allCompanies],
  );

  const formatApplicationCount = (count: number) =>
    locale === 'en' && count === 1
      ? '1 application'
      : `${formatNumber(count)} ${t('applicationsCountLabel')}`;

  const columns = useMemo<OwTableColumn<CompanyRegistryRecord>[]>(
    () => [
      {
        id: 'legalName',
        label: t('companyLegalNameLabel'),
        minWidth: 150,
        render: (row) => (
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: OW09_COLORS.mainText }}>
              {row.legalName}
            </Typography>
            <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText, display: 'block' }}>
              {row.district} · {row.address}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'registry',
        label: t('companyColRegistry'),
        minWidth: 150,
        render: (row) => (
          <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <Typography variant="body2" className="tabular-nums" sx={{ fontWeight: 600 }}>
              Reg: {row.registrationCode}
            </Typography>
            <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText }}>
              RL: {row.recruitingLicenseNumber}
            </Typography>
            <Typography
              variant="caption"
              className="tabular-nums"
              sx={{ color: OW09_COLORS.secondaryText }}
            >
              Trade: {row.tradeLicenseNumber}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'contact',
        label: t('companyColContact'),
        minWidth: 145,
        hideOnMobile: true,
        render: (row) => (
          <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <Typography variant="body2" sx={{ fontWeight: 500 }}>
              {row.contactPerson}
            </Typography>
            <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText }}>
              {row.contactPhone}
            </Typography>
            <Typography
              variant="caption"
              sx={{ color: OW09_COLORS.secondaryText, wordBreak: 'break-word' }}
            >
              {row.contactEmail}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'status',
        label: t('companyColStatus'),
        minWidth: 120,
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
              size="compact"
              tone={row.status === 'ACTIVE' ? 'success' : 'warning'}
              label={formatStatusLabel(row.status, locale)}
            />
            <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
              {formatApplicationCount(row.linkedApplicationCount)}
            </Typography>
            <Typography
              variant="caption"
              className="tabular-nums"
              sx={{ color: OW09_COLORS.secondaryText }}
            >
              {formatDateTime(row.updatedAt, 'Asia/Dhaka')}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 150,
        render: (row) => (
          <Stack
            direction="column"
            spacing={0.75}
            sx={{ alignItems: 'flex-end' }}
          >
            {canManageCompanies && (
              <OwButton
                size="small"
                intent="secondary"
                startIcon={<EditOutlinedIcon sx={{ fontSize: '15px !important' }} />}
                sx={{ whiteSpace: 'nowrap' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingCompany(row);
                  setDrawerOpen(true);
                }}
              >
                {t('ow14EditCompany')}
              </OwButton>
            )}
            <OwButton
              size="small"
              intent="secondary"
              startIcon={<PeopleOutlineRoundedIcon sx={{ fontSize: '15px !important' }} />}
              sx={{ whiteSpace: 'nowrap' }}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedRosterCompany(row);
              }}
            >
              {t('batchRosterTitle')} ({formatNumber(row.linkedApplicationCount)})
            </OwButton>
          </Stack>
        ),
      },
    ],
    [canManageCompanies, formatApplicationCount, formatDateTime, formatNumber, locale, t],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
      <OwPageHeader
        title={t('ow14CompanyRegistryTitle')}
        subtitle={t('ow14CompanyRegistrySubtitle')}
        breadcrumbs={[
          { label: t('workspaceBangladesh'), to: '/bangladesh' },
          { label: t('ow14OpenCompanyRegistry') },
        ]}
        disableBottomMargin
        actions={
          canManageCompanies && (
            <OwButton
              intent="primary"
              startIcon={<AddRoundedIcon />}
              data-testid="company-registry-add-btn"
              onClick={() => {
                setEditingCompany(null);
                setDrawerOpen(true);
              }}
            >
              {t('ow14AddCompany')}
            </OwButton>
          )
        }
      />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
          gap: OW09_SPACE.gridGap,
        }}
      >
        <OwMetricCard
          label={t('companyMetricTotalLabel')}
          value={isLoading ? '—' : formatNumber(allCompanies.length)}
          icon={<BusinessRoundedIcon />}
          tone="primary"
        />
        <OwMetricCard
          label={t('companyMetricActiveLabel')}
          value={isLoading ? '—' : formatNumber(activeCount)}
          icon={<VerifiedRoundedIcon />}
          tone="success"
        />
        <OwMetricCard
          label={t('companyMetricCasesLabel')}
          value={isLoading ? '—' : formatNumber(totalLinkedCases)}
          icon={<PeopleOutlineRoundedIcon />}
          tone="default"
        />
      </Box>

      <OwDataTable
        data-testid="bd-company-registry-table"
        title={t('companyRegistryTableTitle')}
        countLabel={
          locale === 'en' && filteredCompanies.length === 1
            ? '1 company'
            : `${formatNumber(filteredCompanies.length)} ${t('companyCountLabel')}`
        }
        tabs={[
          { value: 'ALL', label: t('tabAll'), count: allCompanies.length },
          {
            value: 'ACTIVE',
            label: formatStatusLabel('ACTIVE', locale),
            count: activeCount,
          },
          ...(allCompanies.length - activeCount > 0
            ? [
                {
                  value: 'OTHER',
                  label: formatStatusLabel('INACTIVE', locale),
                  count: allCompanies.length - activeCount,
                },
              ]
            : []),
        ]}
        activeTab={statusTab}
        onTabChange={(next) => {
          setStatusTab(next as 'ALL' | 'ACTIVE' | 'OTHER');
          setPage(0);
        }}
        rows={paged.items}
        columns={columns}
        getRowId={(r) => r.companyId}
        totalCount={filteredCompanies.length}
        page={paged.safePage}
        rowsPerPage={rowsPerPage}
        onPageChange={setPage}
        onRowsPerPageChange={(nextSize) => {
          setRowsPerPage(nextSize);
          setPage(0);
        }}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(0);
        }}
        searchLabel={t('searchLabel')}
        searchPlaceholder={t('companySearchPlaceholder')}
        onRowClick={(row) => setSelectedRosterCompany(row)}
        loading={isLoading}
        error={error ? resolveLocalizedErrorMessage(error, t) : null}
        onRetry={() => void refetch()}
        hasActiveFilters={statusTab !== 'ALL'}
        onResetFilters={() => {
          setSearch('');
          setStatusTab('ALL');
          setPage(0);
        }}
        emptyTitle={t('noRecords')}
        noResultsTitle={t('noMatchingRecords')}
      />

      <CompanyRegistryDrawer
        open={drawerOpen}
        mode="fixtures"
        editingCompany={editingCompany}
        onClose={() => {
          setDrawerOpen(false);
          setEditingCompany(null);
        }}
        onFixtureSaved={() => {
          void queryClient.invalidateQueries({
            queryKey: createScopedQueryPrefix(session, 'bangladesh', 'company-registry'),
          });
        }}
      />

      <OwDrawer
        open={Boolean(selectedRosterCompany)}
        onClose={() => setSelectedRosterCompany(null)}
        title={selectedRosterCompany?.legalName ?? t('ow14ViewRoster')}
        subtitle={
          selectedRosterCompany
            ? `Reg: ${selectedRosterCompany.registrationCode} · RL: ${selectedRosterCompany.recruitingLicenseNumber}`
            : undefined
        }
        width={720}
        dataTestId="company-roster-drawer"
        footer={
          <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 2 }}>
            {canManageCompanies && selectedRosterCompany ? (
              <OwButton
                intent="secondary"
                startIcon={<EditOutlinedIcon />}
                onClick={() => {
                  const target = selectedRosterCompany;
                  setSelectedRosterCompany(null);
                  setEditingCompany(target);
                  setDrawerOpen(true);
                }}
              >
                {t('ow14EditCompany')}
              </OwButton>
            ) : (
              <Box />
            )}
            <OwButton intent="primary" onClick={() => setSelectedRosterCompany(null)}>
              {t('close')}
            </OwButton>
          </Box>
        }
      >
        {selectedRosterCompany && (
          <CompanyRosterPanel
            companyName={selectedRosterCompany.legalName}
            registrationCode={selectedRosterCompany.registrationCode}
            recruitingLicenseNumber={selectedRosterCompany.recruitingLicenseNumber}
            items={rosterData?.data ?? []}
            loading={rosterLoading}
            errorMessage={rosterError ? resolveLocalizedErrorMessage(rosterError, t) : null}
            onRetry={() => void refetch()}
            onSelectCase={(item) => {
              setSelectedRosterCompany(null);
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
                    setSelectedRosterCompany(null);
                    navigate(`/bangladesh/assisted-intake/company?companyId=${targetId}`, {
                      state: { selectedCompanyId: targetId },
                    });
                  }
                : undefined
            }
          />
        )}
      </OwDrawer>
    </Box>
  );
};

const ConnectedCompaniesRegistry: React.FC = () => {
  const { session } = useAuth();
  const { t, locale, formatNumber } = useLocalization();
  const tr = (en: string, bn: string) => intakeText(locale, en, bn);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const client = useMemo(() => createConnectedOfficeWorkflow().client, []);
  const lang = ({ en: 'EN', 'bn-BD': 'BN', 'sr-Cyrl-RS': 'EN' } as const)[locale];
  const canUseCompanyDirectory = canUseConnectedIntake(session);
  const role: BangladeshIntakeRole =
    session?.activeRole === 'BD_LEAD'
      ? 'BD_LEAD'
      : session?.activeRole === 'BD_REVIEWER'
        ? 'BD_REVIEWER'
        : 'BD_INTAKE';

  const [companySearch, setCompanySearch] = useState('');
  const [companyCursors, setCompanyCursors] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<OfficeCompany | null>(null);
  const [selectedRosterCompany, setSelectedRosterCompany] = useState<OfficeCompany | null>(null);
  const [selectedCase, setSelectedCase] = useState<{ caseId: string; reference: string } | null>(null);
  const [downloadError, setDownloadError] = useState(false);
  const companyAfter = companyCursors.at(-1);

  const companies = useQuery({
    queryKey: createScopedQueryKey(
      session,
      'bangladesh',
      'connected-company-directory',
      companySearch,
      companyAfter,
    ),
    enabled: Boolean(session) && canUseCompanyDirectory,
    refetchOnMount: 'always',
    queryFn: () =>
      runOffice('BD_COMPANIES', async () => {
        const resultPage = (
          await client.companies({ search: companySearch.trim().slice(0, 128), after: companyAfter })
        ).data;
        if (!Array.isArray(resultPage) || resultPage.length > 20) {
          throw Error('INVALID_RESPONSE');
        }
        const seenIds = new Set<string>();
        for (const row of resultPage) {
          if (!row || !uuid.test(row.id) || seenIds.has(row.id)) {
            throw Error('INVALID_RESPONSE');
          }
          seenIds.add(row.id);
        }
        return resultPage;
      }),
  });

  const roster = useQuery({
    queryKey: createScopedQueryKey(
      session,
      'bangladesh',
      'connected-company-roster',
      selectedRosterCompany?.id,
    ),
    enabled: Boolean(session) && canUseCompanyDirectory && Boolean(selectedRosterCompany),
    queryFn: () =>
      runOffice('BD_COMPANY_ROSTER', async () => {
        const rows: { caseId: string; status: string; revision: number }[] = [];
        const seen = new Set<string>();
        const seenCases = new Set<string>();
        let after: string | undefined;
        do {
          const resultPage = (await client.roster(selectedRosterCompany!.id, after)).data;
          if (
            !Array.isArray(resultPage) ||
            resultPage.some(
              (r) =>
                !r ||
                !uuid.test(r.caseId) ||
                typeof r.status !== 'string' ||
                !Number.isSafeInteger(r.revision),
            )
          ) {
            throw Error('INVALID_RESPONSE');
          }
          for (const r of resultPage) {
            if (seenCases.has(r.caseId)) throw Error('INVALID_RESPONSE');
            seenCases.add(r.caseId);
          }
          rows.push(...resultPage);
          if (resultPage.length < 20) break;
          const next: string = resultPage[resultPage.length - 1].caseId;
          if (seen.has(next)) throw Error('INVALID_RESPONSE');
          seen.add(next);
          after = next;
        } while (after);
        return rows;
      }),
  });

  const rosterQueue = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'connected-intake-queue', role, ''),
    enabled: Boolean(session) && canUseCompanyDirectory && Boolean(selectedRosterCompany),
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      runOffice('BD_INTAKE_QUEUE', () => readBangladeshIntakeQueue(client, role, '', signal)),
  });

  const detail = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'connected-intake-detail', selectedCase?.caseId, lang),
    enabled: Boolean(session) && Boolean(selectedCase),
    queryFn: () =>
      runOffice('BD_INTAKE_READ', async () => {
        const data = (await client.readIntake(selectedCase!.caseId, lang)).data;
        if (data.caseId !== selectedCase!.caseId || !data.fields || !Array.isArray(data.documents)) {
          throw Error('INVALID_RESPONSE');
        }
        return data;
      }),
  });

  const companyRows = companies.data ?? [];
  const totalLinkedCases = useMemo(
    () => companyRows.reduce((sum, item) => sum + item.caseCount, 0),
    [companyRows],
  );
  const withApplicationsCount = useMemo(
    () => companyRows.filter((item) => item.caseCount > 0).length,
    [companyRows],
  );

  const mergedRosterItems = useMemo(
    () =>
      mergeConnectedRosterItems({
        rosterRows: roster.data ?? [],
        queueRows: rosterQueue.data ?? [],
        fallbackApplicantLabel: tr('Company applicant', 'প্রতিষ্ঠানের আবেদনকারী'),
        draftActionLabel: t('resumeDraft'),
        viewActionLabel: t('viewDetails'),
        formatStatus: (status) => formatStatusLabel(status, locale),
      }),
    [roster.data, rosterQueue.data, locale, t],
  );

  async function download(document: OfficeIntakeDocument) {
    setDownloadError(false);
    try {
      const blob = await client.downloadIntake(document, crypto.randomUUID());
      const url = URL.createObjectURL(blob);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = document.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadError(true);
    }
  }

  const columns = useMemo<OwTableColumn<OfficeCompany>[]>(
    () => [
      {
        id: 'legalName',
        label: t('companyLegalNameLabel'),
        minWidth: 230,
        render: (row) => (
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: OW09_COLORS.mainText }}>
              {row.legalName}
            </Typography>
            <Typography
              variant="caption"
              className="tabular-nums"
              sx={{ fontFamily: 'monospace', color: OW09_COLORS.secondaryText }}
            >
              ID: {row.id.slice(0, 8)}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'registrationNumber',
        label: t('companyRegCodeLabel'),
        minWidth: 180,
        render: (row) => (
          <Typography variant="body2" className="tabular-nums" sx={{ fontWeight: 600 }}>
            {row.registrationNumber}
          </Typography>
        ),
      },
      {
        id: 'profileId',
        label: t('companyProfileVersionLabel'),
        minWidth: 150,
        hideOnMobile: true,
        render: (row) => (
          <Typography
            variant="caption"
            className="tabular-nums"
            sx={{ fontFamily: 'monospace', color: OW09_COLORS.secondaryText }}
          >
            {row.profileId.slice(0, 8)}
          </Typography>
        ),
      },
      {
        id: 'caseCount',
        label: t('companyColApplications'),
        align: 'right',
        minWidth: 130,
        render: (row) => (
          <OwStatusChip
            size="compact"
            tone="neutral"
            label={
              locale === 'en' && row.caseCount === 1
                ? '1 application'
                : `${formatNumber(row.caseCount)} ${t('applicationsCountLabel')}`
            }
          />
        ),
      },
      {
        id: 'action',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 260,
        render: (row) => (
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}
          >
            <OwButton
              size="small"
              intent="secondary"
              startIcon={<EditOutlinedIcon sx={{ fontSize: '16px !important' }} />}
              onClick={(e) => {
                e.stopPropagation();
                setEditingCompany(row);
                setDrawerOpen(true);
              }}
            >
              {t('ow14EditCompany')}
            </OwButton>
            <OwButton
              size="small"
              intent="secondary"
              startIcon={<PeopleOutlineRoundedIcon sx={{ fontSize: '16px !important' }} />}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedRosterCompany(row);
              }}
            >
              {t('ow14ViewRoster')} ({formatNumber(row.caseCount)})
            </OwButton>
          </Stack>
        ),
      },
    ],
    [formatNumber, t],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
      <OwPageHeader
        title={t('ow14CompanyRegistryTitle')}
        subtitle={t('ow14CompanyRegistrySubtitle')}
        breadcrumbs={[
          { label: t('workspaceBangladesh'), to: '/bangladesh' },
          { label: t('ow14OpenCompanyRegistry') },
        ]}
        disableBottomMargin
        actions={
          canUseCompanyDirectory && (
            <OwButton
              intent="primary"
              startIcon={<AddRoundedIcon />}
              data-testid="company-registry-add-btn"
              onClick={() => {
                setEditingCompany(null);
                setDrawerOpen(true);
              }}
            >
              {t('ow14AddCompany')}
            </OwButton>
          )
        }
      />

      {!canUseCompanyDirectory ? (
        <Alert severity="info">{t('companyConnectedRoleScopeNotice')}</Alert>
      ) : (
        <>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
              gap: OW09_SPACE.gridGap,
            }}
          >
            <OwMetricCard
              label={t('companyMetricTotalLabel')}
              value={companies.isLoading ? '—' : formatNumber(companyRows.length)}
              icon={<BusinessRoundedIcon />}
              tone="primary"
            />
            <OwMetricCard
              label={t('companyMetricActiveLabel')}
              value={companies.isLoading ? '—' : formatNumber(withApplicationsCount)}
              icon={<VerifiedRoundedIcon />}
              tone="success"
            />
            <OwMetricCard
              label={t('companyMetricCasesLabel')}
              value={companies.isLoading ? '—' : formatNumber(totalLinkedCases)}
              icon={<PeopleOutlineRoundedIcon />}
              tone="default"
            />
          </Box>

          <OwDataTable
            data-testid="bd-company-registry-table"
            title={t('companyRegistryTableTitle')}
            countLabel={
              locale === 'en' && companyRows.length === 1
                ? '1 company'
                : `${formatNumber(companyRows.length)} ${t('companyCountLabel')}`
            }
            rows={companyRows}
            columns={columns}
            getRowId={(r) => r.id}
            totalCount={companyRows.length}
            page={page}
            rowsPerPage={20}
            onPageChange={setPage}
            searchValue={companySearch}
            onSearchChange={(val) => {
              setCompanySearch(val.slice(0, 128));
              setCompanyCursors([]);
              setPage(0);
              setSelectedRosterCompany(null);
            }}
            searchLabel={t('searchLabel')}
            searchPlaceholder={t('companySearchPlaceholder')}
            onRowClick={(row) => setSelectedRosterCompany(row)}
            loading={companies.isLoading}
            error={
              companies.isError
                ? tr(
                    'Request could not be completed. Check the saved version and retry.',
                    'অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।',
                  )
                : null
            }
            onRetry={() => void companies.refetch()}
            emptyTitle={t('noRecords')}
            noResultsTitle={t('noMatchingRecords')}
          />

          {(companyCursors.length > 0 || companyRows.length === 20) && (
            <Stack direction="row" spacing={1.5} sx={{ justifyContent: 'flex-end' }}>
              <OwButton
                intent="secondary"
                disabled={companyCursors.length === 0}
                onClick={() => {
                  setCompanyCursors((x) => x.slice(0, -1));
                  setSelectedRosterCompany(null);
                }}
              >
                {tr('Previous', 'আগেরটি')}
              </OwButton>
              <OwButton
                intent="secondary"
                disabled={companyRows.length < 20}
                onClick={() => {
                  const last = companyRows.at(-1)?.id;
                  if (last && uuid.test(last)) {
                    setCompanyCursors((x) => [...x, last]);
                    setSelectedRosterCompany(null);
                  }
                }}
              >
                {tr('Next', 'পরবর্তী')}
              </OwButton>
            </Stack>
          )}
        </>
      )}

      <CompanyRegistryDrawer
        open={drawerOpen}
        mode="connected"
        connectedClient={client}
        editingConnectedCompany={editingCompany}
        onClose={() => {
          setDrawerOpen(false);
          setEditingCompany(null);
        }}
        onConnectedSaved={() => {
          setCompanyCursors([]);
          void queryClient.invalidateQueries({
            queryKey: createScopedQueryPrefix(session, 'bangladesh', 'connected-company-directory'),
          });
          void queryClient.invalidateQueries({
            queryKey: createScopedQueryPrefix(session, 'bangladesh', 'office-companies'),
          });
        }}
      />

      <OwDrawer
        open={Boolean(selectedRosterCompany)}
        onClose={() => setSelectedRosterCompany(null)}
        title={selectedRosterCompany?.legalName ?? t('ow14ViewRoster')}
        subtitle={
          selectedRosterCompany
            ? `${t('companyRegCodeLabel')}: ${selectedRosterCompany.registrationNumber}`
            : undefined
        }
        width={720}
        dataTestId="company-roster-drawer"
        footer={
          <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 2 }}>
            {selectedRosterCompany ? (
              <OwButton
                intent="secondary"
                startIcon={<EditOutlinedIcon />}
                onClick={() => {
                  const target = selectedRosterCompany;
                  setSelectedRosterCompany(null);
                  setEditingCompany(target);
                  setDrawerOpen(true);
                }}
              >
                {t('ow14EditCompany')}
              </OwButton>
            ) : (
              <Box />
            )}
            <OwButton intent="primary" onClick={() => setSelectedRosterCompany(null)}>
              {t('close')}
            </OwButton>
          </Box>
        }
      >
        {selectedRosterCompany && (
          <CompanyRosterPanel
            companyName={selectedRosterCompany.legalName}
            registrationCode={selectedRosterCompany.registrationNumber}
            items={mergedRosterItems}
            loading={roster.isLoading || rosterQueue.isLoading}
            errorMessage={
              roster.isError || rosterQueue.isError
                ? tr(
                    'Request could not be completed. Check the saved version and retry.',
                    'অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।',
                  )
                : null
            }
            onRetry={() => {
              void roster.refetch();
              void rosterQueue.refetch();
            }}
            onSelectCase={(item) => {
              setSelectedRosterCompany(null);
              if (item.reviewStatus === 'DRAFT') {
                navigate(`/bangladesh/assisted-intake/company/${item.caseId}`);
              } else {
                setDownloadError(false);
                setSelectedCase({ caseId: item.caseId, reference: item.reference });
              }
            }}
            onAddApplicant={() => {
              const target = selectedRosterCompany;
              setSelectedRosterCompany(null);
              navigate('/bangladesh/assisted-intake/company', {
                state: { selectedCompany: target, selectedCompanyId: target.id },
              });
            }}
          />
        )}
      </OwDrawer>

      <OwDialog
        open={Boolean(selectedCase)}
        onClose={() => setSelectedCase(null)}
        title={selectedCase?.reference ?? t('viewDetails')}
        size="review"
        closeLabel={tr('Close', 'বন্ধ করুন')}
      >
        {detail.isLoading && <Typography>{tr('Loading', 'লোড হচ্ছে')}</Typography>}
        {(detail.isError || downloadError) && (
          <Alert
            severity="error"
            action={
              detail.isError ? (
                <OwButton intent="text" onClick={() => void detail.refetch()}>
                  {t('retry')}
                </OwButton>
              ) : undefined
            }
          >
            {tr(
              'Request could not be completed. Check the saved version and retry.',
              'অনুরোধ সম্পন্ন হয়নি। আবার চেষ্টা করুন।',
            )}
          </Alert>
        )}
        {detail.data && (
          <Stack spacing={2}>
            <Typography variant="h6">{tr('Applicant details', 'আবেদনকারীর তথ্য')}</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)' }, gap: 2 }}>
              {connectedIntakeRows.map(([, id, en, bn]) => {
                const value = detail.data.fields[id];
                if (value === null || value === undefined || value === '') return null;
                return (
                  <Box key={id}>
                    <Typography variant="caption">{tr(en, bn)}</Typography>
                    <Typography sx={{ overflowWrap: 'anywhere' }}>
                      {Array.isArray(value) ? value.join(', ') : String(value)}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
            {detail.data.contactRoute && (
              <Typography>
                {tr('Contact route', 'যোগাযোগের মাধ্যম')} · {detail.data.contactRoute}
              </Typography>
            )}
            <Typography variant="h6">{tr('Documents', 'নথি')}</Typography>
            {detail.data.documents.map((doc) => (
              <OwButton key={doc.linkId} intent="secondary" onClick={() => void download(doc)}>
                {doc.filename}
              </OwButton>
            ))}
          </Stack>
        )}
      </OwDialog>
    </Box>
  );
};

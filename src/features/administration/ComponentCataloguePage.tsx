import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import {
  ADM_ACCEPTANCE_MATRIX,
  type AcceptanceBatchId,
  type AdmAcceptanceItem,
  type EvidenceBasedStatus,
  type StageStatus,
} from '../../api/contracts/acceptanceMatrix';
import {
  ADMIN_OPERATIONS_REGISTRY,
  OW14_PENDING_OPERATIONS_REGISTRY,
  type ApiOperationSpec,
} from '../../api/contracts/operationsRegistry';
import AssignmentTurnedInRoundedIcon from '@mui/icons-material/AssignmentTurnedInRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import VerifiedUserRoundedIcon from '@mui/icons-material/VerifiedUserRounded';
import { OwMetricCard } from '../../design-system/components/OwMetricCard';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';

interface SharedComponentRecord {
  componentId: string;
  family: string;
  name: string;
  sourcePath: string;
  consumers: string;
  states: string;
}

const SHARED_COMPONENT_CATALOGUE: SharedComponentRecord[] = [
  {
    componentId: 'CMP-BRD-01',
    family: 'National branding',
    name: 'BrandIdentity',
    sourcePath: 'src/design-system/components/BrandIdentity.tsx',
    consumers: 'Citizen & Admin headers, Login, Recovery, Error Boundary, Reports',
    states: 'Header, Sidebar, Compact, Login, Report · Verified local Bangladesh & Serbia SVG emblems',
  },
  {
    componentId: 'CMP-LOC-01',
    family: 'Localization',
    name: 'LanguageSelector',
    sourcePath: 'src/design-system/components/LanguageSelector.tsx',
    consumers: 'Citizen & Admin headers, Login, Unauthorized, Not Found',
    states: 'English (en), বাংলা (bn-BD), Српски (sr-Cyrl-RS), Persisted locale, Zero state loss',
  },
  {
    componentId: 'CMP-SHL-01',
    family: 'Application shell',
    name: 'AdminShell',
    sourcePath: 'src/app/layouts/AdminShell.tsx',
    consumers: 'Bangladesh Office, Serbia Office, Super Admin',
    states: 'Expanded 248px, Collapsed 64px, Mobile drawer, EN / BN / SR Cyrillic',
  },
  {
    componentId: 'CMP-SHL-03',
    family: 'Application shell',
    name: 'OwPageHeader',
    sourcePath: 'src/design-system/components/OwPageHeader.tsx',
    consumers: 'All workspace pages',
    states: 'Desktop 28/36, Mobile 24/32, Breadcrumb, Contextual Back',
  },
  {
    componentId: 'CMP-ACT-01',
    family: 'Actions',
    name: 'OwButton',
    sourcePath: 'src/design-system/components/OwButton.tsx',
    consumers: 'All forms, tables, dialogs',
    states: 'Primary, Secondary, Danger, Text, Hover, Focus, Disabled, Loading',
  },
  {
    componentId: 'CMP-DSH-01',
    family: 'Dashboard',
    name: 'OwMetricCard',
    sourcePath: 'src/design-system/components/OwMetricCard.tsx',
    consumers: 'SC21, SC25, SC44, Catalogue',
    states: 'Default, Active filter, Icon squircle, Helper text, Hover, Focus, Skeleton loading',
  },
  {
    componentId: 'CMP-FLW-01',
    family: 'Guided workflows',
    name: 'OwWorkflowJourneyBar',
    sourcePath: 'src/design-system/components/OwWorkflowJourneyBar.tsx',
    consumers: 'Bangladesh Dashboard, Serbia Dashboard, Super Admin Studio',
    states: 'Completed, Active, Pending, Attention stages, 1-click stage jump',
  },
  {
    componentId: 'CMP-FLW-02',
    family: 'Guided workflows',
    name: 'OwNextActionBanner',
    sourcePath: 'src/design-system/components/OwNextActionBanner.tsx',
    consumers: 'Case Detail, Intake, Legal, Translation, Government, Admin Workspaces',
    states: 'Primary, Warning, Success, Neutral guidance tones with direct CTA',
  },
  {
    componentId: 'CMP-FLW-03',
    family: 'Guided workflows',
    name: 'OwStudioGuidePanel',
    sourcePath: 'src/design-system/components/OwStudioGuidePanel.tsx',
    consumers: 'Bangladesh Case Detail, Serbia Case Detail',
    states: 'Collapsible right studio panel, Progress bar, 2-column quick tiles, Live checklist, Mobile drawer',
  },
  {
    componentId: 'CMP-TBL-01',
    family: 'Tables',
    name: 'OwDataTable',
    sourcePath: 'src/shared/tables/OwDataTable.tsx',
    consumers: 'All Admin registers',
    states: 'Search, Filters, Sort, Pagination, Selection, Loading, Empty, Error/Retry',
  },
  {
    componentId: 'CMP-FRM-01',
    family: 'Forms',
    name: 'OwTextField (MUI TextField)',
    sourcePath: 'src/shared/forms/OwTextField.tsx',
    consumers: 'FM02–FM32 forms & modals',
    states: 'Official MUI TextField, Focus #005FCC, Error #A12620, Read-only, Disabled, Multiline, Password Toggle',
  },
  {
    componentId: 'CMP-FRM-02',
    family: 'Forms',
    name: 'OwDateField / OwDateRangeField (MUI TextField)',
    sourcePath: 'src/shared/forms/OwDateField.tsx',
    consumers: 'FM02 Intake, FM13/FM14 Evidence Requests, FM16 Inspection, FM23–FM30 Governance',
    states: 'Single date, Paired range coherence, Tabular numerals, Min/Max bounds, Read-only, Error',
  },
  {
    componentId: 'CMP-SEL-01',
    family: 'Selection',
    name: 'OwSelectField (MUI Select)',
    sourcePath: 'src/shared/forms/OwSelectField.tsx',
    consumers: 'Filters, FM02–FM31',
    states: 'Default, Loading, Empty options, Focus, Error, Read-only, Disabled',
  },
  {
    componentId: 'CMP-SEL-02',
    family: 'Selection',
    name: 'OwCheckboxField (MUI Checkbox / Switch)',
    sourcePath: 'src/shared/forms/OwCheckboxField.tsx',
    consumers: 'FM05 Consent, FM03 POA, Settings toggles',
    states: 'Checkbox, Switch, FormControl error linkage, Disabled',
  },
  {
    componentId: 'CMP-SEL-03',
    family: 'Selection',
    name: 'OwAutocompleteField (MUI Autocomplete)',
    sourcePath: 'src/shared/forms/OwAutocompleteField.tsx',
    consumers: 'Reference lookups, Division/District & Company selectors',
    states: 'Searchable options, Loading spinner, No options, Focus, Error, Disabled',
  },
  {
    componentId: 'CMP-SEL-04',
    family: 'Selection',
    name: 'OwRadioGroupField (MUI RadioGroup)',
    sourcePath: 'src/shared/forms/OwRadioGroupField.tsx',
    consumers: 'Mutually exclusive workflow & decision forms',
    states: 'Row/Column layout, Accessible group label, Error, Disabled',
  },
  {
    componentId: 'CMP-OVL-01',
    family: 'Overlays',
    name: 'OwDialog / OwConfirmDialog',
    sourcePath: 'src/shared/overlays/OwDialog.tsx',
    consumers: 'A22, A25, A26, A28, A29, A32, A33, A39, A41, A44, A48, A54, A58, A59, OW13-A10',
    states: '440px small, 640px standard, 960px review, Mobile <=90dvh bottom sheet',
  },
  {
    componentId: 'CMP-OVL-02',
    family: 'Overlays',
    name: 'OwDrawer',
    sourcePath: 'src/shared/overlays/OwDrawer.tsx',
    consumers: 'Company/Employer drill-downs, Inspection history, CMS preview, Audit details',
    states: 'Standard 520px, Wide 720px, Responsive full-width mobile',
  },
  {
    componentId: 'CMP-DOC-01',
    family: 'Documents',
    name: 'OwDocumentPreview',
    sourcePath: 'src/shared/documents/OwDocumentPreview.tsx',
    consumers: 'SC53 Receipts, SC38 Canonical Reports, SC22 Released Report',
    states: 'Authorized preview, Print, Download, Content hash binding',
  },
  {
    componentId: 'CMP-DOC-02',
    family: 'Documents',
    name: 'OwDocumentUploader',
    sourcePath: 'src/shared/documents/OwDocumentUploader.tsx',
    consumers: 'SC24 Assisted Intake (FM03/FM05), SC31 Serbia Inspection (FM18)',
    states: 'PDF/JPG/PNG ≤ 10 MiB validation, SHA-256 checksum, Replace, Remove, Preview',
  },
  {
    componentId: 'CMP-CAS-01',
    family: 'Business components',
    name: 'OwCaseSummaryHeader',
    sourcePath: 'src/shared/case-components/OwCaseSummaryHeader.tsx',
    consumers: 'SC22, SC27',
    states: 'Company vs Verified Employer separation, Version/Revision display',
  },
  {
    componentId: 'CMP-AUD-01',
    family: 'Audit components',
    name: 'OwAuditTimeline',
    sourcePath: 'src/shared/case-components/OwAuditTimeline.tsx',
    consumers: 'SC44, SC50',
    states: 'Read-only redacted timeline, Empty state',
  },
  {
    componentId: 'CMP-FBK-01',
    family: 'Feedback & resilience',
    name: 'OwErrorBoundary',
    sourcePath: 'src/shared/feedback/OwErrorBoundary.tsx',
    consumers: 'AppRouter workspace routes',
    states: 'Graceful runtime error recovery without blank screen',
  },
];

/**
 * Reusable Component Catalogue, FINAL R3 API Operations Registry, and ADM-01–ADM-122 Audit Matrix.
 */
export const ComponentCataloguePage: React.FC = () => {
  const { t, locale, formatNumber } = useLocalization();
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState<'ALL' | AcceptanceBatchId>('ALL');
  const [opsPage, setOpsPage] = useState(0);
  const [matrixPage, setMatrixPage] = useState(0);

  const filteredComponents = useMemo(() => {
    if (!search.trim()) return SHARED_COMPONENT_CATALOGUE;
    const q = search.trim().toLowerCase();
    return SHARED_COMPONENT_CATALOGUE.filter(
      (c) =>
        c.componentId.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.family.toLowerCase().includes(q),
    );
  }, [search]);

  const filteredOps = useMemo(() => {
    if (!search.trim()) return [...ADMIN_OPERATIONS_REGISTRY];
    const q = search.trim().toLowerCase();
    return ADMIN_OPERATIONS_REGISTRY.filter(
      (op) =>
        op.operationId.toLowerCase().includes(q) ||
        op.route.toLowerCase().includes(q) ||
        op.summary.toLowerCase().includes(q),
    );
  }, [search]);

  const filteredPendingOps = useMemo(() => {
    if (!search.trim()) return [...OW14_PENDING_OPERATIONS_REGISTRY];
    const q = search.trim().toLowerCase();
    return OW14_PENDING_OPERATIONS_REGISTRY.filter(
      (op) =>
        op.operationId.toLowerCase().includes(q) ||
        op.route.toLowerCase().includes(q) ||
        op.summary.toLowerCase().includes(q),
    );
  }, [search]);

  const filteredMatrix = useMemo(() => {
    return ADM_ACCEPTANCE_MATRIX.filter((item) => {
      if (batchFilter !== 'ALL' && item.batch !== batchFilter) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        item.itemId.toLowerCase().includes(q) ||
        item.area.toLowerCase().includes(q) ||
        item.requirement.toLowerCase().includes(q) ||
        item.references.toLowerCase().includes(q)
      );
    });
  }, [batchFilter, search]);

  const compColumns: OwTableColumn<SharedComponentRecord>[] = [
    {
      id: 'id',
      label: 'Component ID',
      minWidth: 130,
      render: (row) => (
        <Typography variant="subtitle1" className="tabular-nums">
          {row.componentId}
        </Typography>
      ),
    },
    {
      id: 'name',
      label: 'Shared element',
      minWidth: 200,
      render: (row) => (
        <Box>
          <Typography variant="subtitle1">{row.name}</Typography>
          <Typography variant="body2">{row.family}</Typography>
        </Box>
      ),
    },
    {
      id: 'path',
      label: 'Source boundary',
      minWidth: 260,
      hideOnMobile: true,
      render: (row) => <Typography variant="body2">{row.sourcePath}</Typography>,
    },
    {
      id: 'states',
      label: 'Supported states',
      minWidth: 260,
      render: (row) => <Typography variant="body2">{row.states}</Typography>,
    },
  ];

  const opColumns: OwTableColumn<ApiOperationSpec>[] = [
    {
      id: 'opId',
      label: 'Operation ID',
      minWidth: 120,
      render: (row) => (
        <Typography variant="subtitle1" className="tabular-nums">
          {row.operationId}
        </Typography>
      ),
    },
    {
      id: 'route',
      label: 'Method & contract route',
      minWidth: 260,
      render: (row) => (
        <Box>
          <Typography variant="subtitle1">
            {row.method} {row.route}
          </Typography>
          <Typography variant="body2">{row.summary}</Typography>
        </Box>
      ),
    },
    {
      id: 'screens',
      label: 'Screens / forms',
      minWidth: 160,
      hideOnMobile: true,
      render: (row) => (
        <Typography variant="body2" className="tabular-nums">
          {row.screenIds.join(', ')}
          {row.formIds.length > 0 ? ` · ${row.formIds.join(', ')}` : ''}
        </Typography>
      ),
    },
    {
      id: 'scope',
      label: 'Transport / Office',
      minWidth: 150,
      hideOnMobile: true,
      render: (row) => (
        <Typography variant="body2">
          {row.transportType ?? 'HTTP_API'} · {row.officeScope ?? 'GLOBAL'}
        </Typography>
      ),
    },
    {
      id: 'status',
      label: 'Source / Hosted status',
      minWidth: 200,
      render: (row) => (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, alignItems: 'flex-start' }}>
          <OwStatusChip
            label={formatStatusLabel(row.status, locale)}
            tone={row.status === 'API_INTEGRATED' ? 'success' : 'neutral'}
            size="compact"
          />
          <OwStatusChip
            label={formatStatusLabel(row.hostedVerification ?? 'BLOCKED_BACKEND_404', locale)}
            tone="warning"
            size="compact"
          />
        </Box>
      ),
    },
  ];

  const matrixColumns: OwTableColumn<AdmAcceptanceItem>[] = [
    {
      id: 'itemId',
      label: 'Audit ID',
      minWidth: 96,
      render: (row) => (
        <Box>
          <Typography variant="subtitle1" className="tabular-nums">
            {row.itemId}
          </Typography>
          <Typography variant="body2">{row.batch}</Typography>
        </Box>
      ),
    },
    {
      id: 'req',
      label: 'Requirement & area',
      minWidth: 250,
      render: (row) => (
        <Box>
          <Typography variant="subtitle2">{row.area}</Typography>
          <Typography variant="body2">{row.requirement}</Typography>
          {row.evidenceRef && (
            <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText, mt: 0.5 }}>
              Evidence: {row.evidenceRef}
            </Typography>
          )}
        </Box>
      ),
    },
    {
      id: 'refs',
      label: 'Spec / code refs',
      minWidth: 145,
      hideOnMobile: true,
      render: (row) => <Typography variant="body2">{row.references}</Typography>,
    },
    {
      id: 'fe',
      label: 'Source / Local verify',
      minWidth: 155,
      render: (row) => {
        const toneForStage = (
          status?: StageStatus,
        ): 'success' | 'warning' | 'danger' | 'neutral' => {
          if (status === 'PASS') return 'success';
          if (status === 'PARTIAL' || status === 'BLOCKED' || status === 'SKIPPED') return 'warning';
          if (status === 'FAIL') return 'danger';
          return 'neutral';
        };
        const toneForLegacy = (
          status: EvidenceBasedStatus,
        ): 'success' | 'warning' | 'danger' | 'neutral' => {
          if (status === 'VERIFIED FRONTEND' || status === 'VERIFIED CONNECTED') return 'success';
          if (status === 'PARTIAL') return 'warning';
          if (status === 'FAILED') return 'danger';
          return 'neutral';
        };
        return (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, alignItems: 'flex-start' }}>
            <OwStatusChip
              label={formatStatusLabel(row.localVerificationStatus ?? row.frontendStatus, locale)}
              tone={row.localVerificationStatus ? toneForStage(row.localVerificationStatus) : toneForLegacy(row.frontendStatus)}
              size="compact"
            />
            <OwStatusChip
              label={`Reconcile: ${formatStatusLabel(row.contractReconciliationStatus ?? 'PARTIAL', locale)}`}
              tone={toneForStage(row.contractReconciliationStatus)}
              size="compact"
            />
          </Box>
        );
      },
    },
    {
      id: 'api',
      label: 'Hosted / Release gate',
      minWidth: 165,
      render: (row) => (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, alignItems: 'flex-start' }}>
          <OwStatusChip
            label={`Hosted: ${formatStatusLabel(row.hostedAcceptanceStatus ?? row.connectedApiStatus, locale)}`}
            tone={row.hostedAcceptanceStatus === 'PASS' ? 'success' : 'warning'}
            size="compact"
          />
          <OwStatusChip
            label={`Release: ${formatStatusLabel(row.productionReleaseStatus ?? 'BLOCKED', locale)}`}
            tone={row.productionReleaseStatus === 'PASS' ? 'success' : 'warning'}
            size="compact"
          />
        </Box>
      ),
    },
  ];

  return (
    <Box>
      <OwPageHeader
        title={t('adminCatalogueTitle')}
        subtitle={t('adminCatalogueSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration'), to: '/administration' },
          { label: t('navAdminCatalogue') },
        ]}
      />

      <Box sx={{ borderBottom: `1px solid ${OW09_COLORS.border}`, mb: 5 }}>
        <Tabs
          value={tab}
          onChange={(_e, val) => {
            setTab(val);
            setSearch('');
          }}
          variant="scrollable"
          scrollButtons="auto"
          aria-label="Catalogue tabs"
        >
          <Tab label={`Reusable components (${SHARED_COMPONENT_CATALOGUE.length})`} />
          <Tab label={`FINAL R3 API registry (${ADMIN_OPERATIONS_REGISTRY.length})`} />
          <Tab label={`OW14 pending contracts (${OW14_PENDING_OPERATIONS_REGISTRY.length})`} />
          <Tab label={`ADM-01–ADM-122 audit matrix (${ADM_ACCEPTANCE_MATRIX.length})`} />
        </Tabs>
      </Box>

      {tab === 0 && (
        <OwDataTable
          rows={filteredComponents}
          columns={compColumns}
          getRowId={(r) => r.componentId}
          totalCount={filteredComponents.length}
          page={0}
          rowsPerPage={25}
          onPageChange={() => undefined}
          searchValue={search}
          onSearchChange={setSearch}
          searchLabel={t('searchLabel')}
          searchPlaceholder="Search component ID, name, or family"
        />
      )}

      {tab === 1 && (
        <OwDataTable
          rows={filteredOps.slice(opsPage * 25, opsPage * 25 + 25)}
          columns={opColumns}
          getRowId={(r) => r.operationId}
          totalCount={filteredOps.length}
          page={opsPage}
          rowsPerPage={25}
          onPageChange={setOpsPage}
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setOpsPage(0);
          }}
          searchLabel={t('searchLabel')}
          searchPlaceholder="Search operation ID, route, or screen"
        />
      )}

      {tab === 2 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Alert severity="warning">
            {t('ow14PendingOpsTitle')}: {t('ow14PendingOpsSubtitle')}
          </Alert>
          <OwDataTable
            data-testid="ow14-pending-operations-table"
            rows={filteredPendingOps}
            columns={opColumns}
            getRowId={(r) => r.operationId}
            totalCount={filteredPendingOps.length}
            page={0}
            rowsPerPage={25}
            onPageChange={() => undefined}
            searchValue={search}
            onSearchChange={setSearch}
            searchLabel={t('searchLabel')}
            searchPlaceholder="Search N01–N09 operation ID, route, or screen"
          />
        </Box>
      )}

      {tab === 3 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Alert severity="info">
            Evidence-based status discipline: frontend verification is tracked separately from live connected API execution, which remains unverified without live authenticated staff credentials.
          </Alert>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(4, 1fr)' },
              gap: 4,
            }}
          >
            <OwMetricCard
              label="Total audit items (ADM-01–122)"
              value={formatNumber(ADM_ACCEPTANCE_MATRIX.length)}
              tone="primary"
              icon={<FactCheckRoundedIcon />}
            />
            <OwMetricCard
              label="Local verification PASS"
              value={formatNumber(
                ADM_ACCEPTANCE_MATRIX.filter((i) => i.localVerificationStatus === 'PASS').length,
              )}
              tone="success"
              icon={<CheckCircleRoundedIcon />}
            />
            <OwMetricCard
              label="Contract reconciled"
              value={formatNumber(
                ADM_ACCEPTANCE_MATRIX.filter((i) => i.contractReconciliationStatus === 'PASS').length,
              )}
              tone="default"
              icon={<AssignmentTurnedInRoundedIcon />}
            />
            <OwMetricCard
              label="Production release ready"
              value={formatNumber(
                ADM_ACCEPTANCE_MATRIX.filter((i) => i.productionReleaseStatus === 'PASS').length,
              )}
              tone="warning"
              icon={<VerifiedUserRoundedIcon />}
            />
          </Box>
          <OwDataTable
            data-testid="adm-acceptance-matrix-table"
            rows={filteredMatrix.slice(matrixPage * 25, matrixPage * 25 + 25)}
            columns={matrixColumns}
            getRowId={(r) => r.itemId}
            totalCount={filteredMatrix.length}
            page={matrixPage}
            rowsPerPage={25}
            onPageChange={setMatrixPage}
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setMatrixPage(0);
            }}
            searchLabel={t('searchLabel')}
            searchPlaceholder="Search ADM ID, area, requirement, or spec ref"
            hasActiveFilters={batchFilter !== 'ALL'}
            onResetFilters={() => {
              setBatchFilter('ALL');
              setSearch('');
              setMatrixPage(0);
            }}
            filterSlot={
              <OwSelectField
                id="matrix-batch-filter"
                label="Implementation batch"
                value={batchFilter}
                onChange={(val) => {
                  setBatchFilter(val as 'ALL' | AcceptanceBatchId);
                  setMatrixPage(0);
                }}
                fullWidth={false}
                minWidth={190}
                options={[
                  { value: 'ALL', label: 'All batches (B01–B07)' },
                  { value: 'B01', label: 'B01 — Auth & Config' },
                  { value: 'B02', label: 'B02 — Bangladesh Office' },
                  { value: 'B03', label: 'B03 — Serbia Office' },
                  { value: 'B04', label: 'B04 — Super Admin' },
                  { value: 'B05', label: 'B05 — UI, EN/BN & A11y' },
                  { value: 'B06', label: 'B06 — API & Concurrency' },
                  { value: 'B07', label: 'B07 — Tests & Sign-Off' },
                ]}
              />
            }
          />
        </Box>
      )}
    </Box>
  );
};

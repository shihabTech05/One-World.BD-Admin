import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import {
  ADMIN_OPERATIONS_REGISTRY,
  type ApiOperationSpec,
} from '../../api/contracts/operationsRegistry';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';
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
    componentId: 'CMP-SHL-01',
    family: 'Application shell',
    name: 'AdminShell',
    sourcePath: 'src/app/layouts/AdminShell.tsx',
    consumers: 'Bangladesh Office, Serbia Office, Super Admin',
    states: 'Expanded 248px, Collapsed 64px, Mobile drawer, EN/BN',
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
    consumers: 'SC21, SC25, SC44',
    states: 'Default, Active filter, Hover, Focus, Skeleton loading',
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
    name: 'OwTextField',
    sourcePath: 'src/shared/forms/OwTextField.tsx',
    consumers: 'FM02–FM32 forms & modals',
    states: 'Default, Focus #005FCC, Error #A12620, Read-only, Disabled, Multiline',
  },
  {
    componentId: 'CMP-SEL-01',
    family: 'Selection',
    name: 'OwSelectField',
    sourcePath: 'src/shared/forms/OwSelectField.tsx',
    consumers: 'Filters, FM02, FM15, FM17, FM20, FM22',
    states: 'Default, Focus, Error, Read-only, Disabled',
  },
  {
    componentId: 'CMP-OVL-01',
    family: 'Overlays',
    name: 'OwDialog / OwConfirmDialog',
    sourcePath: 'src/shared/overlays/OwDialog.tsx',
    consumers: 'A26, A29, A32, A44, A48, A58, A59, OW13-A10',
    states: '440px small, 640px standard, 960px review, Mobile <=90dvh bottom sheet',
  },
  {
    componentId: 'CMP-DOC-01',
    family: 'Documents',
    name: 'OwDocumentPreview',
    sourcePath: 'src/shared/documents/OwDocumentPreview.tsx',
    consumers: 'SC53 Receipts, SC38 Canonical Reports',
    states: 'Authorized preview, Print, Download, Content hash binding',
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
];

/**
 * Phase 01 Reusable Component Catalogue & FINAL R3 API Operations Traceability Register.
 */
export const ComponentCataloguePage: React.FC = () => {
  const { t, locale } = useLocalization();
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');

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
      minWidth: 250,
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
      id: 'status',
      label: 'Integration status',
      minWidth: 180,
      render: (row) => (
        <OwStatusChip
          label={formatStatusLabel(row.status, locale)}
          tone={row.status === 'API_INTEGRATED' ? 'success' : 'neutral'}
          size="compact"
        />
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
        <Tabs value={tab} onChange={(_e, val) => setTab(val)} aria-label="Catalogue tabs">
          <Tab label="Reusable component catalogue" />
          <Tab label="FINAL R3 API operation registry" />
        </Tabs>
      </Box>

      {tab === 0 ? (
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
      ) : (
        <OwDataTable
          rows={filteredOps}
          columns={opColumns}
          getRowId={(r) => r.operationId}
          totalCount={filteredOps.length}
          page={0}
          rowsPerPage={25}
          onPageChange={() => undefined}
          searchValue={search}
          onSearchChange={setSearch}
          searchLabel={t('searchLabel')}
          searchPlaceholder="Search operation ID, route, or screen"
        />
      )}
    </Box>
  );
};

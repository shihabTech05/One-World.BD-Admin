import React, { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import type {
  ContentArticleRecord,
  PolicyLifecycleStatus,
  PolicyRecord,
  ReferenceDatasetRecord,
  WorkingCalendarRecord,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';

function getPolicyTone(status: PolicyLifecycleStatus): OwStatusTone {
  if (status === 'ACTIVE') return 'success';
  if (status === 'STAGED' || status === 'VALIDATED') return 'warning';
  return 'neutral';
}

/**
 * SC46 Policies (FM23/24/30/31), SC47 Working Calendar (FM25),
 * SC48 Reference Data (FM28), and SC49 Content & Wellbeing (FM29).
 */
export const PoliciesCalendarPage: React.FC = () => {
  const { t, locale, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState(0);
  const [policyTransition, setPolicyTransition] = useState<{
    policy: PolicyRecord;
    nextStatus: PolicyLifecycleStatus;
  } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-governance-catalogue'],
    queryFn: () => adminApi.getGovernanceCatalogue(),
  });

  const payload = data?.data;

  const policyMutation = useMutation({
    mutationFn: (reason: string) => {
      if (!policyTransition || !session) throw new Error('Missing policy context');
      return adminApi.transitionPolicyStatus({
        policyId: policyTransition.policy.policyId,
        nextStatus: policyTransition.nextStatus,
        reason,
        actor: session,
      });
    },
    onSuccess: () => {
      setPolicyTransition(null);
      queryClient.invalidateQueries({ queryKey: ['admin-governance-catalogue'] });
      notify('Policy version lifecycle updated (A59).', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Policy update failed.', 'error'),
  });

  const contentMutation = useMutation({
    mutationFn: (params: { contentId: string; nextStatus: ContentArticleRecord['status'] }) => {
      if (!session) throw new Error('Missing session');
      return adminApi.transitionContentStatus({ ...params, actor: session });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-governance-catalogue'] });
      notify('Bilingual Citizen wellbeing content synchronized (A63).', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Content update failed.', 'error'),
  });

  const policyColumns: OwTableColumn<PolicyRecord>[] = [
    {
      id: 'name',
      label: 'Policy & form',
      minWidth: 240,
      render: (row) => (
        <Box>
          <Typography variant="subtitle1">{locale === 'bn' ? row.nameBn : row.nameEn}</Typography>
          <Typography variant="body2">
            {row.formId} · {row.version} · Effective {row.effectiveDate}
          </Typography>
        </Box>
      ),
    },
    {
      id: 'summary',
      label: 'Governance rules',
      minWidth: 280,
      hideOnMobile: true,
      render: (row) => <Typography variant="body2">{row.summary}</Typography>,
    },
    {
      id: 'status',
      label: 'Lifecycle',
      minWidth: 130,
      render: (row) => (
        <OwStatusChip
          label={formatStatusLabel(row.status, locale)}
          tone={getPolicyTone(row.status)}
          size="compact"
        />
      ),
    },
    {
      id: 'action',
      label: t('bdColAction'),
      align: 'right',
      minWidth: 150,
      render: (row) =>
        row.status === 'STAGED' ? (
          <OwButton
            intent="primary"
            onClick={() => setPolicyTransition({ policy: row, nextStatus: 'ACTIVE' })}
          >
            Activate version
          </OwButton>
        ) : row.status === 'ACTIVE' ? (
          <OwButton
            intent="secondary"
            onClick={() => setPolicyTransition({ policy: row, nextStatus: 'RETIRED' })}
          >
            Retire version
          </OwButton>
        ) : (
          <Typography variant="body2">Archived snapshot</Typography>
        ),
    },
  ];

  const calendarColumns: OwTableColumn<WorkingCalendarRecord>[] = [
    {
      id: 'version',
      label: 'Calendar version',
      minWidth: 180,
      render: (row) => (
        <Box>
          <Typography variant="subtitle1" className="tabular-nums">
            {row.version}
          </Typography>
          <Typography variant="body2">{row.timezone}</Typography>
        </Box>
      ),
    },
    {
      id: 'years',
      label: 'Supported years',
      minWidth: 140,
      render: (row) => <Typography className="tabular-nums">{row.supportedYears}</Typography>,
    },
    {
      id: 'hours',
      label: 'Approved working hours',
      minWidth: 260,
      render: (row) => (
        <Typography variant="body2" className="tabular-nums">
          Mon–Thu: {row.monThuHours} · Fri: {row.fridayHours}
        </Typography>
      ),
    },
    {
      id: 'holidays',
      label: 'Published holidays',
      align: 'right',
      minWidth: 130,
      render: (row) => <Typography className="tabular-nums">{row.publishedHolidayCount}</Typography>,
    },
    {
      id: 'status',
      label: 'Status',
      minWidth: 120,
      render: (row) => (
        <OwStatusChip
          label={formatStatusLabel(row.status, locale)}
          tone={getPolicyTone(row.status)}
          size="compact"
        />
      ),
    },
  ];

  const referenceColumns: OwTableColumn<ReferenceDatasetRecord>[] = [
    {
      id: 'dataset',
      label: 'Published reference dataset',
      minWidth: 260,
      render: (row) => (
        <Box>
          <Typography variant="subtitle1">{locale === 'bn' ? row.nameBn : row.nameEn}</Typography>
          <Typography variant="body2">
            {row.code} · {row.version}
          </Typography>
        </Box>
      ),
    },
    {
      id: 'provenance',
      label: 'Provenance',
      minWidth: 240,
      hideOnMobile: true,
      render: (row) => <Typography variant="body2">{row.provenance}</Typography>,
    },
    {
      id: 'entries',
      label: 'Entries',
      align: 'right',
      minWidth: 100,
      render: (row) => <Typography className="tabular-nums">{row.entryCount}</Typography>,
    },
    {
      id: 'verified',
      label: 'Verification',
      minWidth: 130,
      render: (row) => (
        <OwStatusChip
          label={row.verified ? 'Verified' : 'Unverified'}
          tone={row.verified ? 'success' : 'warning'}
          size="compact"
        />
      ),
    },
  ];

  const contentColumns: OwTableColumn<ContentArticleRecord>[] = [
    {
      id: 'title',
      label: 'Bilingual article (EN / বাংলা)',
      minWidth: 280,
      render: (row) => (
        <Box>
          <Typography variant="subtitle1">{row.titleEn}</Typography>
          <Typography variant="body2">{row.titleBn}</Typography>
        </Box>
      ),
    },
    {
      id: 'category',
      label: 'Category',
      minWidth: 150,
      hideOnMobile: true,
      render: (row) => <Typography variant="body2">{row.category}</Typography>,
    },
    {
      id: 'status',
      label: 'Lifecycle',
      minWidth: 130,
      render: (row) => (
        <OwStatusChip
          label={formatStatusLabel(row.status, locale)}
          tone={row.status === 'PUBLISHED' ? 'success' : row.status === 'DRAFT' ? 'warning' : 'neutral'}
          size="compact"
        />
      ),
    },
    {
      id: 'updated',
      label: 'Updated',
      minWidth: 160,
      hideOnMobile: true,
      render: (row) => (
        <Typography variant="body2" className="tabular-nums">
          {formatDateTime(row.updatedAt, 'Asia/Dhaka')}
        </Typography>
      ),
    },
    {
      id: 'action',
      label: t('bdColAction'),
      align: 'right',
      minWidth: 140,
      render: (row) =>
        row.status === 'DRAFT' ? (
          <OwButton
            intent="primary"
            loading={contentMutation.isPending}
            onClick={() =>
              contentMutation.mutate({ contentId: row.contentId, nextStatus: 'PUBLISHED' })
            }
          >
            Publish
          </OwButton>
        ) : row.status === 'PUBLISHED' ? (
          <OwButton
            intent="secondary"
            loading={contentMutation.isPending}
            onClick={() =>
              contentMutation.mutate({ contentId: row.contentId, nextStatus: 'ARCHIVED' })
            }
          >
            Archive
          </OwButton>
        ) : (
          <OwButton
            intent="secondary"
            loading={contentMutation.isPending}
            onClick={() =>
              contentMutation.mutate({ contentId: row.contentId, nextStatus: 'DRAFT' })
            }
          >
            Restore draft
          </OwButton>
        ),
    },
  ];

  return (
    <Box>
      <OwPageHeader
        title={t('adminPoliciesTitle')}
        subtitle={t('adminPoliciesSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration'), to: '/administration' },
          { label: t('navAdminPolicies') },
        ]}
      />

      <Box sx={{ borderBottom: `1px solid ${OW09_COLORS.border}`, mb: 5 }}>
        <Tabs
          value={tab}
          onChange={(_e, val) => setTab(val)}
          variant="scrollable"
          scrollButtons="auto"
          aria-label="Governance sections"
        >
          <Tab label="Policies (SC46)" />
          <Tab label="Working calendar (SC47)" />
          <Tab label="Reference data (SC48)" />
          <Tab label="Content & wellbeing (SC49)" />
        </Tabs>
      </Box>

      {tab === 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Alert severity="info">
            Active historical policy snapshots are immutable. Retention administration configures policy only and never deletes files directly from the browser (worker A81 remains backend-internal).
          </Alert>
          <OwDataTable
            rows={payload?.policies ?? []}
            columns={policyColumns}
            getRowId={(r) => r.policyId}
            totalCount={payload?.policies.length ?? 0}
            page={0}
            rowsPerPage={10}
            onPageChange={() => undefined}
            loading={isLoading}
            error={error instanceof Error ? error.message : null}
            onRetry={() => refetch()}
          />
        </Box>
      )}

      {tab === 1 && (
        <OwDataTable
          rows={payload?.calendars ?? []}
          columns={calendarColumns}
          getRowId={(r) => r.calendarId}
          totalCount={payload?.calendars.length ?? 0}
          page={0}
          rowsPerPage={10}
          onPageChange={() => undefined}
          loading={isLoading}
        />
      )}

      {tab === 2 && (
        <OwDataTable
          rows={payload?.referenceDatasets ?? []}
          columns={referenceColumns}
          getRowId={(r) => r.datasetId}
          totalCount={payload?.referenceDatasets.length ?? 0}
          page={0}
          rowsPerPage={10}
          onPageChange={() => undefined}
          loading={isLoading}
        />
      )}

      {tab === 3 && (
        <OwDataTable
          rows={payload?.contentArticles ?? []}
          columns={contentColumns}
          getRowId={(r) => r.contentId}
          totalCount={payload?.contentArticles.length ?? 0}
          page={0}
          rowsPerPage={10}
          onPageChange={() => undefined}
          loading={isLoading}
        />
      )}

      <OwConfirmDialog
        open={Boolean(policyTransition)}
        onClose={() => setPolicyTransition(null)}
        onConfirm={async (reason) => {
          await policyMutation.mutateAsync(reason);
        }}
        title={
          policyTransition?.nextStatus === 'ACTIVE'
            ? 'Activate policy version (A59)'
            : 'Retire policy version (A59)'
        }
        description={
          policyTransition
            ? `Transition ${policyTransition.policy.version} (${policyTransition.policy.formId}) to ${policyTransition.nextStatus}.`
            : ''
        }
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        requireReason
        reasonLabel="Governance lifecycle reason"
        loading={policyMutation.isPending}
      />
    </Box>
  );
};

import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import PolicyRoundedIcon from '@mui/icons-material/PolicyRounded';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type {
  AdminConfigRecordView,
  ContentArticleRecord,
  ContentLifecycleStatus,
  PendingDurationOption,
  PolicyLifecycleStatus,
  PolicyRecord,
  ReferenceDatasetRecord,
  WorkingCalendarRecord,
} from '../../api/contracts/types';
import { getAppEnvironment } from '../../app/configuration/env';
import { OwButton } from '../../design-system/components/OwButton';
import { OwNextActionBanner } from '../../design-system/components/OwNextActionBanner';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwDateField } from '../../shared/forms/OwDateField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel, resolveLocalizedRecordLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';

function getPolicyTone(status: PolicyLifecycleStatus): OwStatusTone {
  if (status === 'ACTIVE') return 'success';
  if (status === 'STAGED' || status === 'VALIDATED') return 'warning';
  return 'neutral';
}

const FORM_TO_CATEGORY: Record<PolicyRecord['formId'], PolicyRecord['category']> = {
  FM23: 'FEE',
  FM24: 'APPROVAL',
  FM30: 'RETENTION',
  FM31: 'SETTINGS',
};

const FORM_DEFAULT_PARAMS: Record<PolicyRecord['formId'], { paramA: string; paramB: string }> = {
  FM23: { paramA: '15000', paramB: 'BDT' },
  FM24: { paramA: '30', paramB: '24' },
  FM30: { paramA: '2555', paramB: 'ALL_CASE_DOCUMENTS' },
  FM31: { paramA: 'EMAIL_SMS', paramB: 'STRICT_ALLOWED_ACTIONS' },
};

/**
 * SC46 Policies (FM23/24/30/31), SC47 Working Calendar (FM25),
 * SC48 Reference Data (FM28), and SC49 Content & Wellbeing (FM29).
 */
export const PoliciesCalendarPage: React.FC = () => {
  const { t, locale, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const env = getAppEnvironment();
  const connectedApi = env.dataMode === 'connected';
  const { notify } = useNotification();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState(0);

  // Policy transition + stage modal (FM23/24/30/31)
  const [policyTransition, setPolicyTransition] = useState<{
    policy: PolicyRecord;
    nextStatus: PolicyLifecycleStatus;
  } | null>(null);
  const [stagePolicyOpen, setStagePolicyOpen] = useState(false);
  const [polFormId, setPolFormId] = useState<PolicyRecord['formId']>('FM23');
  const [polNameEn, setPolNameEn] = useState('');
  const [polNameBn, setPolNameBn] = useState('');
  const [polVersion, setPolVersion] = useState('');
  const [polEffectiveDate, setPolEffectiveDate] = useState('2026-07-01');
  const [polSummary, setPolSummary] = useState('');
  const [polParamA, setPolParamA] = useState('15000');
  const [polParamB, setPolParamB] = useState('BDT');
  const [polError, setPolError] = useState<string | null>(null);

  // Working calendar holiday modal (FM25)
  const [holidayCalendar, setHolidayCalendar] = useState<WorkingCalendarRecord | null>(null);
  const [holDate, setHolDate] = useState('2026-11-11');
  const [holLabelEn, setHolLabelEn] = useState('');
  const [holLabelBn, setHolLabelBn] = useState('');
  const [holType, setHolType] = useState<'PUBLIC' | 'OFFICE'>('PUBLIC');
  const [holSourceRef, setHolSourceRef] = useState('');
  const [holError, setHolError] = useState<string | null>(null);

  // Reference data staging modal (FM28)
  const [refModalOpen, setRefModalOpen] = useState(false);
  const [refCode, setRefCode] = useState('');
  const [refNameEn, setRefNameEn] = useState('');
  const [refNameBn, setRefNameBn] = useState('');
  const [refVersion, setRefVersion] = useState('v2026.2');
  const [refEntries, setRefEntries] = useState('64');
  const [refProvenance, setRefProvenance] = useState('');
  const [refEffectiveDate, setRefEffectiveDate] = useState('2026-06-01');

  // Bilingual CMS editor modal & preview drawer (FM29)
  const [cmsModalOpen, setCmsModalOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<ContentArticleRecord | null>(null);
  const [cmsSlug, setCmsSlug] = useState('');
  const [cmsTitleEn, setCmsTitleEn] = useState('');
  const [cmsTitleBn, setCmsTitleBn] = useState('');
  const [cmsBodyEn, setCmsBodyEn] = useState('');
  const [cmsBodyBn, setCmsBodyBn] = useState('');
  const [cmsCategory, setCmsCategory] = useState('Wellbeing & Rights');
  const [cmsSourceUrl, setCmsSourceUrl] = useState('');
  const [cmsStatus, setCmsStatus] = useState<ContentLifecycleStatus>('DRAFT');
  const [cmsError, setCmsError] = useState<string | null>(null);
  const [previewArticle, setPreviewArticle] = useState<ContentArticleRecord | null>(null);

  const [newPendingLabel, setNewPendingLabel] = useState('');
  const [newPendingDays, setNewPendingDays] = useState('7');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'administration', 'governance-configuration'),
    queryFn: () => adminApi.getGovernanceConfiguration(locale),
  });

  const pendingOptionsQuery = useQuery({
    queryKey: createScopedQueryKey(session, 'administration', 'pending-duration-options'),
    queryFn: () => adminApi.getPendingDurationPolicyOptions(),
    enabled: Boolean(session),
  });

  const savePendingOptionsMutation = useMutation({
    mutationFn: (options: PendingDurationOption[]) => {
      if (!session) throw new Error('Missing authenticated session.');
      return adminApi.savePendingDurationPolicyOptions({ options, actor: session });
    },
    onSuccess: () => {
      setNewPendingLabel('');
      void queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'pending-duration-options'),
      });
      notify(t('ow14PendingPoliciesTitle'), 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const payload = data?.data;
  const canonicalRegisters = payload?.canonicalRegisters;
  const canonicalPolicyRows = [
    ...(canonicalRegisters?.fees ?? []),
    ...(canonicalRegisters?.approval ?? []),
    ...(canonicalRegisters?.retention ?? []),
    ...(canonicalRegisters?.settings ?? []),
  ];
  const canonicalRecordColumns = useMemo<OwTableColumn<AdminConfigRecordView>[]>(
    () => [
      {
        id: 'record',
        label: 'Authoritative record',
        minWidth: 220,
        render: (row) => (
          <Box>
            <Typography variant="subtitle1">{formatStatusLabel(row.kind, locale)}</Typography>
            <Typography variant="body2" className="tabular-nums">{row.recordId}</Typography>
          </Box>
        ),
      },
      {
        id: 'fields',
        label: 'Canonical fields',
        minWidth: 360,
        render: (row) => (
          <Typography variant="body2" sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
            {Object.entries(row.fields).map(([fieldId, value]) => `${fieldId}: ${String(value)}`).join(' · ') || '—'}
          </Typography>
        ),
      },
      {
        id: 'lifecycle',
        label: 'Lifecycle and revision',
        minWidth: 180,
        render: (row) => (
          <Box>
            <OwStatusChip label={formatStatusLabel(row.status, locale)} tone={getPolicyTone(row.status as PolicyLifecycleStatus)} size="compact" />
            <Typography variant="body2" className="tabular-nums">v{row.version} · Rev {row.revision}</Typography>
            <Typography variant="body2">{row.allowedActions.length ? row.allowedActions.join(', ') : 'No server action permitted'}</Typography>
          </Box>
        ),
      },
    ],
    [locale],
  );

  const stagePolicyMutation = useMutation({
    mutationFn: () => {
      if (!session) throw new Error('Missing authenticated session.');
      return adminApi.stagePolicyVersion({
        formId: polFormId,
        category: FORM_TO_CATEGORY[polFormId],
        nameEn: polNameEn,
        nameBn: polNameBn,
        version: polVersion,
        effectiveDate: polEffectiveDate,
        summary: polSummary,
        configFields: {
          primaryParameter: polParamA,
          unitOrScope: polParamB,
        },
        actor: session,
      });
    },
    onSuccess: () => {
      setStagePolicyOpen(false);
      setPolNameEn('');
      setPolNameBn('');
      setPolVersion('');
      setPolSummary('');
      setPolError(null);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'governance-configuration'),
      });
      notify('New typed policy version staged (A59).', 'success');
    },
    onError: (err) => setPolError(resolveLocalizedErrorMessage(err, t)),
  });

  const policyMutation = useMutation({
    mutationFn: () => {
      if (!policyTransition || !session) throw new Error('Missing policy context');
      return adminApi.transitionPolicyStatus({
        policyId: policyTransition.policy.policyId,
        nextStatus: policyTransition.nextStatus,
        expectedRevision: policyTransition.policy.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      setPolicyTransition(null);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'governance-configuration'),
      });
      notify('Policy version lifecycle updated (A59).', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const calendarMutation = useMutation({
    mutationFn: (params: {
      calendarId: string;
      action: 'ADD_HOLIDAY' | 'PUBLISH';
      expectedRevision?: number;
      holiday?: {
        date: string;
        active: boolean;
        labelEn: string;
        labelBn: string;
        closureType: 'PUBLIC' | 'OFFICE';
        sourceReference: string;
      };
    }) => {
      if (!session) throw new Error('Missing session');
      return adminApi.manageWorkingCalendar({ ...params, actor: session });
    },
    onSuccess: (_res, vars) => {
      if (vars.action === 'ADD_HOLIDAY') {
        setHolidayCalendar(null);
        setHolLabelEn('');
        setHolLabelBn('');
        setHolSourceRef('');
        setHolError(null);
      }
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'governance-configuration'),
      });
      notify(
        vars.action === 'PUBLISH'
          ? 'Serbia working calendar published (FM25 / A59).'
          : 'Holiday / office closure added to Serbia working calendar (FM25).',
        'success',
      );
    },
    onError: (err) => {
      const msg = resolveLocalizedErrorMessage(err, t);
      setHolError(msg);
      notify(msg, 'error');
    },
  });

  const refMutation = useMutation({
    mutationFn: (params: {
      datasetId?: string;
      code?: string;
      nameEn?: string;
      nameBn?: string;
      version?: string;
      entryCount?: number;
      provenance?: string;
      effectiveDate?: string;
      nextStatus: ReferenceDatasetRecord['status'];
    }) => {
      if (!session) throw new Error('Missing session');
      return adminApi.manageReferenceDataset({ ...params, actor: session });
    },
    onSuccess: () => {
      setRefModalOpen(false);
      setRefCode('');
      setRefNameEn('');
      setRefNameBn('');
      setRefProvenance('');
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'governance-configuration'),
      });
      notify('Verified reference dataset updated (FM28 / A64).', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const contentMutation = useMutation({
    mutationFn: (params: {
      contentId?: string;
      slug?: string;
      titleEn?: string;
      titleBn?: string;
      bodyEn?: string;
      bodyBn?: string;
      category?: string;
      sourceUrl?: string;
      nextStatus: ContentLifecycleStatus;
    }) => {
      if (!session) throw new Error('Missing session');
      return adminApi.saveOrTransitionContent({ ...params, actor: session });
    },
    onSuccess: () => {
      setCmsModalOpen(false);
      setEditingArticle(null);
      setCmsError(null);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'governance-configuration'),
      });
      notify('Bilingual Citizen wellbeing content synchronized (FM29 / A63).', 'success');
    },
    onError: (err) => {
      const msg = resolveLocalizedErrorMessage(err, t);
      setCmsError(msg);
      notify(msg, 'error');
    },
  });

  const openCmsEditor = (article: ContentArticleRecord | null) => {
    setEditingArticle(article);
    setCmsSlug(article?.slug ?? '');
    setCmsTitleEn(article?.titleEn ?? '');
    setCmsTitleBn(article?.titleBn ?? '');
    setCmsBodyEn(article?.bodyEn ?? '');
    setCmsBodyBn(article?.bodyBn ?? '');
    setCmsCategory(article?.category ?? 'Wellbeing & Rights');
    setCmsSourceUrl(article?.sourceUrl ?? '');
    setCmsStatus(article?.status ?? 'DRAFT');
    setCmsError(null);
    setCmsModalOpen(true);
  };

  const policyColumns: OwTableColumn<PolicyRecord>[] = [
    {
      id: 'name',
      label: 'Policy & form',
      minWidth: 240,
      render: (row) => (
        <Box>
          <Typography variant="subtitle1">
            {resolveLocalizedRecordLabel(locale, { en: row.nameEn, bn: row.nameBn })}
          </Typography>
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
      minWidth: 210,
      render: (row) =>
        row.status === 'STAGED' ? (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1.5 }}>
            <OwButton
              intent="secondary"
              onClick={() => setPolicyTransition({ policy: row, nextStatus: 'VALIDATED' })}
            >
              Validate
            </OwButton>
            <OwButton
              intent="primary"
              onClick={() => setPolicyTransition({ policy: row, nextStatus: 'ACTIVE' })}
            >
              Activate
            </OwButton>
          </Box>
        ) : row.status === 'VALIDATED' ? (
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
      minWidth: 130,
      render: (row) => <Typography className="tabular-nums">{row.supportedYears}</Typography>,
    },
    {
      id: 'hours',
      label: 'Approved working hours',
      minWidth: 240,
      render: (row) => (
        <Typography variant="body2" className="tabular-nums">
          Mon–Thu: {row.monThuHours} · Fri: {row.fridayHours}
        </Typography>
      ),
    },
    {
      id: 'holidays',
      label: 'Active closures',
      align: 'right',
      minWidth: 120,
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
    {
      id: 'actions',
      label: t('bdColAction'),
      align: 'right',
      minWidth: 220,
      render: (row) => (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1.5 }}>
          <OwButton
            intent="secondary"
            onClick={() => {
              setHolidayCalendar(row);
              setHolError(null);
            }}
          >
            Add holiday
          </OwButton>
          {row.status !== 'ACTIVE' && (
            <OwButton
              intent="primary"
              loading={calendarMutation.isPending}
              onClick={() =>
                calendarMutation.mutate({
                  calendarId: row.calendarId,
                  action: 'PUBLISH',
                  expectedRevision: row.revision,
                })
              }
            >
              Publish
            </OwButton>
          )}
        </Box>
      ),
    },
  ];

  const referenceColumns: OwTableColumn<ReferenceDatasetRecord>[] = [
    {
      id: 'dataset',
      label: 'Reference dataset (FM28)',
      minWidth: 250,
      render: (row) => (
        <Box>
          <Typography variant="subtitle1">
            {resolveLocalizedRecordLabel(locale, { en: row.nameEn, bn: row.nameBn })}
          </Typography>
          <Typography variant="body2">
            {row.code} · {row.version} · Effective {row.effectiveDate}
          </Typography>
        </Box>
      ),
    },
    {
      id: 'provenance',
      label: 'Provenance',
      minWidth: 220,
      hideOnMobile: true,
      render: (row) => <Typography variant="body2">{row.provenance}</Typography>,
    },
    {
      id: 'entries',
      label: 'Entries',
      align: 'right',
      minWidth: 90,
      render: (row) => <Typography className="tabular-nums">{row.entryCount}</Typography>,
    },
    {
      id: 'status',
      label: 'Lifecycle',
      minWidth: 130,
      render: (row) => (
        <OwStatusChip
          label={formatStatusLabel(row.status, locale)}
          tone={row.status === 'PUBLISHED' ? 'success' : row.status === 'STAGED' ? 'warning' : 'neutral'}
          size="compact"
        />
      ),
    },
    {
      id: 'action',
      label: t('bdColAction'),
      align: 'right',
      minWidth: 160,
      render: (row) =>
        row.status === 'STAGED' ? (
          <OwButton
            intent="primary"
            loading={refMutation.isPending}
            onClick={() => refMutation.mutate({ datasetId: row.datasetId, nextStatus: 'PUBLISHED' })}
          >
            Publish dataset
          </OwButton>
        ) : row.status === 'PUBLISHED' ? (
          <OwButton
            intent="secondary"
            loading={refMutation.isPending}
            onClick={() => refMutation.mutate({ datasetId: row.datasetId, nextStatus: 'RETIRED' })}
          >
            Retire
          </OwButton>
        ) : (
          <Typography variant="body2">Retired</Typography>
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
      minWidth: 120,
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
      minWidth: 150,
      hideOnMobile: true,
      render: (row) => (
        <Typography variant="body2" className="tabular-nums">
          v{row.version} · {row.updatedAt ? formatDateTime(row.updatedAt, 'Asia/Dhaka') : '—'}
        </Typography>
      ),
    },
    {
      id: 'action',
      label: t('bdColAction'),
      align: 'right',
      minWidth: 260,
      render: (row) => (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1.5, flexWrap: 'wrap' }}>
          <OwButton intent="secondary" onClick={() => setPreviewArticle(row)}>
            Preview
          </OwButton>
          <OwButton intent="secondary" onClick={() => openCmsEditor(row)}>
            Edit
          </OwButton>
          {row.status === 'DRAFT' ? (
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
              Restore
            </OwButton>
          )}
        </Box>
      ),
    },
  ];

  const primaryCalendar = payload?.calendars[0];

  return (
    <Box>
      <OwPageHeader
        title={t('adminPoliciesTitle')}
        subtitle={t('adminPoliciesSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration'), to: '/administration' },
          { label: t('navAdminPolicies') },
        ]}
        actions={
          !connectedApi && tab === 0 ? (
            <OwButton
              intent="primary"
              startIcon={<AddRoundedIcon />}
              onClick={() => {
                setPolFormId('FM23');
                setPolParamA(FORM_DEFAULT_PARAMS.FM23.paramA);
                setPolParamB(FORM_DEFAULT_PARAMS.FM23.paramB);
                setStagePolicyOpen(true);
                setPolError(null);
              }}
            >
              Stage new policy (A59)
            </OwButton>
          ) : !connectedApi && tab === 2 ? (
            <OwButton
              intent="primary"
              startIcon={<AddRoundedIcon />}
              onClick={() => setRefModalOpen(true)}
            >
              Stage dataset (FM28)
            </OwButton>
          ) : !connectedApi && tab === 3 ? (
            <OwButton
              intent="primary"
              startIcon={<AddRoundedIcon />}
              onClick={() => openCmsEditor(null)}
            >
              Create bilingual article (FM29)
            </OwButton>
          ) : undefined
        }
      />

      <OwNextActionBanner
        eyebrow={t('navSectionWorkspace')}
        title={t('wfPoliciesBannerTitle')}
        description={t('wfPoliciesBannerDesc')}
        tone="primary"
        icon={<PolicyRoundedIcon sx={{ fontSize: 22 }} />}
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
          {canonicalRegisters ? (
            <>
              <Alert severity="info">Connected values are displayed from the exact A67 canonical FieldMap. Mutations stay unavailable because this register returns no permitted actions.</Alert>
              <OwDataTable
                rows={canonicalPolicyRows}
                columns={canonicalRecordColumns}
                getRowId={(row) => row.recordId}
                totalCount={canonicalPolicyRows.length}
                page={0}
                rowsPerPage={10}
                onPageChange={() => undefined}
                loading={isLoading}
                error={error ? resolveLocalizedErrorMessage(error, t) : null}
                onRetry={() => refetch()}
              />
            </>
          ) : (
            <OwDataTable
              rows={payload?.policies ?? []}
              columns={policyColumns}
              getRowId={(r) => r.policyId}
              totalCount={payload?.policies.length ?? 0}
              page={0}
              rowsPerPage={10}
              onPageChange={() => undefined}
              loading={isLoading}
              error={error ? resolveLocalizedErrorMessage(error, t) : null}
              onRetry={() => refetch()}
            />
          )}
        </Box>
      )}

      {tab === 1 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {canonicalRegisters ? (
            <>
              <Alert severity="info">A67 currently returns only the calendar fields present in each canonical record. The view does not infer labels, working hours, or publication actions that the API omits.</Alert>
              <OwDataTable
                rows={canonicalRegisters.calendar ?? []}
                columns={canonicalRecordColumns}
                getRowId={(row) => row.recordId}
                totalCount={canonicalRegisters.calendar?.length ?? 0}
                page={0}
                rowsPerPage={10}
                onPageChange={() => undefined}
                loading={isLoading}
                error={error ? resolveLocalizedErrorMessage(error, t) : null}
                onRetry={() => refetch()}
              />
            </>
          ) : (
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
          {!canonicalRegisters && primaryCalendar && (
            <OwSurfaceCard
              title={`Published holidays & closures — ${primaryCalendar.version} (${primaryCalendar.timezone})`}
              subtitle="Authoritative Serbia public holidays and office closures driving 30/35/45-day SLA calculations."
            >
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {primaryCalendar.holidays.map((h) => (
                  <Box
                    key={h.holidayId}
                    sx={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '14px',
                      py: '16px',
                      borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle2" className="tabular-nums">
                        {h.date} — {h.labelEn} / {h.labelBn}
                      </Typography>
                      <Typography variant="body2">Source: {h.sourceReference}</Typography>
                    </Box>
                    <OwStatusChip
                      label={h.closureType === 'PUBLIC' ? 'Public holiday' : 'Office closure'}
                      tone={h.closureType === 'PUBLIC' ? 'neutral' : 'warning'}
                      size="compact"
                    />
                  </Box>
                ))}
              </Box>
            </OwSurfaceCard>
          )}
        </Box>
      )}

      {tab === 2 && (
        canonicalRegisters ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <Alert severity="info">The A67 response contains reference value rows, not a version-level dataset summary. Records are shown as returned and are read-only until the API provides a corresponding action.</Alert>
            <OwDataTable
              rows={canonicalRegisters.reference ?? []}
              columns={canonicalRecordColumns}
              getRowId={(row) => row.recordId}
              totalCount={canonicalRegisters.reference?.length ?? 0}
              page={0}
              rowsPerPage={10}
              onPageChange={() => undefined}
              loading={isLoading}
              error={error ? resolveLocalizedErrorMessage(error, t) : null}
              onRetry={() => refetch()}
            />
          </Box>
        ) : (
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
        )
      )}

      {tab === 3 && (
        canonicalRegisters ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <Alert severity="info">The current A67 content projection is displayed with its canonical field IDs. No edit or publish action is shown because the response grants none.</Alert>
            <OwDataTable
              rows={canonicalRegisters.content ?? []}
              columns={canonicalRecordColumns}
              getRowId={(row) => row.recordId}
              totalCount={canonicalRegisters.content?.length ?? 0}
              page={0}
              rowsPerPage={10}
              onPageChange={() => undefined}
              loading={isLoading}
              error={error ? resolveLocalizedErrorMessage(error, t) : null}
              onRetry={() => refetch()}
            />
          </Box>
        ) : (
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
        )
      )}

      {/* OW14 Pending Duration Policy Configuration (never invents active defaults) */}
      {tab === 0 && (
        <Box sx={{ mt: 5 }}>
          <OwSurfaceCard
            title={t('ow14PendingPoliciesTitle')}
            subtitle={t('ow14ExcludedFm24Notice')}
          >
            {(pendingOptionsQuery.data?.data ?? []).length === 0 ? (
              <Alert severity="info" sx={{ mb: '20px' }}>
                {t('ow14PendingPoliciesEmpty')}
              </Alert>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: '14px', mb: '20px' }}>
                {(pendingOptionsQuery.data?.data ?? []).map((opt) => (
                  <Box
                    key={opt.optionId}
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      p: '16px',
                      border: `1px solid ${OW09_COLORS.borderSubtle}`,
                      borderRadius: 1,
                    }}
                  >
                    <Typography variant="body2">
                      {opt.label} · {opt.durationDays} days ({opt.active ? 'Active' : 'Inactive'})
                    </Typography>
                    <OwButton
                      size="small"
                      intent="secondary"
                      loading={savePendingOptionsMutation.isPending}
                      onClick={() => {
                        const updated = (pendingOptionsQuery.data?.data ?? []).map((item) =>
                          item.optionId === opt.optionId
                            ? { ...item, active: !item.active }
                            : item,
                        );
                        savePendingOptionsMutation.mutate(updated);
                      }}
                    >
                      {opt.active ? 'Disable' : 'Activate'}
                    </OwButton>
                  </Box>
                ))}
              </Box>
            )}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '2fr 1fr auto' }, gap: '14px', alignItems: 'end' }}>
              <OwTextField
                id="ow14-pending-label"
                label="Pending policy label"
                value={newPendingLabel}
                onChange={(e) => setNewPendingLabel(e.target.value)}
                placeholder="e.g. Standard follow-up window"
              />
              <OwTextField
                id="ow14-pending-days"
                label="Duration (days)"
                type="number"
                value={newPendingDays}
                onChange={(e) => setNewPendingDays(e.target.value)}
              />
              <OwButton
                intent="primary"
                disabled={newPendingLabel.trim().length < 3 || Number(newPendingDays) < 1}
                loading={savePendingOptionsMutation.isPending}
                onClick={() => {
                  const next: PendingDurationOption[] = [
                    ...(pendingOptionsQuery.data?.data ?? []),
                    {
                      optionId: `pend-${Date.now().toString(36)}`,
                      label: newPendingLabel.trim(),
                      durationDays: Math.max(1, Math.floor(Number(newPendingDays) || 1)),
                      policyVersion: 'OW14-PENDING-v1',
                      active: true,
                    },
                  ];
                  savePendingOptionsMutation.mutate(next);
                }}
              >
                Add & publish
              </OwButton>
            </Box>
          </OwSurfaceCard>
        </Box>
      )}

      {/* A59 — Stage Typed Policy Modal (Zero Raw JSON; FM24 excluded per OW14) */}
      <OwDialog
        open={stagePolicyOpen}
        onClose={() => setStagePolicyOpen(false)}
        title="Stage new typed policy version (FM23 / FM24 / FM30 / FM31)"
        subtitle="Typed governance fields only — raw JSON editing is prohibited."
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setStagePolicyOpen(false)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={stagePolicyMutation.isPending}
              onClick={() => stagePolicyMutation.mutate()}
            >
              Stage version
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {polError && <Alert severity="error">{polError}</Alert>}
          <OwSelectField
            id="stage-pol-form"
            label="Policy domain & form"
            value={polFormId}
            onChange={(val) => {
              const nextForm = val as PolicyRecord['formId'];
              setPolFormId(nextForm);
              setPolParamA(FORM_DEFAULT_PARAMS[nextForm].paramA);
              setPolParamB(FORM_DEFAULT_PARAMS[nextForm].paramB);
            }}
            options={[
              { value: 'FM23', label: 'FM23 — Fee Schedule Policy' },
              { value: 'FM30', label: 'FM30 — Document Retention Policy (Config only)' },
              { value: 'FM31', label: 'FM31 — Route & Support Channel Settings' },
            ]}
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
            <OwTextField
              id="stage-pol-name-en"
              label="Policy title (English)"
              value={polNameEn}
              onChange={(e) => setPolNameEn(e.target.value)}
              required
            />
            <OwTextField
              id="stage-pol-name-bn"
              label="Policy title (বাংলা)"
              value={polNameBn}
              onChange={(e) => setPolNameBn(e.target.value)}
            />
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
            <OwTextField
              id="stage-pol-version"
              label="Version identifier"
              value={polVersion}
              onChange={(e) => setPolVersion(e.target.value)}
              placeholder="e.g. FEE-2026.2"
              required
            />
            <OwDateField
              id="stage-pol-date"
              label="Effective date"
              value={polEffectiveDate}
              onChange={(e) => setPolEffectiveDate(e.target.value)}
              required
            />
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
            <OwTextField
              id="stage-pol-param-a"
              label={
                polFormId === 'FM23'
                  ? 'Standard fee amount'
                  : polFormId === 'FM24'
                    ? 'Minimum satisfactory criteria'
                    : polFormId === 'FM30'
                      ? 'Retention window (days)'
                      : 'Primary support channel'
              }
              value={polParamA}
              onChange={(e) => setPolParamA(e.target.value)}
            />
            <OwTextField
              id="stage-pol-param-b"
              label={
                polFormId === 'FM23'
                  ? 'Currency code'
                  : polFormId === 'FM24'
                    ? 'Veto window (hours)'
                    : polFormId === 'FM30'
                      ? 'Document class scope'
                      : 'Route enforcement mode'
              }
              value={polParamB}
              onChange={(e) => setPolParamB(e.target.value)}
            />
          </Box>
          <OwTextField
            id="stage-pol-summary"
            label="Governance rule summary"
            value={polSummary}
            onChange={(e) => setPolSummary(e.target.value)}
            multiline
            minRows={3}
            required
          />
        </Box>
      </OwDialog>

      {/* Policy Lifecycle Confirm */}
      <OwConfirmDialog
        open={Boolean(policyTransition)}
        onClose={() => setPolicyTransition(null)}
        onConfirm={async () => {
          await policyMutation.mutateAsync();
        }}
        title={`Transition policy to ${policyTransition?.nextStatus ?? ''} (A59)`}
        description={
          policyTransition
            ? `Transition ${policyTransition.policy.version} (${policyTransition.policy.formId}) to ${policyTransition.nextStatus}.`
            : ''
        }
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        requireReason
        reasonLabel="Governance lifecycle reason"
        revisionLabel={
          policyTransition ? `Expected revision: ${policyTransition.policy.revision}` : undefined
        }
        loading={policyMutation.isPending}
      />

      {/* FM25 — Add Holiday / Office Closure */}
      <OwDialog
        open={Boolean(holidayCalendar)}
        onClose={() => setHolidayCalendar(null)}
        title="Add Serbia working calendar closure (FM25)"
        subtitle={holidayCalendar ? `${holidayCalendar.version} · ${holidayCalendar.timezone}` : undefined}
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setHolidayCalendar(null)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={calendarMutation.isPending}
              onClick={() => {
                if (!holidayCalendar) return;
                calendarMutation.mutate({
                  calendarId: holidayCalendar.calendarId,
                  action: 'ADD_HOLIDAY',
                  expectedRevision: holidayCalendar.revision,
                  holiday: {
                    date: holDate,
                    active: true,
                    labelEn: holLabelEn,
                    labelBn: holLabelBn || holLabelEn,
                    closureType: holType,
                    sourceReference: holSourceRef || 'Ministry of Labour Serbia Official Notice',
                  },
                });
              }}
            >
              Add closure
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {holError && <Alert severity="error">{holError}</Alert>}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
            <OwDateField
              id="fm25-hol-date"
              label="Closure date (F-0533)"
              value={holDate}
              onChange={(e) => setHolDate(e.target.value)}
              required
            />
            <OwSelectField
              id="fm25-hol-type"
              label="Closure type (K36)"
              value={holType}
              onChange={(val) => setHolType(val as 'PUBLIC' | 'OFFICE')}
              options={[
                { value: 'PUBLIC', label: 'Serbia Public Holiday' },
                { value: 'OFFICE', label: 'Belgrade Office Closure' },
              ]}
            />
          </Box>
          <OwTextField
            id="fm25-hol-en"
            label="Holiday label (English · K35)"
            value={holLabelEn}
            onChange={(e) => setHolLabelEn(e.target.value)}
            required
          />
          <OwTextField
            id="fm25-hol-bn"
            label="Holiday label (বাংলা · K35)"
            value={holLabelBn}
            onChange={(e) => setHolLabelBn(e.target.value)}
          />
          <OwTextField
            id="fm25-hol-src"
            label="Official source reference (K37)"
            value={holSourceRef}
            onChange={(e) => setHolSourceRef(e.target.value)}
            placeholder="e.g. Official Gazette RS 2026"
          />
        </Box>
      </OwDialog>

      {/* FM28 — Stage Reference Dataset */}
      <OwDialog
        open={refModalOpen}
        onClose={() => setRefModalOpen(false)}
        title="Stage verified reference dataset (FM28 / A64)"
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setRefModalOpen(false)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={refMutation.isPending}
              onClick={() =>
                refMutation.mutate({
                  code: refCode,
                  nameEn: refNameEn,
                  nameBn: refNameBn,
                  version: refVersion,
                  entryCount: Number(refEntries) || 1,
                  provenance: refProvenance,
                  effectiveDate: refEffectiveDate,
                  nextStatus: 'STAGED',
                })
              }
            >
              Stage dataset
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
            <OwTextField
              id="fm28-code"
              label="Dataset code"
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              placeholder="e.g. RS_MUNICIPALITIES"
              required
            />
            <OwTextField
              id="fm28-ver"
              label="Version"
              value={refVersion}
              onChange={(e) => setRefVersion(e.target.value)}
              required
            />
          </Box>
          <OwTextField
            id="fm28-en"
            label="Dataset name (English)"
            value={refNameEn}
            onChange={(e) => setRefNameEn(e.target.value)}
            required
          />
          <OwTextField
            id="fm28-bn"
            label="Dataset name (বাংলা)"
            value={refNameBn}
            onChange={(e) => setRefNameBn(e.target.value)}
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
            <OwTextField
              id="fm28-entries"
              label="Entry count"
              type="number"
              value={refEntries}
              onChange={(e) => setRefEntries(e.target.value)}
            />
            <OwDateField
              id="fm28-effective"
              label="Effective date"
              value={refEffectiveDate}
              onChange={(e) => setRefEffectiveDate(e.target.value)}
            />
          </Box>
          <OwTextField
            id="fm28-provenance"
            label="Verified provenance source"
            value={refProvenance}
            onChange={(e) => setRefProvenance(e.target.value)}
            placeholder="e.g. Statistical Office of the Republic of Serbia"
            required
          />
        </Box>
      </OwDialog>

      {/* FM29 — Create / Edit Bilingual CMS Article */}
      <OwDialog
        open={cmsModalOpen}
        onClose={() => setCmsModalOpen(false)}
        title={editingArticle ? 'Edit bilingual article (FM29 / A63)' : 'Create bilingual article (FM29 / A63)'}
        subtitle="Publishing requires complete English and Bengali title and body content."
        size="review"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setCmsModalOpen(false)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={contentMutation.isPending}
              onClick={() =>
                contentMutation.mutate({
                  contentId: editingArticle?.contentId,
                  slug: cmsSlug,
                  titleEn: cmsTitleEn,
                  titleBn: cmsTitleBn,
                  bodyEn: cmsBodyEn,
                  bodyBn: cmsBodyBn,
                  category: cmsCategory,
                  sourceUrl: cmsSourceUrl,
                  nextStatus: cmsStatus,
                })
              }
            >
              Save bilingual article
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {cmsError && <Alert severity="error">{cmsError}</Alert>}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr 1fr' }, gap: '20px' }}>
            <OwTextField
              id="fm29-slug"
              label="URL slug"
              value={cmsSlug}
              onChange={(e) => setCmsSlug(e.target.value)}
              disabled={Boolean(editingArticle)}
              placeholder="serbia-worker-helpline"
              required
            />
            <OwTextField
              id="fm29-category"
              label="Category"
              value={cmsCategory}
              onChange={(e) => setCmsCategory(e.target.value)}
            />
            <OwSelectField
              id="fm29-status"
              label="Lifecycle status"
              value={cmsStatus}
              onChange={(val) => setCmsStatus(val as ContentLifecycleStatus)}
              options={[
                { value: 'DRAFT', label: 'DRAFT' },
                { value: 'PUBLISHED', label: 'PUBLISHED' },
                { value: 'ARCHIVED', label: 'ARCHIVED' },
              ]}
            />
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 4 }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <OwTextField
                id="fm29-title-en"
                label="English title"
                value={cmsTitleEn}
                onChange={(e) => setCmsTitleEn(e.target.value)}
                required
              />
              <OwTextField
                id="fm29-body-en"
                label="English article body"
                value={cmsBodyEn}
                onChange={(e) => setCmsBodyEn(e.target.value)}
                multiline
                minRows={5}
                required
              />
            </Box>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <OwTextField
                id="fm29-title-bn"
                label="বাংলা শিরোনাম"
                value={cmsTitleBn}
                onChange={(e) => setCmsTitleBn(e.target.value)}
                required
              />
              <OwTextField
                id="fm29-body-bn"
                label="বাংলা বিবরণ"
                value={cmsBodyBn}
                onChange={(e) => setCmsBodyBn(e.target.value)}
                multiline
                minRows={5}
                required
              />
            </Box>
          </Box>
          <OwTextField
            id="fm29-source-url"
            label="Official source URL (optional)"
            value={cmsSourceUrl}
            onChange={(e) => setCmsSourceUrl(e.target.value)}
          />
        </Box>
      </OwDialog>

      {/* FM29 — Bilingual Article Preview Drawer */}
      <OwDrawer
        open={Boolean(previewArticle)}
        onClose={() => setPreviewArticle(null)}
        title={previewArticle?.titleEn ?? 'Article preview'}
        subtitle={
          previewArticle ? `${previewArticle.slug} · v${previewArticle.version} · ${previewArticle.status}` : undefined
        }
        width={720}
      >
        {previewArticle && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <Box>
              <Typography variant="subtitle2" sx={{ color: OW09_COLORS.primary, mb: 1 }}>
                English preview
              </Typography>
              <Typography variant="h3" sx={{ mb: 1.5 }}>
                {previewArticle.titleEn}
              </Typography>
              <Typography variant="body1">{previewArticle.bodyEn}</Typography>
            </Box>
            <Divider />
            <Box>
              <Typography variant="subtitle2" sx={{ color: OW09_COLORS.primary, mb: 1 }}>
                বাংলা প্রিভিউ
              </Typography>
              <Typography variant="h3" sx={{ mb: 1.5 }}>
                {previewArticle.titleBn}
              </Typography>
              <Typography variant="body1">{previewArticle.bodyBn}</Typography>
            </Box>
            {previewArticle.sourceUrl && (
              <Typography variant="body2">Source: {previewArticle.sourceUrl}</Typography>
            )}
          </Box>
        )}
      </OwDrawer>
    </Box>
  );
};

import React, { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import type {
  DecisionOutcome,
  InspectionCriterionRecord,
  SiteRecord,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwEmptyState } from '../../design-system/components/OwEmptyState';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { OwCaseSummaryHeader } from '../../shared/case-components/OwCaseSummaryHeader';
import {
  OwDocumentPreview,
  type DocumentPreviewMetadata,
} from '../../shared/documents/OwDocumentPreview';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import { getAgingLabel, getAgingTone } from './SerbiaDashboardPage';
import { SerbiaInspectionPanel } from './SerbiaInspectionPanel';

/**
 * SC27-SC39 — Unified Serbia Office Case Workspace:
 * Case & Sites (SC28), 30-Criterion Inspection (SC30-SC34), Decision & Veto (SC36-SC37),
 * Canonical Report Preview/Release/Withdraw (SC38), and 6-Recipient Distribution (SC39).
 */
export const SerbiaCaseDetailPage: React.FC = () => {
  const { caseId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t, locale, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();

  const [activeTab, setActiveTab] = useState(0);
  const [criteriaDraft, setCriteriaDraft] = useState<InspectionCriterionRecord[]>([]);
  const [decisionOutcome, setDecisionOutcome] = useState<DecisionOutcome>('APPROVED');
  const [decisionReason, setDecisionReason] = useState('');
  const [explanationEn, setExplanationEn] = useState('');
  const [explanationBn, setExplanationBn] = useState('');

  const [vetoOpen, setVetoOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [reinspectOpen, setReinspectOpen] = useState(false);
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [siteType, setSiteType] = useState<SiteRecord['siteType']>('WORKPLACE');
  const [siteAddress, setSiteAddress] = useState('');
  const [siteMunicipality, setSiteMunicipality] = useState('');
  const [siteCapacity, setSiteCapacity] = useState('24');
  const [siteAccess, setSiteAccess] = useState<SiteRecord['accessStatus']>('CONFIRMED');
  const [siteError, setSiteError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocumentPreviewMetadata | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['serbia-case', caseId],
    queryFn: () => adminApi.getSerbiaCase(caseId),
    enabled: Boolean(caseId),
  });

  const record = data?.data;

  useEffect(() => {
    if (record) {
      setCriteriaDraft(record.inspectionCriteria);
      if (record.decisionOutcome) {
        setDecisionOutcome(record.decisionOutcome);
      }
      setDecisionReason(record.decisionReason);
      setExplanationEn(record.reportPublishableExplanationEn);
      setExplanationBn(record.reportPublishableExplanationBn);
    }
  }, [record]);

  const saveInspectionMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.saveInspectionCriteria({
        caseId: record.caseId,
        expectedRevision: record.revision,
        criteria: criteriaDraft,
        actor: session,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['serbia-case', caseId] });
      notify('Inspection criteria draft saved (A38).', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Save failed.', 'error'),
  });

  const lockInspectionMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.lockInspection({
        caseId: record.caseId,
        expectedRevision: record.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['serbia-case', caseId] });
      queryClient.invalidateQueries({ queryKey: ['serbia-queue'] });
      notify('Inspection locked (A40). Ready for individual decision.', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Lock failed.', 'error'),
  });

  const addSiteMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.addSerbiaSiteRecord({
        caseId: record.caseId,
        expectedRevision: record.revision,
        siteType,
        address: siteAddress,
        municipality: siteMunicipality,
        capacityCount: Number(siteCapacity),
        accessStatus: siteAccess,
        actor: session,
      });
    },
    onSuccess: () => {
      setSiteModalOpen(false);
      setSiteAddress('');
      setSiteMunicipality('');
      setSiteError(null);
      queryClient.invalidateQueries({ queryKey: ['serbia-case', caseId] });
      notify('Separate versioned site record added (A35).', 'success');
    },
    onError: (err) => setSiteError(err instanceof Error ? err.message : 'Unable to add site.'),
  });

  const reinspectMutation = useMutation({
    mutationFn: (reason: string) => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.initiateReinspection({
        caseId: record.caseId,
        expectedRevision: record.revision,
        reason,
        actor: session,
      });
    },
    onSuccess: () => {
      setReinspectOpen(false);
      queryClient.invalidateQueries({ queryKey: ['serbia-case', caseId] });
      queryClient.invalidateQueries({ queryKey: ['serbia-queue'] });
      notify('Authorized reinspection attempt opened (A41).', 'info');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Reinspection failed.', 'error'),
  });

  const decisionMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.submitSerbiaDecision({
        caseId: record.caseId,
        expectedRevision: record.revision,
        outcome: decisionOutcome,
        reason: decisionReason,
        explanationEn,
        explanationBn,
        actor: session,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['serbia-case', caseId] });
      queryClient.invalidateQueries({ queryKey: ['serbia-queue'] });
      notify('Individual case decision committed (A42 / FM20).', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Decision failed.', 'error'),
  });

  const vetoMutation = useMutation({
    mutationFn: (reason: string) => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.vetoAutoApproval({
        caseId: record.caseId,
        reason,
        actor: session,
      });
    },
    onSuccess: () => {
      setVetoOpen(false);
      queryClient.invalidateQueries({ queryKey: ['serbia-case', caseId] });
      notify('Automated positive-only evaluation vetoed (A44).', 'info');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Veto failed.', 'error'),
  });

  const reportReleaseMutation = useMutation({
    mutationFn: (params: { release: boolean; reason: string }) => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.setReportReleaseState({
        caseId: record.caseId,
        release: params.release,
        reason: params.reason,
        actor: session,
      });
    },
    onSuccess: (_res, vars) => {
      setWithdrawOpen(false);
      queryClient.invalidateQueries({ queryKey: ['serbia-case', caseId] });
      queryClient.invalidateQueries({ queryKey: ['serbia-queue'] });
      notify(
        vars.release
          ? 'Canonical verification report released (A47).'
          : 'Released report withdrawn (A48).',
        'success',
      );
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Report action failed.', 'error'),
  });

  const retryDeliveryMutation = useMutation({
    mutationFn: (deliveryId: string) => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.retryReportDistribution({
        caseId: record.caseId,
        deliveryId,
        actor: session,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['serbia-case', caseId] });
      notify('Eligible failed delivery queued for retry (A52).', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Retry failed.', 'error'),
  });

  if (isLoading) {
    return (
      <OwSurfaceCard>
        <Typography variant="body1">Loading Serbia verification case...</Typography>
      </OwSurfaceCard>
    );
  }

  if (error || !record) {
    return (
      <OwSurfaceCard>
        <OwEmptyState
          variant="error"
          title={error instanceof Error ? error.message : 'Serbia case could not be loaded.'}
          actionLabel={t('retry')}
          onAction={() => refetch()}
        />
      </OwSurfaceCard>
    );
  }

  const canEditInspection =
    canPerformAction({
      session,
      action: 'RS_EDIT_INSPECTION',
      requiredOffice: 'RS',
      recordAllowedActions: record.allowedActions,
    }) || session?.authorizedRoles.includes('RS_INSPECTOR');

  const canLockInspection =
    canPerformAction({
      session,
      action: 'RS_LOCK_INSPECTION',
      requiredOffice: 'RS',
      recordAllowedActions: record.allowedActions,
    }) || session?.authorizedRoles.includes('RS_LEAD');

  const canDecide =
    canPerformAction({
      session,
      action: 'RS_SUBMIT_DECISION',
      requiredOffice: 'RS',
      recordAllowedActions: record.allowedActions,
    }) || session?.authorizedRoles.includes('RS_DECIDER');

  const canRelease =
    canPerformAction({
      session,
      action: 'RS_RELEASE_REPORT',
      requiredOffice: 'RS',
      recordAllowedActions: record.allowedActions,
    }) || session?.authorizedRoles.includes('RS_RELEASER');

  const openReportPreview = () => {
    setPreviewDoc({
      documentId: record.reportReference ?? `DRAFT-${record.clientReference}`,
      title: `Canonical verification report — ${record.clientReference}`,
      documentType: 'Ten-section EN/BN verification artifact (SC38)',
      versionLabel: `Report v${record.reportVersion || 1} · Inspection attempt #${record.inspectionAttempt}`,
      verificationLabel: record.reportReleased ? 'Released' : 'Private draft preview',
      verificationTone: record.reportReleased ? 'success' : 'warning',
      contentHash: record.reportContentHash ?? 'Pending server render digest',
      issuedAt: record.decisionCommittedAt
        ? formatDateTime(record.decisionCommittedAt, 'Europe/Belgrade')
        : undefined,
      canDownload: record.reportReleased,
      sections: [
        {
          heading: '01. Case & Applicant Identity',
          body: `Client reference: ${record.clientReference}\nApplicant: ${record.applicantName}\nApplication version: ${record.applicationVersion}`,
        },
        {
          heading: '02. Verified Serbian Employer vs Submitting Company',
          body: `Verified Serbian employer: ${record.verifiedEmployerName ?? 'Unlinked'} (${record.verifiedEmployerRegistryCode ?? 'N/A'})\nSubmitting company (separate): ${record.submittingCompanyName ?? 'Individual applicant'}`,
        },
        {
          heading: '03–08. Three-Area Inspection Summary (30 Pinned Criteria)',
          body: `Employer (10), Workplace (10), and Accommodation (10) criteria evaluated. Locked state: ${record.inspectionLocked ? 'Locked' : 'Draft'}.`,
        },
        {
          heading: '09. Publishable Explanation (English)',
          body: record.reportPublishableExplanationEn || 'Pending decision explanation.',
        },
        {
          heading: '10. Publishable Explanation (বাংলা)',
          body: record.reportPublishableExplanationBn || 'সিদ্ধান্তের ব্যাখ্যা অপেক্ষমাণ।',
        },
      ],
    });
  };

  return (
    <Box>
      <OwPageHeader
        title={record.clientReference}
        subtitle={`Serbia Office verification case · ${getAgingLabel(record.agingBand, record.ageDays, locale)}`}
        backLabel={t('back')}
        onBack={() => navigate('/serbia')}
        breadcrumbs={[
          { label: t('workspaceSerbia'), to: '/serbia' },
          { label: t('navRsDashboard'), to: '/serbia' },
          { label: record.clientReference },
        ]}
        actions={
          <OwStatusChip
            label={getAgingLabel(record.agingBand, record.ageDays, locale)}
            tone={getAgingTone(record.agingBand)}
          />
        }
      />

      <OwCaseSummaryHeader
        caseReference={record.clientReference}
        applicantName={record.applicantName}
        applicationVersion={record.applicationVersion}
        revision={record.revision}
        sourceLabel={formatStatusLabel(record.source, locale)}
        statusLabel={formatStatusLabel(record.status, locale)}
        statusTone={record.status === 'REPORT_RELEASED' ? 'success' : 'neutral'}
        submittingCompanyName={record.submittingCompanyName}
        verifiedEmployerName={record.verifiedEmployerName}
        verifiedEmployerRegistryCode={record.verifiedEmployerRegistryCode}
        labels={{
          version: t('labelVersion'),
          source: t('labelSource'),
          submittingCompany: t('labelSubmittingCompany'),
          verifiedEmployer: t('labelVerifiedEmployer'),
          notApplicable: t('labelNotApplicable'),
          unlinked: t('labelUnlinked'),
        }}
      />

      <Box sx={{ borderBottom: `1px solid ${OW09_COLORS.border}`, mb: 5 }}>
        <Tabs
          value={activeTab}
          onChange={(_e, val) => setActiveTab(val)}
          variant="scrollable"
          scrollButtons="auto"
          aria-label="Serbia case sections"
        >
          <Tab label={t('rsTabCaseSites')} />
          <Tab label={t('rsTabInspection')} />
          <Tab label={t('rsTabDecision')} />
          <Tab label={t('rsTabReport')} />
        </Tabs>
      </Box>

      {/* Tab 0: SC28 Separate Workplace & Accommodation Sites */}
      {activeTab === 0 && (
        <OwSurfaceCard
          title="Workplace and accommodation site records (SC28 / A35–A36)"
          subtitle="Workplace and accommodation sites are maintained as separate versioned records and cannot be overwritten after inspection lock."
          headerActions={
            !record.inspectionLocked && Boolean(canLockInspection) ? (
              <OwButton
                intent="secondary"
                onClick={() => {
                  setSiteError(null);
                  setSiteModalOpen(true);
                }}
              >
                {t('rsAddSiteAction')} (A35)
              </OwButton>
            ) : undefined
          }
        >
          {record.sites.length === 0 ? (
            <Typography variant="body2">
              No site records created yet. Link a verified employer before registering sites.
            </Typography>
          ) : (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
                gap: 4,
              }}
            >
              {record.sites.map((site) => (
                <Box
                  key={site.siteId}
                  sx={{
                    p: 4,
                    borderRadius: `${OW09_RADIUS.control}px`,
                    border: `1px solid ${OW09_COLORS.borderSubtle}`,
                    backgroundColor: OW09_COLORS.surfaceSubtle,
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 2,
                      mb: 2,
                    }}
                  >
                    <Typography variant="subtitle1">{formatStatusLabel(site.siteType, locale)}</Typography>
                    <OwStatusChip
                      label={site.lockedByInspection ? `v${site.version} · Locked` : `v${site.version}`}
                      tone={site.lockedByInspection ? 'success' : 'neutral'}
                      size="compact"
                    />
                  </Box>
                  <Typography variant="body1">{site.address}</Typography>
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    Municipality: {site.municipality} · Capacity: {site.capacityCount}
                  </Typography>
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    FM19 Access status: {site.accessStatus}
                  </Typography>
                </Box>
              ))}
            </Box>
          )}
        </OwSurfaceCard>
      )}

      {/* Tab 1: SC30-SC34 30-Criterion 3-Area Inspection */}
      {activeTab === 1 && (
        <SerbiaInspectionPanel
          criteria={criteriaDraft}
          locked={record.inspectionLocked}
          attemptNumber={record.inspectionAttempt}
          canEdit={Boolean(canEditInspection)}
          canLock={Boolean(canLockInspection)}
          canReinspect={Boolean(canLockInspection)}
          saving={saveInspectionMutation.isPending}
          locking={lockInspectionMutation.isPending}
          onChangeCriteria={setCriteriaDraft}
          onSaveDraft={() => saveInspectionMutation.mutate()}
          onLockInspection={() => lockInspectionMutation.mutate()}
          onRequestReinspection={() => setReinspectOpen(true)}
        />
      )}

      {/* Tab 2: SC36 Decision & SC37 Positive-Only Automated Evaluation Veto */}
      {activeTab === 2 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <OwSurfaceCard
            title="Optional automated approval evaluation (SC37 / A69 / A44)"
            subtitle="Manual decision is the default. Positive-only automation never performs automatic rejection."
          >
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 3,
              }}
            >
              <Box>
                <Typography variant="subtitle1">
                  Rule version: {record.autoApprovalRuleVersion}
                </Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  {record.autoApprovalVetoed
                    ? `Vetoed: ${record.autoApprovalVetoReason}`
                    : record.autoApprovalEligible
                      ? 'Server evaluation flagged positive-only eligibility (private simulation scope).'
                      : 'Not eligible for automated positive evaluation; manual review required.'}
                </Typography>
              </Box>
              {record.autoApprovalEligible && !record.autoApprovalVetoed && (
                <OwButton intent="danger" onClick={() => setVetoOpen(true)}>
                  {t('rsVetoAutoApproval')} (A44)
                </OwButton>
              )}
            </Box>
          </OwSurfaceCard>

          <OwSurfaceCard
            title="Individual case decision (SC36 / FM20 / A42)"
            subtitle="Decisions are bound to this single case and locked inspection version. Blanket employer approval is prohibited."
          >
            {!record.inspectionLocked ? (
              <Alert severity="warning">
                Lock the 30-criterion inspection attempt (A40) before submitting a decision.
              </Alert>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <OwSelectField
                  id="fm20-decision-outcome"
                  label="Decision result"
                  value={decisionOutcome}
                  onChange={(val) => setDecisionOutcome(val as DecisionOutcome)}
                  disabled={!canDecide}
                  options={[
                    { value: 'APPROVED', label: 'Approved (Private verification)' },
                    { value: 'NOT_APPROVED', label: 'Not approved' },
                    {
                      value: 'ADDITIONAL_EVIDENCE_REQUIRED',
                      label: 'Additional evidence required',
                    },
                  ]}
                />
                <OwTextField
                  id="fm20-internal-reason"
                  label="Mandatory internal decision reason"
                  value={decisionReason}
                  onChange={(e) => setDecisionReason(e.target.value)}
                  required
                  multiline
                  minRows={3}
                  readOnly={!canDecide}
                />
                <OwTextField
                  id="fm21-explanation-en"
                  label="FM21 — Safe publishable explanation (English)"
                  value={explanationEn}
                  onChange={(e) => setExplanationEn(e.target.value)}
                  multiline
                  minRows={2}
                  readOnly={!canDecide}
                />
                <OwTextField
                  id="fm21-explanation-bn"
                  label="FM21 — নিরাপদ প্রকাশযোগ্য ব্যাখ্যা (বাংলা)"
                  value={explanationBn}
                  onChange={(e) => setExplanationBn(e.target.value)}
                  multiline
                  minRows={2}
                  readOnly={!canDecide}
                />
                {canDecide && (
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <OwButton
                      intent="primary"
                      loading={decisionMutation.isPending}
                      onClick={() => decisionMutation.mutate()}
                    >
                      {t('rsSubmitDecision')} (A42)
                    </OwButton>
                  </Box>
                )}
              </Box>
            )}
          </OwSurfaceCard>
        </Box>
      )}

      {/* Tab 3: SC38 Canonical Report & SC39 Six-Recipient Distribution */}
      {activeTab === 3 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <OwSurfaceCard
            title="Canonical EN/BN verification report (SC38 / A45–A48)"
            subtitle="Decision and release are separate authorized stages. Frontend PDFs never substitute for server-rendered artifacts."
          >
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 3,
              }}
            >
              <Box>
                <Typography variant="subtitle1" className="tabular-nums">
                  {record.reportReference ?? 'Pending decision commit'}
                </Typography>
                <Typography variant="body2" className="tabular-nums" sx={{ mt: 0.5 }}>
                  Content hash: {record.reportContentHash ?? 'Not rendered yet'}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                <OwButton intent="secondary" onClick={openReportPreview}>
                  {t('rsPreviewReport')}
                </OwButton>
                {canRelease && record.decisionOutcome && !record.reportReleased && (
                  <OwButton
                    intent="primary"
                    loading={reportReleaseMutation.isPending}
                    onClick={() =>
                      reportReleaseMutation.mutate({ release: true, reason: 'Authorized release' })
                    }
                  >
                    {t('rsReleaseReport')} (A47)
                  </OwButton>
                )}
                {canRelease && record.reportReleased && (
                  <OwButton intent="danger" onClick={() => setWithdrawOpen(true)}>
                    {t('rsWithdrawReport')} (A48)
                  </OwButton>
                )}
              </Box>
            </Box>
          </OwSurfaceCard>

          <OwSurfaceCard
            title="Six-category report distribution (SC39 / A51–A52)"
            subtitle="Government recipient channels (Ministry, BMET, Embassy Rome) are simulated only."
          >
            {record.distributions.length === 0 ? (
              <Typography variant="body2">
                Distribution ledger will populate once a decision report is rendered.
              </Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
                {record.distributions.map((dist) => (
                  <Box
                    key={dist.deliveryId}
                    sx={{
                      p: 3.5,
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px solid ${OW09_COLORS.borderSubtle}`,
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 2,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle1">
                        {formatStatusLabel(dist.recipientCategory, locale)}
                        {dist.simulatedChannel ? ' (Simulated channel)' : ''}
                      </Typography>
                      <Typography variant="body2" className="tabular-nums">
                        Report v{dist.reportVersion} ·{' '}
                        {formatDateTime(dist.updatedAt, 'Europe/Belgrade')}
                        {dist.failureReason ? ` · ${dist.failureReason}` : ''}
                      </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <OwStatusChip
                        label={formatStatusLabel(dist.status, locale)}
                        tone={
                          dist.status === 'DELIVERED_SIMULATED'
                            ? 'success'
                            : dist.status === 'FAILED'
                              ? 'danger'
                              : 'neutral'
                        }
                        size="compact"
                      />
                      {dist.status === 'FAILED' && (
                        <OwButton
                          intent="secondary"
                          loading={retryDeliveryMutation.isPending}
                          onClick={() => retryDeliveryMutation.mutate(dist.deliveryId)}
                        >
                          {t('rsRetryDelivery')}
                        </OwButton>
                      )}
                    </Box>
                  </Box>
                ))}
              </Box>
            )}
          </OwSurfaceCard>
        </Box>
      )}

      <OwConfirmDialog
        open={vetoOpen}
        onClose={() => setVetoOpen(false)}
        onConfirm={async (reason) => {
          await vetoMutation.mutateAsync(reason);
        }}
        title={t('rsVetoAutoApproval')}
        description="Vetoing automated positive evaluation returns this case exclusively to manual decision."
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        intent="danger"
        requireReason
        reasonLabel="Mandatory veto reason (A44)"
        loading={vetoMutation.isPending}
      />

      <OwConfirmDialog
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        onConfirm={async (reason) => {
          await reportReleaseMutation.mutateAsync({ release: false, reason });
        }}
        title={t('rsWithdrawReport')}
        description="Withdrawing a released report updates Citizen access immediately and records an audit event."
        confirmLabel={t('rsWithdrawReport')}
        cancelLabel={t('cancel')}
        intent="danger"
        requireReason
        reasonLabel="Mandatory withdrawal reason (A48)"
        loading={reportReleaseMutation.isPending}
      />

      <OwConfirmDialog
        open={reinspectOpen}
        onClose={() => setReinspectOpen(false)}
        onConfirm={async (reason) => {
          await reinspectMutation.mutateAsync(reason);
        }}
        title={`${t('rsStartReinspection')} (A41)`}
        description="Opening a reinspection creates a new numbered inspection attempt while preserving prior locked findings in the audit ledger."
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        requireReason
        reasonLabel="Mandatory reinspection reason (A41)"
        revisionLabel={`Expected record revision: ${record.revision}`}
        loading={reinspectMutation.isPending}
      />

      <OwDialog
        open={siteModalOpen}
        onClose={() => setSiteModalOpen(false)}
        title={`${t('rsAddSiteAction')} (A35 / SC28)`}
        subtitle={`${record.clientReference} · Workplace and accommodation records remain strictly separate`}
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setSiteModalOpen(false)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={addSiteMutation.isPending}
              onClick={() => addSiteMutation.mutate()}
            >
              {t('submit')}
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {siteError && <Alert severity="error">{siteError}</Alert>}
          <OwSelectField
            id="a35-site-type"
            label="Site category"
            value={siteType}
            onChange={(val) => setSiteType(val as SiteRecord['siteType'])}
            required
            options={[
              { value: 'WORKPLACE', label: 'Workplace site' },
              { value: 'ACCOMMODATION', label: 'Accommodation site' },
            ]}
          />
          <OwTextField
            id="a35-site-address"
            label="Street address"
            value={siteAddress}
            onChange={(e) => setSiteAddress(e.target.value)}
            placeholder="e.g. Industrijska zona bb, Hall 4"
            required
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 3 }}>
            <OwTextField
              id="a35-site-municipality"
              label="Municipality"
              value={siteMunicipality}
              onChange={(e) => setSiteMunicipality(e.target.value)}
              placeholder="e.g. Pančevo"
              required
            />
            <OwTextField
              id="a35-site-capacity"
              label="Recorded capacity"
              type="number"
              value={siteCapacity}
              onChange={(e) => setSiteCapacity(e.target.value)}
              required
            />
          </Box>
          <OwSelectField
            id="a35-site-access"
            label="FM19 — Site access status"
            value={siteAccess}
            onChange={(val) => setSiteAccess(val as SiteRecord['accessStatus'])}
            options={[
              { value: 'CONFIRMED', label: 'Confirmed access' },
              { value: 'UNCONFIRMED', label: 'Unconfirmed' },
              { value: 'DENIED', label: 'Access denied (non-passing)' },
            ]}
          />
        </Box>
      </OwDialog>

      <OwDocumentPreview
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        document={previewDoc}
        onDownload={(docId) => notify(`Downloaded authorized artifact ${docId}.`, 'info')}
      />
    </Box>
  );
};

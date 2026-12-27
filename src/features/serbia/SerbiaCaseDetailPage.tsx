import React, { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import AssignmentRoundedIcon from '@mui/icons-material/AssignmentRounded';
import BusinessCenterRoundedIcon from '@mui/icons-material/BusinessCenterRounded';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import GavelRoundedIcon from '@mui/icons-material/GavelRounded';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import VerifiedUserRoundedIcon from '@mui/icons-material/VerifiedUserRounded';
import ViewSidebarRoundedIcon from '@mui/icons-material/ViewSidebarRounded';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { OfficeAssignmentPanel } from '../office/OfficeAssignmentPanel';
import { OfficeFinalReview } from './OfficeFinalReview';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type {
  DecisionOutcome,
  FinalCheckerAction,
  InspectionAreaId,
  InspectionCriterionRecord,
  InspectionEvidenceBundle,
  InspectionHeaderRecord,
  SerbiaDutyCode,
  SiteAccessResult,
  SiteRecord,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwEmptyState } from '../../design-system/components/OwEmptyState';
import { OwNextActionBanner } from '../../design-system/components/OwNextActionBanner';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwStudioGuidePanel } from '../../design-system/components/OwStudioGuidePanel';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { OW09_VAR } from '../../design-system/tokens/workspaceThemes';
import { OwCaseSummaryHeader } from '../../shared/case-components/OwCaseSummaryHeader';
import {
  OwDocumentPreview,
  type DocumentPreviewMetadata,
} from '../../shared/documents/OwDocumentPreview';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwDateField } from '../../shared/forms/OwDateField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import { getAgingLabel, getAgingTone } from './SerbiaDashboardPage';
import { SerbiaInspectionPanel } from './SerbiaInspectionPanel';

const RS_STAFF_ROSTER = [
  { id: 'stf-rs-insp-03', name: 'Marko Petrovic' },
  { id: 'stf-rs-decider-05', name: 'Jelena Nikolic' },
  { id: 'stf-bd-lead-01', name: 'Farhana Rahman' },
];

/**
 * SC27–SC39 — Unified Serbia Office Case Workspace (ADM-34–ADM-60):
 * Transfer Receipt (A30), Duty Assignment (A33), Start Processing (A34), Employer Linking (A32),
 * Versioned Sites & Revisions (A35/A84), Evidence Requests & Resolution (A26/A28),
 * 30-Criterion Inspection + FM19 Access + FM18 Uploads (A37–A41),
 * Decision & Veto (A42/A44), Canonical Report Render/Preview/Release/Withdraw (A45–A48),
 * and 6-Category Distribution Ledger & Retry (A51–A52).
 */
export const SerbiaCaseDetailPage: React.FC = () => {
  const { session } = useAuth();
  return adminApi.isOfficeConnected() && (session?.activeRole === 'RS_DECIDER' || session?.activeRole === 'RS_FINAL')
    ? <OfficeFinalReview /> : <SerbiaCaseDetailLegacy />;
};

const SerbiaCaseDetailLegacy: React.FC = () => {
  const { caseId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t, locale, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();

  const [activeTab, setActiveTab] = useState(0);
  const [criteriaDraft, setCriteriaDraft] = useState<InspectionCriterionRecord[]>([]);
  const [headerDraft, setHeaderDraft] = useState<InspectionHeaderRecord>({
    workplaceSiteId: '',
    accommodationSiteId: '',
    inspectionDate: '',
    locationSummary: '',
    employerCheckId: '',
  });
  const [evidenceDraft, setEvidenceDraft] = useState<InspectionEvidenceBundle>({
    workplacePhotos: [],
    accommodationPhotos: [],
    findingsSummary: '',
    reportFile: null,
    inspectionComments: '',
    attachment1: null,
    attachment2: null,
  });

  const [decisionOutcome, setDecisionOutcome] = useState<DecisionOutcome>('APPROVED');
  const [verificationResultLabel, setVerificationResultLabel] = useState('Verified Satisfactory');
  const [decisionReason, setDecisionReason] = useState('');
  const [explanationEn, setExplanationEn] = useState('');
  const [explanationBn, setExplanationBn] = useState('');

  // OW14 Final Checker & separate referral state
  const [finalAction, setFinalAction] = useState<FinalCheckerAction>('ACCEPT');
  const [finalComment, setFinalComment] = useState('');
  const [finalPendingOptionId, setFinalPendingOptionId] = useState('');
  const [referralReason, setReferralReason] = useState('');

  // Dialog states
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [reinspectOpen, setReinspectOpen] = useState(false);

  // Duty assignment modal (A33 / FM14)
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignDuty, setAssignDuty] = useState<SerbiaDutyCode>('RS_INSPECTOR');
  const [assignStaffId, setAssignStaffId] = useState('stf-rs-insp-03');
  const [assignReason, setAssignReason] = useState('');

  // Site create / revise modal (A35 / A84)
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [revisingSite, setRevisingSite] = useState<SiteRecord | null>(null);
  const [siteType, setSiteType] = useState<SiteRecord['siteType']>('WORKPLACE');
  const [siteAddress, setSiteAddress] = useState('');
  const [siteMunicipality, setSiteMunicipality] = useState('');
  const [siteCapacity, setSiteCapacity] = useState('24');
  const [siteProvenance, setSiteProvenance] = useState('Employer Contract Annex');
  const [siteAccess, setSiteAccess] = useState<SiteRecord['accessStatus']>('CONFIRMED');
  const [siteError, setSiteError] = useState<string | null>(null);

  // Serbia Evidence Request & Resolution (A26 / A28)
  const [reqOpen, setReqOpen] = useState(false);
  const [reqCategory, setReqCategory] = useState('Workplace safety annex');
  const [reqDueDate, setReqDueDate] = useState('');
  const [reqNote, setReqNote] = useState('');
  const [resolvingReqId, setResolvingReqId] = useState<string | null>(null);
  const [resolveDisposition, setResolveDisposition] = useState<'ACCEPTED' | 'FOLLOW_UP_REQUIRED'>(
    'ACCEPTED',
  );
  const [resolveReason, setResolveReason] = useState('');

  const [previewDoc, setPreviewDoc] = useState<DocumentPreviewMetadata | null>(null);
  const [guideOpen, setGuideOpen] = useState(true);
  const [mobileGuideOpen, setMobileGuideOpen] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'case', caseId),
    queryFn: () => adminApi.getSerbiaCase(caseId),
    enabled: Boolean(session) && Boolean(caseId),
  });

  const record = data?.data;

  useEffect(() => {
    if (record) {
      setCriteriaDraft(record.inspectionCriteria);
      setHeaderDraft(record.inspectionHeader);
      setEvidenceDraft(record.inspectionEvidence);
      if (record.decisionOutcome) {
        setDecisionOutcome(record.decisionOutcome);
      }
      if (record.verificationResultLabel) {
        setVerificationResultLabel(record.verificationResultLabel);
      }
      setDecisionReason(record.decisionReason);
      setExplanationEn(record.reportPublishableExplanationEn);
      setExplanationBn(record.reportPublishableExplanationBn);
    }
  }, [record]);

  const { data: sitesQueryData } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'case-sites', caseId),
    queryFn: () => adminApi.listSerbiaCaseSites(caseId),
    enabled: Boolean(session) && Boolean(caseId) && activeTab === 0,
  });

  const { data: decisionContextData } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'decision-context', caseId),
    queryFn: () => adminApi.getDecisionContext(caseId),
    enabled: Boolean(session) && Boolean(caseId) && activeTab === 3,
  });

  const { data: distributionQueryData } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'case-distribution', caseId),
    queryFn: () => adminApi.getCaseDistribution(caseId),
    enabled: Boolean(session) && Boolean(caseId) && activeTab === 4,
  });

  const { data: pendingOptionsData } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'pending-duration-options'),
    queryFn: () => adminApi.getPendingDurationPolicyOptions(),
    enabled: Boolean(session) && activeTab === 3,
  });
  const activePendingOptions = (pendingOptionsData?.data ?? []).filter((o) => o.active);

  const invalidateCase = () => {
    queryClient.invalidateQueries({
      queryKey: createScopedQueryKey(session, 'serbia', 'case', caseId),
    });
    queryClient.invalidateQueries({
      queryKey: createScopedQueryKey(session, 'serbia', 'case-sites', caseId),
    });
    queryClient.invalidateQueries({
      queryKey: createScopedQueryKey(session, 'serbia', 'decision-context', caseId),
    });
    queryClient.invalidateQueries({
      queryKey: createScopedQueryKey(session, 'serbia', 'case-distribution', caseId),
    });
    queryClient.invalidateQueries({
      queryKey: createScopedQueryPrefix(session, 'serbia', 'queue'),
    });
  };

  const receiveMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing context');
      return adminApi.receiveSerbiaTransfer({
        caseId: record.caseId,
        transferId: record.transferId,
        expectedRevision: record.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateCase();
      notify('Transfer receipt acknowledged.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const startProcessingMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing context');
      return adminApi.startSerbiaProcessing({
        caseId: record.caseId,
        expectedRevision: record.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateCase();
      notify('Serbia case processing started.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const assignDutyMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing context');
      const staff = RS_STAFF_ROSTER.find((s) => s.id === assignStaffId) ?? RS_STAFF_ROSTER[0];
      return adminApi.assignSerbiaDuty({
        caseId: record.caseId,
        duty: assignDuty,
        staffId: staff.id,
        staffName: staff.name,
        reason: assignReason,
        expectedRevision: record.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      setAssignOpen(false);
      setAssignReason('');
      invalidateCase();
      notify('Serbia officer duty assigned.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const saveInspectionMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.saveInspectionCriteria({
        caseId: record.caseId,
        attemptId: record.inspectionAttemptId,
        expectedRevision: record.revision,
        header: headerDraft,
        criteria: criteriaDraft,
        evidence: evidenceDraft,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateCase();
      notify('Inspection header, 30 criteria, and evidence draft saved.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const recordAccessMutation = useMutation({
    mutationFn: (evt: {
      area: InspectionAreaId;
      result: SiteAccessResult;
      actualVisitAt: string;
      note: string;
    }) => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.recordInspectionAccess({
        caseId: record.caseId,
        attemptId: record.inspectionAttemptId,
        area: evt.area,
        result: evt.result,
        actualVisitAt: evt.actualVisitAt,
        note: evt.note,
        expectedRevision: record.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateCase();
      notify('Site access event recorded.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const lockInspectionMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.lockInspection({
        caseId: record.caseId,
        attemptId: record.inspectionAttemptId,
        expectedRevision: record.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateCase();
      notify('Inspection locked. Ready for individual decision.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const saveSiteMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      if (revisingSite) {
        return adminApi.reviseSerbiaSiteRecord({
          caseId: record.caseId,
          siteId: revisingSite.siteId,
          address: siteAddress,
          municipality: siteMunicipality,
          capacityCount: Number(siteCapacity),
          provenance: siteProvenance,
          accessStatus: siteAccess,
          expectedRevision: record.revision,
          actor: session,
        });
      }
      return adminApi.addSerbiaSiteRecord({
        caseId: record.caseId,
        expectedRevision: record.revision,
        siteType,
        address: siteAddress,
        municipality: siteMunicipality,
        capacityCount: Number(siteCapacity),
        provenance: siteProvenance,
        accessStatus: siteAccess,
        actor: session,
      });
    },
    onSuccess: () => {
      setSiteModalOpen(false);
      setRevisingSite(null);
      setSiteAddress('');
      setSiteMunicipality('');
      setSiteError(null);
      invalidateCase();
      notify(
        revisingSite
          ? 'Successor site version created without modifying prior snapshot.'
          : 'Separate versioned site record added.',
        'success',
      );
    },
    onError: (err) => setSiteError(resolveLocalizedErrorMessage(err, t)),
  });

  const issueRequestMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing context');
      return adminApi.issueEvidenceRequest({
        caseId: record.caseId,
        category: reqCategory,
        dueAt: reqDueDate || undefined,
        note: reqNote,
        office: 'RS',
        actor: session,
      });
    },
    onSuccess: () => {
      setReqOpen(false);
      setReqNote('');
      invalidateCase();
      notify('Evidence request issued.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const resolveRequestMutation = useMutation({
    mutationFn: () => {
      if (!record || !session || !resolvingReqId) throw new Error('Missing context');
      return adminApi.resolveEvidenceRequest({
        caseId: record.caseId,
        requestId: resolvingReqId,
        disposition: resolveDisposition,
        reason: resolveReason,
        office: 'RS',
        actor: session,
      });
    },
    onSuccess: () => {
      setResolvingReqId(null);
      setResolveReason('');
      invalidateCase();
      notify('Evidence response resolution committed.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const reinspectMutation = useMutation({
    mutationFn: (reason: string) => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.initiateReinspection({
        caseId: record.caseId,
        attemptId: record.inspectionAttemptId,
        expectedRevision: record.revision,
        reason,
        actor: session,
      });
    },
    onSuccess: () => {
      setReinspectOpen(false);
      invalidateCase();
      notify('Authorized reinspection attempt opened preserving locked history.', 'info');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const decisionMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.submitSerbiaDecision({
        caseId: record.caseId,
        expectedRevision: record.revision,
        outcome: decisionOutcome,
        verificationResultLabel,
        reason: decisionReason,
        explanationEn,
        explanationBn,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateCase();
      notify('Individual case decision committed.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const handoffLegalMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.handoffToLegalAssessment({
        caseId: record.caseId,
        expectedRevision: record.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateCase();
      notify(t('ow14HandoffToLegal'), 'success');
      navigate(`/serbia/cases/${record?.caseId}/legal`);
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const finalCheckerMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.submitFinalCheckerDecision({
        caseId: record.caseId,
        expectedRevision: record.revision,
        action: finalAction,
        comment: finalComment,
        pendingOptionId: finalAction === 'PENDING' ? finalPendingOptionId : undefined,
        actor: session,
      });
    },
    onSuccess: () => {
      setFinalComment('');
      invalidateCase();
      notify(t('ow14FinalCheckerSubmit'), 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const referralMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.submitCaseReferral({
        caseId: record.caseId,
        expectedRevision: record.revision,
        reason: referralReason,
        actor: session,
      });
    },
    onSuccess: () => {
      setReferralReason('');
      invalidateCase();
      notify(t('ow14ReferralSubmit'), 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const renderReportMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.renderSerbiaReport({
        caseId: record.caseId,
        expectedRevision: record.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateCase();
      notify('Canonical EN/BN verification report rendered.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const reportReleaseMutation = useMutation({
    mutationFn: (params: { release: boolean; reason: string }) => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.setReportReleaseState({
        caseId: record.caseId,
        expectedRevision: record.revision,
        reportId: record.reportId ?? undefined,
        release: params.release,
        reason: params.reason,
        actor: session,
      });
    },
    onSuccess: (_res, vars) => {
      setWithdrawOpen(false);
      invalidateCase();
      notify(
        vars.release
          ? 'Canonical verification report released to five authorized destinations.'
          : 'Released verification report withdrawn.',
        'success',
      );
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
  });

  const retryDeliveryMutation = useMutation({
    mutationFn: (delivery: { deliveryId: string; revision?: number }) => {
      if (!record || !session) throw new Error('Missing record or session');
      return adminApi.retryReportDistribution({
        caseId: record.caseId,
        deliveryId: delivery.deliveryId,
        expectedRevision: delivery.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateCase();
      notify('Eligible failed delivery queued for retry.', 'success');
    },
    onError: (err) => notify(resolveLocalizedErrorMessage(err, t), 'error'),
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
          title={error ? resolveLocalizedErrorMessage(error, t) : t('errorNotFound')}
          actionLabel={t('retry')}
          onAction={() => refetch()}
        />
      </OwSurfaceCard>
    );
  }

  const canReceiveTransfer = canPerformAction({
    session,
    action: 'RS_RECEIVE_TRANSFER',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canStartProcessing = canPerformAction({
    session,
    action: 'RS_START_PROCESSING',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canAssignDuty = canPerformAction({
    session,
    action: 'RS_ASSIGN_OFFICER',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canManageSite = canPerformAction({
    session,
    action: 'RS_MANAGE_SITE',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canReviseSite = canPerformAction({
    session,
    action: 'RS_REVISE_SITE',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canIssueRequest = canPerformAction({
    session,
    action: 'BD_ISSUE_EVIDENCE_REQUEST',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canResolveRequest = canPerformAction({
    session,
    action: 'RS_RESOLVE_REQUEST',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canEditInspection = canPerformAction({
    session,
    action: 'RS_EDIT_INSPECTION',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canLockInspection = canPerformAction({
    session,
    action: 'RS_LOCK_INSPECTION',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canReinspect = canPerformAction({
    session,
    action: 'RS_START_REINSPECTION',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canDecide = canPerformAction({
    session,
    action: 'RS_SUBMIT_DECISION',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canFinalDecide = canPerformAction({
    session,
    action: 'RS_FINAL_DECIDE',
    requiredOffice: 'RS',
  });

  const canReferGov = canPerformAction({
    session,
    action: 'RS_REFER_TO_GOV',
    requiredOffice: 'RS',
  });

  const canEditLegal = canPerformAction({
    session,
    action: 'RS_LEGAL_EDIT',
    requiredOffice: 'RS',
  });

  const canRenderReport = canPerformAction({
    session,
    action: 'RS_RENDER_REPORT',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canRelease = canPerformAction({
    session,
    action: 'RS_RELEASE_REPORT',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canWithdrawReport = canPerformAction({
    session,
    action: 'RS_WITHDRAW_REPORT',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const canRetryDistribution = canPerformAction({
    session,
    action: 'RS_RETRY_DISTRIBUTION',
    requiredOffice: 'RS',
    recordAllowedActions: record.allowedActions,
  });

  const openReportPreview = async () => {
    let previewRef = record.reportReference ?? `DRAFT-${record.clientReference}`;
    let previewExplEn = record.reportPublishableExplanationEn;
    let previewExplBn = record.reportPublishableExplanationBn;

    try {
      const [previewRes, contextRes] = await Promise.all([
        adminApi.getReportPreview(record.reportId ?? record.caseId),
        adminApi.getReportPreviewContext(record.caseId),
      ]);
      if (previewRes.data?.reportReference) {
        previewRef = previewRes.data.reportReference;
      }
      if (contextRes.data?.explanationEn) {
        previewExplEn = contextRes.data.explanationEn;
      }
      if (contextRes.data?.explanationBn) {
        previewExplBn = contextRes.data.explanationBn;
      }
    } catch (err) {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
      return;
    }

    setPreviewDoc({
      documentId: previewRef,
      title: `Canonical verification report — ${record.clientReference}`,
      documentType: 'Ten-section EN/BN verification artifact',
      versionLabel: `Report v${record.reportVersion || 1} · Inspection attempt #${record.inspectionAttempt}`,
      verificationLabel: record.reportWithdrawn
        ? 'Withdrawn'
        : record.reportReleased
          ? 'Released'
          : 'Private draft preview',
      verificationTone: record.reportWithdrawn
        ? 'danger'
        : record.reportReleased
          ? 'success'
          : 'warning',
      contentHash: record.reportContentHash ?? 'Pending server render digest',
      issuedAt: record.decisionCommittedAt
        ? formatDateTime(record.decisionCommittedAt, 'Europe/Belgrade')
        : undefined,
      // Binary report bytes require session-bound A50+A71 grant redemption; never fabricate downloads from metadata.
      canDownload: false,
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
          heading: '03–08. Three-Area Inspection Summary (EM01–AC10)',
          body: `Employer (10), Workplace (10), and Accommodation (10) criteria evaluated. Locked state: ${record.inspectionLocked ? 'Locked' : 'Draft'}.`,
        },
        {
          heading: '09. Publishable Explanation (English)',
          body: previewExplEn || 'Pending decision explanation.',
        },
        {
          heading: '10. Publishable Explanation (বাংলা)',
          body: previewExplBn || 'সিদ্ধান্তের ব্যাখ্যা অপেক্ষমাণ।',
        },
      ],
    });
  };

  const activeSites = sitesQueryData?.data ?? record.sites;
  const activeDistributions = distributionQueryData?.data ?? record.distributions;

  const employerLinked = Boolean(record.verifiedEmployerId);
  const hasSites = activeSites.length > 0;
  const f0279Attached = Boolean(record.inspectionEvidence.reportFile);
  const inspectionDone = record.inspectionLocked && f0279Attached;
  const legalDone = record.legalAssessment?.status === 'SUBMITTED';
  const decisionDone = Boolean(record.decisionOutcome || record.finalCheckerAction);
  const releasedDone = record.reportReleased && !record.reportWithdrawn;

  const rsStepsDone = [
    record.transferReceived,
    employerLinked && hasSites,
    inspectionDone,
    legalDone,
    decisionDone,
    releasedDone,
  ].filter(Boolean).length;

  const rsNextStep = (() => {
    if (record.status === 'PENDING_RECEIPT') {
      return {
        tone: 'warning' as const,
        title: 'Acknowledge transfer arrival from Bangladesh',
        description:
          'Confirm receipt of this transferred case so Serbia duties, site records, and inspection checks unlock.',
        actionLabel: canReceiveTransfer ? t('rsReceiveTransfer') : undefined,
        onAction: canReceiveTransfer ? () => receiveMutation.mutate() : undefined,
      };
    }
    if (!employerLinked || !hasSites) {
      return {
        tone: 'primary' as const,
        title: !employerLinked
          ? 'Link verified Serbian employer identity'
          : 'Register workplace and accommodation sites',
        description:
          'Verify the Serbian employer (APR) and add versioned workplace/accommodation sites before inspection.',
        actionLabel: activeTab === 0 ? undefined : t('rsTabCaseSites'),
        onAction: activeTab === 0 ? undefined : () => setActiveTab(0),
      };
    }
    if (!inspectionDone) {
      return {
        tone: 'primary' as const,
        title: f0279Attached
          ? 'Complete 30 criteria and lock inspection'
          : 'Complete 30-point inspection and upload report',
        description:
          'Evaluate Employer, Workplace, and Accommodation criteria, attach the inspection report PDF, and lock the inspection.',
        actionLabel: activeTab === 2 ? undefined : t('rsTabInspection'),
        onAction: activeTab === 2 ? undefined : () => setActiveTab(2),
      };
    }
    if (!legalDone && canEditLegal) {
      return {
        tone: 'primary' as const,
        title: 'Submit English & Serbian legal reports',
        description:
          'Inspection is locked with the report attached. Open the Legal workspace to submit the EN and SR legal assessments.',
        actionLabel: t('ow14LegalDetailTitle'),
        onAction: () => navigate(`/serbia/cases/${record.caseId}/legal`),
      };
    }
    if (!decisionDone) {
      return {
        tone: 'primary' as const,
        title: 'Record case decision & explanation',
        description:
          'Inspection findings are locked. Record the formal decision and publishable English/Bangla explanations.',
        actionLabel: activeTab === 3 ? undefined : t('rsTabDecision'),
        onAction: activeTab === 3 ? undefined : () => setActiveTab(3),
      };
    }
    if (!releasedDone) {
      return {
        tone: 'success' as const,
        title: 'Render and release final report',
        description:
          'Decision is saved. Generate the canonical bilingual report, preview it, and release it to authorized destinations.',
        actionLabel: activeTab === 4 ? undefined : t('rsTabReport'),
        onAction: activeTab === 4 ? undefined : () => setActiveTab(4),
      };
    }
    return {
      tone: 'success' as const,
      title: 'Verification report released and distributed',
      description:
        'Check delivery confirmations across the 5 authorized destinations or retry any failed delivery.',
      actionLabel: activeTab === 4 ? undefined : t('rsTabReport'),
      onAction: activeTab === 4 ? undefined : () => setActiveTab(4),
    };
  })();

  const buildSerbiaGuidePanel = (mobile = false) => (
    <OwStudioGuidePanel
      data-testid={mobile ? undefined : 'rs-case-guide-panel'}
      title={t('guideTitle')}
      subtitle={record.clientReference}
      completedCount={rsStepsDone}
      totalCount={6}
      progressLabel={t('guideProgress')}
      tilesSectionTitle={t('guideQuickJump')}
      collapseLabel={t('guideCloseButton')}
      onToggleCollapse={mobile ? undefined : () => setGuideOpen(false)}
      onCloseMobile={mobile ? () => setMobileGuideOpen(false) : undefined}
      tiles={[
        {
          id: 'rs-tile-sites',
          label: t('rsTabCaseSites'),
          statusText: `${activeSites.length}`,
          tone: employerLinked && hasSites ? 'success' : 'primary',
          icon: <BusinessCenterRoundedIcon />,
          active: activeTab === 0,
          onClick: () => {
            setActiveTab(0);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'rs-tile-evidence',
          label: t('rsTabEvidence'),
          statusText: `${record.evidenceRequests.length}`,
          tone: 'neutral',
          icon: <DescriptionRoundedIcon />,
          active: activeTab === 1,
          onClick: () => {
            setActiveTab(1);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'rs-tile-inspect',
          label: t('rsTabInspection'),
          statusText: inspectionDone ? t('guideStepDone') : t('guideStepCurrent'),
          tone: inspectionDone ? 'success' : 'primary',
          icon: <FactCheckRoundedIcon />,
          active: activeTab === 2,
          onClick: () => {
            setActiveTab(2);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'rs-tile-legal',
          label: t('ow14LegalDetailTitle'),
          statusText: legalDone ? t('guideStepDone') : t('guideStepWaiting'),
          tone: legalDone ? 'success' : 'neutral',
          icon: <GavelRoundedIcon />,
          active: false,
          onClick: () => {
            setMobileGuideOpen(false);
            navigate(`/serbia/cases/${record.caseId}/legal`);
          },
        },
        {
          id: 'rs-tile-decision',
          label: t('rsTabDecision'),
          statusText: decisionDone ? t('guideStepDone') : t('guideStepWaiting'),
          tone: decisionDone ? 'success' : 'neutral',
          icon: <VerifiedUserRoundedIcon />,
          active: activeTab === 3,
          onClick: () => {
            setActiveTab(3);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'rs-tile-report',
          label: t('rsTabReport'),
          statusText: releasedDone ? t('guideStepDone') : t('guideStepWaiting'),
          tone: releasedDone ? 'success' : 'neutral',
          icon: <TaskAltRoundedIcon />,
          active: activeTab === 4,
          onClick: () => {
            setActiveTab(4);
            setMobileGuideOpen(false);
          },
        },
      ]}
      checklistSectionTitle={t('guideChecklistTitle')}
      checklist={[
        {
          id: 'rs-c-1',
          title: t('wfRsStage1'),
          helper: record.transferReceived
            ? 'Received from Bangladesh Office.'
            : 'Click Receive transfer to begin processing.',
          state: record.transferReceived ? 'done' : 'current',
          badgeLabel: record.transferReceived ? t('guideStepDone') : t('guideStepCurrent'),
          onClick: () => {
            setActiveTab(0);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'rs-c-2',
          title: t('wfRsStage2'),
          helper:
            employerLinked && hasSites
              ? `${activeSites.length} site version(s) registered.`
              : 'Ensure APR employer linkage and register workplace/accommodation sites.',
          state:
            employerLinked && hasSites
              ? 'done'
              : record.transferReceived
                ? 'current'
                : 'pending',
          badgeLabel:
            employerLinked && hasSites ? t('guideStepDone') : t('guideStepWaiting'),
          onClick: () => {
            setActiveTab(0);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'rs-c-3',
          title: t('wfRsStage3'),
          helper: inspectionDone
            ? '30 criteria locked with report attached.'
            : 'Complete Employer, Workplace, and Accommodation checks and attach the report.',
          state: inspectionDone
            ? 'done'
            : record.transferReceived
              ? 'current'
              : 'pending',
          badgeLabel: inspectionDone ? t('guideStepDone') : t('guideStepCurrent'),
          onClick: () => {
            setActiveTab(2);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'rs-c-4',
          title: t('wfRsStage4'),
          helper: releasedDone
            ? 'Decision committed and canonical report released.'
            : decisionDone
              ? 'Decision saved — proceed to render & release report.'
              : !inspectionDone
                ? 'Waiting for inspection lock before final decision.'
                : 'Submit Final Checker / Case Decision, then release report.',
          state: releasedDone
            ? 'done'
            : inspectionDone
              ? 'current'
              : 'pending',
          badgeLabel: releasedDone ? t('guideStepDone') : t('guideStepWaiting'),
          onClick: () => {
            setActiveTab(decisionDone ? 4 : 3);
            setMobileGuideOpen(false);
          },
        },
      ]}
    />
  );

  return (
    <Box>
      <OwPageHeader
        title={record.clientReference}
        subtitle={`Serbia Office verification case · ${getAgingLabel(record.agingBand, record.ageDays, locale)} · Calendar ${record.calendarVersion}`}
        backLabel={t('back')}
        onBack={() => navigate('/serbia')}
        breadcrumbs={[
          { label: t('workspaceSerbia'), to: '/serbia' },
          { label: t('navRsDashboard'), to: '/serbia' },
          { label: record.clientReference },
        ]}
        actions={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center' }}>
            <OwStatusChip
              label={getAgingLabel(record.agingBand, record.ageDays, locale)}
              tone={getAgingTone(record.agingBand)}
            />
            {record.status === 'PENDING_RECEIPT' && canReceiveTransfer && (
              <OwButton
                intent="primary"
                loading={receiveMutation.isPending}
                onClick={() => receiveMutation.mutate()}
              >
                {t('rsReceiveTransfer')}
              </OwButton>
            )}
            {record.status === 'IN_PROCESSING' && canStartProcessing && (
              <OwButton
                intent="primary"
                loading={startProcessingMutation.isPending}
                onClick={() => startProcessingMutation.mutate()}
              >
                {t('rsStartProcessing')}
              </OwButton>
            )}
            {record.transferReceived && canAssignDuty && (
              <OwButton
                intent="secondary"
                startIcon={<AssignmentRoundedIcon />}
                onClick={() => {
                  if (adminApi.isOfficeConnected()) setActiveTab(0);
                  else setAssignOpen(true);
                }}
              >
                Assign duty
              </OwButton>
            )}
            <OwButton
              intent="secondary"
              startIcon={<ViewSidebarRoundedIcon />}
              sx={{ display: { xs: 'inline-flex', xl: guideOpen ? 'none' : 'inline-flex' } }}
              onClick={() => {
                if (window.innerWidth >= 1536) {
                  setGuideOpen(true);
                } else {
                  setMobileGuideOpen(true);
                }
              }}
            >
              {t('guideOpenButton')}
            </OwButton>
          </Box>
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

      <OwNextActionBanner
        data-testid="rs-next-action-banner"
        eyebrow={t('guideNextActionEyebrow')}
        tone={rsNextStep.tone}
        title={rsNextStep.title}
        description={rsNextStep.description}
        actionLabel={rsNextStep.actionLabel}
        onAction={rsNextStep.onAction}
      />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', xl: guideOpen ? 'minmax(0, 1fr) 310px' : '1fr' },
          gap: 4,
          alignItems: 'start',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ borderBottom: `1px solid ${OW09_VAR.studioHairline}`, mb: 4 }}>
            <Tabs
              value={activeTab}
              onChange={(_e, val) => setActiveTab(val)}
              variant="scrollable"
              scrollButtons="auto"
              aria-label="Serbia case sections"
            >
              <Tab label={t('rsTabCaseSites')} />
              <Tab label={t('rsTabEvidence')} />
              <Tab label={t('rsTabInspection')} />
              <Tab label={t('rsTabDecision')} />
              <Tab label={t('rsTabReport')} />
            </Tabs>
          </Box>

      {/* Tab 0: Case Overview, Duty Assignments & Versioned Sites */}
      {activeTab === 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {adminApi.isOfficeConnected() && canAssignDuty && record.transferReceived && (
            <OfficeAssignmentPanel key={record.caseId} caseId={record.caseId} country="RS" />
          )}
          {!(adminApi.isOfficeConnected() && canAssignDuty && record.transferReceived) && (
          <OwSurfaceCard
            title="Assigned Serbia Office duties"
            subtitle="Inspector, decider, and releaser duties are assigned independently with audit reasons."
          >
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 4 }}>
              {(['RS_INSPECTOR', 'RS_DECIDER', 'RS_RELEASER'] as SerbiaDutyCode[]).map((duty) => (
                <Box
                  key={duty}
                  sx={{
                    p: 3.5,
                    borderRadius: `${OW09_RADIUS.control}px`,
                    backgroundColor: OW09_VAR.surfaceSubtle,
                    border: `1px solid ${OW09_VAR.borderSubtle}`,
                  }}
                >
                  <Typography variant="subtitle2">{formatStatusLabel(duty, locale)}</Typography>
                  <Typography variant="body1" sx={{ mt: 1, fontWeight: 500 }}>
                    {record.dutyAssignments[duty]?.staffName ?? 'Unassigned'}
                  </Typography>
                </Box>
              ))}
            </Box>
          </OwSurfaceCard>
          )}

          <OwSurfaceCard
            title="Workplace and accommodation site versions"
            subtitle="Workplace and accommodation sites are maintained as separate versioned records. Locked snapshots cannot be overwritten."
            headerActions={
              !record.inspectionLocked && canManageSite ? (
                <OwButton
                  intent="secondary"
                  onClick={() => {
                    setRevisingSite(null);
                    setSiteType('WORKPLACE');
                    setSiteAddress('');
                    setSiteMunicipality('');
                    setSiteCapacity('24');
                    setSiteProvenance('Employer Contract Annex');
                    setSiteAccess('CONFIRMED');
                    setSiteError(null);
                    setSiteModalOpen(true);
                  }}
                >
                  {t('rsAddSiteAction')}
                </OwButton>
              ) : undefined
            }
          >
            {activeSites.length === 0 ? (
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
                {activeSites.map((site) => (
                  <Box
                    key={site.siteId}
                    sx={{
                      p: 4,
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px solid ${OW09_VAR.borderSubtle}`,
                      backgroundColor: OW09_VAR.surfaceSubtle,
                    }}
                  >
                    <Box
                      sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '14px',
                        mb: '14px',
                      }}
                    >
                      <Typography variant="subtitle1">
                        {formatStatusLabel(site.siteType, locale)}
                      </Typography>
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
                    <Typography variant="body2" sx={{ mt: 0.75 }}>
                      Provenance: {site.provenance}
                    </Typography>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: '14px' }}>
                      <Typography variant="body2">Access status: {site.accessStatus}</Typography>
                      {canReviseSite && (
                        <OwButton
                          intent="text"
                          onClick={() => {
                            setRevisingSite(site);
                            setSiteType(site.siteType);
                            setSiteAddress(site.address);
                            setSiteMunicipality(site.municipality);
                            setSiteCapacity(String(site.capacityCount));
                            setSiteProvenance(site.provenance);
                            setSiteAccess(site.accessStatus);
                            setSiteError(null);
                            setSiteModalOpen(true);
                          }}
                        >
                          {t('rsReviseSiteAction')}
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

      {/* Tab 1: Serbia Evidence Review & Applicant Requests (A26 / A28 — ADM-43) */}
      {activeTab === 1 && (
        <OwSurfaceCard
          title="Serbia evidence requests & response resolution"
          subtitle="Issue structured clarification requests and record formal resolution dispositions."
          headerActions={
            canIssueRequest ? (
              <OwButton intent="secondary" onClick={() => setReqOpen(true)}>
                {t('bdIssueRequestAction')}
              </OwButton>
            ) : undefined
          }
        >
          {record.evidenceRequests.length === 0 ? (
            <Typography variant="body2">No evidence requests issued for this Serbia case.</Typography>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {record.evidenceRequests.map((req) => (
                <Box
                  key={req.requestId}
                  sx={{
                    p: 4,
                    borderRadius: `${OW09_RADIUS.control}px`,
                    border: `1px solid ${OW09_VAR.borderSubtle}`,
                    backgroundColor: OW09_VAR.surfaceSubtle,
                  }}
                >
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', mb: 1 }}>
                    <Typography variant="subtitle1">
                      {req.requestId} · {req.category}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                      <OwStatusChip
                        label={formatStatusLabel(req.status, locale)}
                        tone={req.status === 'RESOLVED' ? 'success' : 'warning'}
                        size="compact"
                      />
                      {req.status === 'RESPONDED' && canResolveRequest && (
                        <OwButton
                          intent="primary"
                          onClick={() => {
                            setResolvingReqId(req.requestId);
                            setResolveDisposition('ACCEPTED');
                            setResolveReason('');
                          }}
                        >
                          Resolve response
                        </OwButton>
                      )}
                    </Box>
                  </Box>
                  <Typography variant="body1">{req.note}</Typography>
                  {req.responseSummary && (
                    <Typography variant="body2" sx={{ mt: 1.5, color: OW09_COLORS.success }}>
                      Response: {req.responseSummary}
                      {req.responseAttachmentName ? ` (${req.responseAttachmentName})` : ''}
                    </Typography>
                  )}
                  {req.resolutionReason && (
                    <Typography variant="body2" sx={{ mt: 1, color: OW09_VAR.primary }}>
                      Resolution ({req.resolutionDisposition}): {req.resolutionReason}
                    </Typography>
                  )}
                </Box>
              ))}
            </Box>
          )}
        </OwSurfaceCard>
      )}

      {/* Tab 2: 30-Criterion 3-Area Inspection + FM16/FM18/FM19 */}
      {activeTab === 2 && session && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Alert severity={record.inspectionEvidence.reportFile ? 'info' : 'warning'}>
            {t('ow14F0279Required')}
          </Alert>
          <SerbiaInspectionPanel
            caseId={record.caseId}
            attemptId={record.inspectionAttemptId}
            actor={session}
            sites={record.sites}
            header={headerDraft}
            accessEvents={record.inspectionAccessEvents}
            criteria={criteriaDraft}
            evidence={evidenceDraft}
            history={record.inspectionHistory}
            locked={record.inspectionLocked}
            attemptNumber={record.inspectionAttempt}
            canEdit={canEditInspection}
            canLock={canLockInspection}
            canReinspect={canReinspect}
            saving={saveInspectionMutation.isPending}
            savingAccess={recordAccessMutation.isPending}
            locking={lockInspectionMutation.isPending}
            onChangeHeader={setHeaderDraft}
            onChangeCriteria={setCriteriaDraft}
            onChangeEvidence={setEvidenceDraft}
            onSaveDraft={() => saveInspectionMutation.mutate()}
            onRecordAccessEvent={(evt) => recordAccessMutation.mutate(evt)}
            onLockInspection={() => lockInspectionMutation.mutate()}
            onRequestReinspection={() => setReinspectOpen(true)}
          />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: '14px', flexWrap: 'wrap' }}>
            {record.legalAssessment && canEditLegal && (
              <OwButton
                intent="secondary"
                onClick={() => navigate(`/serbia/cases/${record.caseId}/legal`)}
              >
                {t('ow14LegalDetailTitle')}
              </OwButton>
            )}
            <OwButton
              intent="primary"
              disabled={!record.inspectionLocked || !record.inspectionEvidence.reportFile}
              loading={handoffLegalMutation.isPending}
              onClick={() => handoffLegalMutation.mutate()}
            >
              {t('ow14HandoffToLegal')}
            </OwButton>
          </Box>
        </Box>
      )}

      {/* Tab 3: OW14 Final Checker Decision (SC37/A43/A44 excluded from active controls) */}
      {activeTab === 3 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <Alert severity="info">{t('ow14ExcludedSc37Notice')}</Alert>

          <OwSurfaceCard
            title={t('ow14FinalCheckerTitle')}
            subtitle="Accept moves to Bangla translation; Reject requires a trimmed non-blank comment; Pending uses only active published policy durations."
          >
            {record.pendingDueAt && (
              <Alert severity="warning" sx={{ mb: '20px' }}>
                Pending hold deadline: {formatDateTime(record.pendingDueAt, 'Europe/Belgrade')}
              </Alert>
            )}
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <OwSelectField
                id="ow14-final-action"
                label={t('ow14FinalCheckerTitle')}
                value={finalAction}
                disabled={!canFinalDecide && !canDecide}
                onChange={(val) => setFinalAction(val as FinalCheckerAction)}
                options={[
                  { value: 'ACCEPT', label: t('ow14FinalCheckerAccept') },
                  { value: 'REJECT', label: t('ow14FinalCheckerReject') },
                  {
                    value: 'PENDING',
                    label: t('ow14FinalCheckerPending'),
                    disabled: activePendingOptions.length === 0,
                  },
                ]}
              />
              {activePendingOptions.length === 0 && (
                <Alert severity="warning">{t('ow14FinalCheckerPendingUnavailable')}</Alert>
              )}
              {finalAction === 'PENDING' && activePendingOptions.length > 0 && (
                <OwSelectField
                  id="ow14-pending-option"
                  label={t('ow14FinalCheckerPendingOptionLabel')}
                  value={finalPendingOptionId}
                  onChange={setFinalPendingOptionId}
                  options={activePendingOptions.map((o) => ({
                    value: o.optionId,
                    label: `${o.label} (${o.durationDays} days)`,
                  }))}
                />
              )}
              <OwTextField
                id="ow14-final-comment"
                label={t('ow14FinalCheckerCommentLabel')}
                helperText={finalAction === 'REJECT' ? t('ow14FinalCheckerRejectHint') : undefined}
                required={finalAction === 'REJECT'}
                multiline
                minRows={3}
                value={finalComment}
                onChange={(e) => setFinalComment(e.target.value)}
              />
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <OwButton
                  intent="primary"
                  loading={finalCheckerMutation.isPending}
                  disabled={
                    (!canFinalDecide && !canDecide) ||
                    (finalAction === 'REJECT' && finalComment.trim().length === 0) ||
                    (finalAction === 'PENDING' && !finalPendingOptionId)
                  }
                  onClick={() => finalCheckerMutation.mutate()}
                >
                  {t('ow14FinalCheckerSubmit')}
                </OwButton>
              </Box>
            </Box>
          </OwSurfaceCard>

          <OwSurfaceCard
            title={t('ow14ReferralTitle')}
            subtitle="Separate explicit referral event to Bangladesh Ministry/Government review queue."
          >
            {record.referralRecord ? (
              <Alert severity="success">
                {t('ow14ReferralAlreadySent')} — {record.referralRecord.reason}
              </Alert>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <OwTextField
                  id="ow14-referral-reason"
                  label={t('ow14ReferralReasonLabel')}
                  required
                  multiline
                  minRows={2}
                  value={referralReason}
                  onChange={(e) => setReferralReason(e.target.value)}
                />
                <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <OwButton
                    intent="secondary"
                    disabled={(!canReferGov && !canDecide) || referralReason.trim().length === 0}
                    loading={referralMutation.isPending}
                    onClick={() => referralMutation.mutate()}
                  >
                    {t('ow14ReferralSubmit')}
                  </OwButton>
                </Box>
              </Box>
            )}
          </OwSurfaceCard>

          <OwSurfaceCard
            title="Individual case decision"
            subtitle="Decisions are bound to this single case and locked inspection version. Blanket employer approval is prohibited."
          >
            {!record.inspectionLocked ? (
              <Alert severity="warning">
                Lock the 30-criterion inspection attempt before submitting an individual case decision.
              </Alert>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 4 }}>
                  <OwSelectField
                    id="fm20-decision-outcome"
                    label="Decision outcome"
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
                    id="fm20-result-label"
                    label="Verification result label"
                    value={verificationResultLabel}
                    onChange={(e) => setVerificationResultLabel(e.target.value)}
                    readOnly={!canDecide}
                  />
                </Box>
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
                  label="Safe publishable explanation (English)"
                  value={explanationEn}
                  onChange={(e) => setExplanationEn(e.target.value)}
                  multiline
                  minRows={2}
                  readOnly={!canDecide}
                />
                <OwTextField
                  id="fm21-explanation-bn"
                  label="নিরাপদ প্রকাশযোগ্য ব্যাখ্যা (বাংলা)"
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
                      {t('rsSubmitDecision')}
                    </OwButton>
                  </Box>
                )}
              </Box>
            )}
          </OwSurfaceCard>
        </Box>
      )}

      {/* Tab 4: Canonical Report Render/Release/Withdraw & Six-Recipient Distribution */}
      {activeTab === 4 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <OwSurfaceCard
            title="Canonical EN/BN verification report"
            subtitle="Decision, report rendering, and release are separate authorized stages."
          >
            {record.reportWithdrawn && (
              <Alert severity="error" sx={{ mb: 4 }}>
                Report withdrawn. Reason: {record.reportWithdrawalReason ?? 'Administrative withdrawal.'}
              </Alert>
            )}
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '20px',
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
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
                {canRenderReport && record.decisionOutcome && !record.reportRendered && !record.reportReleased && (
                  <OwButton
                    intent="secondary"
                    loading={renderReportMutation.isPending}
                    onClick={() => renderReportMutation.mutate()}
                  >
                    {t('rsRenderReport')}
                  </OwButton>
                )}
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
                    {t('rsReleaseReport')}
                  </OwButton>
                )}
                {canWithdrawReport && record.reportReleased && (
                  <OwButton intent="danger" onClick={() => setWithdrawOpen(true)}>
                    {t('rsWithdrawReport')}
                  </OwButton>
                )}
              </Box>
            </Box>
          </OwSurfaceCard>

          <OwSurfaceCard
            title="Five-destination report distribution"
            subtitle={t('ow14FiveDistributionsNotice')}
          >
            {activeDistributions.some((d) => d.recipientCategory === 'EMBASSY_ROME' || d.recipientCategory === 'BANGLADESH_OFFICE' || d.recipientCategory === 'SERBIA_OFFICE') && (
              <Alert severity="info" sx={{ mb: '20px' }}>
                {t('ow14LegacyDistributionNotice')}
              </Alert>
            )}
            {activeDistributions.length === 0 ? (
              <Typography variant="body2">
                Distribution ledger will populate once the verification report is released.
              </Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {activeDistributions.map((dist) => (
                  <Box
                    key={dist.deliveryId}
                    sx={{
                      p: 3.5,
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px solid ${OW09_VAR.borderSubtle}`,
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '14px',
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
                      {dist.copyEvidence && (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>
                          {dist.copyEvidence.acknowledgedAt
                            ? `Acknowledged ${formatDateTime(dist.copyEvidence.acknowledgedAt, 'Europe/Belgrade')} · `
                            : ''}Retain until {formatDateTime(dist.copyEvidence.retainUntil, 'Europe/Belgrade')}
                          {dist.recipientCategory === 'ARCHIVE' ? ` · SHA-256 ${dist.copyEvidence.reportDigest}` : ''}
                        </Typography>
                      )}
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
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
                      {dist.status === 'FAILED' && canRetryDistribution && (
                        <OwButton
                          intent="secondary"
                          loading={retryDeliveryMutation.isPending}
                          onClick={() => retryDeliveryMutation.mutate(dist)}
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
        </Box>

        {guideOpen && (
          <Box
            sx={{
              display: { xs: 'none', xl: 'block' },
              position: 'sticky',
              top: OW09_LAYOUT.headerDesktopHeight + 20,
            }}
          >
            {buildSerbiaGuidePanel(false)}
          </Box>
        )}
      </Box>

      <OwDrawer
        open={mobileGuideOpen}
        onClose={() => setMobileGuideOpen(false)}
        title={t('guideTitle')}
        hideHeader
        width={{ xs: '92vw', sm: 370 }}
        surfaceColor={OW09_VAR.studioCanvas}
        bodyPadding="20px"
      >
        {buildSerbiaGuidePanel(true)}
      </OwDrawer>

      {/* Duty Assignment Dialog (A33) */}
      <OwDialog
        open={assignOpen && !adminApi.isOfficeConnected()}
        onClose={() => setAssignOpen(false)}
        title="Assign Serbia officer by duty"
        subtitle={`${record.clientReference} · Expected revision ${record.revision}`}
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setAssignOpen(false)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={assignDutyMutation.isPending}
              onClick={() => assignDutyMutation.mutate()}
            >
              {t('confirm')}
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <OwSelectField
            id="a33-duty"
            label="Duty role"
            value={assignDuty}
            onChange={(val) => setAssignDuty(val as SerbiaDutyCode)}
            options={[
              { value: 'RS_INSPECTOR', label: 'Field Inspector' },
              { value: 'RS_DECIDER', label: 'Case Decider' },
              { value: 'RS_RELEASER', label: 'Report Releaser' },
            ]}
          />
          <OwSelectField
            id="a33-staff"
            label="Authorized Serbia staff member"
            value={assignStaffId}
            onChange={setAssignStaffId}
            options={RS_STAFF_ROSTER.map((s) => ({ value: s.id, label: s.name }))}
          />
          <OwTextField
            id="a33-reason"
            label="Mandatory assignment reason"
            value={assignReason}
            onChange={(e) => setAssignReason(e.target.value)}
            required
            multiline
            minRows={2}
            placeholder="Document workload balancing or regional assignment reason"
          />
        </Box>
      </OwDialog>

      {/* Serbia Evidence Request Dialog */}
      <OwDialog
        open={reqOpen}
        onClose={() => setReqOpen(false)}
        title={t('bdIssueRequestAction')}
        subtitle={record.clientReference}
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setReqOpen(false)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={issueRequestMutation.isPending}
              onClick={() => issueRequestMutation.mutate()}
            >
              {t('submit')}
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <OwSelectField
            id="rs-req-category"
            label="Evidence category"
            value={reqCategory}
            onChange={setReqCategory}
            options={[
              { value: 'Workplace safety annex', label: 'Workplace safety annex' },
              { value: 'Accommodation lease proof', label: 'Accommodation lease & capacity proof' },
              { value: 'Employer APR extract', label: 'Updated APR registry extract' },
            ]}
          />
          <OwDateField
            id="rs-req-due"
            label="Due date (optional)"
            value={reqDueDate}
            onChange={(e) => setReqDueDate(e.target.value)}
          />
          <OwTextField
            id="rs-req-note"
            label="Instructions"
            value={reqNote}
            onChange={(e) => setReqNote(e.target.value)}
            required
            multiline
            minRows={3}
          />
        </Box>
      </OwDialog>

      {/* Resolve Serbia Evidence Response Dialog */}
      <OwDialog
        open={Boolean(resolvingReqId)}
        onClose={() => setResolvingReqId(null)}
        title="Resolve evidence response"
        subtitle={resolvingReqId ?? ''}
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setResolvingReqId(null)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={resolveRequestMutation.isPending}
              onClick={() => resolveRequestMutation.mutate()}
            >
              Commit resolution
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <OwSelectField
            id="rs-res-disposition"
            label="Resolution disposition"
            value={resolveDisposition}
            onChange={(val) => setResolveDisposition(val as 'ACCEPTED' | 'FOLLOW_UP_REQUIRED')}
            options={[
              { value: 'ACCEPTED', label: 'Accepted — evidence satisfactory' },
              { value: 'FOLLOW_UP_REQUIRED', label: 'Follow-up required' },
            ]}
          />
          <OwTextField
            id="rs-res-reason"
            label="Resolution rationale"
            value={resolveReason}
            onChange={(e) => setResolveReason(e.target.value)}
            required
            multiline
            minRows={3}
          />
        </Box>
      </OwDialog>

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
        reasonLabel="Mandatory withdrawal reason"
        loading={reportReleaseMutation.isPending}
      />

      <OwConfirmDialog
        open={reinspectOpen}
        onClose={() => setReinspectOpen(false)}
        onConfirm={async (reason) => {
          await reinspectMutation.mutateAsync(reason);
        }}
        title={t('rsStartReinspection')}
        description="Opening a reinspection creates a new numbered inspection attempt while preserving prior locked findings in history."
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        requireReason
        reasonLabel="Mandatory reinspection reason"
        revisionLabel={`Expected record revision: ${record.revision}`}
        loading={reinspectMutation.isPending}
      />

      {/* Add / Revise Site Dialog (A35 / A84) */}
      <OwDialog
        open={siteModalOpen}
        onClose={() => {
          setSiteModalOpen(false);
          setRevisingSite(null);
        }}
        title={revisingSite ? `Revise ${revisingSite.siteType.toLowerCase()} site (new version)` : t('rsAddSiteAction')}
        subtitle={`${record.clientReference} · Workplace and accommodation records remain strictly separate`}
        size="standard"
        actions={
          <>
            <OwButton
              intent="secondary"
              onClick={() => {
                setSiteModalOpen(false);
                setRevisingSite(null);
              }}
            >
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={saveSiteMutation.isPending}
              onClick={() => saveSiteMutation.mutate()}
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
            disabled={Boolean(revisingSite)}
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
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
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
          <OwTextField
            id="a35-site-provenance"
            label="Site source / provenance"
            value={siteProvenance}
            onChange={(e) => setSiteProvenance(e.target.value)}
            required
          />
          <OwSelectField
            id="a35-site-access"
            label="Site access status"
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
      />
    </Box>
  );
};

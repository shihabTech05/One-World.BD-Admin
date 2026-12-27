import React, { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded';
import ViewSidebarRoundedIcon from '@mui/icons-material/ViewSidebarRounded';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type {
  DocumentReviewItem,
  EmployerCheckRecord,
  IdentityCheckRecord,
  VerificationResultCode,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwEmptyState } from '../../design-system/components/OwEmptyState';
import { OwNextActionBanner } from '../../design-system/components/OwNextActionBanner';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwStudioGuidePanel } from '../../design-system/components/OwStudioGuidePanel';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { OwCaseSummaryHeader } from '../../shared/case-components/OwCaseSummaryHeader';
import {
  OwDocumentPreview,
  type DocumentPreviewMetadata,
} from '../../shared/documents/OwDocumentPreview';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwCheckboxField } from '../../shared/forms/OwCheckboxField';
import { OwDateField } from '../../shared/forms/OwDateField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel, resolveLocalizedRecordLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import { validateTransferPrerequisites } from '../../utilities/validation';
import { buildPerApplicantFeeBreakdown, getAuthorizedSimulationAccessForCase } from './intakePaymentRules';
import { PerApplicantFeeBreakdownCard, SimulationCitizenAccessCard } from './SimulationCitizenAccessCard';

/**
 * SC22 / SC23 / SC24 / SC53 — Unified Bangladesh Office Case Details, Structured Review (FM09–FM12),
 * Requests & Resolution (FM15/A28), Read-Only Payments, Transfer (A29), and Released Report (ADM-30).
 */
export const BangladeshCaseDetailPage: React.FC = () => {
  const { caseId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t, locale, formatBdt, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();

  const [activeTab, setActiveTab] = useState(0);
  const [identityPassed, setIdentityPassed] = useState(false);
  const [employerPassed, setEmployerPassed] = useState(false);
  const [reviewSummary, setReviewSummary] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [docReviews, setDocReviews] = useState<DocumentReviewItem[]>([]);
  const [identityCheck, setIdentityCheck] = useState<IdentityCheckRecord>({
    kind: 'Passport MRZ & Bio-page Check',
    source: 'Applicant Passport Bio-page',
    result: 'UNVERIFIED',
    reason: '',
  });
  const [employerCheck, setEmployerCheck] = useState<EmployerCheckRecord>({
    checkId: '',
    registryName: 'Serbian Business Registers Agency (APR)',
    registryUrl: 'https://www.apr.gov.rs',
    registryReference: '',
    result: 'UNVERIFIED',
    findings: '',
  });

  // Evidence request modal (FM15)
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestType, setRequestType] = useState('DOCUMENT_CLARIFICATION');
  const [requestCategory, setRequestCategory] = useState('Employer offer annex');
  const [requestDueDate, setRequestDueDate] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [requestError, setRequestError] = useState<string | null>(null);

  // Resolve evidence request modal (A28)
  const [resolvingReqId, setResolvingReqId] = useState<string | null>(null);
  const [resolveDisposition, setResolveDisposition] = useState<'ACCEPTED' | 'FOLLOW_UP_REQUIRED'>(
    'ACCEPTED',
  );
  const [resolveReason, setResolveReason] = useState('');

  // Complete / Reopen Review confirmation (A25)
  const [reopenReviewOpen, setReopenReviewOpen] = useState(false);

  // Transfer confirmation (SC23 / FM13)
  const [transferOpen, setTransferOpen] = useState(false);

  // Assign reviewer modal (A22 / FM14)
  const [assignOpen, setAssignOpen] = useState(false);
  const [assigneeId, setAssigneeId] = useState('stf-bd-lead-01');
  const [assignNote, setAssignNote] = useState('');

  // Shared preview (receipts, uploaded docs, released report)
  const [previewDoc, setPreviewDoc] = useState<DocumentPreviewMetadata | null>(null);
  const [guideOpen, setGuideOpen] = useState(true);
  const [mobileGuideOpen, setMobileGuideOpen] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'bangladesh', 'case', caseId),
    queryFn: () => adminApi.getBangladeshCase(caseId),
    enabled: Boolean(session) && Boolean(caseId),
  });

  const invalidateBangladeshCase = () => {
    queryClient.invalidateQueries({
      queryKey: createScopedQueryKey(session, 'bangladesh', 'case', caseId),
    });
    queryClient.invalidateQueries({
      queryKey: createScopedQueryPrefix(session, 'bangladesh', 'queue'),
    });
  };

  const record = data?.data;

  useEffect(() => {
    if (record) {
      setIdentityPassed(record.identityCheckPassed);
      setEmployerPassed(record.employerDocCheckPassed);
      setReviewSummary(record.reviewSummaryNote);
      setInternalNote(record.internalReviewNote ?? '');
      setDocReviews(record.documentReviews.map((d) => ({ ...d })));
      setIdentityCheck({ ...record.identityCheck });
      setEmployerCheck({ ...record.employerCheck });
    }
  }, [record]);

  const saveReviewMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing case or session');
      return adminApi.saveBangladeshReview({
        caseId: record.caseId,
        reviewId: record.reviewId,
        expectedRevision: record.revision,
        identityCheckPassed: identityPassed,
        employerDocCheckPassed: employerPassed,
        reviewSummaryNote: reviewSummary,
        internalReviewNote: internalNote,
        documentReviews: docReviews,
        identityCheck,
        employerCheck,
        actor: session,
      });
    },
    onSuccess: () => {
      invalidateBangladeshCase();
      notify('Bangladesh evidence review checks saved.', 'success');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error');
    },
  });

  const transitionReviewMutation = useMutation({
    mutationFn: (params: { action: 'COMPLETE' | 'REOPEN'; reason: string }) => {
      if (!record || !session) throw new Error('Missing case or session');
      return adminApi.transitionBangladeshReviewState({
        caseId: record.caseId,
        reviewId: record.reviewId,
        action: params.action,
        reason: params.reason,
        expectedRevision: record.revision,
        actor: session,
      });
    },
    onSuccess: (_res, vars) => {
      setReopenReviewOpen(false);
      invalidateBangladeshCase();
      notify(
        vars.action === 'COMPLETE'
          ? 'Bangladesh review marked ready for transfer.'
          : 'Bangladesh review reopened for additional verification.',
        'success',
      );
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error');
    },
  });

  const issueRequestMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing case or session');
      return adminApi.issueEvidenceRequest({
        caseId: record.caseId,
        reviewId: record.reviewId,
        requestType,
        category: requestCategory,
        dueAt: requestDueDate || undefined,
        note: requestNote,
        office: 'BD',
        actor: session,
      });
    },
    onSuccess: () => {
      setRequestOpen(false);
      setRequestNote('');
      setRequestError(null);
      invalidateBangladeshCase();
      notify('Structured evidence request issued to applicant.', 'success');
    },
    onError: (err) => {
      setRequestError(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'));
    },
  });

  const resolveRequestMutation = useMutation({
    mutationFn: () => {
      if (!record || !session || !resolvingReqId) throw new Error('Missing request context');
      return adminApi.resolveEvidenceRequest({
        caseId: record.caseId,
        requestId: resolvingReqId,
        disposition: resolveDisposition,
        reason: resolveReason,
        office: 'BD',
        actor: session,
      });
    },
    onSuccess: () => {
      setResolvingReqId(null);
      setResolveReason('');
      invalidateBangladeshCase();
      notify('Evidence response resolution committed.', 'success');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error');
    },
  });

  const transferMutation = useMutation({
    mutationFn: (reason: string) => {
      if (!record || !session) throw new Error('Missing case or session');
      return adminApi.transferBangladeshCase({
        caseId: record.caseId,
        expectedRevision: record.revision,
        reason,
        actor: session,
      });
    },
    onSuccess: () => {
      setTransferOpen(false);
      invalidateBangladeshCase();
      notify('Transfer committed to Serbia Office.', 'success');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const BD_REVIEWERS = [
    { id: 'stf-bd-lead-01', name: 'Farhana Rahman (Bangladesh office lead)' },
    { id: 'stf-bd-rev-05', name: 'Tariqul Islam (Bangladesh reviewer)' },
    { id: 'stf-bd-intake-02', name: 'Mahmudul Hasan (Bangladesh intake officer)' },
  ];

  const assignMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing case or session');
      const selected = BD_REVIEWERS.find((r) => r.id === assigneeId) ?? BD_REVIEWERS[0];
      return adminApi.assignBangladeshReviewer({
        caseId: record.caseId,
        reviewId: record.reviewId,
        assigneeId: selected.id,
        assigneeName: selected.name.split(' (')[0],
        expectedRevision: record.revision,
        note: assignNote,
        actor: session,
      });
    },
    onSuccess: () => {
      setAssignOpen(false);
      setAssignNote('');
      invalidateBangladeshCase();
      notify('Review officer assigned.', 'success');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t, 'errorOperationSaveFailed'), 'error');
    },
  });

  const handleOpenDocumentGrant = async (fileId: string, title: string, fileName: string) => {
    try {
      const matched = record?.documents.find((d) => d.fileId === fileId);
      const rawSha = matched?.sha256?.replace(/^sha256:/, '') ?? '';
      const authorized = await adminApi.fetchAuthorizedDocumentBytes({
        fileId,
        fileName,
        expectedMimeType: matched?.mimeType,
        expectedSizeBytes: matched?.sizeBytes,
        expectedSha256: /^[0-9a-f]{64}$/i.test(rawSha) ? rawSha : undefined,
      });
      setPreviewDoc({
        documentId: fileId,
        title,
        documentType: 'Session-bound uploaded document',
        versionLabel: `${authorized.mimeType} · ${authorized.sizeBytes} B`,
        verificationLabel: 'Authorized preview grant (<= 5 min)',
        verificationTone: 'success',
        contentHash: authorized.sha256,
        issuedAt: formatDateTime(new Date().toISOString(), 'Asia/Dhaka'),
        canDownload: true,
        binaryBlob: authorized.blob,
        fileName: authorized.fileName,
        mimeType: authorized.mimeType,
        grantExpiresAt: authorized.expiresAt,
        sections: [
          {
            heading: 'File metadata',
            body: `File name: ${authorized.fileName}\nGrant path: ${authorized.redeemPath}\nExpires: ${authorized.expiresAt}`,
          },
        ],
      });
    } catch (err) {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    }
  };

  const verificationOptions: Array<{ value: VerificationResultCode; label: string }> = [
    { value: 'MATCH', label: t('verificationMatch') },
    { value: 'MISMATCH', label: t('verificationMismatch') },
    { value: 'UNVERIFIED', label: t('verificationUnverified') },
    { value: 'NOT_APPLICABLE', label: t('verificationNotApplicable') },
  ];

  const handleOpenPaymentReceipt = async (pay: {
    paymentOrderId: string;
    amountBdt: number;
    feePolicyVersion: string;
    recordedAt: string;
    receiptReference?: string | null;
  }) => {
    if (!record || !pay.receiptReference) return;
    try {
      const receiptRes = await adminApi.getCasePaymentReceipt(record.caseId);
      const ref = receiptRes.data?.receiptReference ?? pay.receiptReference;
      const verifiedAmount = receiptRes.data?.amountBdt ?? pay.amountBdt;
      setPreviewDoc({
        documentId: ref,
        title: `${t('viewReceipt')} · ${ref}`,
        documentType: 'Read-only committed payment receipt',
        versionLabel: pay.feePolicyVersion,
        verificationLabel: formatStatusLabel('PAID', locale),
        verificationTone: 'success',
        issuedAt: formatDateTime(pay.recordedAt, 'Asia/Dhaka'),
        canDownload: false,
        sections: [
          {
            heading: 'Order summary',
            body: `Case reference: ${record.reference}\nApplicant: ${record.applicantName}\nOrder ID: ${pay.paymentOrderId}\nReceipt reference: ${ref}\nAmount: ${formatBdt(verifiedAmount)}`,
          },
        ],
      });
    } catch (err) {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    }
  };

  const handleOpenReleasedReport = async () => {
    if (!record) return;
    try {
      const reportRes = await adminApi.getReleasedReport(record.caseId);
      const report = reportRes.data ?? record.releasedReport;
      if (!report || report.withdrawn) {
        return;
      }
      setPreviewDoc({
        documentId: report.reportReference,
        title: `${t('bdTabReleasedReport')} · ${report.reportReference}`,
        documentType: 'Canonical bilingual verification report',
        versionLabel: `v${report.version}`,
        verificationLabel: formatStatusLabel(report.outcome, locale),
        verificationTone: report.outcome === 'APPROVED' ? 'success' : 'warning',
        issuedAt: formatDateTime(report.releasedAt, 'Asia/Dhaka'),
        contentHash: report.contentHash,
        canDownload: false,
        sections: [
          { heading: 'English summary', body: report.explanationEn },
          { heading: 'বাংলা সারসংক্ষেপ', body: report.explanationBn },
        ],
      });
    } catch (err) {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    }
  };

  if (isLoading) {
    return (
      <OwSurfaceCard>
        <Typography variant="body1">{t('loadingCaseRecord')}</Typography>
      </OwSurfaceCard>
    );
  }

  if (error || !record) {
    return (
      <OwSurfaceCard>
        <OwEmptyState
          variant="error"
          title={resolveLocalizedErrorMessage(error, t, 'errorCaseLoadFailed')}
          actionLabel={t('retry')}
          onAction={() => refetch()}
        />
      </OwSurfaceCard>
    );
  }

  const canSaveReview = canPerformAction({
    session,
    action: 'BD_SAVE_REVIEW',
    requiredOffice: 'BD',
    assignedStaffId: record.assigneeId,
    requireAssignmentMatch: true,
    recordAllowedActions: record.allowedActions,
  });

  const canIssueRequest = canPerformAction({
    session,
    action: 'BD_ISSUE_EVIDENCE_REQUEST',
    requiredOffice: 'BD',
    recordAllowedActions: record.allowedActions,
  });

  const canAssign = canPerformAction({
    session,
    action: 'BD_ASSIGN_REVIEWER',
    requiredOffice: 'BD',
    recordAllowedActions: record.allowedActions,
  });

  const canCompleteReview = canPerformAction({
    session,
    action: 'BD_COMPLETE_REVIEW',
    requiredOffice: 'BD',
    assignedStaffId: record.assigneeId,
    requireAssignmentMatch: true,
    recordAllowedActions: record.allowedActions,
  });

  const canResolveRequest = canPerformAction({
    session,
    action: 'BD_RESOLVE_REQUEST',
    requiredOffice: 'BD',
    recordAllowedActions: record.allowedActions,
  });

  const canTransfer = canPerformAction({
    session,
    action: 'BD_TRANSFER_TO_SERBIA',
    requiredOffice: 'BD',
    recordAllowedActions: record.allowedActions,
  });

  const canReopen =
    canPerformAction({
      session,
      action: 'BD_REOPEN_REVIEW',
      requiredOffice: 'BD',
      recordAllowedActions: record.allowedActions,
    }) &&
    record.reviewStatus === 'READY_FOR_TRANSFER' &&
    !record.serbiaAcknowledged;

  const transferCheck = validateTransferPrerequisites(record, 'Satisfactory pre-transfer check');

  const sourceLabel =
    record.source === 'SELF_SERVICE'
      ? t('sourceSelfService')
      : record.source === 'BD_ASSISTED'
        ? t('sourceBdAssisted')
        : t('sourceCompanyAssisted');

  const docsReviewed = record.documentReviews.every((d) => d.status !== 'UNVERIFIED');
  const checksComplete = identityPassed && employerPassed && docsReviewed;
  const openEvidenceResponses = record.evidenceRequests.filter((r) => r.status === 'RESPONDED').length;
  const waitingApplicantEvidence = record.evidenceRequests.filter((r) => r.status === 'OPEN').length;
  const paidComplete = record.paidStatus === 'PAID';
  const reviewComplete =
    record.reviewStatus === 'READY_FOR_TRANSFER' || record.reviewStatus === 'TRANSFERRED';
  const transferredComplete = record.reviewStatus === 'TRANSFERRED';

  const bdStepsDone = [
    paidComplete,
    checksComplete || reviewComplete,
    reviewComplete,
    transferredComplete,
  ].filter(Boolean).length;

  const bdNextStep = (() => {
    if (record.reviewStatus === 'DRAFT' && !record.locked) {
      return {
        tone: 'warning' as const,
        title: 'Finish and lock this assisted draft',
        description:
          'This application is still a draft. Complete the remaining intake fields and lock it before review can start.',
        actionLabel: t('resumeDraft'),
        onAction: () =>
          navigate(
            `/bangladesh/assisted-intake/${
              record.submittingCompanyId || record.submissionMode === 'COMPANY_REPRESENTATIVE'
                ? 'company'
                : 'individual'
            }/${record.caseId}`,
          ),
      };
    }
    if (openEvidenceResponses > 0) {
      return {
        tone: 'warning' as const,
        title: 'Applicant responded to an evidence request',
        description:
          'Review the newly submitted response in Evidence review and record your resolution before moving forward.',
        actionLabel: t('bdTabReview'),
        onAction: () => setActiveTab(1),
      };
    }
    if (waitingApplicantEvidence > 0 || record.reviewStatus === 'EVIDENCE_REQUESTED') {
      return {
        tone: 'neutral' as const,
        title: 'Waiting for applicant clarification',
        description:
          'An evidence request is still open. Once the applicant responds, return to Evidence review to verify it.',
        actionLabel: t('bdTabReview'),
        onAction: () => setActiveTab(1),
      };
    }
    if (!reviewComplete) {
      return {
        tone: 'primary' as const,
        title: checksComplete
          ? 'All checks match — complete Bangladesh review'
          : 'Verify documents, identity, and employer offer',
        description: checksComplete
          ? 'Documents, identity, and employer checks are saved. Mark the review complete so the case is ready for Serbia transfer.'
          : 'Open uploaded files, verify passport and APR employer details, and save your review checks.',
        actionLabel: activeTab === 1 ? undefined : t('bdTabReview'),
        onAction: activeTab === 1 ? undefined : () => setActiveTab(1),
      };
    }
    if (!transferredComplete) {
      return {
        tone: 'success' as const,
        title: 'Ready to hand off to Serbia Office',
        description:
          'Bangladesh review and payment verification are complete. Review the transfer checklist and send this case to Serbia.',
        actionLabel: activeTab === 3 ? (canTransfer && transferCheck.valid ? t('bdTransferAction') : undefined) : t('bdTabTransfer'),
        onAction: activeTab === 3 ? (canTransfer && transferCheck.valid ? () => setTransferOpen(true) : undefined) : () => setActiveTab(3),
      };
    }
    return {
      tone: 'success' as const,
      title: record.releasedReport
        ? 'Verification report released'
        : 'Transferred to Serbia Office',
      description: record.releasedReport
        ? 'Serbia Office has released the final bilingual verification report. View the read-only copy below.'
        : 'This case has been handed off to Serbia Office for employer verification and 30-point inspection.',
      actionLabel: record.releasedReport ? t('openReleasedReport') : undefined,
      onAction: record.releasedReport ? () => { setActiveTab(4); } : undefined,
    };
  })();

  const bdGuidePanel = (
    <OwStudioGuidePanel
      data-testid="bd-case-guide-panel"
      title={t('guideTitle')}
      subtitle={record.reference}
      completedCount={bdStepsDone}
      totalCount={4}
      progressLabel={t('guideProgress')}
      tilesSectionTitle={t('guideQuickJump')}
      collapseLabel={t('guideCloseButton')}
      onToggleCollapse={() => setGuideOpen(false)}
      tiles={[
        {
          id: 'bd-tile-details',
          label: t('bdTabDetails'),
          statusText: `${record.documents.length}`,
          tone: activeTab === 0 ? 'primary' : 'neutral',
          icon: <DescriptionRoundedIcon />,
          active: activeTab === 0,
          onClick: () => {
            setActiveTab(0);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'bd-tile-review',
          label: t('bdTabReview'),
          statusText: checksComplete ? t('guideStepDone') : t('guideStepCurrent'),
          tone: checksComplete ? 'success' : 'primary',
          icon: <FactCheckRoundedIcon />,
          active: activeTab === 1,
          onClick: () => {
            setActiveTab(1);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'bd-tile-pay',
          label: t('bdTabPayments'),
          statusText: formatStatusLabel(record.paidStatus, locale),
          tone: paidComplete ? 'success' : 'warning',
          icon: <ReceiptLongRoundedIcon />,
          active: activeTab === 2,
          onClick: () => {
            setActiveTab(2);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'bd-tile-transfer',
          label: record.releasedReport ? t('bdTabReleasedReport') : t('bdTabTransfer'),
          statusText: transferredComplete ? t('guideStepDone') : t('guideStepWaiting'),
          tone: transferredComplete ? 'success' : 'neutral',
          icon: record.releasedReport ? <VerifiedRoundedIcon /> : <SendRoundedIcon />,
          active: activeTab === (record.releasedReport ? 4 : 3),
          onClick: () => {
            setActiveTab(record.releasedReport ? 4 : 3);
            setMobileGuideOpen(false);
          },
        },
      ]}
      checklistSectionTitle={t('guideChecklistTitle')}
      checklist={[
        {
          id: 'step-pay',
          title: t('wfBdStage1'),
          helper: paidComplete
            ? 'Application locked and payment confirmed.'
            : 'Requires submitted application and completed payment.',
          state: paidComplete ? 'done' : 'current',
          badgeLabel: paidComplete ? t('guideStepDone') : t('guideStepCurrent'),
          onClick: () => {
            setActiveTab(2);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'step-docs',
          title: t('wfBdStage2'),
          helper: checksComplete
            ? 'Passport, employer offer, and supporting files checked.'
            : 'Verify passport bio-page, employer document, and save review checks.',
          state: checksComplete || reviewComplete ? 'done' : paidComplete ? 'current' : 'pending',
          badgeLabel:
            checksComplete || reviewComplete
              ? t('guideStepDone')
              : paidComplete
                ? t('guideStepCurrent')
                : t('guideStepWaiting'),
          onClick: () => {
            setActiveTab(1);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'step-complete',
          title: t('bdCompleteReviewAction'),
          helper:
            openEvidenceResponses > 0
              ? `${openEvidenceResponses} applicant response(s) awaiting resolution.`
              : reviewComplete
                ? 'Review signed off and eligible for transfer.'
                : 'Sign off review once all checks are saved.',
          state:
            openEvidenceResponses > 0
              ? 'blocked'
              : reviewComplete
                ? 'done'
                : checksComplete
                  ? 'current'
                  : 'pending',
          badgeLabel: reviewComplete ? t('guideStepDone') : t('guideStepWaiting'),
          onClick: () => {
            setActiveTab(1);
            setMobileGuideOpen(false);
          },
        },
        {
          id: 'step-transfer',
          title: t('wfBdStage4'),
          helper: transferredComplete
            ? 'Transferred to Serbia Office intake queue.'
            : 'Commit the final handoff so Serbia Office can verify employer sites.',
          state: transferredComplete ? 'done' : reviewComplete ? 'current' : 'pending',
          badgeLabel: transferredComplete
            ? t('guideStepDone')
            : reviewComplete
              ? t('guideStepCurrent')
              : t('guideStepWaiting'),
          onClick: () => {
            setActiveTab(3);
            setMobileGuideOpen(false);
          },
        },
      ]}
    />
  );

  return (
    <Box>
      <OwPageHeader
        title={`${record.reference}`}
        subtitle={record.serviceType}
        backLabel={t('back')}
        onBack={() => navigate('/bangladesh')}
        breadcrumbs={[
          { label: t('workspaceBangladesh'), to: '/bangladesh' },
          { label: t('navBdDashboard'), to: '/bangladesh' },
          { label: record.reference },
        ]}
        actions={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
            {record.reviewStatus === 'DRAFT' && !record.locked && (
              <OwButton
                intent="primary"
                onClick={() =>
                  navigate(
                    `/bangladesh/assisted-intake/${
                      record.submittingCompanyId || record.submissionMode === 'COMPANY_REPRESENTATIVE'
                        ? 'company'
                        : 'individual'
                    }/${record.caseId}`,
                  )
                }
              >
                {t('resumeDraft')}
              </OwButton>
            )}
            {canAssign && !record.transferReference && (
              <OwButton
                intent="secondary"
                onClick={() => {
                  setAssigneeId(record.assigneeId ?? BD_REVIEWERS[0].id);
                  setAssignOpen(true);
                }}
              >
                {t('bdAssignAction')}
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
        caseReference={record.reference}
        applicantName={record.applicantName}
        applicationVersion={record.applicationVersion}
        revision={record.revision}
        sourceLabel={sourceLabel}
        statusLabel={formatStatusLabel(record.reviewStatus, locale)}
        statusTone={
          record.reviewStatus === 'TRANSFERRED' || record.reviewStatus === 'READY_FOR_TRANSFER'
            ? 'success'
            : record.reviewStatus === 'EVIDENCE_REQUESTED'
              ? 'warning'
              : 'neutral'
        }
        submittingCompanyName={record.submittingCompanyName}
        verifiedEmployerName={null}
        labels={{
          version: t('labelVersion'),
          source: t('labelSource'),
          submittingCompany: t('labelSubmittingCompany'),
          verifiedEmployer: t('labelVerifiedEmployer'),
          notApplicable: t('labelNotApplicable'),
          unlinked: `${record.employerDeclaredName} (Declared — verified in Serbia Office)`,
        }}
      />

      {record.provisioningStatus === 'PAID_PROVISIONING_PENDING' && (
        <Alert severity="warning" sx={{ mb: 4 }}>
          {t('ow14ProvisioningPendingNotice')}
        </Alert>
      )}

      <OwNextActionBanner
        data-testid="bd-next-action-banner"
        eyebrow={t('guideNextActionEyebrow')}
        tone={bdNextStep.tone}
        title={bdNextStep.title}
        description={bdNextStep.description}
        actionLabel={bdNextStep.actionLabel}
        onAction={bdNextStep.onAction}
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
          <Box sx={{ borderBottom: `1px solid ${OW09_COLORS.studioHairline}`, mb: 4 }}>
            <Tabs
              value={activeTab}
              onChange={(_e, val) => setActiveTab(val)}
              variant="scrollable"
              scrollButtons="auto"
              aria-label="Bangladesh case workflow sections"
            >
              <Tab label={t('bdTabDetails')} />
              <Tab label={t('bdTabReview')} />
              <Tab label={t('bdTabPayments')} />
              <Tab label={t('bdTabTransfer')} />
              <Tab label={t('bdTabReleasedReport')} />
            </Tabs>
          </Box>

      {/* Tab 0: Application Details & Uploaded Documents */}
      {activeTab === 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <OwSurfaceCard
            icon={<DescriptionRoundedIcon />}
            title={t('bdTabDetails')}
            subtitle="Submitted application information and key dates (read-only)."
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
                gap: 5,
              }}
            >
              <Box>
                <Typography variant="subtitle2">Applicant full name</Typography>
                <Typography variant="body1" sx={{ mt: 1 }}>
                  {record.applicantName}
                </Typography>
              </Box>
              <Box>
                <Typography variant="subtitle2">Passport number</Typography>
                <Typography variant="body1" className="tabular-nums" sx={{ mt: 1 }}>
                  {record.passportNumber}
                </Typography>
              </Box>
              <Box>
                <Typography variant="subtitle2">Account type</Typography>
                <Typography variant="body1" sx={{ mt: 1 }}>
                  {record.accountType}
                </Typography>
              </Box>
              <Box>
                <Typography variant="subtitle2">Declared Serbian employer</Typography>
                <Typography variant="body1" sx={{ mt: 1 }}>
                  {record.employerDeclaredName}
                </Typography>
              </Box>
              <Box>
                <Typography variant="subtitle2">{t('ow14RecruitingAgencyLabel')}</Typography>
                <Typography variant="body1" sx={{ mt: 1 }}>
                  {record.recruitingAgencyName ?? t('labelNotApplicable')}
                </Typography>
              </Box>
              <Box>
                <Typography variant="subtitle2">Submitted timestamp (Asia/Dhaka)</Typography>
                <Typography variant="body1" className="tabular-nums" sx={{ mt: 1 }}>
                  {formatDateTime(record.submittedAt, 'Asia/Dhaka')}
                </Typography>
              </Box>
              <Box>
                <Typography variant="subtitle2">Routing policy</Typography>
                <Typography variant="body1" sx={{ mt: 1 }}>
                  {record.routing === 'DIRECT_DEFAULT'
                    ? t('routingDirect')
                    : t('routingOptionalReview')}
                </Typography>
              </Box>
            </Box>
          </OwSurfaceCard>

          <OwSurfaceCard
            icon={<VerifiedRoundedIcon />}
            title="Submitted supporting documents"
            subtitle="Open uploaded files in a temporary verified preview."
          >
            {record.documents.length === 0 ? (
              <Typography variant="body2">No supporting documents attached yet.</Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {record.documents.map((doc) => (
                  <Box
                    key={doc.linkId}
                    sx={{
                      p: 3.5,
                      borderRadius: `${OW09_RADIUS.studioTile}px`,
                      backgroundColor: OW09_COLORS.studioTintedSurface,
                      border: `1px solid ${OW09_COLORS.studioHairline}`,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '14px',
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle1">
                        {resolveLocalizedRecordLabel(locale, { en: doc.labelEn, bn: doc.labelBn })}
                      </Typography>
                      <Typography variant="body2">
                        {doc.fileName} · {doc.sha256.slice(0, 22)}
                      </Typography>
                    </Box>
                    <OwButton
                      intent="secondary"
                      onClick={() =>
                        handleOpenDocumentGrant(
                          doc.fileId,
                          resolveLocalizedRecordLabel(locale, { en: doc.labelEn, bn: doc.labelBn }),
                          doc.fileName,
                        )
                      }
                    >
                      {t('openSecurePreview')}
                    </OwButton>
                  </Box>
                ))}
              </Box>
            )}
          </OwSurfaceCard>

          {record.versionHistory && record.versionHistory.length > 0 && (
            <OwSurfaceCard
              data-testid="case-detail-version-history"
              title={t('versionHistoryTitle')}
              subtitle={t('intakeIndependentCaseClarification')}
            >
              <Stack spacing={1.5}>
                {record.versionHistory.map((ver) => (
                  <Box
                    key={`${ver.versionNumber}-${ver.revision}-${ver.recordedAt}`}
                    sx={{
                      p: '14px 18px',
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px solid ${OW09_COLORS.borderSubtle}`,
                      backgroundColor: OW09_COLORS.surfaceSubtle,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      gap: '12px',
                    }}
                  >
                    <Typography variant="body2">
                      <strong>v{ver.versionNumber} (Rev {ver.revision})</strong> · {ver.summary}
                    </Typography>
                    <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
                      {ver.actorName} · {formatDateTime(ver.recordedAt, 'Asia/Dhaka')}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </OwSurfaceCard>
          )}
        </Box>
      )}

      {/* Tab 1: Structured Evidence Review (FM09–FM12, A25, FM15, A28) */}
      {activeTab === 1 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <OwSurfaceCard
            icon={<FactCheckRoundedIcon />}
            title="Document, identity & employer review"
            subtitle="Confirm each uploaded document, passport identity, and employer offer before transfer."
            headerActions={
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
                {canIssueRequest && (
                  <OwButton intent="secondary" onClick={() => setRequestOpen(true)}>
                    {t('bdIssueRequestAction')}
                  </OwButton>
                )}
                {canCompleteReview && record.reviewStatus === 'IN_REVIEW' && (
                  <OwButton
                    intent="secondary"
                    loading={transitionReviewMutation.isPending}
                    onClick={() =>
                      transitionReviewMutation.mutate({
                        action: 'COMPLETE',
                        reason: reviewSummary || 'Review checks completed.',
                      })
                    }
                  >
                    {t('bdCompleteReviewAction')}
                  </OwButton>
                )}
                {canReopen && (
                  <OwButton intent="secondary" onClick={() => setReopenReviewOpen(true)}>
                    {t('bdReopenReviewAction')}
                  </OwButton>
                )}
              </Box>
            }
          >
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {/* FM09 Document-level review */}
              {docReviews.length > 0 && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  <Typography variant="subtitle1">Document-level verification</Typography>
                  {docReviews.map((docRev, index) => (
                    <Box
                      key={docRev.documentId}
                      sx={{
                        p: 3.5,
                        borderRadius: `${OW09_RADIUS.control}px`,
                        border: `1px solid ${OW09_COLORS.borderSubtle}`,
                        backgroundColor: OW09_COLORS.surfaceSubtle,
                        display: 'grid',
                        gridTemplateColumns: { xs: '1fr', md: '1fr 200px 1.4fr' },
                        gap: '20px',
                        alignItems: 'center',
                      }}
                    >
                      <Typography variant="subtitle2">{docRev.documentLabel}</Typography>
                      <OwSelectField
                        id={`fm09-status-${docRev.documentId}`}
                        label="Status"
                        value={docRev.status}
                        disabled={!canSaveReview}
                        onChange={(val) =>
                          setDocReviews((prev) =>
                            prev.map((item, i) =>
                              i === index ? { ...item, status: val as VerificationResultCode } : item,
                            ),
                          )
                        }
                        options={verificationOptions}
                      />
                      <OwTextField
                        id={`fm09-reason-${docRev.documentId}`}
                        label="Verification note"
                        value={docRev.reason}
                        readOnly={!canSaveReview}
                        onChange={(e) =>
                          setDocReviews((prev) =>
                            prev.map((item, i) =>
                              i === index ? { ...item, reason: e.target.value } : item,
                            ),
                          )
                        }
                      />
                    </Box>
                  ))}
                </Box>
              )}

              <Divider />

              {/* FM10 Identity Check */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <Typography variant="subtitle1">Identity verification check</Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: '20px' }}>
                  <OwTextField
                    id="fm10-kind"
                    label="Check type"
                    value={identityCheck.kind}
                    readOnly={!canSaveReview}
                    onChange={(e) => setIdentityCheck((prev) => ({ ...prev, kind: e.target.value }))}
                  />
                  <OwTextField
                    id="fm10-source"
                    label="Reference source"
                    value={identityCheck.source}
                    readOnly={!canSaveReview}
                    onChange={(e) => setIdentityCheck((prev) => ({ ...prev, source: e.target.value }))}
                  />
                  <OwSelectField
                    id="fm10-result"
                    label="Identity result"
                    value={identityCheck.result}
                    disabled={!canSaveReview}
                    onChange={(val) => {
                      const nextResult = val as VerificationResultCode;
                      setIdentityCheck((prev) => ({ ...prev, result: nextResult }));
                      setIdentityPassed(nextResult === 'MATCH');
                    }}
                    options={verificationOptions}
                  />
                </Box>
                <OwCheckboxField
                  id="bd-identity-check"
                  label="Identity & passport bio-page verified against application"
                  checked={identityPassed}
                  onChange={setIdentityPassed}
                  disabled={!canSaveReview}
                />
              </Box>

              <Divider />

              {/* FM11 Employer Check */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <Typography variant="subtitle1">Employer registry & offer check</Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: '20px' }}>
                  <OwTextField
                    id="fm11-registry"
                    label="Registry name"
                    value={employerCheck.registryName}
                    readOnly={!canSaveReview}
                    onChange={(e) =>
                      setEmployerCheck((prev) => ({ ...prev, registryName: e.target.value }))
                    }
                  />
                  <OwTextField
                    id="fm11-ref"
                    label="Registry reference code"
                    value={employerCheck.registryReference}
                    readOnly={!canSaveReview}
                    onChange={(e) =>
                      setEmployerCheck((prev) => ({ ...prev, registryReference: e.target.value }))
                    }
                  />
                  <OwSelectField
                    id="fm11-result"
                    label="Employer check result"
                    value={employerCheck.result}
                    disabled={!canSaveReview}
                    onChange={(val) => {
                      const nextResult = val as VerificationResultCode;
                      setEmployerCheck((prev) => ({ ...prev, result: nextResult }));
                      setEmployerPassed(nextResult === 'MATCH');
                    }}
                    options={verificationOptions}
                  />
                </Box>
                <OwCheckboxField
                  id="bd-employer-doc-check"
                  label="Supporting employer offer document is legible and complete"
                  checked={employerPassed}
                  onChange={setEmployerPassed}
                  disabled={!canSaveReview}
                />
              </Box>

              <Divider />

              {/* FM12 Summary & Internal Notes */}
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 4 }}>
                <OwTextField
                  id="bd-review-summary"
                  label="Review summary note"
                  value={reviewSummary}
                  onChange={(e) => setReviewSummary(e.target.value)}
                  multiline
                  minRows={3}
                  readOnly={!canSaveReview}
                />
                <OwTextField
                  id="bd-internal-note"
                  label="Internal staff note (not visible to applicant)"
                  value={internalNote}
                  onChange={(e) => setInternalNote(e.target.value)}
                  multiline
                  minRows={3}
                  readOnly={!canSaveReview}
                />
              </Box>

              {canSaveReview && (
                <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <OwButton
                    intent="primary"
                    loading={saveReviewMutation.isPending}
                    onClick={() => saveReviewMutation.mutate()}
                  >
                    {t('bdSaveReviewAction')}
                  </OwButton>
                </Box>
              )}
            </Box>
          </OwSurfaceCard>

          {/* Evidence Requests & Applicant Response Resolution (A26 / A28) */}
          <OwSurfaceCard title="Evidence requests & applicant responses">
            {record.evidenceRequests.length === 0 ? (
              <Typography variant="body2">No evidence requests issued for this case.</Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                {record.evidenceRequests.map((req) => (
                  <Box
                    key={req.requestId}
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
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        gap: '14px',
                        mb: 1,
                      }}
                    >
                      <Typography variant="subtitle1">
                        {req.requestId} · {req.category}
                      </Typography>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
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
                            {t('resolveResponse')}
                          </OwButton>
                        )}
                      </Box>
                    </Box>
                    <Typography variant="body1">{req.note}</Typography>
                    {req.responseSummary && (
                      <Typography variant="body2" sx={{ mt: 1.5, color: OW09_COLORS.success }}>
                        Applicant response: {req.responseSummary}
                        {req.responseAttachmentName ? ` (${req.responseAttachmentName})` : ''}
                      </Typography>
                    )}
                    {req.resolutionReason && (
                      <Typography variant="body2" sx={{ mt: 1, color: OW09_COLORS.primary }}>
                        Resolution ({req.resolutionDisposition}): {req.resolutionReason}
                      </Typography>
                    )}
                    <Typography variant="body2" className="tabular-nums" sx={{ mt: 1.5 }}>
                      Requested by {req.requestedBy} · {formatDateTime(req.requestedAt, 'Asia/Dhaka')}
                      {req.dueAt ? ` · Due ${req.dueAt}` : ''}
                    </Typography>
                  </Box>
                ))}
              </Box>
            )}
          </OwSurfaceCard>
        </Box>
      )}

      {/* Tab 2: Payments (strictly read-only A83 projection; NEVER manual Mark as paid) */}
      {activeTab === 2 && (
        <OwSurfaceCard
          title="Committed payment projection"
          subtitle="Immutable payment order history and receipts."
        >
          <Alert severity="info" sx={{ mb: 4 }}>
            {t('bdReadOnlyPaymentNotice')}
          </Alert>
          <Box sx={{ mb: 4 }}>
            <PerApplicantFeeBreakdownCard
              breakdown={
                record.feeBreakdown ??
                buildPerApplicantFeeBreakdown({
                  caseId: record.caseId,
                  reference: record.reference,
                  applicantName: record.applicantName,
                  submissionMode:
                    record.submissionMode ?? (record.submittingCompanyId ? 'COMPANY_REPRESENTATIVE' : 'INDIVIDUAL_WALK_IN'),
                  submittingCompanyName: record.submittingCompanyName,
                  recruitingAgencyName: record.recruitingAgencyName ?? null,
                  employerDeclaredName: record.employerDeclaredName,
                  amountBdt: record.amountBdt,
                })
              }
            />
          </Box>
          {record.paymentHistory.length === 0 ? (
            <Typography variant="body2">No payment orders have been created yet.</Typography>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {record.paymentHistory.map((pay) => (
                <Box
                  key={pay.paymentOrderId}
                  sx={{
                    p: 4,
                    borderRadius: `${OW09_RADIUS.control}px`,
                    border: `1px solid ${OW09_COLORS.borderSubtle}`,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '20px',
                  }}
                >
                  <Box>
                    <Typography variant="subtitle1" className="tabular-nums">
                      {pay.paymentOrderId} · {formatBdt(pay.amountBdt)}
                    </Typography>
                    <Typography variant="body2" className="tabular-nums" sx={{ mt: 0.5 }}>
                      {pay.channelLabel} {pay.selectedMethod ? `· ${pay.selectedMethod}` : ''} · Policy{' '}
                      {pay.feePolicyVersion} · {formatDateTime(pay.recordedAt, 'Asia/Dhaka')}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <OwStatusChip
                      label={formatStatusLabel(pay.status, locale)}
                      tone={pay.status === 'PAID' ? 'success' : 'warning'}
                      size="compact"
                    />
                    {pay.receiptReference && (
                      <OwButton
                        intent="secondary"
                        onClick={() => void handleOpenPaymentReceipt(pay)}
                      >
                        {t('viewReceipt')}
                      </OwButton>
                    )}
                  </Box>
                </Box>
              ))}
            </Box>
          )}
        </OwSurfaceCard>
      )}

      {/* Tab 3: Transfer to Serbia Office (A29 / FM13) */}
      {activeTab === 3 && (
        <Stack spacing={4}>
          <OwSurfaceCard
            title="Transfer to Serbia Office"
            subtitle="Requires locked application, committed paid order, eligible routing, and current revision match."
          >
            {record.transferReference ? (
              <Alert severity="success">
                Transfer committed: {record.transferReference} on{' '}
                {record.transferCommittedAt
                  ? formatDateTime(record.transferCommittedAt, 'Asia/Dhaka')
                  : '—'}
                . {record.serbiaAcknowledged ? 'Acknowledged by Serbia Office.' : 'Pending Serbia Office receipt.'}
              </Alert>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: '20px' }}>
                  <Box>
                    <Typography variant="subtitle2">Application lock state</Typography>
                    <Box sx={{ mt: 1 }}>
                      <OwStatusChip
                        label={record.locked ? 'Locked' : 'Unlocked draft'}
                        tone={record.locked ? 'success' : 'warning'}
                        size="compact"
                      />
                    </Box>
                  </Box>
                  <Box>
                    <Typography variant="subtitle2">Payment order</Typography>
                    <Box sx={{ mt: 1 }}>
                      <OwStatusChip
                        label={formatStatusLabel(record.paidStatus, locale)}
                        tone={record.paidStatus === 'PAID' ? 'success' : 'danger'}
                        size="compact"
                      />
                    </Box>
                  </Box>
                  <Box>
                    <Typography variant="subtitle2">Current revision</Typography>
                    <Typography variant="body1" className="tabular-nums" sx={{ mt: 1 }}>
                      Revision {record.revision}
                    </Typography>
                  </Box>
                </Box>

                {!transferCheck.valid && (
                  <Alert severity="warning">
                    {Object.values(transferCheck.errors).join(' ')}
                  </Alert>
                )}

                <Divider />

                <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <OwButton
                    intent="primary"
                    disabled={!canTransfer || !transferCheck.valid}
                    onClick={() => setTransferOpen(true)}
                  >
                    {t('bdTransferAction')}
                  </OwButton>
                </Box>
              </Box>
            )}
          </OwSurfaceCard>

          <SimulationCitizenAccessCard
            viewingCaseId={record.caseId}
            record={record}
            simulationAccess={getAuthorizedSimulationAccessForCase({
              targetCaseId: record.caseId,
              viewingCaseId: record.caseId,
              caseRecord: record,
              actor: session,
            })}
          />
        </Stack>
      )}

      {/* Tab 4: Released Verification Report Projection (ADM-30 / A80) */}
      {activeTab === 4 && (
        <OwSurfaceCard
          title={t('bdTabReleasedReport')}
          subtitle="Read-only projection of the verification report released by Serbia Office."
        >
          {!record.releasedReport ? (
            <OwEmptyState
              variant="empty"
              title="No verification report released yet"
              description="Once Serbia Office completes inspection, commits a decision, and releases the canonical report, it will appear here read-only."
            />
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {record.releasedReport.withdrawn && (
                <Alert severity="error">
                  This verification report was withdrawn by Serbia Office. Reason:{' '}
                  {record.releasedReport.withdrawalReason ?? 'Administrative withdrawal.'}
                </Alert>
              )}
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 4 }}>
                <Box>
                  <Typography variant="subtitle2">Report reference</Typography>
                  <Typography variant="subtitle1" className="tabular-nums" sx={{ mt: 1 }}>
                    {record.releasedReport.reportReference} (v{record.releasedReport.version})
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="subtitle2">Outcome</Typography>
                  <Box sx={{ mt: 1 }}>
                    <OwStatusChip
                      label={formatStatusLabel(record.releasedReport.outcome, locale)}
                      tone={record.releasedReport.outcome === 'APPROVED' ? 'success' : 'warning'}
                      size="compact"
                    />
                  </Box>
                </Box>
                <Box>
                  <Typography variant="subtitle2">Released timestamp</Typography>
                  <Typography variant="body2" className="tabular-nums" sx={{ mt: 1 }}>
                    {formatDateTime(record.releasedReport.releasedAt, 'Asia/Dhaka')}
                  </Typography>
                </Box>
              </Box>
              <Box sx={{ p: 4, borderRadius: `${OW09_RADIUS.control}px`, backgroundColor: OW09_COLORS.surfaceSubtle }}>
                <Typography variant="subtitle2">Publishable explanation (English)</Typography>
                <Typography variant="body1" sx={{ mt: 1 }}>
                  {record.releasedReport.explanationEn}
                </Typography>
                <Typography variant="subtitle2" sx={{ mt: '20px' }}>
                  Publishable explanation (Bengali)
                </Typography>
                <Typography variant="body1" sx={{ mt: 1 }}>
                  {record.releasedReport.explanationBn}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <OwButton
                  intent="primary"
                  disabled={record.releasedReport.withdrawn}
                  onClick={() => void handleOpenReleasedReport()}
                >
                  {t('openReleasedReport')}
                </OwButton>
              </Box>
            </Box>
          )}
        </OwSurfaceCard>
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
            {bdGuidePanel}
          </Box>
        )}
      </Box>

      <OwDrawer
        open={mobileGuideOpen}
        onClose={() => setMobileGuideOpen(false)}
        title={t('guideTitle')}
        hideHeader
        width={{ xs: '92vw', sm: 370 }}
        surfaceColor={OW09_COLORS.studioCanvas}
        bodyPadding="16px"
      >
        <OwStudioGuidePanel
          title={t('guideTitle')}
          subtitle={record.reference}
          completedCount={bdStepsDone}
          totalCount={4}
          progressLabel={t('guideProgress')}
          tilesSectionTitle={t('guideQuickJump')}
          collapseLabel={t('guideCloseButton')}
          onCloseMobile={() => setMobileGuideOpen(false)}
          tiles={[
            {
              id: 'bd-m-details',
              label: t('bdTabDetails'),
              statusText: `${record.documents.length}`,
              tone: activeTab === 0 ? 'primary' : 'neutral',
              icon: <DescriptionRoundedIcon />,
              active: activeTab === 0,
              onClick: () => {
                setActiveTab(0);
                setMobileGuideOpen(false);
              },
            },
            {
              id: 'bd-m-review',
              label: t('bdTabReview'),
              statusText: checksComplete ? t('guideStepDone') : t('guideStepCurrent'),
              tone: checksComplete ? 'success' : 'primary',
              icon: <FactCheckRoundedIcon />,
              active: activeTab === 1,
              onClick: () => {
                setActiveTab(1);
                setMobileGuideOpen(false);
              },
            },
            {
              id: 'bd-m-pay',
              label: t('bdTabPayments'),
              statusText: formatStatusLabel(record.paidStatus, locale),
              tone: paidComplete ? 'success' : 'warning',
              icon: <ReceiptLongRoundedIcon />,
              active: activeTab === 2,
              onClick: () => {
                setActiveTab(2);
                setMobileGuideOpen(false);
              },
            },
            {
              id: 'bd-m-transfer',
              label: record.releasedReport ? t('bdTabReleasedReport') : t('bdTabTransfer'),
              statusText: transferredComplete ? t('guideStepDone') : t('guideStepWaiting'),
              tone: transferredComplete ? 'success' : 'neutral',
              icon: record.releasedReport ? <VerifiedRoundedIcon /> : <SendRoundedIcon />,
              active: activeTab === (record.releasedReport ? 4 : 3),
              onClick: () => {
                setActiveTab(record.releasedReport ? 4 : 3);
                setMobileGuideOpen(false);
              },
            },
          ]}
          checklistSectionTitle={t('guideChecklistTitle')}
          checklist={[
            {
              id: 'm-pay',
              title: t('wfBdStage1'),
              helper: paidComplete
                ? 'Application locked and payment confirmed.'
                : 'Requires submitted application and completed payment.',
              state: paidComplete ? 'done' : 'current',
              onClick: () => {
                setActiveTab(2);
                setMobileGuideOpen(false);
              },
            },
            {
              id: 'm-docs',
              title: t('wfBdStage2'),
              helper: checksComplete
                ? 'Passport, employer offer, and supporting files checked.'
                : 'Verify passport bio-page, employer document, and save review checks.',
              state: checksComplete || reviewComplete ? 'done' : paidComplete ? 'current' : 'pending',
              onClick: () => {
                setActiveTab(1);
                setMobileGuideOpen(false);
              },
            },
            {
              id: 'm-complete',
              title: t('bdCompleteReviewAction'),
              helper: reviewComplete
                ? 'Review signed off and eligible for transfer.'
                : 'Sign off review once all checks are saved.',
              state: reviewComplete ? 'done' : checksComplete ? 'current' : 'pending',
              onClick: () => {
                setActiveTab(1);
                setMobileGuideOpen(false);
              },
            },
            {
              id: 'm-transfer',
              title: t('wfBdStage4'),
              helper: transferredComplete
                ? 'Transferred to Serbia Office intake queue.'
                : 'Commit the final handoff so Serbia Office can verify employer sites.',
              state: transferredComplete ? 'done' : reviewComplete ? 'current' : 'pending',
              onClick: () => {
                setActiveTab(3);
                setMobileGuideOpen(false);
              },
            },
          ]}
        />
      </OwDrawer>

      {/* FM15 Evidence Request Modal */}
      <OwDialog
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        title={t('bdIssueRequestAction')}
        subtitle={record.reference}
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setRequestOpen(false)}>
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
            id="fm15-type"
            label="Request type"
            value={requestType}
            onChange={setRequestType}
            options={[
              { value: 'DOCUMENT_CLARIFICATION', label: 'Document clarification / re-upload' },
              { value: 'EMPLOYER_CONFIRMATION', label: 'Employer offer confirmation' },
              { value: 'AUTHORIZATION_PROOF', label: 'Representative authorization proof' },
            ]}
          />
          <OwSelectField
            id="fm15-category"
            label="Evidence category"
            value={requestCategory}
            onChange={setRequestCategory}
            options={[
              { value: 'Passport clarity', label: 'Passport bio-page clarity' },
              { value: 'Employer offer annex', label: 'Employer offer / salary annex' },
              { value: 'Company authorization', label: 'Submitting company authorization' },
            ]}
          />
          <OwDateField
            id="fm15-due-date"
            label="Response due date (optional)"
            value={requestDueDate}
            onChange={(e) => setRequestDueDate(e.target.value)}
          />
          <OwTextField
            id="fm15-note"
            label="Instructions for applicant"
            value={requestNote}
            onChange={(e) => setRequestNote(e.target.value)}
            required
            multiline
            minRows={3}
            placeholder="Describe the exact document or clarification required"
            errorText={requestError ?? undefined}
          />
        </Box>
      </OwDialog>

      {/* A28 Resolve Evidence Request Dialog */}
      <OwDialog
        open={Boolean(resolvingReqId)}
        onClose={() => setResolvingReqId(null)}
        title="Resolve applicant evidence response"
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
            id="a28-disposition"
            label="Resolution disposition"
            value={resolveDisposition}
            onChange={(val) => setResolveDisposition(val as 'ACCEPTED' | 'FOLLOW_UP_REQUIRED')}
            options={[
              { value: 'ACCEPTED', label: 'Accepted — evidence satisfactory' },
              { value: 'FOLLOW_UP_REQUIRED', label: 'Follow-up required — keep open' },
            ]}
          />
          <OwTextField
            id="a28-reason"
            label="Resolution rationale"
            value={resolveReason}
            onChange={(e) => setResolveReason(e.target.value)}
            required
            multiline
            minRows={3}
            placeholder="Document why the applicant response was accepted or requires follow-up"
          />
        </Box>
      </OwDialog>

      {/* A25 Reopen Review Dialog */}
      <OwConfirmDialog
        open={reopenReviewOpen}
        onClose={() => setReopenReviewOpen(false)}
        onConfirm={async (reason) => {
          await transitionReviewMutation.mutateAsync({ action: 'REOPEN', reason });
        }}
        title={t('bdReopenReviewAction')}
        description="Reopen this completed Bangladesh review prior to Serbia Office receipt."
        confirmLabel={t('bdReopenReviewAction')}
        cancelLabel={t('cancel')}
        requireReason
        reasonLabel="Mandatory reopen reason"
        revisionLabel={`Expected revision: ${record.revision}`}
        loading={transitionReviewMutation.isPending}
      />

      {/* SC23 Transfer Confirmation Modal (FM13) */}
      <OwConfirmDialog
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        onConfirm={async (reason) => {
          await transferMutation.mutateAsync(reason);
        }}
        title={t('bdTransferAction')}
        description={`Confirm transfer of ${record.reference} (${record.applicantName}) to the Serbia Office intake queue.`}
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        requireReason={record.routing === 'OPTIONAL_REVIEW'}
        reasonLabel="Transfer readiness reason"
        revisionLabel={`Expected record revision: ${record.revision}`}
        loading={transferMutation.isPending}
      />

      {/* FM14 Assign Review Officer Modal (A22) */}
      <OwDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={t('bdAssignAction')}
        subtitle={`${record.reference} · Expected revision ${record.revision}`}
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setAssignOpen(false)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={assignMutation.isPending}
              onClick={() => assignMutation.mutate()}
            >
              {t('confirm')}
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <OwSelectField
            id="fm14-assignee"
            label="Bangladesh Office officer"
            value={assigneeId}
            onChange={setAssigneeId}
            required
            options={BD_REVIEWERS.map((r) => ({ value: r.id, label: r.name }))}
          />
          <OwTextField
            id="fm14-note"
            label="Assignment handoff note (optional)"
            value={assignNote}
            onChange={(e) => setAssignNote(e.target.value)}
            multiline
            minRows={2}
            placeholder="Specify priority review focus or evidence handoff context"
          />
        </Box>
      </OwDialog>

      <OwDocumentPreview
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        document={previewDoc}
        onDownload={(docId) => notify(`Prepared authorized download for ${docId}.`, 'info')}
      />
    </Box>
  );
};

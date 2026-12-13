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
import { OwCheckboxField } from '../../shared/forms/OwCheckboxField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import { validateTransferPrerequisites } from '../../utilities/validation';

/**
 * SC22 / SC23 / SC24 / SC53 — Unified Bangladesh Office Case Details, Review, Payments & Transfer.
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

  // Evidence request modal (FM15)
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestCategory, setRequestCategory] = useState('Employer offer annex');
  const [requestNote, setRequestNote] = useState('');
  const [requestError, setRequestError] = useState<string | null>(null);

  // Transfer confirmation (SC23 / FM13)
  const [transferOpen, setTransferOpen] = useState(false);

  // Assign reviewer modal (A22 / FM14)
  const [assignOpen, setAssignOpen] = useState(false);
  const [assigneeId, setAssigneeId] = useState('stf-bd-lead-01');
  const [assignNote, setAssignNote] = useState('');

  // Shared receipt preview (CMP-DOC-01)
  const [previewDoc, setPreviewDoc] = useState<DocumentPreviewMetadata | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['bangladesh-case', caseId],
    queryFn: () => adminApi.getBangladeshCase(caseId),
    enabled: Boolean(caseId),
  });

  const record = data?.data;

  useEffect(() => {
    if (record) {
      setIdentityPassed(record.identityCheckPassed);
      setEmployerPassed(record.employerDocCheckPassed);
      setReviewSummary(record.reviewSummaryNote);
    }
  }, [record]);

  const saveReviewMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing case or session');
      return adminApi.saveBangladeshReview({
        caseId: record.caseId,
        expectedRevision: record.revision,
        identityCheckPassed: identityPassed,
        employerDocCheckPassed: employerPassed,
        reviewSummaryNote: reviewSummary,
        actor: session,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bangladesh-case', caseId] });
      queryClient.invalidateQueries({ queryKey: ['bangladesh-queue'] });
      notify('Bangladesh evidence review checks saved (A24).', 'success');
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Unable to save review.', 'error');
    },
  });

  const issueRequestMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing case or session');
      return adminApi.issueEvidenceRequest({
        caseId: record.caseId,
        category: requestCategory,
        note: requestNote,
        actor: session,
      });
    },
    onSuccess: () => {
      setRequestOpen(false);
      setRequestNote('');
      setRequestError(null);
      queryClient.invalidateQueries({ queryKey: ['bangladesh-case', caseId] });
      queryClient.invalidateQueries({ queryKey: ['bangladesh-queue'] });
      notify('Structured evidence request issued (A26 / FM15).', 'success');
    },
    onError: (err) => {
      setRequestError(err instanceof Error ? err.message : 'Unable to issue evidence request.');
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
      queryClient.invalidateQueries({ queryKey: ['bangladesh-case', caseId] });
      queryClient.invalidateQueries({ queryKey: ['bangladesh-queue'] });
      notify('Transfer committed to Serbia Office (A29).', 'success');
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Transfer failed.', 'error');
    },
  });

  const BD_REVIEWERS = [
    { id: 'stf-bd-lead-01', name: 'Farhana Rahman (BD_LEAD)' },
    { id: 'stf-bd-rev-05', name: 'Tariqul Islam (BD_REVIEWER)' },
    { id: 'stf-bd-intake-02', name: 'Mahmudul Hasan (BD_INTAKE)' },
  ];

  const assignMutation = useMutation({
    mutationFn: () => {
      if (!record || !session) throw new Error('Missing case or session');
      const selected = BD_REVIEWERS.find((r) => r.id === assigneeId) ?? BD_REVIEWERS[0];
      return adminApi.assignBangladeshReviewer({
        caseId: record.caseId,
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
      queryClient.invalidateQueries({ queryKey: ['bangladesh-case', caseId] });
      queryClient.invalidateQueries({ queryKey: ['bangladesh-queue'] });
      notify('Review officer assigned with audit record (A22 / FM14).', 'success');
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Assignment failed.', 'error');
    },
  });

  if (isLoading) {
    return (
      <OwSurfaceCard>
        <Typography variant="body1">Loading case record...</Typography>
      </OwSurfaceCard>
    );
  }

  if (error || !record) {
    return (
      <OwSurfaceCard>
        <OwEmptyState
          variant="error"
          title={error instanceof Error ? error.message : 'Case could not be loaded.'}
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

  const canAssign =
    canPerformAction({
      session,
      action: 'BD_ASSIGN_REVIEWER',
      requiredOffice: 'BD',
      recordAllowedActions: record.allowedActions,
    }) || session?.activeRole === 'BD_LEAD';

  const canTransfer = canPerformAction({
    session,
    action: 'BD_TRANSFER_TO_SERBIA',
    requiredOffice: 'BD',
    recordAllowedActions: record.allowedActions,
  });

  const transferCheck = validateTransferPrerequisites(record, 'Satisfactory pre-transfer check');

  const sourceLabel =
    record.source === 'SELF_SERVICE'
      ? t('sourceSelfService')
      : record.source === 'BD_ASSISTED'
        ? t('sourceBdAssisted')
        : t('sourceCompanyAssisted');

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
          canAssign && !record.transferReference ? (
            <OwButton
              intent="secondary"
              onClick={() => {
                setAssigneeId(record.assigneeId ?? BD_REVIEWERS[0].id);
                setAssignOpen(true);
              }}
            >
              {t('bdAssignAction')} (A22)
            </OwButton>
          ) : undefined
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

      <Box sx={{ borderBottom: `1px solid ${OW09_COLORS.border}`, mb: 5 }}>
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
        </Tabs>
      </Box>

      {/* Tab 0: SC22 Application Details (synchronized read-only projection) */}
      {activeTab === 0 && (
        <OwSurfaceCard title={t('bdTabDetails')} subtitle="Synchronized Citizen application projection (read-only)">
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
      )}

      {/* Tab 1: SC24 Evidence Review (FM09-FM12, FM15) */}
      {activeTab === 1 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <OwSurfaceCard
            title="Evidence review checks (FM09–FM12)"
            subtitle="Documented verification checks without altering the locked Citizen application."
            headerActions={
              canIssueRequest ? (
                <OwButton intent="secondary" onClick={() => setRequestOpen(true)}>
                  {t('bdIssueRequestAction')}
                </OwButton>
              ) : undefined
            }
          >
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <OwCheckboxField
                id="bd-identity-check"
                label="FM10 — Identity & passport bio-page matches applicant submission"
                checked={identityPassed}
                onChange={setIdentityPassed}
                disabled={!canSaveReview}
              />
              <OwCheckboxField
                id="bd-employer-doc-check"
                label="FM11 — Supporting employer offer document is legible and complete"
                checked={employerPassed}
                onChange={setEmployerPassed}
                disabled={!canSaveReview}
              />
              <OwTextField
                id="bd-review-summary"
                label="FM12 — Review summary note"
                value={reviewSummary}
                onChange={(e) => setReviewSummary(e.target.value)}
                multiline
                minRows={3}
                readOnly={!canSaveReview}
              />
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

          <OwSurfaceCard title="Evidence requests (FM15 / A26)">
            {record.evidenceRequests.length === 0 ? (
              <Typography variant="body2">No evidence requests issued for this case.</Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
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
                        gap: 2,
                        mb: 1,
                      }}
                    >
                      <Typography variant="subtitle1">
                        {req.requestId} · {req.category}
                      </Typography>
                      <OwStatusChip
                        label={formatStatusLabel(req.status, locale)}
                        tone={req.status === 'OPEN' ? 'warning' : 'success'}
                        size="compact"
                      />
                    </Box>
                    <Typography variant="body1">{req.note}</Typography>
                    {req.responseSummary && (
                      <Typography variant="body2" sx={{ mt: 1.5, color: OW09_COLORS.success }}>
                        Applicant response: {req.responseSummary}
                      </Typography>
                    )}
                    <Typography variant="body2" className="tabular-nums" sx={{ mt: 1.5 }}>
                      Requested by {req.requestedBy} · {formatDateTime(req.requestedAt, 'Asia/Dhaka')}
                    </Typography>
                  </Box>
                ))}
              </Box>
            )}
          </OwSurfaceCard>
        </Box>
      )}

      {/* Tab 2: SC53 Payments (strictly read-only A83 projection; NEVER manual Mark as paid) */}
      {activeTab === 2 && (
        <OwSurfaceCard
          title="Committed payment projection (SC53 / A83)"
          subtitle="Immutable payment order history and receipts."
        >
          <Alert severity="info" sx={{ mb: 5 }}>
            {t('bdReadOnlyPaymentNotice')}
          </Alert>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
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
                  gap: 3,
                }}
              >
                <Box>
                  <Typography variant="subtitle1" className="tabular-nums">
                    {pay.paymentOrderId} · {formatBdt(pay.amountBdt)}
                  </Typography>
                  <Typography variant="body2" className="tabular-nums" sx={{ mt: 0.5 }}>
                    {pay.channelLabel} · Policy {pay.feePolicyVersion} ·{' '}
                    {formatDateTime(pay.recordedAt, 'Asia/Dhaka')}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <OwStatusChip
                    label={formatStatusLabel(pay.status, locale)}
                    tone={pay.status === 'PAID' ? 'success' : 'warning'}
                    size="compact"
                  />
                  {pay.receiptReference && (
                    <OwButton
                      intent="secondary"
                      onClick={() =>
                        setPreviewDoc({
                          documentId: pay.receiptReference!,
                          title: `Payment receipt ${pay.receiptReference}`,
                          documentType: 'Simulated payment receipt (A83)',
                          versionLabel: pay.feePolicyVersion,
                          verificationLabel: 'Committed paid order',
                          verificationTone: 'success',
                          issuedAt: formatDateTime(pay.recordedAt, 'Asia/Dhaka'),
                          canDownload: true,
                          sections: [
                            {
                              heading: 'Order summary',
                              body: `Case reference: ${record.reference}\nApplicant: ${record.applicantName}\nOrder ID: ${pay.paymentOrderId}\nAmount: ${formatBdt(pay.amountBdt)}`,
                            },
                            {
                              heading: 'Disclosure',
                              body: 'Generated within private One World.BD payment simulation scope. Read-only receipt projection.',
                            },
                          ],
                        })
                      }
                    >
                      View receipt
                    </OwButton>
                  )}
                </Box>
              </Box>
            ))}
          </Box>
        </OwSurfaceCard>
      )}

      {/* Tab 3: SC23 Transfer to Serbia Office (A29 / FM13) */}
      {activeTab === 3 && (
        <OwSurfaceCard
          title="Transfer to Serbia Office (SC23 / A29)"
          subtitle="Requires locked application, committed paid order, eligible routing, and current revision match."
        >
          {record.transferReference ? (
            <Alert severity="success">
              Transfer committed: {record.transferReference} on{' '}
              {record.transferCommittedAt
                ? formatDateTime(record.transferCommittedAt, 'Asia/Dhaka')
                : '—'}
              . Duplicate transfer commands are blocked by backend idempotency.
            </Alert>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 3 }}>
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
      )}

      {/* FM15 Evidence Request Modal */}
      <OwDialog
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        title={t('bdIssueRequestAction')}
        subtitle={`${record.reference} · FM15`}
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
        reasonLabel="FM13 — Transfer readiness reason"
        revisionLabel={`Expected record revision: ${record.revision}`}
        loading={transferMutation.isPending}
      />

      {/* FM14 Assign Review Officer Modal (A22) */}
      <OwDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={`${t('bdAssignAction')} (A22 / FM14)`}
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

import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import { useQuery } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import type {
  InspectionAccessEventRecord,
  InspectionAreaId,
  InspectionCriterionRecord,
  InspectionEvidenceBundle,
  InspectionHeaderRecord,
  InspectionHistoryAttempt,
  InspectionOutcome,
  SiteAccessResult,
  SiteRecord,
  StaffSession,
  UploadedFileSlotRecord,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { OwDocumentUploader } from '../../shared/documents/OwDocumentUploader';
import { OwCheckboxField } from '../../shared/forms/OwCheckboxField';
import { OwDateField } from '../../shared/forms/OwDateField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedRecordLabel } from '../../utilities/formatters';
import {
  evaluateInspectionLockReadiness,
  validateInspectionCriterion,
} from '../../utilities/validation';

export interface SerbiaInspectionPanelProps {
  caseId: string;
  attemptId: string;
  actor: StaffSession;
  sites: SiteRecord[];
  header: InspectionHeaderRecord;
  accessEvents: InspectionAccessEventRecord[];
  criteria: InspectionCriterionRecord[];
  evidence: InspectionEvidenceBundle;
  history: InspectionHistoryAttempt[];
  locked: boolean;
  attemptNumber: number;
  canEdit: boolean;
  canLock: boolean;
  canReinspect?: boolean;
  saving: boolean;
  savingAccess: boolean;
  locking: boolean;
  onChangeHeader: (next: InspectionHeaderRecord) => void;
  onChangeCriteria: (next: InspectionCriterionRecord[]) => void;
  onChangeEvidence: (next: InspectionEvidenceBundle) => void;
  onSaveDraft: () => void;
  onRecordAccessEvent: (event: {
    area: InspectionAreaId;
    result: SiteAccessResult;
    actualVisitAt: string;
    note: string;
  }) => void;
  onLockInspection: () => void;
  onRequestReinspection?: () => void;
}

/**
 * Shared 3-Area, 30-Criterion Inspection Architecture (SC30–SC34 / FM16–FM19).
 * Covers exact EM01–EM10, WO01–WO10, AC01–AC10 criteria, separate FM19 site access events (A38),
 * real FM18 evidence uploads (A04–A06), A39 validation preview, and locked attempt history (ADM-44–ADM-51).
 */
export const SerbiaInspectionPanel: React.FC<SerbiaInspectionPanelProps> = ({
  caseId,
  attemptId,
  actor,
  sites,
  header,
  accessEvents,
  criteria,
  evidence,
  history,
  locked,
  attemptNumber,
  canEdit,
  canLock,
  canReinspect = false,
  saving,
  savingAccess,
  locking,
  onChangeHeader,
  onChangeCriteria,
  onChangeEvidence,
  onSaveDraft,
  onRecordAccessEvent,
  onLockInspection,
  onRequestReinspection,
}) => {
  const { t, locale, formatDateTime } = useLocalization();
  const [activeArea, setActiveArea] = useState<InspectionAreaId>('EMPLOYER');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const { data: previewQueryData } = useQuery({
    queryKey: createScopedQueryKey(actor, 'serbia', 'inspection-preview', attemptId),
    queryFn: () => adminApi.getInspectionPreview(attemptId),
    enabled: Boolean(attemptId) && previewOpen,
  });

  // Local editable FM19 state per area
  const currentAccess = useMemo<InspectionAccessEventRecord>(() => {
    const found = accessEvents.find((e) => e.area === activeArea);
    return (
      found ?? {
        area: activeArea,
        result: 'UNCONFIRMED',
        actualVisitAt: '',
        note: '',
        recordedBy: actor.fullName,
        updatedAt: '',
      }
    );
  }, [accessEvents, activeArea, actor.fullName]);

  const [accessDrafts, setAccessDrafts] = useState<
    Partial<Record<InspectionAreaId, { result: SiteAccessResult; actualVisitAt: string; note: string }>>
  >({});

  const activeAccessDraft = accessDrafts[activeArea] ?? {
    result: currentAccess.result,
    actualVisitAt: currentAccess.actualVisitAt,
    note: currentAccess.note,
  };

  const updateAccessDraft = (
    patch: Partial<{ result: SiteAccessResult; actualVisitAt: string; note: string }>,
  ) => {
    setAccessDrafts((prev) => ({
      ...prev,
      [activeArea]: { ...activeAccessDraft, ...patch },
    }));
  };

  const readiness = useMemo(
    () => evaluateInspectionLockReadiness(criteria, accessEvents),
    [criteria, accessEvents],
  );

  const areaCriteria = useMemo(
    () => criteria.filter((item) => item.area === activeArea),
    [criteria, activeArea],
  );

  const areaCompletion = (area: InspectionAreaId) => {
    const subset = criteria.filter((c) => c.area === area);
    const validCount = subset.filter((c) => validateInspectionCriterion(c).valid).length;
    return `${validCount}/${subset.length}`;
  };

  const updateCriterion = (criterionId: string, patch: Partial<InspectionCriterionRecord>) => {
    if (locked || !canEdit) return;
    onChangeCriteria(
      criteria.map((item) =>
        item.criterionId === criterionId ? { ...item, ...patch } : item,
      ),
    );
  };

  const workplaceSites = sites.filter((s) => s.siteType === 'WORKPLACE');
  const accommodationSites = sites.filter((s) => s.siteType === 'ACCOMMODATION');

  const summaryCounts = useMemo(
    () => ({
      satisfactory: criteria.filter((c) => c.outcome === 'SATISFACTORY').length,
      unsatisfactory: criteria.filter((c) => c.outcome === 'UNSATISFACTORY').length,
      notApplicable: criteria.filter((c) => c.outcome === 'NOT_APPLICABLE').length,
      unableToVerify: criteria.filter((c) => c.outcome === 'UNABLE_TO_VERIFY').length,
    }),
    [criteria],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      {/* FM16 Inspection Header & Lock Control */}
      <OwSurfaceCard
        title={`Inspection attempt #${attemptNumber || 1} — 30 pinned criteria`}
        subtitle="Exact 4 outcomes (Satisfactory, Unsatisfactory, Not applicable, Unable to verify). Final acceptance is server-derived."
        headerActions={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center' }}>
            <OwStatusChip
              label={
                locked
                  ? 'Inspection locked'
                  : `${readiness.completedValid}/${readiness.total} criteria valid`
              }
              tone={locked ? 'success' : readiness.canLock ? 'success' : 'warning'}
            />
            {history.length > 0 && (
              <OwButton
                intent="text"
                startIcon={<HistoryRoundedIcon />}
                onClick={() => setHistoryOpen(true)}
              >
                History ({history.length})
              </OwButton>
            )}
            <OwButton intent="secondary" onClick={() => setPreviewOpen(true)}>
              Validation summary
            </OwButton>
            {!locked && canEdit && (
              <OwButton intent="secondary" loading={saving} onClick={onSaveDraft}>
                Save draft
              </OwButton>
            )}
            {!locked && canLock && (
              <OwButton
                intent="primary"
                loading={locking}
                disabled={!readiness.canLock}
                onClick={onLockInspection}
              >
                {t('rsLockInspection')}
              </OwButton>
            )}
            {locked && canReinspect && onRequestReinspection && (
              <OwButton intent="secondary" onClick={onRequestReinspection}>
                {t('rsStartReinspection')}
              </OwButton>
            )}
          </Box>
        }
      >
        {locked && (
          <Alert severity="success" sx={{ mb: 4 }}>
            This inspection attempt is locked. Direct edits are disabled; initiate an authorized reinspection if new findings are required.
          </Alert>
        )}

        {!locked && readiness.blockingAccessAreas.length > 0 && (
          <Alert severity="warning" sx={{ mb: '20px' }}>
            Site access must be recorded as GRANTED with actual Europe/Belgrade visit time for:{' '}
            {readiness.blockingAccessAreas.join(', ')}.
          </Alert>
        )}

        {!locked && readiness.blockingCriteriaIds.length > 0 && (
          <Alert severity="warning" sx={{ mb: 4 }}>
            {readiness.blockingCriteriaIds.length} criteria still require valid outcomes, reasons, or evidence before locking:{' '}
            {readiness.blockingCriteriaIds.slice(0, 6).join(', ')}
            {readiness.blockingCriteriaIds.length > 6 ? '…' : ''}.
          </Alert>
        )}

        {readiness.hasUnableToVerify && (
          <Alert severity="info" sx={{ mb: 4 }}>
            One or more criteria are marked &quot;Unable to verify&quot;. Denied access or unable-to-verify items are never treated as passing evidence.
          </Alert>
        )}

        {/* FM16 Inspection Header Fields */}
        <Box
          sx={{
            p: 4,
            mb: 5,
            borderRadius: `${OW09_RADIUS.control}px`,
            border: `1px solid ${OW09_COLORS.borderSubtle}`,
            backgroundColor: OW09_COLORS.surfaceSubtle,
          }}
        >
          <Typography variant="subtitle1" sx={{ mb: '20px' }}>
            Inspection header & pinned site versions
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, 1fr)' }, gap: '20px' }}>
            <OwSelectField
              id="fm16-workplace-site"
              label="Workplace site version"
              value={header.workplaceSiteId}
              disabled={locked || !canEdit}
              onChange={(val) => onChangeHeader({ ...header, workplaceSiteId: val })}
              options={[
                { value: '', label: 'Select workplace site' },
                ...workplaceSites.map((s) => ({
                  value: s.siteId,
                  label: `v${s.version} · ${s.address}`,
                })),
              ]}
            />
            <OwSelectField
              id="fm16-accommodation-site"
              label="Accommodation site version"
              value={header.accommodationSiteId}
              disabled={locked || !canEdit}
              onChange={(val) => onChangeHeader({ ...header, accommodationSiteId: val })}
              options={[
                { value: '', label: 'Select accommodation site' },
                ...accommodationSites.map((s) => ({
                  value: s.siteId,
                  label: `v${s.version} · ${s.address}`,
                })),
              ]}
            />
            <OwDateField
              id="fm16-date"
              label="Inspection date"
              value={header.inspectionDate}
              readOnly={locked || !canEdit}
              onChange={(e) => onChangeHeader({ ...header, inspectionDate: e.target.value })}
            />
            <OwTextField
              id="fm16-location"
              label="Location summary"
              value={header.locationSummary}
              readOnly={locked || !canEdit}
              onChange={(e) => onChangeHeader({ ...header, locationSummary: e.target.value })}
            />
          </Box>
        </Box>

        <Box sx={{ borderBottom: `1px solid ${OW09_COLORS.border}`, mb: 5 }}>
          <Tabs
            value={activeArea}
            onChange={(_e, val) => setActiveArea(val as InspectionAreaId)}
            variant="scrollable"
            scrollButtons="auto"
            aria-label="Inspection areas"
          >
            <Tab
              value="EMPLOYER"
              sx={{ whiteSpace: 'nowrap' }}
              label={`${t('rsAreaEmployer')} (${areaCompletion('EMPLOYER')})`}
            />
            <Tab
              value="WORKPLACE"
              sx={{ whiteSpace: 'nowrap' }}
              label={`${t('rsAreaWorkplace')} (${areaCompletion('WORKPLACE')})`}
            />
            <Tab
              value="ACCOMMODATION"
              sx={{ whiteSpace: 'nowrap' }}
              label={`${t('rsAreaAccommodation')} (${areaCompletion('ACCOMMODATION')})`}
            />
          </Tabs>
        </Box>

        {/* Separate FM19 Site Access & Visit Record (A38) for Active Area */}
        <Box
          sx={{
            p: '20px',
            mb: '24px',
            borderRadius: `${OW09_RADIUS.control}px`,
            border: `1px solid ${
              currentAccess.result === 'GRANTED' ? OW09_COLORS.borderSubtle : OW09_COLORS.warning
            }`,
            backgroundColor: OW09_COLORS.surface,
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
            <Box>
              <Typography variant="subtitle1">
                Site access & visit record — {activeArea}
              </Typography>
              <Typography variant="body2">
                Recorded separately from criterion outcomes using Europe/Belgrade visit timestamp.
              </Typography>
            </Box>
            <OwStatusChip
              label={`Access: ${currentAccess.result}`}
              tone={
                currentAccess.result === 'GRANTED'
                  ? 'success'
                  : currentAccess.result === 'DENIED'
                    ? 'danger'
                    : 'warning'
              }
              size="compact"
            />
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '220px 240px 1fr auto' }, gap: '16px', alignItems: 'end' }}>
            <OwSelectField
              id={`fm19-result-${activeArea}`}
              label="Access outcome"
              value={activeAccessDraft.result}
              disabled={locked || !canEdit}
              onChange={(val) => updateAccessDraft({ result: val as SiteAccessResult })}
              options={[
                { value: 'GRANTED', label: 'Granted' },
                { value: 'DENIED', label: 'Denied (non-passing)' },
                { value: 'UNCONFIRMED', label: 'Unconfirmed (non-passing)' },
              ]}
            />
            <OwTextField
              id={`fm19-visit-${activeArea}`}
              label="Actual visit time (Belgrade)"
              type="datetime-local"
              value={activeAccessDraft.actualVisitAt}
              readOnly={locked || !canEdit}
              onChange={(e) => updateAccessDraft({ actualVisitAt: e.target.value })}
            />
            <OwTextField
              id={`fm19-note-${activeArea}`}
              label="Access observation or obstacle note"
              value={activeAccessDraft.note}
              readOnly={locked || !canEdit}
              onChange={(e) => updateAccessDraft({ note: e.target.value })}
            />
            {!locked && canEdit && (
              <OwButton
                intent="secondary"
                loading={savingAccess}
                onClick={() =>
                  onRecordAccessEvent({
                    area: activeArea,
                    result: activeAccessDraft.result,
                    actualVisitAt: activeAccessDraft.actualVisitAt,
                    note: activeAccessDraft.note,
                  })
                }
              >
                Record access
              </OwButton>
            )}
          </Box>
        </Box>

        {/* 10 Criteria for Active Area */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {areaCriteria.map((criterion) => {
            const check = validateInspectionCriterion(criterion);
            const label = resolveLocalizedRecordLabel(locale, {
              en: criterion.labelEn,
              bn: criterion.labelBn,
            });

            return (
              <Box
                key={criterion.criterionId}
                data-testid={`criterion-${criterion.criterionId}`}
                sx={{
                  p: 4,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  border: `1px solid ${check.valid ? OW09_COLORS.borderSubtle : OW09_COLORS.border}`,
                  backgroundColor: OW09_COLORS.surfaceSubtle,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '20px',
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '14px',
                  }}
                >
                  <Typography variant="subtitle1">
                    {criterion.criterionId} · {label}
                  </Typography>
                  <OwStatusChip
                    label={
                      check.valid
                        ? criterion.outcome === 'UNABLE_TO_VERIFY'
                          ? 'Recorded (non-passing)'
                          : 'Validated'
                        : 'Action required'
                    }
                    tone={
                      !check.valid
                        ? 'warning'
                        : criterion.outcome === 'UNSATISFACTORY' ||
                            criterion.outcome === 'UNABLE_TO_VERIFY'
                          ? 'danger'
                          : 'success'
                    }
                    size="compact"
                  />
                </Box>

                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', md: '260px 1fr' },
                    gap: '20px',
                    alignItems: 'start',
                  }}
                >
                  <OwSelectField
                    id={`outcome-${criterion.criterionId}`}
                    label="Inspection result"
                    value={criterion.outcome ?? ''}
                    onChange={(val) =>
                      updateCriterion(criterion.criterionId, {
                        outcome: (val || null) as InspectionOutcome | null,
                      })
                    }
                    disabled={locked || !canEdit}
                    placeholder="Select result"
                    options={[
                      { value: 'SATISFACTORY', label: t('rsOutcomeSatisfactory') },
                      { value: 'UNSATISFACTORY', label: t('rsOutcomeUnsatisfactory') },
                      { value: 'NOT_APPLICABLE', label: t('rsOutcomeNotApplicable') },
                      { value: 'UNABLE_TO_VERIFY', label: t('rsOutcomeUnableToVerify') },
                    ]}
                  />

                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    {criterion.outcome === 'SATISFACTORY' && (
                      <OwTextField
                        id={`obs-${criterion.criterionId}`}
                        label="Recorded observation"
                        value={criterion.observation}
                        onChange={(e) =>
                          updateCriterion(criterion.criterionId, { observation: e.target.value })
                        }
                        readOnly={locked || !canEdit}
                        required
                      />
                    )}

                    {(criterion.outcome === 'UNSATISFACTORY' ||
                      criterion.outcome === 'UNABLE_TO_VERIFY' ||
                      criterion.outcome === 'NOT_APPLICABLE') && (
                      <OwTextField
                        id={`reason-${criterion.criterionId}`}
                        label="Documented reason"
                        value={criterion.reason}
                        onChange={(e) =>
                          updateCriterion(criterion.criterionId, { reason: e.target.value })
                        }
                        readOnly={locked || !canEdit}
                        required
                      />
                    )}

                    {criterion.outcome === 'NOT_APPLICABLE' && (
                      <OwTextField
                        id={`trigger-${criterion.criterionId}`}
                        label="Valid not-applicable trigger"
                        value={criterion.naTrigger}
                        onChange={(e) =>
                          updateCriterion(criterion.criterionId, { naTrigger: e.target.value })
                        }
                        readOnly={locked || !canEdit}
                        required
                      />
                    )}

                    {(criterion.outcome === 'SATISFACTORY' ||
                      criterion.outcome === 'UNSATISFACTORY') && (
                      <OwCheckboxField
                        id={`evid-${criterion.criterionId}`}
                        label={
                          criterion.evidenceFileName
                            ? `Supporting evidence attached (${criterion.evidenceFileName})`
                            : 'Supporting inspection evidence attached in evidence bundle'
                        }
                        checked={criterion.evidenceAttached}
                        onChange={(checked) =>
                          updateCriterion(criterion.criterionId, { evidenceAttached: checked })
                        }
                        disabled={locked || !canEdit}
                      />
                    )}
                  </Box>
                </Box>

                {check.blockingReason && (
                  <Typography variant="body2" sx={{ color: OW09_COLORS.danger, fontWeight: 500 }}>
                    {check.blockingReason}
                  </Typography>
                )}
              </Box>
            );
          })}
        </Box>
      </OwSurfaceCard>

      {/* FM18 Inspection Evidence Uploads & Findings Summary (ADM-47) */}
      <OwSurfaceCard
        title="Inspection evidence uploads & findings summary"
        subtitle="Upload workplace photos, accommodation photos, inspection report PDF, and optional attachments."
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <OwDocumentUploader
            fieldId="F-0276"
            label="Workplace photos"
            labelEn="Workplace photos"
            labelBn="কর্মস্থলের ছবি"
            multiple
            disabled={locked || !canEdit}
            caseId={caseId}
            attemptId={attemptId}
            actor={actor}
            files={evidence.workplacePhotos}
            onAttached={(file: UploadedFileSlotRecord) =>
              onChangeEvidence({
                ...evidence,
                workplacePhotos: [...evidence.workplacePhotos, file],
              })
            }
            onRemoved={(linkId) =>
              onChangeEvidence({
                ...evidence,
                workplacePhotos: evidence.workplacePhotos.filter((f) => f.linkId !== linkId),
              })
            }
          />

          <OwDocumentUploader
            fieldId="F-0277"
            label="Accommodation photos"
            labelEn="Accommodation photos"
            labelBn="আবাসনের ছবি"
            multiple
            disabled={locked || !canEdit}
            caseId={caseId}
            attemptId={attemptId}
            actor={actor}
            files={evidence.accommodationPhotos}
            onAttached={(file: UploadedFileSlotRecord) =>
              onChangeEvidence({
                ...evidence,
                accommodationPhotos: [...evidence.accommodationPhotos, file],
              })
            }
            onRemoved={(linkId) =>
              onChangeEvidence({
                ...evidence,
                accommodationPhotos: evidence.accommodationPhotos.filter((f) => f.linkId !== linkId),
              })
            }
          />

          <OwDocumentUploader
            fieldId="F-0279"
            label="Inspection field report file"
            labelEn="Inspection field report file"
            labelBn="পরিদর্শন রিপোর্ট ফাইল"
            disabled={locked || !canEdit}
            caseId={caseId}
            attemptId={attemptId}
            actor={actor}
            files={evidence.reportFile ? [evidence.reportFile] : []}
            onAttached={(file: UploadedFileSlotRecord) =>
              onChangeEvidence({ ...evidence, reportFile: file })
            }
            onRemoved={() => onChangeEvidence({ ...evidence, reportFile: null })}
          />

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: '20px' }}>
            <OwDocumentUploader
              fieldId="F-0281"
              label="Optional attachment 1"
              labelEn="Optional attachment 1"
              labelBn="ঐচ্ছিক সংযুক্তি ১"
              disabled={locked || !canEdit}
              caseId={caseId}
              attemptId={attemptId}
              actor={actor}
              files={evidence.attachment1 ? [evidence.attachment1] : []}
              onAttached={(file: UploadedFileSlotRecord) =>
                onChangeEvidence({ ...evidence, attachment1: file })
              }
              onRemoved={() => onChangeEvidence({ ...evidence, attachment1: null })}
            />
            <OwDocumentUploader
              fieldId="F-0282"
              label="Optional attachment 2"
              labelEn="Optional attachment 2"
              labelBn="ঐচ্ছিক সংযুক্তি ২"
              disabled={locked || !canEdit}
              caseId={caseId}
              attemptId={attemptId}
              actor={actor}
              files={evidence.attachment2 ? [evidence.attachment2] : []}
              onAttached={(file: UploadedFileSlotRecord) =>
                onChangeEvidence({ ...evidence, attachment2: file })
              }
              onRemoved={() => onChangeEvidence({ ...evidence, attachment2: null })}
            />
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 4 }}>
            <OwTextField
              id="fm18-findings-summary"
              label="Overall inspection findings summary"
              value={evidence.findingsSummary}
              readOnly={locked || !canEdit}
              multiline
              minRows={3}
              onChange={(e) => onChangeEvidence({ ...evidence, findingsSummary: e.target.value })}
            />
            <OwTextField
              id="fm18-comments"
              label="Additional field comments"
              value={evidence.inspectionComments}
              readOnly={locked || !canEdit}
              multiline
              minRows={3}
              onChange={(e) =>
                onChangeEvidence({ ...evidence, inspectionComments: e.target.value })
              }
            />
          </Box>
        </Box>
      </OwSurfaceCard>

      {/* A39 Validation Summary Dialog */}
      <OwDialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Inspection validation summary"
        subtitle={`Attempt #${attemptNumber || 1} · ${readiness.completedValid}/30 criteria valid`}
        size="standard"
        actions={
          <OwButton intent="primary" onClick={() => setPreviewOpen(false)}>
            {t('close')}
          </OwButton>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
            <Box sx={{ p: '16px 18px', borderRadius: `${OW09_RADIUS.control}px`, backgroundColor: OW09_COLORS.surfaceSubtle }}>
              <Typography variant="subtitle2">Satisfactory</Typography>
              <Typography variant="h2" className="tabular-nums">{summaryCounts.satisfactory}</Typography>
            </Box>
            <Box sx={{ p: '16px 18px', borderRadius: `${OW09_RADIUS.control}px`, backgroundColor: OW09_COLORS.surfaceSubtle }}>
              <Typography variant="subtitle2">Unsatisfactory</Typography>
              <Typography variant="h2" className="tabular-nums">{summaryCounts.unsatisfactory}</Typography>
            </Box>
            <Box sx={{ p: '16px 18px', borderRadius: `${OW09_RADIUS.control}px`, backgroundColor: OW09_COLORS.surfaceSubtle }}>
              <Typography variant="subtitle2">Not applicable</Typography>
              <Typography variant="h2" className="tabular-nums">{summaryCounts.notApplicable}</Typography>
            </Box>
            <Box sx={{ p: '16px 18px', borderRadius: `${OW09_RADIUS.control}px`, backgroundColor: OW09_COLORS.surfaceSubtle }}>
              <Typography variant="subtitle2">Unable to verify (non-passing)</Typography>
              <Typography variant="h2" className="tabular-nums">{summaryCounts.unableToVerify}</Typography>
            </Box>
          </Box>
          <Divider />
          <Typography variant="body2">
            Site access blocking areas:{' '}
            {readiness.blockingAccessAreas.length === 0
              ? 'None (All 3 areas GRANTED)'
              : readiness.blockingAccessAreas.join(', ')}
          </Typography>
          <Typography variant="body2">
            Criteria blocking lock:{' '}
            {readiness.blockingCriteriaIds.length === 0
              ? 'None (Ready to lock)'
              : readiness.blockingCriteriaIds.join(', ')}
          </Typography>
          <Typography variant="body2">
            Authoritative preview check ({attemptId}):{' '}
            {previewQueryData?.data
              ? previewQueryData.data.canLock
                ? 'Ready to lock'
                : 'Blocked — unresolved criteria or site access'
              : readiness.canLock
                ? 'Ready to lock'
                : 'Blocked — unresolved criteria or site access'}
          </Typography>
        </Box>
      </OwDialog>

      {/* Immutable Inspection History Drawer (ADM-51) */}
      <OwDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Locked inspection attempt history"
        subtitle="Prior locked inspection snapshots remain immutable across reinspections."
        footer={
          <OwButton intent="primary" onClick={() => setHistoryOpen(false)}>
            {t('close')}
          </OwButton>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {history.map((item) => (
            <Box
              key={item.attemptId}
              sx={{
                p: 4,
                borderRadius: `${OW09_RADIUS.control}px`,
                border: `1px solid ${OW09_COLORS.border}`,
                backgroundColor: OW09_COLORS.surfaceSubtle,
              }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="subtitle1">Attempt #{item.attemptNumber}</Typography>
                <OwStatusChip label="Locked snapshot" tone="success" size="compact" />
              </Box>
              <Typography variant="body2" sx={{ mt: 1 }}>
                Inspector: {item.inspectorName} · {formatDateTime(item.lockedAt, 'Europe/Belgrade')}
              </Typography>
              <Typography variant="body2" sx={{ mt: 1 }}>
                Satisfactory: {item.satisfactoryCount} · Unsatisfactory: {item.unsatisfactoryCount} ·
                N/A: {item.notApplicableCount} · Unable to verify: {item.unableToVerifyCount}
              </Typography>
              {item.reopenReason && (
                <Typography variant="body2" sx={{ mt: 1, color: OW09_COLORS.warning }}>
                  Reinspection trigger: {item.reopenReason}
                </Typography>
              )}
            </Box>
          ))}
        </Box>
      </OwDrawer>
    </Box>
  );
};

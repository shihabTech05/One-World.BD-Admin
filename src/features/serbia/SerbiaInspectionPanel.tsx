import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import type {
  InspectionAreaId,
  InspectionCriterionRecord,
  InspectionOutcome,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { OwCheckboxField } from '../../shared/forms/OwCheckboxField';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { useLocalization } from '../../localization/LocalizationContext';
import {
  evaluateInspectionLockReadiness,
  validateInspectionCriterion,
} from '../../utilities/validation';

export interface SerbiaInspectionPanelProps {
  criteria: InspectionCriterionRecord[];
  locked: boolean;
  attemptNumber: number;
  canEdit: boolean;
  canLock: boolean;
  canReinspect?: boolean;
  saving: boolean;
  locking: boolean;
  onChangeCriteria: (next: InspectionCriterionRecord[]) => void;
  onSaveDraft: () => void;
  onLockInspection: () => void;
  onRequestReinspection?: () => void;
}

/**
 * Shared 3-Area, 30-Criterion Inspection Component Architecture (SC30-SC34 / FM16-FM19).
 * All three areas (Employer 10, Workplace 10, Accommodation 10) share one unified criterion row.
 */
export const SerbiaInspectionPanel: React.FC<SerbiaInspectionPanelProps> = ({
  criteria,
  locked,
  attemptNumber,
  canEdit,
  canLock,
  canReinspect = false,
  saving,
  locking,
  onChangeCriteria,
  onSaveDraft,
  onLockInspection,
  onRequestReinspection,
}) => {
  const { t, locale } = useLocalization();
  const [activeArea, setActiveArea] = useState<InspectionAreaId>('EMPLOYER');

  const readiness = useMemo(() => evaluateInspectionLockReadiness(criteria), [criteria]);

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

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <OwSurfaceCard
        title={`Inspection attempt #${attemptNumber || 1} — 30 pinned criteria`}
        subtitle="Exact 4 outcomes (Satisfactory, Unsatisfactory, Not applicable, Unable to verify). Final acceptance is server-derived."
        headerActions={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
            <OwStatusChip
              label={
                locked
                  ? 'Inspection locked'
                  : `${readiness.completedValid}/${readiness.total} criteria valid`
              }
              tone={locked ? 'success' : readiness.canLock ? 'success' : 'warning'}
            />
            {!locked && canEdit && (
              <OwButton intent="secondary" loading={saving} onClick={onSaveDraft}>
                Save draft (A38)
              </OwButton>
            )}
            {!locked && canLock && (
              <OwButton
                intent="primary"
                loading={locking}
                disabled={!readiness.canLock}
                onClick={onLockInspection}
              >
                {t('rsLockInspection')} (A40)
              </OwButton>
            )}
            {locked && canReinspect && onRequestReinspection && (
              <OwButton intent="secondary" onClick={onRequestReinspection}>
                {t('rsStartReinspection')} (A41)
              </OwButton>
            )}
          </Box>
        }
      >
        {locked && (
          <Alert severity="success" sx={{ mb: 4 }}>
            This inspection attempt is locked (A40). Ordinary editing is disabled; use authorized reinspection (A41) if new findings are required.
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
            One or more criteria are marked &quot;Unable to verify&quot;. Per FINAL R3 policy, unable-to-verify or denied access is never treated as passing evidence.
          </Alert>
        )}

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
              label={
                locale === 'bn'
                  ? `এলাকা ১: নিয়োগকর্তা (${areaCompletion('EMPLOYER')})`
                  : `Area 1: Employer (${areaCompletion('EMPLOYER')})`
              }
            />
            <Tab
              value="WORKPLACE"
              sx={{ whiteSpace: 'nowrap' }}
              label={
                locale === 'bn'
                  ? `এলাকা ২: কর্মস্থল (${areaCompletion('WORKPLACE')})`
                  : `Area 2: Workplace (${areaCompletion('WORKPLACE')})`
              }
            />
            <Tab
              value="ACCOMMODATION"
              sx={{ whiteSpace: 'nowrap' }}
              label={
                locale === 'bn'
                  ? `এলাকা ৩: আবাসন (${areaCompletion('ACCOMMODATION')})`
                  : `Area 3: Accommodation (${areaCompletion('ACCOMMODATION')})`
              }
            />
          </Tabs>
        </Box>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {areaCriteria.map((criterion) => {
            const check = validateInspectionCriterion(criterion);
            const label = locale === 'bn' ? criterion.labelBn : criterion.labelEn;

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
                  gap: 3,
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2,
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
                    gap: 3,
                    alignItems: 'start',
                  }}
                >
                  <OwSelectField
                    id={`outcome-${criterion.criterionId}`}
                    label="FM17 — Result"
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

                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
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
                        label="FM18 — Supporting inspection evidence attached"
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
    </Box>
  );
};

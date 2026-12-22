import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';
import {
  summarizeApplicantSlot,
  summarizeCompanyBatch,
  type ApplicantSlotSummary,
  type CompanyApplicantSlot,
} from './companyBatchState';

function statusDotColor(kind: ApplicantSlotSummary['statusKind']): string {
  switch (kind) {
    case 'PAID':
      return '#15803D';
    case 'AWAITING_PAYMENT':
      return OW09_COLORS.primary;
    case 'READY_TO_FINALIZE':
      return '#0F766E';
    default:
      return '#B45309';
  }
}

export interface ApplicantSwitcherBarProps {
  slots: readonly CompanyApplicantSlot[];
  activeSlotId: string;
  onSelectSlot: (slotId: string) => void;
  onAddSlot: () => void;
  disabled?: boolean;
}

/**
 * Compact horizontal switcher inspired by walk-in multi-user workflows.
 * Keeps One World.BD teal surfaces and lets company operators jump between
 * independent applicant drafts while preserving every applicant's form state.
 */
export const ApplicantSwitcherBar: React.FC<ApplicantSwitcherBarProps> = ({
  slots,
  activeSlotId,
  onSelectSlot,
  onAddSlot,
  disabled = false,
}) => {
  const { t, formatNumber } = useLocalization();

  return (
    <Box
      data-testid="company-applicant-switcher"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
      }}
    >
      <Typography
        variant="caption"
        sx={{
          fontWeight: 700,
          color: OW09_COLORS.secondaryText,
          letterSpacing: 0.2,
        }}
      >
        {t('batchSwitchHeading')}
      </Typography>
      <Box
        role="tablist"
        aria-label={t('batchSwitchHeading')}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          overflowX: 'auto',
          pb: 0.5,
          scrollbarWidth: 'thin',
        }}
      >
        {slots.map((slot, idx) => {
          const summary = summarizeApplicantSlot(slot, idx, slots.length);
          const isActive = slot.slotId === activeSlotId;
          const shortLabel = summary.hasTypedName
            ? summary.displayName.split(/\s+/)[0]
            : t('batchApplicantLabel', { num: formatNumber(idx + 1) });

          return (
            <Box
              key={slot.slotId}
              component="button"
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`company-applicant-tab-${idx + 1}`}
              disabled={disabled}
              onClick={() => onSelectSlot(slot.slotId)}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 1,
                px: { xs: 1.75, sm: 2.25 },
                py: 1.1,
                minHeight: 40,
                borderRadius: `${OW09_RADIUS.control}px`,
                border: `1px solid ${isActive ? OW09_COLORS.primary : OW09_COLORS.border}`,
                backgroundColor: isActive ? OW09_COLORS.primary : OW09_COLORS.surface,
                color: isActive ? '#FFFFFF' : OW09_COLORS.mainText,
                fontFamily: 'inherit',
                fontSize: '0.875rem',
                fontWeight: 600,
                lineHeight: 1.2,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                cursor: disabled ? 'not-allowed' : 'pointer',
                transition: 'background-color 140ms ease, border-color 140ms ease',
                '&:hover': disabled
                  ? undefined
                  : {
                      backgroundColor: isActive ? OW09_COLORS.primaryHover : OW09_COLORS.surfaceSubtle,
                      borderColor: isActive ? OW09_COLORS.primaryHover : OW09_COLORS.primary,
                    },
                '&:focus-visible': {
                  outline: `2px solid ${OW09_COLORS.primary}`,
                  outlineOffset: 2,
                },
              }}
            >
              <Box
                aria-hidden="true"
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  backgroundColor: isActive ? '#A7F3D0' : statusDotColor(summary.statusKind),
                  flexShrink: 0,
                }}
              />
              <span>{shortLabel}</span>
            </Box>
          );
        })}

        <OwButton
          intent="secondary"
          size="small"
          startIcon={<AddRoundedIcon />}
          disabled={disabled}
          data-testid="company-add-applicant-tab"
          onClick={onAddSlot}
          sx={{
            flexShrink: 0,
            whiteSpace: 'nowrap',
            minHeight: 40,
            px: { xs: 1.5, sm: 2 },
            borderStyle: 'dashed',
          }}
        >
          {t('batchAddApplicant')}
        </OwButton>
      </Box>
    </Box>
  );
};

export interface CompanyBatchSummaryPanelProps {
  companyName?: string | null;
  slots: readonly CompanyApplicantSlot[];
  activeSlotId: string;
  onSelectSlot: (slotId: string) => void;
  onAddSlot: () => void;
  onRemoveSlot: (slotId: string) => void;
}

/**
 * Sticky right-hand batch fee & readiness panel for Company submissions.
 * Displays aggregate simulated fee for convenience while keeping every
 * applicant's case ID, documents, payment status, and receipt strictly independent.
 */
export const CompanyBatchSummaryPanel: React.FC<CompanyBatchSummaryPanelProps> = ({
  companyName,
  slots,
  activeSlotId,
  onSelectSlot,
  onAddSlot,
  onRemoveSlot,
}) => {
  const { t, formatBdt, formatNumber } = useLocalization();
  const [expandedSlotId, setExpandedSlotId] = useState<string | null>(null);
  const batch = summarizeCompanyBatch(slots);

  const renderStatusText = (summary: ApplicantSlotSummary) => {
    switch (summary.statusKind) {
      case 'PAID':
        return { text: t('batchPaidStatus'), color: '#15803D' };
      case 'AWAITING_PAYMENT':
        return { text: t('batchAwaitingPayment'), color: OW09_COLORS.primary };
      case 'READY_TO_FINALIZE':
        return { text: t('batchReadyToFinalize'), color: '#0F766E' };
      case 'NEEDS_DOCS':
        return {
          text: t('batchNeedsDocs', { count: formatNumber(summary.missingRequiredDocs) }),
          color: '#B45309',
        };
      case 'NEEDS_DETAILS':
      default:
        return { text: t('batchNeedsDetails'), color: '#B45309' };
    }
  };

  return (
    <Box
      data-testid="company-batch-summary-panel"
      sx={{
        backgroundColor: OW09_COLORS.surface,
        border: `1px solid ${OW09_COLORS.studioHairline}`,
        borderRadius: `${OW09_RADIUS.card}px`,
        boxShadow: OW09_LAYOUT.cardShadow,
        p: 3,
        display: 'flex',
        flexDirection: 'column',
        gap: 2.5,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25 }}>
        <ReceiptLongOutlinedIcon sx={{ color: OW09_COLORS.primary, fontSize: 22, mt: 0.2 }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: OW09_COLORS.mainText, lineHeight: 1.25 }}>
            {t('batchSummaryTitle')}
          </Typography>
          {companyName && (
            <Typography
              variant="caption"
              sx={{ color: OW09_COLORS.secondaryText, display: 'block', mt: 0.25, overflowWrap: 'anywhere' }}
            >
              {companyName}
            </Typography>
          )}
        </Box>
      </Box>

      <Box>
        <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText, fontWeight: 600 }}>
          {t('batchTotalLabel')}
        </Typography>
        <Typography
          variant="h4"
          className="tabular-nums"
          sx={{ fontWeight: 700, color: OW09_COLORS.primary, lineHeight: 1.2, mt: 0.25 }}
        >
          {formatBdt(batch.totalBdt)}
        </Typography>
        <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText }}>
          {t('batchApplicantsCount', { count: formatNumber(batch.count) })} ·{' '}
          {t('batchPaidCount', { count: formatNumber(batch.paidCount) })}
        </Typography>
      </Box>

      <Divider sx={{ borderColor: OW09_COLORS.borderSubtle }} />

      <Stack spacing={1.5}>
        {slots.map((slot, idx) => {
          const summary = summarizeApplicantSlot(slot, idx, slots.length);
          const isActive = slot.slotId === activeSlotId;
          const isExpanded = expandedSlotId === slot.slotId;
          const status = renderStatusText(summary);
          const title = summary.hasTypedName
            ? summary.displayName
            : t('batchApplicantLabel', { num: formatNumber(idx + 1) });

          return (
            <Box
              key={slot.slotId}
              data-testid={`batch-summary-card-${idx + 1}`}
              sx={{
                borderRadius: `${OW09_RADIUS.control}px`,
                border: `1.5px solid ${isActive ? OW09_COLORS.primary : OW09_COLORS.border}`,
                backgroundColor: isActive ? '#F4F9F8' : OW09_COLORS.surface,
                overflow: 'hidden',
                transition: 'border-color 140ms ease, background-color 140ms ease',
              }}
            >
              <Box
                component="button"
                type="button"
                onClick={() => {
                  onSelectSlot(slot.slotId);
                  setExpandedSlotId((prev) => (prev === slot.slotId ? null : slot.slotId));
                }}
                sx={{
                  width: '100%',
                  textAlign: 'left',
                  background: 'transparent',
                  border: 'none',
                  p: 2,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.75,
                  '&:focus-visible': {
                    outline: `2px solid ${OW09_COLORS.primary}`,
                    outlineOffset: -2,
                  },
                }}
              >
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: 700,
                        color: OW09_COLORS.mainText,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {title}
                    </Typography>
                    <Typography
                      variant="caption"
                      className="tabular-nums"
                      sx={{ color: OW09_COLORS.secondaryText, display: 'block', mt: 0.15 }}
                    >
                      {summary.identifierText || t('batchNotSavedYet')}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                    <Typography
                      variant="body2"
                      className="tabular-nums"
                      sx={{ fontWeight: 700, color: OW09_COLORS.mainText }}
                    >
                      {formatBdt(summary.amountBdt)}
                    </Typography>
                    <ExpandMoreRoundedIcon
                      sx={{
                        fontSize: 18,
                        color: OW09_COLORS.secondaryText,
                        transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 160ms ease',
                      }}
                    />
                  </Box>
                </Box>
                <Typography
                  variant="caption"
                  sx={{
                    color: status.color,
                    fontWeight: 600,
                    lineHeight: 1.35,
                  }}
                >
                  {status.text}
                </Typography>
              </Box>

              <Collapse in={isExpanded} unmountOnExit>
                <Box
                  sx={{
                    px: 2,
                    pb: 2,
                    pt: 1,
                    borderTop: `1px solid ${OW09_COLORS.borderSubtle}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1,
                  }}
                >
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                    <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
                      {t('docsStepShort')}
                    </Typography>
                    <Typography variant="caption" className="tabular-nums" sx={{ fontWeight: 600 }}>
                      {formatNumber(summary.requiredAttached)}/{formatNumber(summary.requiredTotal)}
                    </Typography>
                  </Box>
                  {summary.employerName && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                      <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
                        {t('employerStepShort')}
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{ fontWeight: 600, textAlign: 'right', overflowWrap: 'anywhere', maxWidth: '65%' }}
                      >
                        {summary.employerName}
                      </Typography>
                    </Box>
                  )}
                  {summary.canRemove && (
                    <Box sx={{ display: 'flex', justifyContent: 'flex-end', pt: 0.5 }}>
                      <OwButton
                        intent="text"
                        size="small"
                        startIcon={<DeleteOutlineRoundedIcon />}
                        onClick={() => onRemoveSlot(slot.slotId)}
                        sx={{ color: OW09_COLORS.danger, px: 1 }}
                      >
                        {t('batchRemoveApplicant')}
                      </OwButton>
                    </Box>
                  )}
                </Box>
              </Collapse>
            </Box>
          );
        })}
      </Stack>

      <OwButton
        intent="secondary"
        fullWidth
        startIcon={<AddRoundedIcon />}
        onClick={onAddSlot}
        data-testid="batch-summary-add-applicant"
      >
        {t('batchAddApplicant')}
      </OwButton>

      <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText, lineHeight: 1.45 }}>
        {t('batchIndependentNote')}
      </Typography>
    </Box>
  );
};

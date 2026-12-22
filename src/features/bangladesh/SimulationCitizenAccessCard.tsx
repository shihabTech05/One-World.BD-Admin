import React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import MarkEmailReadRoundedIcon from '@mui/icons-material/MarkEmailReadRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import VpnKeyRoundedIcon from '@mui/icons-material/VpnKeyRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedRecordLabel } from '../../utilities/formatters';
import type {
  BangladeshApplicationRecord,
  PerApplicantFeeBreakdown,
  SimulationCitizenAccessRecord,
} from '../../api/contracts/types';
import {
  buildSerbiaHandoffProjection,
  SERBIA_DOWNSTREAM_SEQUENCE,
} from './intakePaymentRules';

export interface PerApplicantFeeBreakdownCardProps {
  breakdown: PerApplicantFeeBreakdown;
}

export const PerApplicantFeeBreakdownCard: React.FC<PerApplicantFeeBreakdownCardProps> = ({
  breakdown,
}) => {
  const { t, locale, formatBdt } = useLocalization();
  return (
    <Box
      data-testid="per-applicant-fee-breakdown"
      sx={{
        p: 4,
        borderRadius: `${OW09_RADIUS.control}px`,
        border: `1px solid ${OW09_COLORS.border}`,
        backgroundColor: OW09_COLORS.surfaceSubtle,
        display: 'flex',
        flexDirection: 'column',
        gap: 2.5,
      }}
    >
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <ReceiptLongRoundedIcon sx={{ color: OW09_COLORS.primary }} />
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t('feeBreakdownTitle')} ({breakdown.feePolicyVersion})
          </Typography>
        </Box>
        <OwStatusChip
          label={
            breakdown.submissionMode === 'COMPANY_REPRESENTATIVE'
              ? t('submissionModeCompany')
              : t('submissionModeIndividual')
          }
          tone="neutral"
          size="compact"
        />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' }, gap: 2 }}>
        <Typography variant="body2">
          <strong>{t('bdColApplicant')}:</strong> {breakdown.applicantName} ({breakdown.reference})
        </Typography>
        <Typography variant="body2">
          <strong>{t('labelDeclaredEmployer')}:</strong> {breakdown.employerDeclaredName}
        </Typography>
        <Typography variant="body2">
          <strong>{t('labelSubmittingCompany')}:</strong>{' '}
          {breakdown.submittingCompanyName ?? t('submissionDirectWalkInLabel')}
        </Typography>
        <Typography variant="body2">
          <strong>{t('ow14RecruitingAgencyLabel')}:</strong>{' '}
          {breakdown.recruitingAgencyName ?? t('labelNotApplicable')}
        </Typography>
      </Box>

      <Divider />

      <Stack spacing={1.5}>
        {breakdown.lineItems.map((item) => (
          <Box
            key={item.itemId}
            sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}
          >
            <Typography variant="body2">
              {resolveLocalizedRecordLabel(locale, { en: item.labelEn, bn: item.labelBn })}{' '}
              <Typography component="span" variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
                ({item.code})
              </Typography>
            </Typography>
            <Typography variant="subtitle2" className="tabular-nums">
              {formatBdt(item.amountBdt)}
            </Typography>
          </Box>
        ))}
      </Stack>

      <Divider />

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {t('feeTotalPerApplicantLabel')}
        </Typography>
        <Typography variant="h3" className="tabular-nums" sx={{ color: OW09_COLORS.primary, fontWeight: 700 }}>
          {formatBdt(breakdown.totalBdt)}
        </Typography>
      </Box>

      <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
        {t('feeSimulationDisclaimer')}
      </Typography>
    </Box>
  );
};

export interface SimulationCitizenAccessCardProps {
  viewingCaseId: string;
  record: BangladeshApplicationRecord;
  simulationAccess: SimulationCitizenAccessRecord | null;
}

export const SimulationCitizenAccessCard: React.FC<SimulationCitizenAccessCardProps> = ({
  viewingCaseId,
  record,
  simulationAccess,
}) => {
  const { t, locale, formatDateTime } = useLocalization();
  const serbiaProjection = buildSerbiaHandoffProjection(record);

  const isScopedAccessValid =
    record.paidStatus === 'PAID' &&
    Boolean(simulationAccess) &&
    simulationAccess?.syntheticOnly === true &&
    simulationAccess.caseId === viewingCaseId;

  return (
    <Stack spacing={3}>
      {/* Scoped Demo Citizen Code & Simulated Notification Preview (PAID synthetic cases only) */}
      {record.paidStatus === 'PAID' && isScopedAccessValid && simulationAccess && (
        <OwSurfaceCard
          data-testid="citizen-simulation-access-card"
          icon={<VpnKeyRoundedIcon />}
          title={t('citizenSimAccessTitle')}
          subtitle={t('citizenSimAccessSubtitle')}
        >
          <Stack spacing={3}>
            <Alert severity="info">
              {t('citizenSimIsolationNotice')}
            </Alert>

            <Box
              sx={{
                p: 4,
                borderRadius: `${OW09_RADIUS.control}px`,
                border: `2px dashed ${OW09_COLORS.primary}`,
                backgroundColor: OW09_COLORS.studioGuideBg,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 3,
              }}
            >
              <Box>
                <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText, fontWeight: 600 }}>
                  {t('citizenSimCodeLabel')}
                </Typography>
                <Typography
                  data-testid="citizen-demo-login-code"
                  variant="h2"
                  className="tabular-nums"
                  sx={{ fontWeight: 800, letterSpacing: 4, color: OW09_COLORS.primary }}
                >
                  {simulationAccess.demoLoginCode}
                </Typography>
                <Typography variant="body2">
                  {simulationAccess.applicantName} · {simulationAccess.reference} · {simulationAccess.receiptReference}
                </Typography>
              </Box>
              <OwStatusChip
                label={t('citizenSimSyntheticBadge')}
                tone="neutral"
                size="compact"
              />
            </Box>

            {/* Simulated Notification Preview */}
            <Box
              data-testid="simulated-notification-preview"
              sx={{
                p: 3.5,
                borderRadius: `${OW09_RADIUS.control}px`,
                border: `1px solid ${OW09_COLORS.border}`,
                backgroundColor: OW09_COLORS.surfaceSubtle,
                display: 'flex',
                flexDirection: 'column',
                gap: 1.5,
              }}
            >
              <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <MarkEmailReadRoundedIcon sx={{ fontSize: 18, color: OW09_COLORS.primary }} />
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {t('simNotificationPreviewTitle')}
                  </Typography>
                </Box>
                <Chip
                  size="small"
                  label={simulationAccess.notificationPreview.channelPreview.replaceAll('_', ' ')}
                />
              </Box>
              <Typography variant="body2">
                <strong>{t('simNotificationReceiptLabel')}:</strong>{' '}
                {simulationAccess.notificationPreview.receiptReference} ·{' '}
                <strong>{t('bdColReference')}:</strong> {simulationAccess.notificationPreview.caseReference}
              </Typography>
              <Typography variant="body2">
                <strong>{t('simNotificationDestinationLabel')}:</strong>{' '}
                {simulationAccess.notificationPreview.recipientDestination} ·{' '}
                <strong>{formatDateTime(simulationAccess.notificationPreview.issuedAt, 'Asia/Dhaka')}</strong>
              </Typography>
              <Box
                sx={{
                  p: 2.5,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  backgroundColor: OW09_COLORS.surface,
                  border: `1px solid ${OW09_COLORS.borderSubtle}`,
                }}
              >
                <Typography variant="body2">
                  {resolveLocalizedRecordLabel(locale, {
                    en: simulationAccess.notificationPreview.messageTextEn,
                    bn: simulationAccess.notificationPreview.messageTextBn,
                  })}
                </Typography>
              </Box>
              <Alert severity="warning">
                {t('simNotificationNoRealSendDisclaimer')}
              </Alert>
            </Box>
          </Stack>
        </OwSurfaceCard>
      )}

      {/* Paid Cases Queued for Serbia & Preserved Downstream Sequence */}
      <OwSurfaceCard
        data-testid="serbia-handoff-sequence-card"
        icon={<LocalShippingRoundedIcon />}
        title={t('serbiaHandoffCardTitle')}
        subtitle={serbiaProjection.currentStageLabel}
      >
        <Stack spacing={2.5}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
            <OwStatusChip
              label={
                serbiaProjection.eligibleForSerbiaQueue
                  ? serbiaProjection.queueState === 'TRANSFERRED_TO_SERBIA'
                    ? t('serbiaQueueStateTransferred')
                    : t('serbiaQueueStateQueued')
                  : t('serbiaQueueStateNotQueued')
              }
              tone={
                serbiaProjection.queueState === 'TRANSFERRED_TO_SERBIA'
                  ? 'success'
                  : serbiaProjection.eligibleForSerbiaQueue
                    ? 'neutral'
                    : 'warning'
              }
              size="compact"
            />
            <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
              {t('serbiaHandoffIndependentStatusNote')}
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {SERBIA_DOWNSTREAM_SEQUENCE.map((stage) => (
              <Chip
                key={stage.stageKey}
                size="small"
                icon={<CheckCircleRoundedIcon sx={{ fontSize: 15 }} />}
                label={resolveLocalizedRecordLabel(locale, {
                  en: stage.labelEn,
                  bn: stage.labelBn,
                  sr: stage.labelSr,
                })}
                variant="outlined"
              />
            ))}
          </Box>
        </Stack>
      </OwSurfaceCard>
    </Stack>
  );
};

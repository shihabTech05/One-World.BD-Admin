import React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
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
        p: { xs: 3, sm: 3.5 },
        borderRadius: `${OW09_RADIUS.control}px`,
        backgroundColor: OW09_COLORS.surfaceSubtle,
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 1.5,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <ReceiptLongRoundedIcon sx={{ fontSize: 20, color: OW09_COLORS.primary }} />
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {t('feeBreakdownTitle')}
          </Typography>
        </Box>
        <Typography
          variant="caption"
          className="tabular-nums"
          sx={{ color: OW09_COLORS.secondaryText, fontWeight: 600 }}
        >
          {breakdown.feePolicyVersion} ·{' '}
          {breakdown.submissionMode === 'COMPANY_REPRESENTATIVE'
            ? t('applyAsCompanyTitle')
            : t('applyAsIndividualTitle')}
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' },
          gap: 1,
          pb: 1.5,
          borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
        }}
      >
        <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
          <Box component="span" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
            {t('bdColApplicant')}:
          </Box>{' '}
          {breakdown.applicantName}
        </Typography>
        <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
          <Box component="span" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
            {t('labelDeclaredEmployer')}:
          </Box>{' '}
          {breakdown.employerDeclaredName || '—'}
        </Typography>
        <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
          <Box component="span" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
            {t('labelSubmittingCompany')}:
          </Box>{' '}
          {breakdown.submittingCompanyName ?? t('submissionDirectWalkInLabel')}
        </Typography>
        <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
          <Box component="span" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
            {t('ow14RecruitingAgencyLabel')}:
          </Box>{' '}
          {breakdown.recruitingAgencyName ?? t('labelNotApplicable')}
        </Typography>
      </Box>

      <Stack spacing={1.25}>
        {breakdown.lineItems.map((item) => (
          <Box
            key={item.itemId}
            sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '14px' }}
          >
            <Typography variant="body2" sx={{ color: OW09_COLORS.mainText }}>
              {resolveLocalizedRecordLabel(locale, { en: item.labelEn, bn: item.labelBn })}{' '}
              <Typography component="span" variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
                ({item.code})
              </Typography>
            </Typography>
            <Typography
              variant="body2"
              className="tabular-nums"
              sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}
            >
              {formatBdt(item.amountBdt)}
            </Typography>
          </Box>
        ))}
      </Stack>

      <Divider sx={{ borderColor: OW09_COLORS.borderSubtle }} />

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '14px' }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {t('feeTotalPerApplicantLabel')}
        </Typography>
        <Typography
          variant="h3"
          className="tabular-nums"
          sx={{ color: OW09_COLORS.primary, fontWeight: 700, whiteSpace: 'nowrap' }}
        >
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
            <Box
              sx={{
                p: { xs: 3, sm: 3.5 },
                borderRadius: `${OW09_RADIUS.control}px`,
                backgroundColor: OW09_COLORS.studioGuideBg,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '16px',
              }}
            >
              <Box>
                <Typography
                  variant="caption"
                  sx={{ color: OW09_COLORS.secondaryText, fontWeight: 600, display: 'block', mb: 0.5 }}
                >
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
                <Typography variant="body2" sx={{ mt: 0.5, color: OW09_COLORS.secondaryText }}>
                  {simulationAccess.applicantName} · {simulationAccess.reference} ·{' '}
                  {simulationAccess.receiptReference}
                </Typography>
              </Box>
              <OwStatusChip
                label={t('citizenSimSyntheticBadge')}
                tone="neutral"
                size="compact"
              />
            </Box>

            <Typography variant="caption" sx={{ color: OW09_COLORS.secondaryText }}>
              {t('citizenSimIsolationNotice')}
            </Typography>

            <Divider />

            {/* Simulated Notification Preview */}
            <Box
              data-testid="simulated-notification-preview"
              sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}
            >
              <Box
                sx={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 1.5,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <MarkEmailReadRoundedIcon sx={{ fontSize: 18, color: OW09_COLORS.primary }} />
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {t('simNotificationPreviewTitle')}
                  </Typography>
                </Box>
                <Typography
                  variant="caption"
                  sx={{ color: OW09_COLORS.secondaryText, fontWeight: 600 }}
                >
                  {simulationAccess.notificationPreview.channelPreview.replaceAll('_', ' ')} ·{' '}
                  {formatDateTime(simulationAccess.notificationPreview.issuedAt, 'Asia/Dhaka')}
                </Typography>
              </Box>
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                {t('simNotificationReceiptLabel')}:{' '}
                <Box component="span" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
                  {simulationAccess.notificationPreview.receiptReference}
                </Box>{' '}
                · {t('simNotificationDestinationLabel')}:{' '}
                <Box component="span" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
                  {simulationAccess.notificationPreview.recipientDestination}
                </Box>
              </Typography>
              <Box
                sx={{
                  p: '18px',
                  borderRadius: `${OW09_RADIUS.control}px`,
                  backgroundColor: OW09_COLORS.surfaceSubtle,
                }}
              >
                <Typography variant="body2">
                  {resolveLocalizedRecordLabel(locale, {
                    en: simulationAccess.notificationPreview.messageTextEn,
                    bn: simulationAccess.notificationPreview.messageTextBn,
                  })}
                </Typography>
              </Box>
              <Alert severity="warning" sx={{ py: 0.5 }}>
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
        <Stack spacing={2}>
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

          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              columnGap: 1.25,
              rowGap: 1,
              pt: 0.5,
            }}
          >
            {SERBIA_DOWNSTREAM_SEQUENCE.map((stage, idx) => (
              <React.Fragment key={stage.stageKey}>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                  <CheckCircleRoundedIcon sx={{ fontSize: 14, color: OW09_COLORS.primary }} />
                  <Typography variant="caption" sx={{ color: OW09_COLORS.mainText, fontWeight: 500 }}>
                    {resolveLocalizedRecordLabel(locale, {
                      en: stage.labelEn,
                      bn: stage.labelBn,
                      sr: stage.labelSr,
                    })}
                  </Typography>
                </Box>
                {idx < SERBIA_DOWNSTREAM_SEQUENCE.length - 1 && (
                  <Typography
                    component="span"
                    variant="caption"
                    aria-hidden="true"
                    sx={{ color: OW09_COLORS.secondaryText }}
                  >
                    →
                  </Typography>
                )}
              </React.Fragment>
            ))}
          </Box>
        </Stack>
      </OwSurfaceCard>
    </Stack>
  );
};

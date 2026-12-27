import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import AssignmentRoundedIcon from '@mui/icons-material/AssignmentRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import VerifiedUserRoundedIcon from '@mui/icons-material/VerifiedUserRounded';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OW09_VAR } from '../../design-system/tokens/workspaceThemes';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';

export interface OwCaseSummaryHeaderProps {
  caseReference: string;
  applicantName: string;
  applicationVersion: number;
  revision: number;
  sourceLabel: string;
  statusLabel: string;
  statusTone: OwStatusTone;
  submittingCompanyName?: string | null;
  verifiedEmployerName?: string | null;
  verifiedEmployerRegistryCode?: string | null;
  labels: {
    version: string;
    source: string;
    submittingCompany: string;
    verifiedEmployer: string;
    notApplicable: string;
    unlinked: string;
  };
}

/**
 * Shared Case Summary Header (CMP-CAS-01).
 * Calm studio executive summary band with clear visual distinction between
 * Applicant-side Submitting Company and Destination-side Verified Serbian Employer.
 */
export const OwCaseSummaryHeader: React.FC<OwCaseSummaryHeaderProps> = ({
  caseReference,
  applicantName,
  applicationVersion,
  revision,
  sourceLabel,
  statusLabel,
  statusTone,
  submittingCompanyName,
  verifiedEmployerName,
  verifiedEmployerRegistryCode,
  labels,
}) => {
  return (
    <Box
      sx={{
        p: OW09_SPACE.cardPad,
        mb: OW09_SPACE.sectionGap,
        backgroundColor: OW09_VAR.surface,
        border: `1px solid ${OW09_VAR.studioHairline}`,
        borderRadius: `${OW09_RADIUS.card}px`,
        boxShadow: OW09_VAR.cardShadow,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: OW09_SPACE.controlGap,
          pb: '20px',
          borderBottom: `1px solid ${OW09_VAR.studioHairline}`,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: OW09_SPACE.inlineGap, minWidth: 0 }}>
          <Box
            aria-hidden="true"
            sx={{
              width: 42,
              height: 42,
              borderRadius: '12px',
              backgroundColor: OW09_VAR.studioGuideBg,
              color: OW09_VAR.primary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <AssignmentRoundedIcon sx={{ fontSize: 22 }} />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h2" component="h2" className="tabular-nums">
              {caseReference} · {applicantName}
            </Typography>
            <Typography variant="body2" className="tabular-nums" sx={{ mt: 0.4 }}>
              {labels.version} {applicationVersion} (Rev {revision}) · {labels.source}: {sourceLabel}
            </Typography>
          </Box>
        </Box>
        <OwStatusChip label={statusLabel} tone={statusTone} />
      </Box>

      <Box
        sx={{
          pt: '20px',
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: OW09_SPACE.controlGap,
        }}
      >
        <Box
          sx={{
            p: '16px 18px',
            borderRadius: '12px',
            backgroundColor: OW09_VAR.studioTintedSurface,
            display: 'flex',
            alignItems: 'flex-start',
            gap: OW09_SPACE.inlineGap,
          }}
        >
          <BusinessRoundedIcon sx={{ fontSize: 20, color: OW09_VAR.secondaryText, mt: '2px' }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ color: OW09_VAR.secondaryText }}>
              {labels.submittingCompany}
            </Typography>
            <Typography variant="body1" sx={{ mt: '4px', fontWeight: 500 }}>
              {submittingCompanyName || labels.notApplicable}
            </Typography>
          </Box>
        </Box>

        <Box
          sx={{
            p: '16px 18px',
            borderRadius: '12px',
            backgroundColor: verifiedEmployerName ? '#F1F8F4' : OW09_VAR.studioTintedSurface,
            display: 'flex',
            alignItems: 'flex-start',
            gap: OW09_SPACE.inlineGap,
          }}
        >
          <VerifiedUserRoundedIcon
            sx={{
              fontSize: 20,
              color: verifiedEmployerName ? OW09_COLORS.success : OW09_VAR.secondaryText,
              mt: 0.25,
            }}
          />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ color: OW09_VAR.secondaryText }}>
              {labels.verifiedEmployer}
            </Typography>
            <Typography variant="body1" className="tabular-nums" sx={{ mt: 0.4, fontWeight: 500 }}>
              {verifiedEmployerName
                ? `${verifiedEmployerName}${verifiedEmployerRegistryCode ? ` (${verifiedEmployerRegistryCode})` : ''}`
                : labels.unlinked}
            </Typography>
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import AssignmentRoundedIcon from '@mui/icons-material/AssignmentRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import VerifiedUserRoundedIcon from '@mui/icons-material/VerifiedUserRounded';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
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
        p: { xs: 4, md: 5 },
        mb: 4.5,
        backgroundColor: OW09_COLORS.surface,
        border: `1px solid ${OW09_COLORS.studioHairline}`,
        borderRadius: `${OW09_RADIUS.card}px`,
        boxShadow: OW09_LAYOUT.cardShadow,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 3,
          pb: 3.5,
          borderBottom: `1px solid ${OW09_COLORS.studioHairline}`,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2.5, minWidth: 0 }}>
          <Box
            aria-hidden="true"
            sx={{
              width: 42,
              height: 42,
              borderRadius: '12px',
              backgroundColor: OW09_COLORS.studioGuideBg,
              color: OW09_COLORS.primary,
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
          pt: 3.5,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: 3,
        }}
      >
        <Box
          sx={{
            p: 3,
            borderRadius: '12px',
            backgroundColor: OW09_COLORS.studioTintedSurface,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 2,
          }}
        >
          <BusinessRoundedIcon sx={{ fontSize: 20, color: OW09_COLORS.secondaryText, mt: 0.25 }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ color: OW09_COLORS.secondaryText }}>
              {labels.submittingCompany}
            </Typography>
            <Typography variant="body1" sx={{ mt: 0.4, fontWeight: 500 }}>
              {submittingCompanyName || labels.notApplicable}
            </Typography>
          </Box>
        </Box>

        <Box
          sx={{
            p: 3,
            borderRadius: '12px',
            backgroundColor: verifiedEmployerName ? '#F1F8F4' : OW09_COLORS.studioTintedSurface,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 2,
          }}
        >
          <VerifiedUserRoundedIcon
            sx={{
              fontSize: 20,
              color: verifiedEmployerName ? OW09_COLORS.success : OW09_COLORS.secondaryText,
              mt: 0.25,
            }}
          />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ color: OW09_COLORS.secondaryText }}>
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

import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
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
 * Preserves Citizen-Admin synchronization metadata and enforces strict separation
 * between Submitting Company (applicant side) and Verified Serbian Employer (destination side).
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
        mb: 6,
        backgroundColor: OW09_COLORS.surface,
        border: `1px solid ${OW09_COLORS.border}`,
        borderRadius: `${OW09_RADIUS.card}px`,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 3,
          pb: 4,
          borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
        }}
      >
        <Box>
          <Typography variant="h2" component="h2" className="tabular-nums">
            {caseReference} · {applicantName}
          </Typography>
          <Typography variant="body2" className="tabular-nums" sx={{ mt: 1 }}>
            {labels.version} {applicationVersion} · Rev {revision} · {labels.source}: {sourceLabel}
          </Typography>
        </Box>
        <OwStatusChip label={statusLabel} tone={statusTone} />
      </Box>

      <Box
        sx={{
          pt: 4,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: 4,
        }}
      >
        <Box>
          <Typography variant="subtitle2" sx={{ color: OW09_COLORS.secondaryText }}>
            {labels.submittingCompany}
          </Typography>
          <Typography variant="body1" sx={{ mt: 0.5 }}>
            {submittingCompanyName || labels.notApplicable}
          </Typography>
        </Box>
        <Box>
          <Typography variant="subtitle2" sx={{ color: OW09_COLORS.secondaryText }}>
            {labels.verifiedEmployer}
          </Typography>
          <Typography variant="body1" className="tabular-nums" sx={{ mt: 0.5 }}>
            {verifiedEmployerName
              ? `${verifiedEmployerName}${verifiedEmployerRegistryCode ? ` (${verifiedEmployerRegistryCode})` : ''}`
              : labels.unlinked}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

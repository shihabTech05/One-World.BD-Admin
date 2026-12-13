import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';

export interface AuditTimelineItem {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: string;
  category: string;
  summary: string;
  tone?: OwStatusTone;
  revisionLabel?: string;
}

export interface OwAuditTimelineProps {
  items: AuditTimelineItem[];
  emptyLabel: string;
}

/**
 * Shared Read-Only Audit & Version Timeline (CMP-AUD-01).
 * Never displays raw tokens, passwords, or delete actions.
 */
export const OwAuditTimeline: React.FC<OwAuditTimelineProps> = ({ items, emptyLabel }) => {
  if (items.length === 0) {
    return (
      <Typography variant="body2" sx={{ py: 4, color: OW09_COLORS.secondaryText }}>
        {emptyLabel}
      </Typography>
    );
  }

  return (
    <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
      {items.map((item) => (
        <Box
          component="li"
          key={item.id}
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
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
              mb: 1.5,
            }}
          >
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
              <Typography variant="subtitle1">{item.action}</Typography>
              <OwStatusChip label={item.category} tone={item.tone ?? 'neutral'} size="compact" />
            </Box>
            <Typography variant="body2" className="tabular-nums">
              {item.timestamp}
            </Typography>
          </Box>
          <Typography variant="body1" sx={{ mb: 1.5 }}>
            {item.summary}
          </Typography>
          <Typography variant="body2" className="tabular-nums">
            {item.actor} ({item.role}){item.revisionLabel ? ` · ${item.revisionLabel}` : ''}
          </Typography>
        </Box>
      ))}
    </Box>
  );
};

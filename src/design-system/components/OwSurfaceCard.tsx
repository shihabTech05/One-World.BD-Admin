import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import { OW09_RADIUS, OW09_SPACE } from '../tokens/ow09Tokens';
import { OW09_VAR } from '../tokens/workspaceThemes';

export interface OwSurfaceCardProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
  noPadding?: boolean;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  collapseAriaLabel?: string;
  expandAriaLabel?: string;
  'data-testid'?: string;
}

/**
 * Shared Surface Container (CMP-SUR-01).
 * Soft rounded studio sheet with hairline border, subtle elevation, and optional collapse toggle.
 */
export const OwSurfaceCard: React.FC<OwSurfaceCardProps> = ({
  title,
  subtitle,
  icon,
  headerActions,
  children,
  noPadding = false,
  collapsible = false,
  defaultCollapsed = false,
  collapsed: controlledCollapsed,
  onToggleCollapsed,
  collapseAriaLabel = 'Collapse section',
  expandAriaLabel = 'Expand section',
  'data-testid': testId,
}) => {
  const [internalCollapsed, setInternalCollapsed] = useState(defaultCollapsed);
  const isCollapsed = controlledCollapsed ?? internalCollapsed;
  const handleToggle = () => {
    if (onToggleCollapsed) {
      onToggleCollapsed();
    } else {
      setInternalCollapsed((prev) => !prev);
    }
  };

  return (
    <Box
      data-testid={testId}
      sx={{
        backgroundColor: OW09_VAR.surface,
        border: `1px solid ${OW09_VAR.studioHairline}`,
        borderRadius: `${OW09_RADIUS.card}px`,
        boxShadow: OW09_VAR.cardShadow,
        overflow: 'hidden',
      }}
    >
      {(title || headerActions || collapsible) && (
        <Box
          sx={{
            px: OW09_SPACE.cardHeaderX,
            py: OW09_SPACE.cardHeaderY,
            borderBottom: !collapsible || !isCollapsed ? `1px solid ${OW09_VAR.studioHairline}` : 'none',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: OW09_SPACE.controlGap,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: OW09_SPACE.inlineGap, minWidth: 0, flex: 1 }}>
            {icon && (
              <Box
                aria-hidden="true"
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: '10px',
                  flexShrink: 0,
                  backgroundColor: OW09_VAR.studioTintedSurface,
                  color: OW09_VAR.primary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  '& svg': { fontSize: 20 },
                }}
              >
                {icon}
              </Box>
            )}
            <Box sx={{ minWidth: 0 }}>
              {title && (
                <Typography variant="h3" component="h2">
                  {title}
                </Typography>
              )}
              {subtitle && (
                <Typography variant="body2" sx={{ mt: '4px', color: OW09_VAR.secondaryText }}>
                  {subtitle}
                </Typography>
              )}
            </Box>
          </Box>
          {(headerActions || collapsible) && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: OW09_SPACE.inlineGap, maxWidth: '100%' }}>
              {headerActions}
              {collapsible && (
                <IconButton
                  size="small"
                  onClick={handleToggle}
                  aria-expanded={!isCollapsed}
                  aria-label={isCollapsed ? expandAriaLabel : collapseAriaLabel}
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: '10px',
                    border: `1px solid ${OW09_VAR.studioHairline}`,
                    color: OW09_VAR.secondaryText,
                    flexShrink: 0,
                    '&:hover': {
                      backgroundColor: OW09_VAR.studioTintedSurface,
                      color: OW09_VAR.primary,
                      borderColor: OW09_VAR.studioActiveBorder,
                    },
                  }}
                >
                  {isCollapsed ? (
                    <KeyboardArrowDownRoundedIcon fontSize="small" />
                  ) : (
                    <KeyboardArrowUpRoundedIcon fontSize="small" />
                  )}
                </IconButton>
              )}
            </Box>
          )}
        </Box>
      )}
      {collapsible ? (
        <Collapse in={!isCollapsed}>
          <Box sx={noPadding ? { minWidth: 0 } : { p: OW09_SPACE.cardPad, minWidth: 0 }}>{children}</Box>
        </Collapse>
      ) : (
        <Box sx={noPadding ? { minWidth: 0 } : { p: OW09_SPACE.cardPad, minWidth: 0 }}>{children}</Box>
      )}
    </Box>
  );
};

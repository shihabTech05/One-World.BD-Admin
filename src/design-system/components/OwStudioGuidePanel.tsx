import React from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LockClockRoundedIcon from '@mui/icons-material/LockClockRounded';
import RadioButtonCheckedRoundedIcon from '@mui/icons-material/RadioButtonCheckedRounded';
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded';
import ViewSidebarRoundedIcon from '@mui/icons-material/ViewSidebarRounded';
import { OW09_COLORS, OW09_RADIUS } from '../tokens/ow09Tokens';
import { OW09_VAR } from '../tokens/workspaceThemes';

export interface StudioToolTile {
  id: string;
  label: string;
  statusText?: string;
  tone?: 'primary' | 'success' | 'warning' | 'neutral';
  icon: React.ReactNode;
  active?: boolean;
  onClick: () => void;
}

export interface StudioChecklistItem {
  id: string;
  title: string;
  helper: string;
  state: 'done' | 'current' | 'blocked' | 'pending';
  badgeLabel?: string;
  onClick?: () => void;
}

export interface OwStudioGuidePanelProps {
  title: string;
  subtitle?: string;
  completedCount: number;
  totalCount: number;
  progressLabel: string;
  tilesSectionTitle?: string;
  tiles: StudioToolTile[];
  checklistSectionTitle?: string;
  checklist: StudioChecklistItem[];
  footerNote?: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  collapseLabel?: string;
  onCloseMobile?: () => void;
  'data-testid'?: string;
}

const TILE_PALETTES = {
  primary: {
    bg: OW09_VAR.primaryTileBg,
    hoverBg: OW09_VAR.primaryTileHoverBg,
    iconBg: OW09_VAR.primarySoftAlt,
    iconColor: OW09_VAR.primary,
  },
  success: {
    bg: '#EEF7F2',
    hoverBg: '#E3F2E9',
    iconBg: '#D7ECDF',
    iconColor: OW09_COLORS.success,
  },
  warning: {
    bg: '#FDF7EA',
    hoverBg: '#F9EED6',
    iconBg: '#F7E4BA',
    iconColor: OW09_COLORS.warning,
  },
  neutral: {
    bg: OW09_VAR.studioTintedSurface,
    hoverBg: OW09_VAR.studioTileHover,
    iconBg: OW09_VAR.studioBadgeMuted,
    iconColor: OW09_VAR.secondaryText,
  },
} as const;

/**
 * Google Notebook-Inspired Studio Guide Panel.
 * Presents a calm floating side guide with 2-column stage quick-tiles, progress bar,
 * and plain-language start-to-finish checklist so officers always know what is complete and what comes next.
 */
export const OwStudioGuidePanel: React.FC<OwStudioGuidePanelProps> = ({
  title,
  subtitle,
  completedCount,
  totalCount,
  progressLabel,
  tilesSectionTitle,
  tiles,
  checklistSectionTitle,
  checklist,
  footerNote,
  onToggleCollapse,
  collapseLabel = 'Collapse guide panel',
  onCloseMobile,
  'data-testid': testId,
}) => {
  const pct = totalCount > 0 ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 0;

  return (
    <Box
      data-testid={testId}
      sx={{
        backgroundColor: OW09_VAR.surface,
        border: `1px solid ${OW09_VAR.studioHairline}`,
        borderRadius: `${OW09_RADIUS.studioPanel}px`,
        boxShadow: OW09_VAR.cardShadow,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Panel Header */}
      <Box
        sx={{
          px: 4.5,
          py: 3.5,
          borderBottom: `1px solid ${OW09_VAR.studioHairline}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h3" component="h2" sx={{ fontSize: '1rem', fontWeight: 600 }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="caption" sx={{ display: 'block', mt: 0.25 }}>
              {subtitle}
            </Typography>
          )}
        </Box>

        {onCloseMobile ? (
          <IconButton aria-label={collapseLabel} onClick={onCloseMobile} size="small">
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        ) : onToggleCollapse ? (
          <Tooltip title={collapseLabel}>
            <IconButton aria-label={collapseLabel} onClick={onToggleCollapse} size="small">
              <ViewSidebarRoundedIcon fontSize="small" sx={{ color: OW09_VAR.secondaryText }} />
            </IconButton>
          </Tooltip>
        ) : null}
      </Box>

      {/* Progress Indicator */}
      <Box sx={{ px: 4.5, pt: 3.5, pb: '20px' }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
          <Typography variant="subtitle2" sx={{ color: OW09_VAR.mainText }}>
            {progressLabel}
          </Typography>
          <Typography variant="subtitle2" className="tabular-nums" sx={{ color: OW09_VAR.primary }}>
            {completedCount}/{totalCount}
          </Typography>
        </Box>
        <LinearProgress
          variant="determinate"
          value={pct}
          sx={{
            height: 7,
            borderRadius: 99,
            backgroundColor: OW09_VAR.studioBadgeMuted,
            '& .MuiLinearProgress-bar': {
              borderRadius: 99,
              backgroundColor: pct === 100 ? OW09_COLORS.success : OW09_VAR.primary,
            },
          }}
        />
      </Box>

      {/* 2-Column Compact Studio Action Tiles */}
      <Box sx={{ px: 4.5, pb: 4 }}>
        {tilesSectionTitle && (
          <Typography variant="caption" sx={{ display: 'block', fontWeight: 600, mb: '14px' }}>
            {tilesSectionTitle}
          </Typography>
        )}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '14px',
          }}
        >
          {tiles.map((tile) => {
            const palette = TILE_PALETTES[tile.tone ?? 'neutral'];
            return (
              <ButtonBase
                key={tile.id}
                onClick={tile.onClick}
                sx={{
                  p: '18px',
                  borderRadius: `${OW09_RADIUS.studioTile}px`,
                  backgroundColor: palette.bg,
                  border: `1.5px solid ${tile.active ? OW09_VAR.primary : 'transparent'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: '14px',
                  textAlign: 'left',
                  minHeight: 86,
                  transition: 'background-color 140ms ease, border-color 140ms ease',
                  '&:hover': {
                    backgroundColor: palette.hoverBg,
                  },
                }}
              >
                <Box
                  sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                  }}
                >
                  <Box
                    sx={{
                      width: 30,
                      height: 30,
                      borderRadius: '9px',
                      backgroundColor: palette.iconBg,
                      color: palette.iconColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      '& svg': { fontSize: 18 },
                    }}
                  >
                    {tile.icon}
                  </Box>
                  {tile.statusText && (
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: palette.iconColor,
                      }}
                    >
                      {tile.statusText}
                    </Typography>
                  )}
                </Box>
                <Typography
                  variant="subtitle2"
                  sx={{
                    fontSize: '0.8125rem',
                    fontWeight: tile.active ? 700 : 600,
                    color: OW09_VAR.mainText,
                    lineHeight: 1.25,
                  }}
                >
                  {tile.label}
                </Typography>
              </ButtonBase>
            );
          })}
        </Box>
      </Box>

      <Divider sx={{ borderColor: OW09_VAR.studioHairline }} />

      {/* Guided Start-to-Finish Checklist */}
      <Box sx={{ px: 4.5, py: 3.5, display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {checklistSectionTitle && (
          <Typography variant="caption" sx={{ display: 'block', fontWeight: 600 }}>
            {checklistSectionTitle}
          </Typography>
        )}
        {checklist.map((item) => {
          const isCurrent = item.state === 'current';
          const isDone = item.state === 'done';
          const isBlocked = item.state === 'blocked';

          const stateIcon = isDone ? (
            <CheckCircleRoundedIcon sx={{ fontSize: 18, color: OW09_COLORS.success }} />
          ) : isCurrent ? (
            <RadioButtonCheckedRoundedIcon sx={{ fontSize: 18, color: OW09_VAR.primary }} />
          ) : isBlocked ? (
            <LockClockRoundedIcon sx={{ fontSize: 18, color: OW09_COLORS.warning }} />
          ) : (
            <RadioButtonUncheckedRoundedIcon sx={{ fontSize: 18, color: OW09_VAR.secondaryText }} />
          );

          const rowInner = (
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: '14px', width: '100%', textAlign: 'left' }}>
              <Box sx={{ mt: 0.25, flexShrink: 0 }}>{stateIcon}</Box>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                  <Typography
                    variant="subtitle2"
                    sx={{
                      color: isCurrent ? OW09_VAR.primary : OW09_VAR.mainText,
                      fontWeight: isCurrent ? 600 : 500,
                    }}
                  >
                    {item.title}
                  </Typography>
                  {item.badgeLabel && (
                    <Typography
                      variant="caption"
                      sx={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: isDone
                          ? OW09_COLORS.success
                          : isCurrent
                            ? OW09_VAR.primary
                            : isBlocked
                              ? OW09_COLORS.warning
                              : OW09_VAR.secondaryText,
                        flexShrink: 0,
                      }}
                    >
                      {item.badgeLabel}
                    </Typography>
                  )}
                </Box>
                <Typography variant="caption" sx={{ display: 'block', mt: 0.35, lineHeight: 1.35 }}>
                  {item.helper}
                </Typography>
              </Box>
            </Box>
          );

          const rowSx = {
            p: 2.25,
            borderRadius: '12px',
            backgroundColor: isCurrent
              ? OW09_VAR.studioGuideBg
              : isDone
                ? '#F7FBF8'
                : 'transparent',
            border: isCurrent
              ? `1px solid ${OW09_VAR.studioGuideBorder}`
              : '1px solid transparent',
            width: '100%',
            transition: 'background-color 140ms ease',
            ...(item.onClick
              ? {
                  cursor: 'pointer',
                  '&:hover': {
                    backgroundColor: isCurrent ? OW09_VAR.studioGuideBg : OW09_VAR.studioTintedSurface,
                  },
                }
              : {}),
          };

          if (item.onClick) {
            return (
              <ButtonBase key={item.id} onClick={item.onClick} sx={rowSx}>
                {rowInner}
              </ButtonBase>
            );
          }

          return (
            <Box key={item.id} sx={rowSx}>
              {rowInner}
            </Box>
          );
        })}

        {footerNote && (
          <Typography
            variant="caption"
            sx={{
              mt: 1,
              pt: '18px',
              borderTop: `1px solid ${OW09_VAR.studioHairline}`,
              color: OW09_VAR.secondaryText,
              lineHeight: 1.4,
            }}
          >
            {footerNote}
          </Typography>
        )}
      </Box>
    </Box>
  );
};

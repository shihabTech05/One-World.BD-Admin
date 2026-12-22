import React from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS, OW09_SPACE } from '../tokens/ow09Tokens';

export type WorkflowJourneyStepStatus = 'completed' | 'active' | 'pending' | 'attention';

export interface WorkflowJourneyStep {
  id: string;
  label: string;
  caption?: string;
  status: WorkflowJourneyStepStatus;
  icon?: React.ReactNode;
  onSelect?: () => void;
}

export interface OwWorkflowJourneyBarProps {
  title?: string;
  steps: WorkflowJourneyStep[];
  'data-testid'?: string;
}

/**
 * Horizontal Start-to-Finish Workflow Stepper (Studio Journey Bar).
 * Shows officers where a case or queue sits from start to finish and allows jumping directly to any stage.
 */
export const OwWorkflowJourneyBar: React.FC<OwWorkflowJourneyBarProps> = ({
  title,
  steps,
  'data-testid': testId,
}) => {
  return (
    <Box
      data-testid={testId}
      sx={{
        p: OW09_SPACE.cardPad,
        mb: OW09_SPACE.sectionGap,
        backgroundColor: OW09_COLORS.surface,
        border: `1px solid ${OW09_COLORS.studioHairline}`,
        borderRadius: `${OW09_RADIUS.card}px`,
        boxShadow: OW09_LAYOUT.cardShadow,
      }}
    >
      {title && (
        <Typography
          variant="subtitle2"
          sx={{
            color: OW09_COLORS.secondaryText,
            fontWeight: 600,
            mb: '14px',
            letterSpacing: '0.01em',
          }}
        >
          {title}
        </Typography>
      )}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            sm: `repeat(${Math.min(steps.length, 2)}, minmax(0, 1fr))`,
            md: `repeat(${steps.length}, minmax(0, 1fr))`,
          },
          gap: OW09_SPACE.inlineGap,
        }}
      >
        {steps.map((step, index) => {
          const isCompleted = step.status === 'completed';
          const isActive = step.status === 'active';
          const isAttention = step.status === 'attention';

          const bgColor = isActive
            ? OW09_COLORS.studioGuideBg
            : isCompleted
              ? '#F1F8F4'
              : isAttention
                ? '#FDF7E9'
                : OW09_COLORS.studioTintedSurface;

          const borderColor = isActive
            ? OW09_COLORS.primary
            : isCompleted
              ? '#C5E2D1'
              : isAttention
                ? '#EBD39D'
                : OW09_COLORS.studioHairline;

          const accentColor = isActive
            ? OW09_COLORS.primary
            : isCompleted
              ? OW09_COLORS.success
              : isAttention
                ? OW09_COLORS.warning
                : OW09_COLORS.secondaryText;

          const content = (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 2,
                width: '100%',
                textAlign: 'left',
              }}
            >
              <Box
                sx={{
                  width: 30,
                  height: 30,
                  borderRadius: '9px',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: isActive
                    ? OW09_COLORS.primary
                    : isCompleted
                      ? OW09_COLORS.statusSuccessBg
                      : isAttention
                        ? OW09_COLORS.statusWarningBg
                        : OW09_COLORS.surface,
                  color: isActive ? '#FFFFFF' : accentColor,
                  border: isActive ? 'none' : `1px solid ${borderColor}`,
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                }}
              >
                {isCompleted ? (
                  <CheckCircleRoundedIcon sx={{ fontSize: 18, color: OW09_COLORS.success }} />
                ) : isAttention ? (
                  <ErrorOutlineRoundedIcon sx={{ fontSize: 18, color: OW09_COLORS.warning }} />
                ) : step.icon ? (
                  step.icon
                ) : isActive ? (
                  index + 1
                ) : (
                  <RadioButtonUncheckedRoundedIcon sx={{ fontSize: 16 }} />
                )}
              </Box>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography
                  variant="subtitle2"
                  sx={{
                    color: isActive ? OW09_COLORS.primary : OW09_COLORS.mainText,
                    fontWeight: isActive ? 600 : 500,
                    lineHeight: 1.3,
                  }}
                >
                  {index + 1}. {step.label}
                </Typography>
                {step.caption && (
                  <Typography
                    variant="caption"
                    sx={{
                      display: 'block',
                      mt: 0.4,
                      color: isActive || isAttention ? accentColor : OW09_COLORS.secondaryText,
                      lineHeight: 1.25,
                    }}
                  >
                    {step.caption}
                  </Typography>
                )}
              </Box>
            </Box>
          );

          const sharedSx = {
            p: '14px 16px',
            borderRadius: `${OW09_RADIUS.studioTile}px`,
            backgroundColor: bgColor,
            border: `1.5px solid ${borderColor}`,
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            transition: 'border-color 140ms ease, background-color 140ms ease, transform 140ms ease',
            ...(step.onSelect
              ? {
                  cursor: 'pointer',
                  '&:hover': {
                    borderColor: OW09_COLORS.primary,
                    backgroundColor: isActive ? OW09_COLORS.studioGuideBg : OW09_COLORS.studioTileHover,
                  },
                }
              : {}),
          };

          if (step.onSelect) {
            return (
              <ButtonBase key={step.id} onClick={step.onSelect} sx={sharedSx}>
                {content}
              </ButtonBase>
            );
          }

          return (
            <Box key={step.id} sx={sharedSx}>
              {content}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};

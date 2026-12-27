import React from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import { OW09_COLORS, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';
import type { SubmissionMode } from '../../api/contracts/types';

export interface ApplyAsSelectorProps {
  value: SubmissionMode | null;
  onChange: (mode: SubmissionMode) => void;
  disabled?: boolean;
  labelId?: string;
}

interface OptionDescriptor {
  mode: SubmissionMode;
  indexLabel: string;
  titleKey: 'applyAsIndividualTitle' | 'applyAsCompanyTitle';
  descKey: 'applyAsIndividualDesc' | 'applyAsCompanyDesc';
  icon: React.ReactNode;
  testId: string;
}

const OPTIONS: OptionDescriptor[] = [
  {
    mode: 'INDIVIDUAL_WALK_IN',
    indexLabel: '01',
    titleKey: 'applyAsIndividualTitle',
    descKey: 'applyAsIndividualDesc',
    icon: <PersonOutlineRoundedIcon sx={{ fontSize: 22 }} />,
    testId: 'apply-as-individual',
  },
  {
    mode: 'COMPANY_REPRESENTATIVE',
    indexLabel: '02',
    titleKey: 'applyAsCompanyTitle',
    descKey: 'applyAsCompanyDesc',
    icon: <ApartmentRoundedIcon sx={{ fontSize: 22 }} />,
    testId: 'apply-as-company',
  },
];

export const ApplyAsSelector: React.FC<ApplyAsSelectorProps> = ({
  value,
  onChange,
  disabled = false,
  labelId = 'apply-as-radiogroup',
}) => {
  const { t } = useLocalization();

  return (
    <Box
      role="radiogroup"
      aria-labelledby={labelId}
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
        gap: OW09_SPACE.controlGap,
      }}
    >
      {OPTIONS.map((option) => {
        const selected = value === option.mode;
        return (
          <ButtonBase
            key={option.mode}
            data-testid={option.testId}
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(option.mode)}
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              justifyContent: 'flex-start',
              textAlign: 'left',
              p: OW09_SPACE.cardPad,
              borderRadius: `${OW09_RADIUS.card}px`,
              border: `1.5px solid ${selected ? OW09_COLORS.primary : OW09_COLORS.border}`,
              backgroundColor: selected ? OW09_COLORS.studioGuideBg : OW09_COLORS.surface,
              transition:
                'border-color 150ms ease, background-color 150ms ease, transform 120ms ease',
              cursor: disabled ? 'not-allowed' : 'pointer',
              opacity: disabled ? 0.6 : 1,
              '&:hover': disabled
                ? undefined
                : {
                    borderColor: selected ? OW09_COLORS.primary : OW09_COLORS.primaryHover,
                    backgroundColor: selected ? OW09_COLORS.studioGuideBg : OW09_COLORS.surfaceSubtle,
                  },
              '&.Mui-focusVisible': {
                outline: `2px solid ${OW09_COLORS.primary}`,
                outlineOffset: 2,
              },
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                width: '100%',
                mb: '16px',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: `${OW09_RADIUS.control}px`,
                    backgroundColor: selected ? OW09_COLORS.primary : OW09_COLORS.surfaceSubtle,
                    color: selected ? OW09_COLORS.surface : OW09_COLORS.primary,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    transition: 'background-color 150ms ease, color 150ms ease',
                  }}
                >
                  {option.icon}
                </Box>
                <Typography
                  variant="caption"
                  className="tabular-nums"
                  sx={{
                    fontWeight: 700,
                    letterSpacing: 0.6,
                    color: selected ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                  }}
                >
                  {option.indexLabel}
                </Typography>
              </Box>
              <Box
                aria-hidden="true"
                sx={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  border: `1.5px solid ${selected ? OW09_COLORS.primary : OW09_COLORS.border}`,
                  backgroundColor: selected ? OW09_COLORS.primary : 'transparent',
                  color: OW09_COLORS.surface,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  transition: 'all 150ms ease',
                }}
              >
                {selected && <CheckRoundedIcon sx={{ fontSize: 15 }} />}
              </Box>
            </Box>

            <Typography
              variant="subtitle1"
              sx={{
                fontWeight: 700,
                color: OW09_COLORS.mainText,
                mb: 0.5,
              }}
            >
              {t(option.titleKey)}
            </Typography>
            <Typography
              variant="body2"
              sx={{
                color: OW09_COLORS.secondaryText,
                lineHeight: 1.5,
              }}
            >
              {t(option.descKey)}
            </Typography>
          </ButtonBase>
        );
      })}
    </Box>
  );
};

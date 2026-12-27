import React from 'react';
import Box from '@mui/material/Box';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import NavigateNextRoundedIcon from '@mui/icons-material/NavigateNextRounded';
import { Link as RouterLink } from 'react-router-dom';
import { OwButton } from './OwButton';
import { OW09_SPACE } from '../tokens/ow09Tokens';
import { OW09_VAR } from '../tokens/workspaceThemes';
import { useLocalization } from '../../localization/LocalizationContext';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface OwPageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: BreadcrumbItem[];
  backLabel?: string;
  onBack?: () => void;
  actions?: React.ReactNode;
  disableBottomMargin?: boolean;
}

/**
 * Shared Page Header (CMP-SHL-03).
 * Clear breadcrumb trail, contextual back navigation, balanced page title, and right-aligned primary actions.
 */
export const OwPageHeader: React.FC<OwPageHeaderProps> = ({
  title,
  subtitle,
  breadcrumbs,
  backLabel,
  onBack,
  actions,
  disableBottomMargin = false,
}) => {
  const { t } = useLocalization();
  return (
    <Box component="section" sx={{ mb: disableBottomMargin ? 0 : OW09_SPACE.sectionGap }}>
      {(onBack || (breadcrumbs && breadcrumbs.length > 0)) && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: OW09_SPACE.inlineGap,
            mb: '10px',
          }}
        >
          {onBack && backLabel && (
            <OwButton
              intent="text"
              onClick={onBack}
              startIcon={<ArrowBackRoundedIcon fontSize="small" />}
              sx={{
                minHeight: 44,
                px: 2,
                ml: -1.5,
                color: OW09_VAR.primary,
              }}
            >
              {backLabel}
            </OwButton>
          )}
          {breadcrumbs && breadcrumbs.length > 0 && (
            <Breadcrumbs
              aria-label={t('breadcrumbAria')}
              separator={<NavigateNextRoundedIcon fontSize="small" sx={{ color: OW09_VAR.secondaryText }} />}
            >
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                if (!isLast && crumb.to) {
                  return (
                    <Link
                      key={`${crumb.label}-${index}`}
                      component={RouterLink}
                      to={crumb.to}
                      underline="hover"
                      sx={{
                        fontSize: '0.8125rem',
                        lineHeight: '1.25rem',
                        color: OW09_VAR.secondaryText,
                        fontWeight: 500,
                      }}
                    >
                      {crumb.label}
                    </Link>
                  );
                }
                return (
                  <Typography
                    key={`${crumb.label}-${index}`}
                    variant="caption"
                    sx={{
                      color: isLast ? OW09_VAR.mainText : OW09_VAR.secondaryText,
                      fontWeight: isLast ? 600 : 400,
                    }}
                  >
                    {crumb.label}
                  </Typography>
                );
              })}
            </Breadcrumbs>
          )}
        </Box>
      )}

      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          alignItems: { xs: 'flex-start', md: 'center' },
          justifyContent: 'space-between',
          gap: OW09_SPACE.controlGap,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h1" component="h1" sx={{ textWrap: 'balance' }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" sx={{ mt: '6px', color: OW09_VAR.secondaryText, maxWidth: 740 }}>
              {subtitle}
            </Typography>
          )}
        </Box>

        {actions && (
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: OW09_SPACE.inlineGap,
              flexShrink: 0,
              maxWidth: '100%',
              minWidth: 0,
            }}
          >
            {actions}
          </Box>
        )}
      </Box>
    </Box>
  );
};

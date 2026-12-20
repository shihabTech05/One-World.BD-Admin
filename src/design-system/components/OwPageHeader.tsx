import React from 'react';
import Box from '@mui/material/Box';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import { Link as RouterLink } from 'react-router-dom';
import { OwButton } from './OwButton';
import { OW09_COLORS } from '../tokens/ow09Tokens';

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
}

/**
 * Shared Page Header (CMP-SHL-03).
 * Desktop title 28/36, Mobile title 24/32, breadcrumbs, contextual back, and right-aligned actions.
 */
export const OwPageHeader: React.FC<OwPageHeaderProps> = ({
  title,
  subtitle,
  breadcrumbs,
  backLabel,
  onBack,
  actions,
}) => {
  return (
    <Box component="section" sx={{ mb: 6 }}>
      {(onBack || (breadcrumbs && breadcrumbs.length > 0)) && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 2,
            mb: 2,
          }}
        >
          {onBack && backLabel && (
            <OwButton
              intent="text"
              onClick={onBack}
              startIcon={<ArrowBackIcon fontSize="small" />}
              sx={{
                minHeight: 44,
                px: 2,
                ml: -2,
                color: OW09_COLORS.primary,
              }}
            >
              {backLabel}
            </OwButton>
          )}
          {breadcrumbs && breadcrumbs.length > 0 && (
            <Breadcrumbs
              aria-label="Breadcrumb"
              separator={<NavigateNextIcon fontSize="small" sx={{ color: OW09_COLORS.secondaryText }} />}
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
                        fontSize: '0.875rem',
                        lineHeight: '1.25rem',
                        color: OW09_COLORS.secondaryText,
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
                    variant="body2"
                    sx={{
                      color: isLast ? OW09_COLORS.mainText : OW09_COLORS.secondaryText,
                      fontWeight: isLast ? 500 : 400,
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
          gap: 3,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h1" component="h1" sx={{ textWrap: 'balance' }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" sx={{ mt: 1, color: OW09_COLORS.secondaryText }}>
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
              gap: 2,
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

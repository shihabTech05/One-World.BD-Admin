import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import bangladeshEmblemUrl from '../../assets/emblems/bangladesh-emblem.svg';
import serbiaCoatOfArmsUrl from '../../assets/emblems/serbia-coat-of-arms.svg';
import { OW09_COLORS } from '../tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';

export type BrandIdentityVariant = 'header' | 'sidebar' | 'compact' | 'login' | 'report';

export interface BrandIdentityProps {
  variant?: BrandIdentityVariant;
  showAdminTag?: boolean;
  'data-testid'?: string;
}

const VARIANT_SIZES: Record<
  BrandIdentityVariant,
  { emblemHeight: number; dividerHeight: number; gap: number; showTitle: boolean }
> = {
  header: { emblemHeight: 30, dividerHeight: 22, gap: 1.5, showTitle: true },
  sidebar: { emblemHeight: 26, dividerHeight: 20, gap: 1.25, showTitle: true },
  compact: { emblemHeight: 22, dividerHeight: 16, gap: 0.75, showTitle: false },
  login: { emblemHeight: 34, dividerHeight: 26, gap: 1.75, showTitle: true },
  report: { emblemHeight: 36, dividerHeight: 28, gap: 2, showTitle: true },
};

/**
 * Shared National Brand Identity Component (CMP-BRD-01 — Revision V1.3).
 * Reusable across Citizen and Admin applications following the approved Sohojkor header arrangement:
 * Bangladesh national emblem | Serbian coat of arms | One World.BD
 * Preserves authentic local SVG proportions and colors with equal visual prominence.
 */
export const BrandIdentity: React.FC<BrandIdentityProps> = ({
  variant = 'header',
  showAdminTag = false,
  'data-testid': testId = 'brand-identity',
}) => {
  const { t } = useLocalization();
  const cfg = VARIANT_SIZES[variant];

  return (
    <Box
      data-testid={testId}
      aria-label={t('brandIdentityAriaLabel')}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: { xs: Math.min(cfg.gap, 1), sm: cfg.gap },
        minWidth: cfg.showTitle ? 0 : 'auto',
        maxWidth: '100%',
        flexShrink: cfg.showTitle ? 1 : 0,
      }}
    >
      <Box
        component="img"
        src={bangladeshEmblemUrl}
        alt={t('brandEmblemBangladeshAlt')}
        loading="eager"
        decoding="sync"
        referrerPolicy="no-referrer"
        sx={{
          height: { xs: Math.min(cfg.emblemHeight, 24), sm: cfg.emblemHeight },
          width: 'auto',
          maxWidth: { xs: Math.min(cfg.emblemHeight, 24), sm: cfg.emblemHeight },
          objectFit: 'contain',
          display: 'block',
          flexShrink: 0,
        }}
      />

      <Box
        aria-hidden="true"
        sx={{
          width: '1px',
          height: { xs: Math.min(cfg.dividerHeight, 18), sm: cfg.dividerHeight },
          backgroundColor: OW09_COLORS.border,
          flexShrink: 0,
        }}
      />

      <Box
        component="img"
        src={serbiaCoatOfArmsUrl}
        alt={t('brandEmblemSerbiaAlt')}
        loading="eager"
        decoding="sync"
        referrerPolicy="no-referrer"
        sx={{
          height: { xs: Math.min(cfg.emblemHeight, 24), sm: cfg.emblemHeight },
          width: 'auto',
          maxWidth: { xs: Math.min(cfg.emblemHeight, 24), sm: cfg.emblemHeight },
          objectFit: 'contain',
          display: 'block',
          flexShrink: 0,
        }}
      />

      {cfg.showTitle && (
        <>
          <Box
            aria-hidden="true"
            sx={{
              width: '1px',
              height: { xs: Math.min(cfg.dividerHeight, 18), sm: cfg.dividerHeight },
              backgroundColor: OW09_COLORS.border,
              flexShrink: 0,
            }}
          />
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0, overflow: 'hidden' }}>
            <Typography
              variant={variant === 'sidebar' ? 'subtitle1' : 'h3'}
              component="span"
              noWrap
              sx={{
                fontWeight: 700,
                fontSize: variant === 'login' ? { xs: '0.95rem', sm: undefined } : undefined,
                color: OW09_COLORS.primary,
                letterSpacing: '-0.01em',
                lineHeight: 1.2,
              }}
            >
              {t('brandName')}
            </Typography>
            {showAdminTag && (
              <Typography
                variant="body2"
                component="span"
                noWrap
                sx={{
                  display: { xs: 'none', sm: 'inline' },
                  fontWeight: 600,
                  color: OW09_COLORS.secondaryText,
                  lineHeight: 1.2,
                }}
              >
                {t('brandAdminTag')}
              </Typography>
            )}
          </Box>
        </>
      )}
    </Box>
  );
};

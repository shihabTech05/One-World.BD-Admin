import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import SearchOffOutlinedIcon from '@mui/icons-material/SearchOffOutlined';
import { useNavigate } from 'react-router-dom';
import { BrandIdentity } from '../../design-system/components/BrandIdentity';
import { LanguageSelector } from '../../design-system/components/LanguageSelector';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from './AuthContext';
import { getDefaultWorkspaceRoute } from './permissions';

/**
 * Unified Unavailable / Not Found View for authenticated Admin users (ADM-B01-04).
 * Uses the same OW09 Material UI design tokens and recovery navigation as UnauthorizedPage.
 */
export const NotFoundPage: React.FC = () => {
  const { t } = useLocalization();
  const { session, signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <Box
      sx={{
        minHeight: '100vh',
        backgroundColor: OW09_COLORS.pageBackground,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Box
        component="header"
        sx={{
          minHeight: { xs: 56, md: 64 },
          px: { xs: 3, md: 6 },
          py: 1.5,
          backgroundColor: OW09_COLORS.surface,
          borderBottom: `1px solid ${OW09_COLORS.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <BrandIdentity variant="header" showAdminTag />
        <LanguageSelector />
      </Box>

      <Box
        component="main"
        sx={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          p: { xs: 4, md: 6 },
        }}
      >
        <Box
          sx={{
            maxWidth: 520,
            width: '100%',
            p: { xs: 5, md: 7 },
            backgroundColor: OW09_COLORS.surface,
            border: `1px solid ${OW09_COLORS.border}`,
            borderRadius: `${OW09_RADIUS.card}px`,
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 3,
          }}
        >
          <SearchOffOutlinedIcon
            sx={{ fontSize: 44, color: OW09_COLORS.primary }}
            aria-hidden="true"
          />
          <Typography variant="h1" component="h1">
            {t('notFoundTitle')}
          </Typography>
          <Typography variant="body1" sx={{ color: OW09_COLORS.secondaryText }}>
            {t('notFoundDescription')}
          </Typography>
          <Box sx={{ display: 'flex', gap: 2, mt: 2, flexWrap: 'wrap', justifyContent: 'center' }}>
            {session && (
              <OwButton
                intent="primary"
                onClick={() => navigate(getDefaultWorkspaceRoute(session), { replace: true })}
              >
                {t('returnToWorkspace')}
              </OwButton>
            )}
            <OwButton
              intent="secondary"
              onClick={async () => {
                await signOut();
                navigate('/login', { replace: true });
              }}
            >
              {t('signOut')}
            </OwButton>
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

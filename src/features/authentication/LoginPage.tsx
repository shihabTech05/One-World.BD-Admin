import React, { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import { useLocation, useNavigate } from 'react-router-dom';
import { OwButton } from '../../design-system/components/OwButton';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { OwTextField } from '../../shared/forms/OwTextField';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from './AuthContext';
import { getDefaultWorkspaceRoute } from './permissions';
import { DEV_STAFF_PROFILES } from '../../api/client/fixtures';
import { getAppEnvironment } from '../../app/configuration/env';
import type { StaffSession } from '../../api/contracts/types';

/**
 * SC20 — Staff Login Screen (FINAL R3 — ADM-01, ADM-07, ADM-08).
 * Managed verified login only — no mandatory MFA, device registration, or IP gate.
 * Production builds NEVER prefill credentials and NEVER render development fixture profiles.
 */
export const LoginPage: React.FC = () => {
  const { t, locale, toggleLocale } = useLocalization();
  const { signIn, signInWithFixtureProfile, sessionNotice, clearSessionNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const env = getAppEnvironment();

  const showDevFixtures = !env.isProductionBuild && env.dataMode === 'fixtures';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirectAfterLogin = (nextSession: StaffSession) => {
    const state = location.state as { from?: string } | null;
    if (state?.from && state.from !== '/login') {
      navigate(state.from, { replace: true });
      return;
    }
    navigate(getDefaultWorkspaceRoute(nextSession), { replace: true });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    clearSessionNotice();
    if (env.configurationError) {
      setError(env.configurationError);
      return;
    }
    if (!email.trim() || password.trim().length < 6) {
      setError('Enter a valid staff email address and password (minimum 6 characters).');
      return;
    }
    setLoading(true);
    try {
      const nextSession = await signIn(email, password);
      redirectAfterLogin(nextSession);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickProfile = (profile: StaffSession) => {
    if (!showDevFixtures) return;
    clearSessionNotice();
    signInWithFixtureProfile(profile);
    redirectAfterLogin(profile);
  };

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
          height: { xs: 56, md: 64 },
          px: { xs: 4, md: 6 },
          backgroundColor: OW09_COLORS.surface,
          borderBottom: `1px solid ${OW09_COLORS.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box
            aria-hidden="true"
            sx={{
              width: 32,
              height: 32,
              borderRadius: `${OW09_RADIUS.control}px`,
              backgroundColor: OW09_COLORS.primary,
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: '0.875rem',
            }}
          >
            OW
          </Box>
          <Typography variant="h3" component="span" sx={{ color: OW09_COLORS.mainText }}>
            {t('brandName')} {t('brandAdminTag')}
          </Typography>
        </Box>

        <OwButton
          intent="secondary"
          onClick={toggleLocale}
          aria-label={t('languageLabel')}
          sx={{ minWidth: 88 }}
        >
          {locale === 'en' ? t('bengali') : t('english')}
        </OwButton>
      </Box>

      <Box
        component="main"
        sx={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          px: { xs: 4, md: 6 },
          py: 8,
        }}
      >
        <Box
          sx={{
            width: '100%',
            maxWidth: showDevFixtures ? 920 : 480,
            display: 'grid',
            gridTemplateColumns: showDevFixtures ? { xs: '1fr', md: '1fr 1fr' } : '1fr',
            gap: 6,
            alignItems: 'start',
          }}
        >
          <Box
            component="form"
            onSubmit={handleSubmit}
            noValidate
            sx={{
              p: { xs: 5, md: 7 },
              backgroundColor: OW09_COLORS.surface,
              border: `1px solid ${OW09_COLORS.border}`,
              borderRadius: `${OW09_RADIUS.card}px`,
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
            }}
          >
            <Box>
              <Typography variant="h1" component="h1">
                {t('loginTitle')}
              </Typography>
              <Typography variant="body2" sx={{ mt: 1.5 }}>
                {t('loginSubtitle')}
              </Typography>
            </Box>

            {env.configurationError && (
              <Alert severity="error">{env.configurationError}</Alert>
            )}

            {sessionNotice && <Alert severity="warning">{sessionNotice}</Alert>}

            {error && <Alert severity="error">{error}</Alert>}

            <OwTextField
              id="staff-login-email"
              label={t('loginEmailLabel')}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@oneworldbd.org"
              autoComplete="username"
              required
            />

            <OwTextField
              id="staff-login-password"
              label={t('loginPasswordLabel')}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />

            <OwButton
              type="submit"
              intent="primary"
              fullWidth
              loading={loading}
              disabled={Boolean(env.configurationError)}
            >
              {t('loginButton')}
            </OwButton>

            <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
              {t('loginPolicyNote')}
            </Typography>
          </Box>

          {showDevFixtures && (
            <Box
              sx={{
                p: { xs: 5, md: 6 },
                backgroundColor: OW09_COLORS.surface,
                border: `1px solid ${OW09_COLORS.border}`,
                borderRadius: `${OW09_RADIUS.card}px`,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <Box>
                <Typography variant="h3" component="h2">
                  {t('loginDevProfileTitle')}
                </Typography>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  {t('loginDevProfileHint')}
                </Typography>
              </Box>

              <Divider />

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {DEV_STAFF_PROFILES.map((profile) => (
                  <ButtonBase
                    key={profile.staffId}
                    onClick={() => handleQuickProfile(profile)}
                    data-testid={`dev-profile-${profile.activeRole}`}
                    sx={{
                      width: '100%',
                      textAlign: 'left',
                      p: 4,
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px solid ${OW09_COLORS.border}`,
                      backgroundColor: OW09_COLORS.surfaceSubtle,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 1.5,
                      transition: 'border-color 150ms ease, background-color 150ms ease',
                      '&:hover': {
                        borderColor: OW09_COLORS.primary,
                        backgroundColor: OW09_COLORS.primarySoft,
                      },
                    }}
                  >
                    <Box
                      sx={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 2,
                      }}
                    >
                      <Typography variant="subtitle1">{profile.fullName}</Typography>
                      <OwStatusChip label={profile.activeRole} tone="neutral" size="compact" />
                    </Box>
                    <Typography variant="body2">{profile.email}</Typography>
                    <Typography variant="body2" sx={{ color: OW09_COLORS.primary, fontWeight: 500 }}>
                      {profile.authorizedWorkspaces
                        .map((ws) =>
                          ws === 'bangladesh'
                            ? t('workspaceBangladesh')
                            : ws === 'serbia'
                              ? t('workspaceSerbia')
                              : t('workspaceAdministration'),
                        )
                        .join(' · ')}
                    </Typography>
                  </ButtonBase>
                ))}
              </Box>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
};

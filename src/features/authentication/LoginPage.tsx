import React, { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import { useLocation, useNavigate } from 'react-router-dom';
import { OwbdApiError } from '../../api/client/apiClient';
import { OwButton } from '../../design-system/components/OwButton';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { OwTextField } from '../../shared/forms/OwTextField';
import { useLocalization } from '../../localization/LocalizationContext';
import type { TranslationKey } from '../../localization/translations';
import { useAuth } from './AuthContext';
import { getDefaultWorkspaceRoute } from './permissions';
import { resolveSafeLoginReturnPath } from './sessionSecurity';
import { DEV_STAFF_PROFILES } from '../../api/client/fixtures';
import { getAppEnvironment } from '../../app/configuration/env';
import type { StaffSession } from '../../api/contracts/types';

interface LocalizedAuthErrorState {
  key?: TranslationKey;
  message?: string;
}

/**
 * SC20 — Staff Login Screen (FINAL R3 — ADM-01, ADM-07, ADM-08).
 * Managed verified login only — no mandatory MFA, device registration, or IP gate.
 * Production builds NEVER prefill credentials and NEVER render development fixture profiles.
 */
export const LoginPage: React.FC = () => {
  const { t, locale, toggleLocale } = useLocalization();
  const {
    session,
    initializing,
    signIn,
    signInWithFixtureProfile,
    sessionNotice,
    restoreError,
    hasPendingRestore,
    retrySessionRestore,
    signOut,
    clearSessionNotice,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const env = getAppEnvironment();

  const showDevFixtures = !env.isProductionBuild && env.dataMode === 'fixtures';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState<LocalizedAuthErrorState | null>(null);

  const error = errorState
    ? errorState.key
      ? t(errorState.key)
      : errorState.message ?? null
    : null;

  const locationFrom = (location.state as { from?: string } | null)?.from;

  useEffect(() => {
    if (!initializing && session) {
      const safeTarget = resolveSafeLoginReturnPath(
        locationFrom,
        getDefaultWorkspaceRoute(session),
      );
      navigate(safeTarget, { replace: true });
    }
  }, [initializing, locationFrom, navigate, session]);

  const redirectAfterLogin = (nextSession: StaffSession) => {
    const safeTarget = resolveSafeLoginReturnPath(
      locationFrom,
      getDefaultWorkspaceRoute(nextSession),
    );
    navigate(safeTarget, { replace: true });
  };

  const resolveLocalizedAuthError = (err: unknown): LocalizedAuthErrorState => {
    if (err instanceof OwbdApiError) {
      switch (err.code) {
        case 'INVALID_CREDENTIALS':
        case 'UNAUTHENTICATED':
          return { key: 'authInvalidCredentials' };
        case 'SESSION_REVOKED':
        case 'STAFF_REVOKED':
          return { key: 'authSessionRevoked' };
        case 'SESSION_EXPIRED':
          return { key: 'authSessionExpired' };
        case 'ACCOUNT_SUSPENDED':
        case 'STAFF_SUSPENDED':
          return { key: 'authAccountSuspended' };
        case 'ACCOUNT_INACTIVE':
        case 'ACCOUNT_PENDING':
        case 'FORBIDDEN':
          return { key: 'authAccountInactive' };
        case 'UNAUTHORIZED_STAFF':
          return { key: 'authUnauthorizedStaff' };
        case 'INVALID_TOKEN_RESPONSE':
          return { key: 'authInvalidTokenResponse' };
        case 'NETWORK_UNAVAILABLE':
          return { key: 'authNetworkUnavailable' };
        default:
          return err.message ? { message: err.message } : { key: 'authSignInFailed' };
      }
    }
    return err instanceof Error ? { message: err.message } : { key: 'authSignInFailed' };
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setErrorState(null);
    clearSessionNotice();
    if (env.configurationError) {
      setErrorState({ message: env.configurationError });
      return;
    }
    if (!email.trim() || password.trim().length < 6) {
      setErrorState({ key: 'authValidationMissingCredentials' });
      return;
    }
    setLoading(true);
    try {
      const nextSession = await signIn(email, password);
      redirectAfterLogin(nextSession);
    } catch (err) {
      setErrorState(resolveLocalizedAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleQuickProfile = (profile: StaffSession) => {
    if (!showDevFixtures) return;
    setErrorState(null);
    clearSessionNotice();
    try {
      const validated = signInWithFixtureProfile(profile);
      redirectAfterLogin(validated);
    } catch (err) {
      setErrorState(resolveLocalizedAuthError(err));
    }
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
          data-testid="language-toggle-button"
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

            {restoreError && hasPendingRestore && (
              <Alert
                severity="warning"
                action={
                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                    <OwButton
                      intent="secondary"
                      onClick={() => void retrySessionRestore()}
                      loading={initializing}
                    >
                      {t('authRetryVerification')}
                    </OwButton>
                    <OwButton
                      intent="text"
                      onClick={() => void signOut()}
                    >
                      {t('signOut')}
                    </OwButton>
                  </Box>
                }
              >
                {restoreError}
              </Alert>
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

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                {t('loginPolicyNote')}
              </Typography>
              <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                {t('loginRecoveryNote')}
              </Typography>
            </Box>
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

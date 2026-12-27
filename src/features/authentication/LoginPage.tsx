import React, { useEffect, useRef, useState } from 'react';
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import { useLocation, useNavigate } from 'react-router-dom';
import { OwbdApiError } from '../../api/client/apiClient';
import { getAppEnvironment } from '../../app/configuration/env';
import type { AdminWorkspaceId, StaffSession } from '../../api/contracts/types';
import { BrandIdentity } from '../../design-system/components/BrandIdentity';
import { LanguageSelector } from '../../design-system/components/LanguageSelector';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import {
  resolveConfigErrorTranslationKey,
  resolveErrorTranslationKey,
} from '../../localization/errorMessages';
import { useLocalization } from '../../localization/LocalizationContext';
import type { TranslationKey } from '../../localization/translations';
import { OwTextField } from '../../shared/forms/OwTextField';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from './AuthContext';
import type { DevLoginProfileOption } from './devLoginProfiles';
import { LoginEmailAutocomplete } from './LoginEmailAutocomplete';
import {
  applyDevProfileSelection,
  applyManualEmailEdit,
  applyManualPasswordEdit,
  sortStaffProfilesByWorkflow,
  type LoginCredentialsDraftState,
} from './loginSelection';
import { getDefaultWorkspaceRoute } from './permissions';
import { resolveSafeLoginReturnPath } from './sessionSecurity';

interface LocalizedAuthErrorState {
  key: TranslationKey;
}

const INITIAL_DRAFT_STATE: LoginCredentialsDraftState = {
  email: '',
  password: '',
  selectedStaffId: null,
  selectedEmail: null,
  isSyntheticPasswordAutofill: false,
};

/**
 * SC20 — Staff Login Screen (V2.3 Integrated Two-Column Institutional Layout).
 * - Preserves managed verified login only (no MFA/device gate, no Remember-me, no unsupported reset flow).
 * - In isolated dev fixture mode ONLY, dynamically loads synthetic staff accounts into the email autocomplete.
 * - Connected simulation profiles use the configured shared password on selection.
 * - Production builds exclude local fixture credentials and retain normal managed sign-in.
 */
export const LoginPage: React.FC = () => {
  const { t, locale } = useLocalization();
  const {
    session,
    initializing,
    signIn,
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

  const showDevFixtures =
    env.dataMode === 'fixtures' && (!env.isProductionBuild || Boolean(env.enableStaffDirectory));
  const showConnectedStaffDirectory =
    env.isProductionBuild && env.dataMode === 'connected' && Boolean(env.enableStaffDirectory);
  const showStaffProfilePicker = showDevFixtures || showConnectedStaffDirectory;

  const [devProfiles, setDevProfiles] = useState<DevLoginProfileOption[]>([]);
  const [draft, setDraft] = useState<LoginCredentialsDraftState>(INITIAL_DRAFT_STATE);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const [errorState, setErrorState] = useState<LocalizedAuthErrorState | null>(null);

  useEffect(() => {
    if ((import.meta.env.DEV || env.enableStaffDirectory) && showDevFixtures) {
      let active = true;
      void import('./devLoginProfiles').then((mod) => {
        if (active) {
          setDevProfiles(sortStaffProfilesByWorkflow(mod.getDevLoginProfileOptions()));
        }
      });
      return () => {
        active = false;
      };
    }
    if (showConnectedStaffDirectory) {
      let active = true;
      void import('./connectedStaffDirectory').then((mod) => {
        if (active) {
          setDevProfiles(sortStaffProfilesByWorkflow(mod.getConnectedStaffDirectoryOptions()));
        }
      });
      return () => {
        active = false;
      };
    }
    setDevProfiles([]);
    return undefined;
  }, [env.enableStaffDirectory, showConnectedStaffDirectory, showDevFixtures]);

  const error = errorState ? t(errorState.key) : null;
  const localizedConfigError = env.configurationError
    ? t(resolveConfigErrorTranslationKey(env.configurationErrorCode))
    : null;

  const locationFrom = (location.state as { from?: string } | null)?.from;

  useEffect(() => {
    if (!initializing && session) {
      const safeTarget = resolveSafeLoginReturnPath(
        locationFrom,
        getDefaultWorkspaceRoute(session),
        session.authorizedWorkspaces,
        session,
      );
      navigate(safeTarget, { replace: true });
    }
  }, [initializing, locationFrom, navigate, session]);

  const redirectAfterLogin = (nextSession: StaffSession) => {
    const safeTarget = resolveSafeLoginReturnPath(
      locationFrom,
      getDefaultWorkspaceRoute(nextSession),
      nextSession.authorizedWorkspaces,
      nextSession,
    );
    navigate(safeTarget, { replace: true });
  };

  const resolveLocalizedAuthError = (err: unknown): LocalizedAuthErrorState => {
    if (err instanceof OwbdApiError) {
      if (err.code === 'UNAUTHENTICATED' || err.code === 'INVALID_CREDENTIALS') {
        return { key: 'authInvalidCredentials' };
      }
      if (err.code === 'FORBIDDEN') {
        return { key: 'authAccountInactive' };
      }
      if (err.code === 'NETWORK_UNAVAILABLE') {
        return { key: 'authNetworkUnavailable' };
      }
      if (err.code === 'INVALID_ENVELOPE' || err.code === 'INVALID_RESPONSE_SCHEMA') {
        return { key: 'authSessionMalformed' };
      }
      return { key: resolveErrorTranslationKey(err, 'authSignInFailed') };
    }
    return { key: 'authSignInFailed' };
  };

  const formatWorkspaceLabel = (ws: AdminWorkspaceId): string =>
    ws === 'bangladesh'
      ? t('workspaceBangladesh')
      : ws === 'serbia'
        ? t('workspaceSerbia')
        : t('workspaceAdministration');

  const handleSelectProfile = (profile: DevLoginProfileOption) => {
    if (!showStaffProfilePicker) return;
    setErrorState(null);
    clearSessionNotice();
    setDraft(applyDevProfileSelection(profile));
  };

  const handleEmailInputChange = (nextEmail: string) => {
    setErrorState(null);
    setDraft((prev) => applyManualEmailEdit(prev, nextEmail));
  };

  const handlePasswordChange = (nextPassword: string) => {
    setErrorState(null);
    setDraft((prev) => applyManualPasswordEdit(prev, nextPassword));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || loading) return;
    setErrorState(null);
    clearSessionNotice();
    if (env.configurationError) {
      setErrorState({ key: resolveConfigErrorTranslationKey(env.configurationErrorCode) });
      return;
    }
    if (!draft.email.trim() || draft.password.trim().length < 6) {
      setErrorState({ key: 'authValidationMissingCredentials' });
      return;
    }
    submittingRef.current = true;
    setLoading(true);
    try {
      const nextSession = await signIn(draft.email, draft.password);
      redirectAfterLogin(nextSession);
    } catch (err) {
      setErrorState(resolveLocalizedAuthError(err));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const workspaceHighlights = [
    {
      key: 'bd',
      icon: <FactCheckOutlinedIcon fontSize="small" />,
      title: t('workspaceBangladesh'),
      description: t('loginHighlightBdDesc'),
    },
    {
      key: 'rs',
      icon: <VerifiedUserOutlinedIcon fontSize="small" />,
      title: t('workspaceSerbia'),
      description: t('loginHighlightRsDesc'),
    },
    {
      key: 'admin',
      icon: <AdminPanelSettingsOutlinedIcon fontSize="small" />,
      title: t('workspaceAdministration'),
      description: t('loginHighlightAdminDesc'),
    },
  ];

  return (
    <Box
      sx={{
        minHeight: '100vh',
        backgroundColor: OW09_COLORS.pageBackground,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: { xs: 'flex-start', sm: 'center' },
        alignItems: 'center',
        px: { xs: 2, sm: 4, md: 6 },
        py: { xs: 2, sm: 4, md: 6 },
      }}
    >
      <Box
        component="main"
        sx={{
          width: '100%',
          maxWidth: 1180,
          backgroundColor: OW09_COLORS.surface,
          border: `1px solid ${OW09_COLORS.border}`,
          borderRadius: `${OW09_RADIUS.card}px`,
          boxShadow: '0 14px 36px rgba(30, 46, 46, 0.08)',
          overflow: 'hidden',
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '48fr 52fr' },
        }}
      >
        {/* Left Panel — Institutional Branding & Cross-Office Overview */}
        <Box
          data-testid="login-branding-panel"
          sx={{
            position: 'relative',
            overflow: 'hidden',
            background: 'linear-gradient(155deg, #2D6A6A 0%, #245759 55%, #1E4A4D 100%)',
            color: '#FFFFFF',
            px: { xs: 3, sm: 4, md: 6, lg: 7 },
            py: { xs: 2.5, sm: 3.5, md: 6, lg: 7 },
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: { xs: 1.5, md: 5 },
          }}
        >
          {/* Restrained geometric architectural shapes (desktop/tablet only) */}
          <Box
            aria-hidden="true"
            sx={{
              display: { xs: 'none', md: 'block' },
              position: 'absolute',
              top: -72,
              right: -72,
              width: 220,
              height: 220,
              borderRadius: '50%',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              backgroundColor: 'rgba(255, 255, 255, 0.05)',
              pointerEvents: 'none',
            }}
          />
          <Box
            aria-hidden="true"
            sx={{
              display: { xs: 'none', md: 'block' },
              position: 'absolute',
              bottom: -96,
              left: -56,
              width: 260,
              height: 260,
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              pointerEvents: 'none',
            }}
          />

          <Box
            sx={{
              position: 'relative',
              zIndex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: { xs: 1.5, sm: 2, md: 4.5 },
            }}
          >
            <Box
              sx={{
                display: 'inline-flex',
                alignSelf: 'flex-start',
                maxWidth: '100%',
                backgroundColor: OW09_COLORS.surface,
                px: { xs: 2, md: 3 },
                py: { xs: 1, md: 1.75 },
                borderRadius: '6px',
                boxShadow: '0 2px 10px rgba(0, 0, 0, 0.12)',
              }}
            >
              <BrandIdentity variant="login" showAdminTag />
            </Box>

            <Box>
              <Typography
                variant="h1"
                component="h2"
                sx={{
                  color: '#FFFFFF',
                  fontSize: { xs: '0.9375rem', sm: '1.125rem', md: '1.5rem', lg: '1.75rem' },
                  lineHeight: { xs: '1.35rem', sm: '1.5rem', md: '2rem', lg: '2.25rem' },
                  fontWeight: 600,
                }}
              >
                {t('loginBrandHeading')}
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  display: { xs: 'none', md: 'block' },
                  mt: 1.5,
                  color: 'rgba(255, 255, 255, 0.86)',
                  fontSize: { md: '0.875rem', lg: '0.9375rem' },
                  lineHeight: 1.55,
                }}
              >
                {t('loginBrandSubtitle')}
              </Typography>
            </Box>

            <Box
              sx={{
                display: { xs: 'none', md: 'flex' },
                flexDirection: 'column',
                gap: 2.5,
              }}
            >
              {workspaceHighlights.map((item) => (
                <Box
                  key={item.key}
                  sx={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 2.5,
                  }}
                >
                  <Box
                    sx={{
                      width: 36,
                      height: 36,
                      borderRadius: '6px',
                      backgroundColor: 'rgba(255, 255, 255, 0.12)',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      mt: 0.25,
                    }}
                  >
                    {item.icon}
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{ color: '#FFFFFF', fontWeight: 600 }}
                    >
                      {item.title}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        color: 'rgba(255, 255, 255, 0.8)',
                        fontSize: '0.8125rem',
                        lineHeight: 1.45,
                        mt: 0.25,
                      }}
                    >
                      {item.description}
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Box>
          </Box>

          {/* Restrained synthetic pipeline overview illustration (zero applicant PII) */}
          <Box
            aria-hidden="true"
            sx={{
              position: 'relative',
              zIndex: 1,
              display: { xs: 'none', md: 'block' },
              p: 3.5,
              borderRadius: '6px',
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                mb: 2.5,
                gap: 2,
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  color: 'rgba(255, 255, 255, 0.92)',
                  fontWeight: 600,
                  fontSize: '0.75rem',
                  letterSpacing: '0.02em',
                }}
              >
                {t('loginPreviewLabel')}
              </Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <Box sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: 'rgba(255,255,255,0.45)' }} />
                <Box sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: 'rgba(255,255,255,0.75)' }} />
                <Box sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#FFFFFF' }} />
              </Box>
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr)',
                alignItems: 'center',
                gap: { md: 1, lg: 1.5 },
              }}
            >
              {[t('loginPreviewStep1'), t('loginPreviewStep2'), t('loginPreviewStep3')].map(
                (label, idx) => (
                  <React.Fragment key={label}>
                    <Box
                      sx={{
                        p: { md: 1.5, lg: 2 },
                        borderRadius: '4px',
                        backgroundColor: 'rgba(255, 255, 255, 0.1)',
                        border: '1px solid rgba(255, 255, 255, 0.14)',
                        minWidth: 0,
                      }}
                    >
                      <Typography
                        variant="caption"
                        sx={{
                          display: 'block',
                          color: '#FFFFFF',
                          fontWeight: 500,
                          fontSize: { md: '0.7rem', lg: '0.75rem' },
                          lineHeight: 1.25,
                          mb: 1,
                        }}
                      >
                        {label}
                      </Typography>
                      <Box
                        sx={{
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: 'rgba(255, 255, 255, 0.22)',
                          overflow: 'hidden',
                        }}
                      >
                        <Box
                          sx={{
                            height: '100%',
                            width: idx === 0 ? '100%' : idx === 1 ? '76%' : '58%',
                            backgroundColor: '#FFFFFF',
                          }}
                        />
                      </Box>
                    </Box>
                    {idx < 2 && (
                      <ArrowForwardIcon
                        sx={{ fontSize: 14, color: 'rgba(255, 255, 255, 0.65)' }}
                      />
                    )}
                  </React.Fragment>
                ),
              )}
            </Box>
          </Box>
        </Box>

        {/* Right Panel — Focused Staff Sign-In Surface */}
        <Box
          component="form"
          data-testid="admin-login-form"
          data-login-mode={showConnectedStaffDirectory ? 'connected-directory' : showDevFixtures ? 'fixture-directory' : 'manual'}
          onSubmit={handleSubmit}
          noValidate
          sx={{
            px: { xs: 3.5, sm: 5, md: 6, lg: 8 },
            py: { xs: 3.5, sm: 5, md: 6, lg: 8 },
            minWidth: 0,
            overflowWrap: 'anywhere',
            backgroundColor: OW09_COLORS.surface,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: { xs: 2.75, sm: 3.5, md: 4.5 },
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              width: '100%',
            }}
          >
            <LanguageSelector />
          </Box>

          <Box>
            <Typography variant="h1" component="h1">
              {t('loginTitle')}
            </Typography>
            <Typography variant="body2" sx={{ mt: { xs: 0.75, md: 1.5 }, color: OW09_COLORS.secondaryText }}>
              {t('loginSubtitle')}
            </Typography>
          </Box>

          {localizedConfigError && (
            <Alert severity="error">{localizedConfigError}</Alert>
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

          <Box sx={{ display: 'flex', flexDirection: 'column', gap: { xs: 2.5, md: 4 } }}>
            {showStaffProfilePicker && devProfiles.length > 0 ? (
              <LoginEmailAutocomplete
                id="staff-login-email"
                label={t('loginEmailLabel')}
                email={draft.email}
                placeholder={t('loginDevAccountPlaceholder')}
                helperText={t('loginDevAccountHint')}
                options={devProfiles}
                selectedEmail={draft.selectedEmail}
                disabled={loading}
                required
                formatRoleLabel={(role) => formatStatusLabel(role, locale)}
                formatWorkspaceLabel={formatWorkspaceLabel}
                onEmailInputChange={handleEmailInputChange}
                onSelectProfile={handleSelectProfile}
              />
            ) : (
              <OwTextField
                id="staff-login-email"
                label={t('loginEmailLabel')}
                type="email"
                value={draft.email}
                onChange={(e) => handleEmailInputChange(e.target.value)}
                placeholder={t('loginEmailPlaceholder')}
                autoComplete="username"
                disabled={loading}
                required
                sx={{
                  '& .MuiOutlinedInput-root': {
                    minHeight: 50,
                  },
                }}
              />
            )}

            <OwTextField
              id="staff-login-password"
              label={t('loginPasswordLabel')}
              type="password"
              value={draft.password}
              onChange={(e) => handlePasswordChange(e.target.value)}
              autoComplete="current-password"
              showPasswordLabel={t('showPassword')}
              hidePasswordLabel={t('hidePassword')}
              disabled={loading}
              required
              sx={{
                '& .MuiOutlinedInput-root': {
                  minHeight: 50,
                },
              }}
            />
          </Box>

          <OwButton
            type="submit"
            intent="primary"
            fullWidth
            loading={loading}
            disabled={Boolean(env.configurationError)}
            sx={{ minHeight: 50, fontWeight: 600 }}
          >
            {t('loginButton')}
          </OwButton>

          <Divider />

          <Typography
            variant="body2"
            sx={{ color: OW09_COLORS.secondaryText, lineHeight: 1.5 }}
          >
            {t('loginRecoveryNote')}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

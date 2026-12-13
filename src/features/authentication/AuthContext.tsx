import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import {
  OwbdApiError,
  setAuthFailureHandler,
  setAuthTokenProvider,
} from '../../api/client/apiClient';
import type { AdminWorkspaceId, StaffSession } from '../../api/contracts/types';
import { useLocalization } from '../../localization/LocalizationContext';
import type { TranslationKey } from '../../localization/translations';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { getAppEnvironment } from '../../app/configuration/env';
import { canAccessWorkspace, getRoleWorkspace } from './permissions';
import {
  isAuthInvalidationError,
  isTimestampExpired,
  isTransientNetworkError,
  isValidBearerToken,
  pickAuthorizedRoleForWorkspace,
  SESSION_STORAGE_KEY,
  type StoredSessionDescriptor,
  validateAuthenticatedStaffSession,
} from './sessionSecurity';

export interface SignOutResult {
  localCleared: true;
  serverRevoked: boolean;
  errorCode?: string;
}

export interface AuthContextValue {
  session: StaffSession | null;
  activeWorkspace: AdminWorkspaceId | null;
  initializing: boolean;
  workspaceTransitioning: boolean;
  sessionNotice: string | null;
  restoreError: string | null;
  hasPendingRestore: boolean;
  clearSessionNotice: () => void;
  retrySessionRestore: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<StaffSession>;
  signInWithFixtureProfile: (profile: StaffSession) => StaffSession;
  switchWorkspace: (workspace: AdminWorkspaceId) => Promise<boolean>;
  signOut: () => Promise<SignOutResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function saveSessionDescriptor(descriptor: StoredSessionDescriptor | null): void {
  try {
    if (
      !descriptor ||
      !isValidBearerToken(descriptor.accessToken) ||
      isTimestampExpired(descriptor.expiresAt)
    ) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        accessToken: descriptor.accessToken,
        activeWorkspace: descriptor.activeWorkspace,
        expiresAt: descriptor.expiresAt,
      }),
    );
  } catch {
    // Ignore restricted storage environments
  }
}

function readSessionDescriptor(): StoredSessionDescriptor | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSessionDescriptor>;
    if (!isValidBearerToken(parsed.accessToken)) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    if (typeof parsed.expiresAt !== 'string' || isTimestampExpired(parsed.expiresAt)) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return {
      accessToken: parsed.accessToken!.trim(),
      activeWorkspace: parsed.activeWorkspace,
      expiresAt: parsed.expiresAt.trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Managed Staff Authentication & Workspace Session Context (ADM-01–ADM-06).
 * - Validates managed bearer accessToken (never substitutes sessionId).
 * - Restores & verifies active session on reload via A78 GET /session/access.
 * - Reconciles workspace transitions authoritatively via A76 POST /auth/staff/session.
 * - Preserves pending restore token on transient network outage while keeping UI locked.
 * - Cancels in-flight requests and clears private caches across transitions/revocation/logout.
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const { t } = useLocalization();
  const { notify } = useNotification();

  const [session, setSession] = useState<StaffSession | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<AdminWorkspaceId | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [workspaceTransitioning, setWorkspaceTransitioning] = useState(false);
  const [sessionNoticeKey, setSessionNoticeKey] = useState<TranslationKey | null>(null);
  const [restoreErrorKey, setRestoreErrorKey] = useState<TranslationKey | null>(null);
  const [restorePendingDescriptor, setRestorePendingDescriptor] =
    useState<StoredSessionDescriptor | null>(null);

  const sessionRef = useRef<StaffSession | null>(null);
  sessionRef.current = session;

  const authGenerationRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const startAuthGeneration = useCallback((): {
    generation: number;
    controller: AbortController;
  } => {
    authGenerationRef.current += 1;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    return { generation: authGenerationRef.current, controller };
  }, []);

  const clearLocalSession = useCallback(
    (noticeKey?: TranslationKey, preserveStoredToken = false) => {
      authGenerationRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;

      void queryClient.cancelQueries();
      queryClient.clear();

      setSession(null);
      setActiveWorkspace(null);
      setWorkspaceTransitioning(false);

      if (!preserveStoredToken) {
        saveSessionDescriptor(null);
        setRestorePendingDescriptor(null);
        setRestoreErrorKey(null);
      }
      setSessionNoticeKey(noticeKey ?? null);
    },
    [queryClient],
  );

  // Wire Bearer token provider & 401/revocation handler into apiClient (ADM-02, ADM-04)
  useEffect(() => {
    setAuthTokenProvider(() => sessionRef.current?.accessToken ?? null);
    setAuthFailureHandler((reason) => {
      clearLocalSession(
        reason === 'REVOKED' ? 'authSessionRevoked' : 'authSessionExpired',
      );
    });
    return () => {
      setAuthFailureHandler(null);
    };
  }, [clearLocalSession]);

  // Enforce runtime token expiry cleanly (ADM-04)
  useEffect(() => {
    if (!session?.expiresAt) return undefined;
    const expiresMs = Date.parse(session.expiresAt);
    if (Number.isNaN(expiresMs)) {
      clearLocalSession('authSessionExpired');
      return undefined;
    }
    const remainingMs = expiresMs - Date.now();
    if (remainingMs <= 0) {
      clearLocalSession('authSessionExpired');
      return undefined;
    }
    const timeoutMs = Math.min(remainingMs, 2_147_483_000);
    const timerId = window.setTimeout(() => {
      if (Date.now() >= expiresMs) {
        clearLocalSession('authSessionExpired');
      }
    }, timeoutMs);
    return () => window.clearTimeout(timerId);
  }, [clearLocalSession, session?.expiresAt]);

  const applyValidatedSession = useCallback(
    (raw: StaffSession, expectedWorkspace?: AdminWorkspaceId): StaffSession => {
      const validation = validateAuthenticatedStaffSession(raw, expectedWorkspace);
      if (!validation.valid || !validation.session) {
        const isTokenFailure =
          validation.failureCode === 'MISSING_TOKEN' ||
          validation.failureCode === 'TOKEN_IS_SESSION_ID';
        const isExpiredFailure =
          validation.failureCode === 'SESSION_EXPIRED' ||
          validation.failureCode === 'MISSING_EXPIRES_AT';
        const isMalformedFailure =
          validation.failureCode === 'MISSING_SESSION_ID' ||
          validation.failureCode === 'INVALID_ROLE' ||
          validation.failureCode === 'INCONSISTENT_OFFICE_SCOPE' ||
          validation.failureCode === 'WORKSPACE_NOT_AUTHORIZED';

        const failureKey: TranslationKey = isTokenFailure
          ? 'authInvalidTokenResponse'
          : isExpiredFailure
            ? 'authSessionExpired'
            : isMalformedFailure
              ? 'authSessionMalformed'
              : 'authSessionInactive';

        clearLocalSession(failureKey);
        throw new OwbdApiError({
          operationId: 'A76',
          status: 401,
          code: isTokenFailure
            ? 'INVALID_TOKEN_RESPONSE'
            : isExpiredFailure
              ? 'SESSION_EXPIRED'
              : isMalformedFailure
                ? 'SESSION_MALFORMED'
                : 'SESSION_REVOKED',
          message: t(failureKey),
        });
      }

      const validated = validation.session;
      const nextWorkspace = getRoleWorkspace(validated.activeRole);
      queryClient.clear();
      setSessionNoticeKey(null);
      setRestoreErrorKey(null);
      setRestorePendingDescriptor(null);
      setSession(validated);
      setActiveWorkspace(nextWorkspace);
      saveSessionDescriptor({
        accessToken: validated.accessToken!,
        activeWorkspace: nextWorkspace,
        expiresAt: validated.expiresAt,
      });
      return validated;
    },
    [clearLocalSession, queryClient, t],
  );

  const verifySavedSession = useCallback(
    async (descriptor: StoredSessionDescriptor): Promise<void> => {
      const { generation, controller } = startAuthGeneration();
      setInitializing(true);
      setRestoreErrorKey(null);
      setRestorePendingDescriptor(descriptor);

      try {
        const res = await adminApi.restoreStaffSession(
          descriptor.accessToken,
          controller.signal,
        );
        if (generation !== authGenerationRef.current || controller.signal.aborted) {
          return;
        }
        if (!res.data) {
          clearLocalSession('authSessionInactive');
          return;
        }

        const initial = validateAuthenticatedStaffSession(res.data);
        if (!initial.valid || !initial.session) {
          clearLocalSession(
            initial.failureCode === 'SESSION_EXPIRED' ||
              initial.failureCode === 'MISSING_EXPIRES_AT'
              ? 'authSessionExpired'
              : initial.failureCode === 'INCONSISTENT_OFFICE_SCOPE' ||
                  initial.failureCode === 'WORKSPACE_NOT_AUTHORIZED' ||
                  initial.failureCode === 'MISSING_SESSION_ID'
                ? 'authSessionMalformed'
                : 'authSessionInactive',
          );
          return;
        }

        // Reconcile requested saved workspace scope authoritatively via A76 if needed
        if (
          descriptor.activeWorkspace &&
          initial.session.authorizedWorkspaces.includes(descriptor.activeWorkspace) &&
          getRoleWorkspace(initial.session.activeRole) !== descriptor.activeWorkspace
        ) {
          const scopedRole = pickAuthorizedRoleForWorkspace(
            initial.session,
            descriptor.activeWorkspace,
          );
          if (scopedRole) {
            const scopedRes = await adminApi.validateStaffSessionScope({
              accessToken: initial.session.accessToken!,
              workspace: descriptor.activeWorkspace,
              role: scopedRole,
              actor: initial.session,
              signal: controller.signal,
            });
            if (generation !== authGenerationRef.current || controller.signal.aborted) {
              return;
            }
            if (scopedRes.data) {
              applyValidatedSession(scopedRes.data, descriptor.activeWorkspace);
              return;
            }
          }
        }

        applyValidatedSession(initial.session);
      } catch (err) {
        if (generation !== authGenerationRef.current || controller.signal.aborted) {
          return;
        }
        if (err instanceof OwbdApiError && err.code === 'ABORTED') {
          return;
        }
        if (isTransientNetworkError(err)) {
          // Preserve token descriptor so user can retry verification without silently unlocking
          setSession(null);
          setActiveWorkspace(null);
          setRestorePendingDescriptor(descriptor);
          setRestoreErrorKey('authRestoreNetworkError');
          return;
        }
        if (isAuthInvalidationError(err)) {
          const code = (err as { code?: string }).code;
          clearLocalSession(
            code === 'SESSION_REVOKED'
              ? 'authSessionRevoked'
              : 'authSessionExpired',
          );
          return;
        }
        clearLocalSession('authSessionInactive');
      } finally {
        if (generation === authGenerationRef.current) {
          setInitializing(false);
        }
      }
    },
    [applyValidatedSession, clearLocalSession, startAuthGeneration],
  );

  // Restore and verify session on boot/reload via A78 GET /session/access (ADM-03)
  useEffect(() => {
    const saved = readSessionDescriptor();
    if (!saved) {
      setInitializing(false);
      return undefined;
    }
    void verifySavedSession(saved);
    return () => {
      authGenerationRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, [verifySavedSession]);

  const retrySessionRestore = useCallback(async () => {
    const descriptor = restorePendingDescriptor ?? readSessionDescriptor();
    if (!descriptor) {
      clearLocalSession('authSessionExpired');
      return;
    }
    await verifySavedSession(descriptor);
  }, [clearLocalSession, restorePendingDescriptor, verifySavedSession]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<StaffSession> => {
      const { generation, controller } = startAuthGeneration();
      await queryClient.cancelQueries();
      queryClient.clear();

      const response = await adminApi.loginStaff(email, password, controller.signal);
      if (generation !== authGenerationRef.current || controller.signal.aborted) {
        throw new OwbdApiError({
          operationId: 'A74',
          code: 'ABORTED',
          message: 'Sign-in request was superseded.',
        });
      }
      if (!response.data) {
        throw new OwbdApiError({
          operationId: 'A74',
          status: 401,
          code: 'INVALID_TOKEN_RESPONSE',
          message: t('authInvalidTokenResponse'),
        });
      }
      return applyValidatedSession(response.data);
    },
    [applyValidatedSession, queryClient, startAuthGeneration, t],
  );

  const signInWithFixtureProfile = useCallback(
    (profile: StaffSession): StaffSession => {
      const env = getAppEnvironment();
      if (env.isProductionBuild || env.dataMode !== 'fixtures') {
        throw new OwbdApiError({
          operationId: 'A74',
          status: 403,
          code: 'FIXTURE_AUTH_DISABLED',
          message: 'Development fixture profiles are disabled in connected and production modes.',
        });
      }
      startAuthGeneration();
      void queryClient.cancelQueries();
      queryClient.clear();
      return applyValidatedSession({ ...profile });
    },
    [applyValidatedSession, queryClient, startAuthGeneration],
  );

  const switchWorkspace = useCallback(
    async (workspace: AdminWorkspaceId): Promise<boolean> => {
      const current = sessionRef.current;
      if (!current || !canAccessWorkspace(current, workspace)) {
        return false;
      }

      const targetRole = pickAuthorizedRoleForWorkspace(current, workspace);
      if (!targetRole) {
        notify(t('authWorkspaceDenied'), 'error');
        return false;
      }

      if (
        activeWorkspace === workspace &&
        getRoleWorkspace(current.activeRole) === workspace
      ) {
        return true;
      }

      const { generation, controller } = startAuthGeneration();
      setWorkspaceTransitioning(true);
      await queryClient.cancelQueries();
      queryClient.clear();

      try {
        const res = await adminApi.validateStaffSessionScope({
          accessToken: current.accessToken ?? '',
          workspace,
          role: targetRole,
          actor: current,
          signal: controller.signal,
        });
        if (generation !== authGenerationRef.current || controller.signal.aborted) {
          return false;
        }
        if (!res.data) {
          notify(t('authWorkspaceDenied'), 'error');
          return false;
        }
        applyValidatedSession(res.data, workspace);
        return true;
      } catch (err) {
        if (generation !== authGenerationRef.current || controller.signal.aborted) {
          return false;
        }
        if (err instanceof OwbdApiError && err.code === 'ABORTED') {
          return false;
        }
        const apiErr = err as { status?: number; code?: string };
        if (
          apiErr.status === 401 ||
          apiErr.code === 'UNAUTHENTICATED' ||
          apiErr.code === 'SESSION_REVOKED' ||
          apiErr.code === 'SESSION_EXPIRED'
        ) {
          clearLocalSession(
            apiErr.code === 'SESSION_REVOKED'
              ? 'authSessionRevoked'
              : 'authSessionExpired',
          );
          return false;
        }
        notify(t('authWorkspaceDenied'), 'error');
        return false;
      } finally {
        if (generation === authGenerationRef.current) {
          setWorkspaceTransitioning(false);
        }
      }
    },
    [
      activeWorkspace,
      applyValidatedSession,
      clearLocalSession,
      notify,
      queryClient,
      startAuthGeneration,
      t,
    ],
  );

  const signOut = useCallback(async (): Promise<SignOutResult> => {
    const current = sessionRef.current;
    const pendingToken = restorePendingDescriptor?.accessToken;
    startAuthGeneration();
    await queryClient.cancelQueries();

    let serverRevoked = false;
    let remoteAttempted = false;
    let errorCode: string | undefined;

    try {
      const actorOrToken =
        current ??
        (pendingToken
          ? ({ accessToken: pendingToken } as StaffSession)
          : null);
      if (actorOrToken?.accessToken?.trim()) {
        remoteAttempted = true;
        const res = await adminApi.logoutStaff(actorOrToken);
        if (res.ok && res.data?.signedOut === true) {
          serverRevoked = true;
        } else {
          errorCode = 'LOGOUT_REVOCATION_UNCONFIRMED';
        }
      } else {
        errorCode = 'NO_ACTIVE_SESSION_TOKEN';
      }
    } catch (err) {
      serverRevoked = false;
      errorCode = err instanceof OwbdApiError ? err.code : 'LOGOUT_REVOCATION_FAILED';
    } finally {
      clearLocalSession(
        remoteAttempted && !serverRevoked
          ? 'authLogoutServerRevocationFailed'
          : undefined,
      );
    }

    if (remoteAttempted && !serverRevoked) {
      notify(t('authLogoutServerRevocationFailed'), 'warning');
    }

    return { localCleared: true, serverRevoked, errorCode };
  }, [clearLocalSession, notify, queryClient, restorePendingDescriptor, startAuthGeneration, t]);

  const clearSessionNotice = useCallback(() => {
    setSessionNoticeKey(null);
    setRestoreErrorKey(null);
  }, []);

  const sessionNotice = sessionNoticeKey ? t(sessionNoticeKey) : null;
  const restoreError = restoreErrorKey ? t(restoreErrorKey) : null;

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      activeWorkspace,
      initializing,
      workspaceTransitioning,
      sessionNotice,
      restoreError,
      hasPendingRestore: Boolean(restorePendingDescriptor),
      clearSessionNotice,
      retrySessionRestore,
      signIn,
      signInWithFixtureProfile,
      switchWorkspace,
      signOut,
    }),
    [
      session,
      activeWorkspace,
      initializing,
      workspaceTransitioning,
      sessionNotice,
      restoreError,
      restorePendingDescriptor,
      clearSessionNotice,
      retrySessionRestore,
      signIn,
      signInWithFixtureProfile,
      switchWorkspace,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

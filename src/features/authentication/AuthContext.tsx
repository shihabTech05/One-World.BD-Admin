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
  setWorkspaceContextProvider,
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
import {
  createCrossTabAuthSync,
  resolveCrossTabSyncWorkspace,
  type CrossTabAuthBroadcaster,
} from './crossTabSync';
import { revokeAllTrackedObjectUrls } from '../../utilities/documentCrypto';

export interface SignOutResult {
  localCleared: true;
  serverRevoked: boolean;
  grantsRevoked: boolean;
  providerLogoutConfirmed: boolean;
  remoteSessionTerminated: boolean;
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
  refreshSession: () => Promise<boolean>;
  signIn: (email: string, password: string) => Promise<StaffSession>;
  signInWithFixtureProfile: (profile: StaffSession) => StaffSession;
  switchWorkspace: (workspace: AdminWorkspaceId) => Promise<boolean>;
  signOut: () => Promise<SignOutResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const PRE_EXPIRY_REFRESH_WINDOW_MS = 60_000;
const VISIBILITY_REVERIFY_COOLDOWN_MS = 5 * 60_000;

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
    // D14: Never persist refreshToken to browser storage (volatile memory only).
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
 * - Reconciles workspace transitions authoritatively via A76 GET /session/access session projection.
 * - Supports proactive token refresh, visibility re-verification, and cross-tab auth sync.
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
  const activeWorkspaceRef = useRef<AdminWorkspaceId | null>(null);
  activeWorkspaceRef.current = activeWorkspace;
  const lastVerifiedAtRef = useRef<number>(Date.now());
  const crossTabRef = useRef<CrossTabAuthBroadcaster | null>(null);

  const authGenerationRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pendingSwitchRef = useRef<{
    workspace: AdminWorkspaceId;
    promise: Promise<boolean>;
  } | null>(null);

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
      pendingSwitchRef.current = null;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;

      // D03/D08: Immediately revoke all active private document Blob Object URLs
      revokeAllTrackedObjectUrls();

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

  // Wire Bearer token provider, workspace context provider, and 401/revocation handler into apiClient
  useEffect(() => {
    setAuthTokenProvider(() => sessionRef.current?.accessToken ?? null);
    setWorkspaceContextProvider(() => {
      const current = sessionRef.current;
      if (!current) return null;
      return {
        workspace: activeWorkspaceRef.current ?? getRoleWorkspace(current.activeRole),
        role: current.activeRole,
        office: current.office,
        sessionId: current.sessionId,
      };
    });
    setAuthFailureHandler((reason) => {
      clearLocalSession(
        reason === 'REVOKED' ? 'authSessionRevoked' : 'authSessionExpired',
      );
      crossTabRef.current?.publish({
        type: 'SESSION_INVALIDATED',
        reason: reason === 'REVOKED' ? 'SESSION_REVOKED' : 'SESSION_EXPIRED',
      });
    });
    return () => {
      setWorkspaceContextProvider(() => null);
      setAuthFailureHandler(null);
    };
  }, [clearLocalSession]);

  const applyValidatedSession = useCallback(
    (raw: StaffSession, expectedWorkspace?: AdminWorkspaceId): StaffSession => {
      const validation = validateAuthenticatedStaffSession(raw, expectedWorkspace);
      if (!validation.valid || !validation.session) {
        const isCitizenFailure = validation.failureCode === 'CITIZEN_IDENTITY_FORBIDDEN';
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

        const failureKey: TranslationKey = isCitizenFailure
          ? 'authUnauthorizedStaff'
          : isTokenFailure
            ? 'authInvalidTokenResponse'
            : isExpiredFailure
              ? 'authSessionExpired'
              : isMalformedFailure
                ? 'authSessionMalformed'
                : 'authSessionInactive';

        clearLocalSession(failureKey);
        throw new OwbdApiError({
          operationId: 'A76',
          status: isCitizenFailure ? 403 : 401,
          code: isCitizenFailure
            ? 'CITIZEN_IDENTITY_FORBIDDEN'
            : isTokenFailure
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
      lastVerifiedAtRef.current = Date.now();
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

        const inMemoryRefreshToken = sessionRef.current?.refreshToken;
        const restoredWithRefresh: StaffSession = {
          ...res.data,
          ...(inMemoryRefreshToken && !res.data.refreshToken
            ? { refreshToken: inMemoryRefreshToken }
            : {}),
        };

        const initial = validateAuthenticatedStaffSession(restoredWithRefresh);
        if (!initial.valid || !initial.session) {
          clearLocalSession(
            initial.failureCode === 'CITIZEN_IDENTITY_FORBIDDEN'
              ? 'authUnauthorizedStaff'
              : initial.failureCode === 'SESSION_EXPIRED' ||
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
              applyValidatedSession(
                {
                  ...scopedRes.data,
                  ...(initial.session.refreshToken && !scopedRes.data.refreshToken
                    ? { refreshToken: initial.session.refreshToken }
                    : {}),
                },
                descriptor.activeWorkspace,
              );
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

  const refreshSession = useCallback(async (): Promise<boolean> => {
    const current = sessionRef.current;
    if (!current?.refreshToken?.trim()) {
      return false;
    }

    const { generation, controller } = startAuthGeneration();
    try {
      const response = await adminApi.refreshStaffSession({
        accessToken: current.accessToken,
        refreshToken: current.refreshToken,
        signal: controller.signal,
      });
      if (generation !== authGenerationRef.current || controller.signal.aborted) {
        return false;
      }
      if (!response.data) {
        clearLocalSession('authSessionExpired');
        crossTabRef.current?.publish({
          type: 'SESSION_INVALIDATED',
          reason: 'SESSION_EXPIRED',
        });
        return false;
      }

      const desiredWorkspace =
        activeWorkspaceRef.current ?? getRoleWorkspace(current.activeRole);
      let nextSession = response.data;
      if (
        nextSession.authorizedWorkspaces.includes(desiredWorkspace) &&
        getRoleWorkspace(nextSession.activeRole) !== desiredWorkspace
      ) {
        const scopedRole = pickAuthorizedRoleForWorkspace(nextSession, desiredWorkspace);
        if (scopedRole && nextSession.accessToken) {
          const scopedRes = await adminApi.validateStaffSessionScope({
            accessToken: nextSession.accessToken,
            workspace: desiredWorkspace,
            role: scopedRole,
            actor: nextSession,
            signal: controller.signal,
          });
          if (generation !== authGenerationRef.current || controller.signal.aborted) {
            return false;
          }
          if (scopedRes.data) {
            nextSession = {
              ...scopedRes.data,
              ...(nextSession.refreshToken && !scopedRes.data.refreshToken
                ? { refreshToken: nextSession.refreshToken }
                : {}),
            };
          }
        }
      }

      const applied = applyValidatedSession(nextSession);
      crossTabRef.current?.publish({
        type: 'SESSION_UPDATED',
        staffId: applied.staffId,
      });
      return true;
    } catch (err) {
      if (generation !== authGenerationRef.current || controller.signal.aborted) {
        return false;
      }
      if (err instanceof OwbdApiError && err.code === 'ABORTED') {
        return false;
      }
      if (isTransientNetworkError(err)) {
        return false;
      }
      if (isAuthInvalidationError(err)) {
        const code = (err as { code?: string }).code;
        clearLocalSession(
          code === 'SESSION_REVOKED'
            ? 'authSessionRevoked'
            : 'authSessionExpired',
        );
        crossTabRef.current?.publish({
          type: 'SESSION_INVALIDATED',
          reason: code === 'SESSION_REVOKED' ? 'SESSION_REVOKED' : 'SESSION_EXPIRED',
        });
        return false;
      }
      return false;
    }
  }, [applyValidatedSession, clearLocalSession, startAuthGeneration]);

  // Proactive pre-expiry token refresh and hard runtime expiry enforcement (ADM-03, ADM-06)
  useEffect(() => {
    if (!session?.expiresAt) return undefined;
    const expiresMs = Date.parse(session.expiresAt);
    if (!Number.isFinite(expiresMs)) {
      clearLocalSession('authSessionExpired');
      crossTabRef.current?.publish({
        type: 'SESSION_INVALIDATED',
        reason: 'SESSION_EXPIRED',
      });
      return undefined;
    }

    const remainingMs = expiresMs - Date.now();
    if (remainingMs <= 0) {
      if (session.refreshToken?.trim()) {
        void refreshSession();
      } else {
        clearLocalSession('authSessionExpired');
        crossTabRef.current?.publish({
          type: 'SESSION_INVALIDATED',
          reason: 'SESSION_EXPIRED',
        });
      }
      return undefined;
    }

    const timers: number[] = [];

    if (session.refreshToken?.trim()) {
      const refreshDelayMs = Math.max(remainingMs - PRE_EXPIRY_REFRESH_WINDOW_MS, 1_000);
      timers.push(
        window.setTimeout(() => {
          void refreshSession();
        }, Math.min(refreshDelayMs, 2_147_483_647)),
      );
    }

    timers.push(
      window.setTimeout(() => {
        clearLocalSession('authSessionExpired');
        crossTabRef.current?.publish({
          type: 'SESSION_INVALIDATED',
          reason: 'SESSION_EXPIRED',
        });
      }, Math.min(remainingMs, 2_147_483_647)),
    );

    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
    };
  }, [session?.expiresAt, session?.refreshToken, clearLocalSession, refreshSession]);

  // Cross-tab auth synchronization via BroadcastChannel + non-secret storage signals (never transmits tokens)
  useEffect(() => {
    const sync = createCrossTabAuthSync();
    crossTabRef.current = sync;
    const unsubscribe = sync.subscribe((event) => {
      if (event.type === 'SIGNED_OUT') {
        clearLocalSession();
        return;
      }
      if (event.type === 'SESSION_INVALIDATED') {
        clearLocalSession(
          event.reason === 'SESSION_REVOKED'
            ? 'authSessionRevoked'
            : 'authSessionExpired',
        );
        return;
      }
      if (event.type === 'WORKSPACE_CHANGED' || event.type === 'SESSION_UPDATED') {
        const current = sessionRef.current;
        if (!current?.accessToken) {
          return;
        }
        const currentTabWorkspace =
          activeWorkspaceRef.current ?? getRoleWorkspace(current.activeRole);
        const targetWorkspace = resolveCrossTabSyncWorkspace(event, currentTabWorkspace);
        if (!targetWorkspace) {
          return;
        }
        const saved = readSessionDescriptor();
        const descriptor: StoredSessionDescriptor = {
          accessToken: saved?.accessToken ?? current.accessToken,
          activeWorkspace: targetWorkspace,
          expiresAt: saved?.expiresAt ?? current.expiresAt,
        };
        void verifySavedSession(descriptor);
      }
    });

    return () => {
      unsubscribe();
      sync.close();
      if (crossTabRef.current === sync) {
        crossTabRef.current = null;
      }
    };
  }, [clearLocalSession, verifySavedSession]);

  // Event-driven visibility re-verification without noisy background polling
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const current = sessionRef.current;
      if (!current?.accessToken) return;
      if (isTimestampExpired(current.expiresAt)) {
        if (current.refreshToken?.trim()) {
          void refreshSession();
        } else {
          clearLocalSession('authSessionExpired');
          crossTabRef.current?.publish({
            type: 'SESSION_INVALIDATED',
            reason: 'SESSION_EXPIRED',
          });
        }
        return;
      }
      if (Date.now() - lastVerifiedAtRef.current < VISIBILITY_REVERIFY_COOLDOWN_MS) {
        return;
      }
      lastVerifiedAtRef.current = Date.now();
      const env = getAppEnvironment();
      if (env.dataMode !== 'connected') return;
      void verifySavedSession({
        accessToken: current.accessToken,
        activeWorkspace: activeWorkspaceRef.current ?? getRoleWorkspace(current.activeRole),
        expiresAt: current.expiresAt,
      });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clearLocalSession, refreshSession, verifySavedSession]);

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
      pendingSwitchRef.current = null;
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
      const applied = applyValidatedSession(response.data);
      crossTabRef.current?.publish({
        type: 'SESSION_UPDATED',
        staffId: applied.staffId,
      });
      return applied;
    },
    [applyValidatedSession, queryClient, startAuthGeneration, t],
  );

  const signInWithFixtureProfile = useCallback(
    (profile: StaffSession): StaffSession => {
      const env = getAppEnvironment();
      if (env.dataMode !== 'fixtures' || (env.isProductionBuild && !env.enableStaffDirectory)) {
        throw new OwbdApiError({
          operationId: 'A74',
          status: 403,
          code: 'FIXTURE_AUTH_DISABLED',
          message: 'Development fixture profiles are disabled in connected and production modes.',
        });
      }
      startAuthGeneration();
      pendingSwitchRef.current = null;
      void queryClient.cancelQueries();
      queryClient.clear();
      const applied = applyValidatedSession({ ...profile });
      crossTabRef.current?.publish({
        type: 'SESSION_UPDATED',
        staffId: applied.staffId,
      });
      return applied;
    },
    [applyValidatedSession, queryClient, startAuthGeneration],
  );

  const switchWorkspace = useCallback(
    (workspace: AdminWorkspaceId): Promise<boolean> => {
      const current = sessionRef.current;
      if (!current || !canAccessWorkspace(current, workspace)) {
        return Promise.resolve(false);
      }

      const targetRole = pickAuthorizedRoleForWorkspace(current, workspace);
      if (!targetRole) {
        notify(t('authWorkspaceDenied'), 'error');
        return Promise.resolve(false);
      }

      if (
        activeWorkspaceRef.current === workspace &&
        getRoleWorkspace(current.activeRole) === workspace
      ) {
        return Promise.resolve(true);
      }

      if (pendingSwitchRef.current?.workspace === workspace) {
        return pendingSwitchRef.current.promise;
      }

      const { generation, controller } = startAuthGeneration();
      setWorkspaceTransitioning(true);

      const promise = (async (): Promise<boolean> => {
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
          const applied = applyValidatedSession(
            {
              ...res.data,
              ...(current.refreshToken && !res.data.refreshToken
                ? { refreshToken: current.refreshToken }
                : {}),
            },
            workspace,
          );
          crossTabRef.current?.publish({
            type: 'WORKSPACE_CHANGED',
            staffId: applied.staffId,
            workspace,
          });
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
            crossTabRef.current?.publish({
              type: 'SESSION_INVALIDATED',
              reason: apiErr.code === 'SESSION_REVOKED' ? 'SESSION_REVOKED' : 'SESSION_EXPIRED',
            });
            return false;
          }
          notify(t('authWorkspaceDenied'), 'error');
          return false;
        } finally {
          if (generation === authGenerationRef.current) {
            pendingSwitchRef.current = null;
            setWorkspaceTransitioning(false);
          }
        }
      })();

      pendingSwitchRef.current = { workspace, promise };
      return promise;
    },
    [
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
    pendingSwitchRef.current = null;
    await queryClient.cancelQueries();

    let serverRevoked = false;
    let grantsRevoked = false;
    let providerLogoutConfirmed = false;
    let remoteAttempted = false;
    let errorCode: string | undefined;

    try {
      const actorOrToken =
        current ??
        (pendingToken
          ? ({
              accessToken: pendingToken,
            } as StaffSession)
          : null);
      if (actorOrToken?.accessToken?.trim()) {
        remoteAttempted = true;
        const res = await adminApi.logoutStaff(actorOrToken);
        grantsRevoked = res.data?.grantsRevoked === true;
        providerLogoutConfirmed = res.data?.providerLogoutConfirmed === true;
        if (
          res.ok &&
          res.data?.remoteSessionTerminated === true &&
          grantsRevoked &&
          providerLogoutConfirmed
        ) {
          serverRevoked = true;
        } else {
          errorCode = 'LOGOUT_REVOCATION_UNCONFIRMED';
        }
      } else {
        errorCode = 'NO_ACTIVE_SESSION_TOKEN';
      }
    } catch (err) {
      serverRevoked = false;
      if (err instanceof OwbdApiError) {
        errorCode = err.code;
        if (err.details?.some((d) => d.code === 'PROVIDER_LOGOUT_CONFIRMED')) {
          providerLogoutConfirmed = true;
        }
        if (err.details?.some((d) => d.code === 'GRANTS_REVOKED')) {
          grantsRevoked = true;
        }
      } else {
        errorCode = 'LOGOUT_REVOCATION_FAILED';
      }
    } finally {
      clearLocalSession(
        remoteAttempted && !serverRevoked
          ? 'authLogoutServerRevocationFailed'
          : undefined,
      );
      crossTabRef.current?.publish({ type: 'SIGNED_OUT' });
    }

    if (remoteAttempted && !serverRevoked) {
      notify(t('authLogoutServerRevocationFailed'), 'warning');
    }

    return {
      localCleared: true,
      serverRevoked,
      grantsRevoked,
      providerLogoutConfirmed,
      remoteSessionTerminated: serverRevoked && grantsRevoked && providerLogoutConfirmed,
      errorCode,
    };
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
      refreshSession,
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
      refreshSession,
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

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import { setAuthFailureHandler, setAuthTokenProvider } from '../../api/client/apiClient';
import type { AdminWorkspaceId, StaffRole, StaffSession } from '../../api/contracts/types';
import { getRoleOffice, getRoleWorkspace } from './permissions';

const SESSION_STORAGE_KEY = 'owbd_admin_auth_session_v3';

export interface AuthContextValue {
  session: StaffSession | null;
  activeWorkspace: AdminWorkspaceId | null;
  initializing: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  signIn: (email: string, password: string) => Promise<StaffSession>;
  signInWithFixtureProfile: (profile: StaffSession) => void;
  switchWorkspace: (workspace: AdminWorkspaceId) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function pickRoleForWorkspace(session: StaffSession, workspace: AdminWorkspaceId): StaffRole {
  const matching = session.authorizedRoles.find((r) => getRoleWorkspace(r) === workspace);
  return matching ?? session.activeRole;
}

function saveSessionDescriptor(session: StaffSession | null, workspace: AdminWorkspaceId | null): void {
  try {
    if (!session) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        accessToken: session.accessToken ?? session.sessionId,
        activeRole: session.activeRole,
        activeWorkspace: workspace,
      }),
    );
  } catch {
    // Ignore restricted storage environments
  }
}

function readSessionDescriptor(): {
  accessToken: string;
  activeRole?: StaffRole;
  activeWorkspace?: AdminWorkspaceId;
} | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      accessToken?: string;
      activeRole?: StaffRole;
      activeWorkspace?: AdminWorkspaceId;
    };
    if (!parsed.accessToken) return null;
    return {
      accessToken: parsed.accessToken,
      activeRole: parsed.activeRole,
      activeWorkspace: parsed.activeWorkspace,
    };
  } catch {
    return null;
  }
}

/**
 * Managed Staff Authentication & Workspace Session Context (ADM-01–ADM-06).
 * - Automatically binds Bearer token to every protected request (ADM-02).
 * - Restores & verifies active session on page reload via A78 GET /session/access (ADM-03).
 * - Immediately clears session and cached query data on 401/revocation or sign-out (ADM-04, ADM-05).
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<StaffSession | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<AdminWorkspaceId | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const sessionRef = useRef<StaffSession | null>(null);
  sessionRef.current = session;

  const clearLocalSession = useCallback(
    (notice?: string) => {
      queryClient.clear();
      setSession(null);
      setActiveWorkspace(null);
      saveSessionDescriptor(null, null);
      if (notice) {
        setSessionNotice(notice);
      }
    },
    [queryClient],
  );

  // Wire Bearer token provider & 401/revocation handler into apiClient
  useEffect(() => {
    setAuthTokenProvider(() => sessionRef.current?.accessToken ?? null);
    setAuthFailureHandler((reason) => {
      clearLocalSession(
        reason === 'REVOKED'
          ? 'Your staff session or role authorization was revoked. Sign in again to continue.'
          : 'Your session expired. Sign in again to continue.',
      );
    });
    return () => {
      setAuthFailureHandler(null);
    };
  }, [clearLocalSession]);

  const applySession = useCallback(
    (nextSession: StaffSession, preferredWorkspace?: AdminWorkspaceId) => {
      queryClient.clear();
      setSessionNotice(null);
      const roleWorkspace = getRoleWorkspace(nextSession.activeRole);
      const resolvedWorkspace =
        preferredWorkspace && nextSession.authorizedWorkspaces.includes(preferredWorkspace)
          ? preferredWorkspace
          : nextSession.authorizedWorkspaces.includes(roleWorkspace)
            ? roleWorkspace
            : nextSession.authorizedWorkspaces[0] ?? null;

      const resolvedRole =
        resolvedWorkspace ? pickRoleForWorkspace(nextSession, resolvedWorkspace) : nextSession.activeRole;

      const normalized: StaffSession = {
        ...nextSession,
        activeRole: resolvedRole,
        office: getRoleOffice(resolvedRole),
        accessToken: nextSession.accessToken ?? nextSession.sessionId,
      };

      setSession(normalized);
      setActiveWorkspace(resolvedWorkspace);
      saveSessionDescriptor(normalized, resolvedWorkspace);
    },
    [queryClient],
  );

  // Restore and verify session on boot/reload via A78 GET /session/access
  useEffect(() => {
    let cancelled = false;
    const saved = readSessionDescriptor();
    if (!saved) {
      setInitializing(false);
      return;
    }

    adminApi
      .restoreStaffSession(saved.accessToken)
      .then((res) => {
        if (cancelled) return;
        if (res.data && res.data.status === 'ACTIVE') {
          applySession(
            { ...res.data, accessToken: res.data.accessToken ?? saved.accessToken },
            saved.activeWorkspace,
          );
        } else {
          clearLocalSession('Your staff session is no longer active. Sign in again.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearLocalSession();
        }
      })
      .finally(() => {
        if (!cancelled) {
          setInitializing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [applySession, clearLocalSession]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<StaffSession> => {
      const response = await adminApi.loginStaff(email, password);
      if (!response.data) {
        throw new Error('Authentication did not return an authorized staff session.');
      }
      applySession(response.data);
      return response.data;
    },
    [applySession],
  );

  const signInWithFixtureProfile = useCallback(
    (profile: StaffSession) => {
      applySession({ ...profile });
    },
    [applySession],
  );

  const switchWorkspace = useCallback(
    (workspace: AdminWorkspaceId) => {
      if (!session || !session.authorizedWorkspaces.includes(workspace)) {
        return;
      }
      queryClient.clear();
      const nextRole = pickRoleForWorkspace(session, workspace);
      const updated: StaffSession = {
        ...session,
        activeRole: nextRole,
        office: getRoleOffice(nextRole),
      };
      setSession(updated);
      setActiveWorkspace(workspace);
      saveSessionDescriptor(updated, workspace);
    },
    [queryClient, session],
  );

  const signOut = useCallback(async () => {
    const current = sessionRef.current;
    try {
      await adminApi.logoutStaff(current);
    } catch {
      // Even if network logout fails, always clear client state immediately
    } finally {
      clearLocalSession();
    }
  }, [clearLocalSession]);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      activeWorkspace,
      initializing,
      sessionNotice,
      clearSessionNotice,
      signIn,
      signInWithFixtureProfile,
      switchWorkspace,
      signOut,
    }),
    [
      session,
      activeWorkspace,
      initializing,
      sessionNotice,
      clearSessionNotice,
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

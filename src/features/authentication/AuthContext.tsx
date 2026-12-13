import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import type { AdminWorkspaceId, StaffRole, StaffSession } from '../../api/contracts/types';
import { getRoleOffice, getRoleWorkspace } from './permissions';

export interface AuthContextValue {
  session: StaffSession | null;
  activeWorkspace: AdminWorkspaceId | null;
  signIn: (email: string, password: string) => Promise<StaffSession>;
  signInWithFixtureProfile: (profile: StaffSession) => void;
  switchWorkspace: (workspace: AdminWorkspaceId) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function pickRoleForWorkspace(session: StaffSession, workspace: AdminWorkspaceId): StaffRole {
  const matching = session.authorizedRoles.find((r) => getRoleWorkspace(r) === workspace);
  return matching ?? session.activeRole;
}

/**
 * Managed Staff Authentication & Workspace Session Context (FINAL R3 Section 11 & 47).
 * Clears all private cached query data whenever session, role, or workspace changes.
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<StaffSession | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<AdminWorkspaceId | null>(null);

  const applySession = useCallback(
    (nextSession: StaffSession) => {
      queryClient.clear();
      setSession(nextSession);
      const preferred = getRoleWorkspace(nextSession.activeRole);
      const resolved = nextSession.authorizedWorkspaces.includes(preferred)
        ? preferred
        : nextSession.authorizedWorkspaces[0] ?? null;
      setActiveWorkspace(resolved);
    },
    [queryClient],
  );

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
      // Clear private cached workspace data on workspace/role transition
      queryClient.clear();
      const nextRole = pickRoleForWorkspace(session, workspace);
      setSession({
        ...session,
        activeRole: nextRole,
        office: getRoleOffice(nextRole),
      });
      setActiveWorkspace(workspace);
    },
    [queryClient, session],
  );

  const signOut = useCallback(() => {
    queryClient.clear();
    setSession(null);
    setActiveWorkspace(null);
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      activeWorkspace,
      signIn,
      signInWithFixtureProfile,
      switchWorkspace,
      signOut,
    }),
    [session, activeWorkspace, signIn, signInWithFixtureProfile, switchWorkspace, signOut],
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

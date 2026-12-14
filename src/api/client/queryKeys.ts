import type { AdminWorkspaceId, StaffSession } from '../contracts/types';

export interface QueryScopeActor {
  staffId?: string | null;
  sessionId?: string | null;
  office?: string | null;
  activeRole?: string | null;
}

/**
 * Builds an actor-, session-, and workspace-isolated TanStack Query key (D15 / ADM-106).
 * Prevents cross-user, cross-session, or cross-workspace cache reuse even before
 * asynchronous cache clear completes.
 */
export function createScopedQueryKey(
  session: QueryScopeActor | StaffSession | null | undefined,
  workspace: AdminWorkspaceId,
  resource: string,
  ...segments: readonly unknown[]
): readonly unknown[] {
  const actorKey = session?.staffId?.trim() || 'anon';
  const sessionKey = session?.sessionId?.trim() || 'no-session';
  const officeKey = session?.office?.trim() || 'no-office';
  const roleKey = session?.activeRole?.trim() || 'no-role';
  return ['owbd', workspace, actorKey, sessionKey, officeKey, roleKey, resource, ...segments] as const;
}

/**
 * Builds the matching actor/session/workspace prefix for targeted invalidateQueries calls.
 */
export function createScopedQueryPrefix(
  session: QueryScopeActor | StaffSession | null | undefined,
  workspace: AdminWorkspaceId,
  resource: string,
): readonly unknown[] {
  return createScopedQueryKey(session, workspace, resource);
}

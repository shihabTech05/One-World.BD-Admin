import type { AdminWorkspaceId } from '../../api/contracts/types';

export const AUTH_SYNC_CHANNEL_NAME = 'owbd_admin_auth_sync_v1';
export const AUTH_SYNC_STORAGE_KEY = 'owbd_admin_auth_signal_v1';

export type CrossTabAuthEvent =
  | {
      type: 'SIGNED_OUT';
      originTabId: string;
      timestamp: number;
      reason?: 'USER_LOGOUT' | 'SESSION_REVOKED' | 'SESSION_EXPIRED';
    }
  | {
      type: 'SESSION_INVALIDATED';
      originTabId: string;
      timestamp: number;
      reason: 'SESSION_REVOKED' | 'SESSION_EXPIRED';
    }
  | {
      type: 'WORKSPACE_CHANGED';
      originTabId: string;
      timestamp: number;
      staffId: string;
      workspace: AdminWorkspaceId;
    }
  | {
      type: 'SESSION_UPDATED';
      originTabId: string;
      timestamp: number;
      staffId: string;
    };

const VALID_WORKSPACES: readonly AdminWorkspaceId[] = [
  'bangladesh',
  'serbia',
  'administration',
];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Strictly validates incoming cross-tab auth events.
 * Cross-tab signals NEVER carry bearer tokens, refresh tokens, or operational records.
 */
export function parseCrossTabAuthEvent(raw: unknown): CrossTabAuthEvent | null {
  if (!isPlainRecord(raw)) return null;
  if (typeof raw.originTabId !== 'string' || !raw.originTabId.trim()) return null;
  if (typeof raw.timestamp !== 'number' || !Number.isFinite(raw.timestamp)) return null;

  switch (raw.type) {
    case 'SIGNED_OUT':
      return {
        type: 'SIGNED_OUT',
        originTabId: raw.originTabId,
        timestamp: raw.timestamp,
        reason:
          raw.reason === 'USER_LOGOUT' ||
          raw.reason === 'SESSION_REVOKED' ||
          raw.reason === 'SESSION_EXPIRED'
            ? raw.reason
            : undefined,
      };
    case 'SESSION_INVALIDATED':
      if (raw.reason !== 'SESSION_REVOKED' && raw.reason !== 'SESSION_EXPIRED') return null;
      return {
        type: 'SESSION_INVALIDATED',
        originTabId: raw.originTabId,
        timestamp: raw.timestamp,
        reason: raw.reason,
      };
    case 'WORKSPACE_CHANGED':
      if (
        typeof raw.staffId !== 'string' ||
        !raw.staffId.trim() ||
        typeof raw.workspace !== 'string' ||
        !(VALID_WORKSPACES as readonly string[]).includes(raw.workspace)
      ) {
        return null;
      }
      return {
        type: 'WORKSPACE_CHANGED',
        originTabId: raw.originTabId,
        timestamp: raw.timestamp,
        staffId: raw.staffId,
        workspace: raw.workspace as AdminWorkspaceId,
      };
    case 'SESSION_UPDATED':
      if (typeof raw.staffId !== 'string' || !raw.staffId.trim()) return null;
      return {
        type: 'SESSION_UPDATED',
        originTabId: raw.originTabId,
        timestamp: raw.timestamp,
        staffId: raw.staffId,
      };
    default:
      return null;
  }
}

export type CrossTabAuthPublishEvent =
  | {
      type: 'SIGNED_OUT';
      reason?: 'USER_LOGOUT' | 'SESSION_REVOKED' | 'SESSION_EXPIRED';
    }
  | {
      type: 'SESSION_INVALIDATED';
      reason: 'SESSION_REVOKED' | 'SESSION_EXPIRED';
    }
  | {
      type: 'WORKSPACE_CHANGED';
      staffId: string;
      workspace: AdminWorkspaceId;
    }
  | {
      type: 'SESSION_UPDATED';
      staffId: string;
    };

export interface CrossTabAuthBroadcaster {
  tabId: string;
  publish: (event: CrossTabAuthPublishEvent) => void;
  subscribe: (handler: (event: CrossTabAuthEvent) => void) => () => void;
  close: () => void;
}

function generateTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Resolves the workspace scope a tab should verify after receiving a cross-tab auth event.
 * - `WORKSPACE_CHANGED` returns null so another tab's navigation never overwrites this tab's
 *   URL-scoped workspace (which otherwise causes tabs to ping-pong WorkspaceGuard indefinitely).
 * - `SESSION_UPDATED` preserves this tab's own active workspace.
 */
export function resolveCrossTabSyncWorkspace(
  event: CrossTabAuthEvent,
  currentTabWorkspace: AdminWorkspaceId,
): AdminWorkspaceId | null {
  if (event.type === 'WORKSPACE_CHANGED') {
    return null;
  }
  if (event.type === 'SESSION_UPDATED') {
    return currentTabWorkspace;
  }
  return null;
}

/**
 * Creates a non-secret cross-tab auth synchronization coordinator (Task 06).
 * Uses BroadcastChannel with a token-free localStorage storage-event fallback.
 */
export function createCrossTabAuthSync(): CrossTabAuthBroadcaster {
  const tabId = generateTabId();
  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
    } catch {
      channel = null;
    }
  }

  const publish = (partial: CrossTabAuthPublishEvent): void => {
    const payload: CrossTabAuthEvent = {
      ...partial,
      originTabId: tabId,
      timestamp: Date.now(),
    };

    try {
      channel?.postMessage(payload);
    } catch {
      // Ignore closed or restricted channel
    }

    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      try {
        // Non-secret signal only (zero tokens/credentials/operational data)
        window.localStorage.setItem(AUTH_SYNC_STORAGE_KEY, JSON.stringify(payload));
        window.localStorage.removeItem(AUTH_SYNC_STORAGE_KEY);
      } catch {
        // Ignore restricted storage environments
      }
    }
  };

  const subscribe = (handler: (event: CrossTabAuthEvent) => void): (() => void) => {
    const seen = new Set<string>();
    const dispatch = (raw: unknown) => {
      const parsed = parseCrossTabAuthEvent(raw);
      if (!parsed || parsed.originTabId === tabId) return;
      const dedupeId = `${parsed.originTabId}:${parsed.type}:${parsed.timestamp}`;
      if (seen.has(dedupeId)) return;
      seen.add(dedupeId);
      if (seen.size > 64) {
        const first = seen.values().next().value;
        if (first) seen.delete(first);
      }
      handler(parsed);
    };

    const onChannelMessage = (ev: MessageEvent) => {
      dispatch(ev.data);
    };

    const onStorageEvent = (ev: StorageEvent) => {
      if (ev.key !== AUTH_SYNC_STORAGE_KEY || !ev.newValue) return;
      try {
        dispatch(JSON.parse(ev.newValue));
      } catch {
        // Ignore malformed cross-tab signal
      }
    };

    channel?.addEventListener('message', onChannelMessage);
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorageEvent);
    }

    return () => {
      channel?.removeEventListener('message', onChannelMessage);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorageEvent);
      }
    };
  };

  const close = () => {
    try {
      channel?.close();
    } catch {
      // Ignore
    }
    channel = null;
  };

  return { tabId, publish, subscribe, close };
}

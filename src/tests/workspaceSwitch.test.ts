import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  resolveCrossTabSyncWorkspace,
  type CrossTabAuthEvent,
} from '../features/authentication/crossTabSync';

test('resolveCrossTabSyncWorkspace ignores WORKSPACE_CHANGED to prevent cross-tab ping-pong loops', () => {
  const event: CrossTabAuthEvent = {
    type: 'WORKSPACE_CHANGED',
    originTabId: 'tab-a',
    timestamp: Date.now(),
    staffId: 'stf-1',
    workspace: 'serbia',
  };

  assert.equal(resolveCrossTabSyncWorkspace(event, 'bangladesh'), null);
  assert.equal(resolveCrossTabSyncWorkspace(event, 'administration'), null);
  assert.equal(resolveCrossTabSyncWorkspace(event, 'serbia'), null);
});

test('resolveCrossTabSyncWorkspace preserves receiving tab workspace on SESSION_UPDATED', () => {
  const event: CrossTabAuthEvent = {
    type: 'SESSION_UPDATED',
    originTabId: 'tab-a',
    timestamp: Date.now(),
    staffId: 'stf-1',
  };

  assert.equal(resolveCrossTabSyncWorkspace(event, 'bangladesh'), 'bangladesh');
  assert.equal(resolveCrossTabSyncWorkspace(event, 'serbia'), 'serbia');
  assert.equal(resolveCrossTabSyncWorkspace(event, 'administration'), 'administration');
});

test('resolveCrossTabSyncWorkspace returns null for invalidation and sign-out events', () => {
  const signedOut: CrossTabAuthEvent = {
    type: 'SIGNED_OUT',
    originTabId: 'tab-a',
    timestamp: Date.now(),
    reason: 'USER_LOGOUT',
  };
  const invalidated: CrossTabAuthEvent = {
    type: 'SESSION_INVALIDATED',
    originTabId: 'tab-a',
    timestamp: Date.now(),
    reason: 'SESSION_REVOKED',
  };

  assert.equal(resolveCrossTabSyncWorkspace(signedOut, 'bangladesh'), null);
  assert.equal(resolveCrossTabSyncWorkspace(invalidated, 'serbia'), null);
});

test('AdminShell navigates directly before WorkspaceGuard reconciles scope', () => {
  const shellSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/layouts/AdminShell.tsx'),
    'utf8',
  );
  assert.doesNotMatch(shellSource, /\bswitchWorkspace\b/);
  assert.match(shellSource, /if\s*\(next === currentWorkspace\)\s*\{\s*return;\s*\}/);
  assert.match(shellSource, /navigate\(`\/\$\{next\}`\)/);
});

test('AuthContext deduplicates concurrent switchWorkspace calls and stabilizes callback deps', () => {
  const authSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/features/authentication/AuthContext.tsx'),
    'utf8',
  );
  assert.match(authSource, /pendingSwitchRef\.current\?\.workspace === workspace/);
  assert.match(authSource, /activeWorkspaceRef\.current === workspace/);
  assert.match(authSource, /resolveCrossTabSyncWorkspace\(event, currentTabWorkspace\)/);
});

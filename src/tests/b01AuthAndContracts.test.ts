import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  executeConnectedRequest,
  OwbdApiError,
  setAuthFailureHandler,
  setAuthTokenProvider,
} from '../api/client/apiClient';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import type { StaffSession } from '../api/contracts/types';
import {
  canAccessWorkspace,
  canPerformAction,
} from '../features/authentication/permissions';
import {
  isAuthInvalidationError,
  isTimestampExpired,
  isTransientNetworkError,
  isValidBearerToken,
  pickAuthorizedRoleForWorkspace,
  resolveRouterBasename,
  resolveSafeLoginReturnPath,
  validateAuthenticatedStaffSession,
} from '../features/authentication/sessionSecurity';

const VALID_FUTURE_EXPIRY = '2099-12-31T18:00:00Z';

const baseValidSession: StaffSession = {
  sessionId: 'sess-901',
  staffId: 'stf-901',
  fullName: 'Farhana Rahman',
  email: 'farhana.lead@oneworldbd.test',
  activeRole: 'BD_LEAD',
  authorizedRoles: ['BD_LEAD', 'RS_LEAD', 'SUPER_ADMIN'],
  office: 'BD',
  authorizedWorkspaces: ['bangladesh', 'serbia', 'administration'],
  expiresAt: VALID_FUTURE_EXPIRY,
  status: 'ACTIVE',
  accessToken: 'managed-jwt-token-901',
};

test('ADM-01/ADM-02: token & session validator rejects missing tokens and sessionId-as-token substitution', () => {
  assert.equal(isValidBearerToken(undefined), false);
  assert.equal(isValidBearerToken('   '), false);
  assert.equal(isValidBearerToken('sess-901', 'sess-901'), false);
  assert.equal(isValidBearerToken('managed-jwt-token-901', 'sess-901'), true);

  const missingToken = validateAuthenticatedStaffSession({
    ...baseValidSession,
    accessToken: undefined,
  });
  assert.equal(missingToken.valid, false);
  assert.equal(missingToken.failureCode, 'MISSING_TOKEN');

  const substitutedToken = validateAuthenticatedStaffSession({
    ...baseValidSession,
    accessToken: 'sess-901',
  });
  assert.equal(substitutedToken.valid, false);
  assert.equal(substitutedToken.failureCode, 'TOKEN_IS_SESSION_ID');

  for (const blockedStatus of ['REVOKED', 'INACTIVE', 'SUSPENDED', 'PENDING'] as const) {
    const blocked = validateAuthenticatedStaffSession({
      ...baseValidSession,
      status: blockedStatus,
    });
    assert.equal(blocked.valid, false);
    assert.equal(blocked.failureCode, 'INACTIVE_STATUS');
  }

  const expiredSession = validateAuthenticatedStaffSession({
    ...baseValidSession,
    expiresAt: '2020-01-01T00:00:00Z',
  });
  assert.equal(expiredSession.valid, false);
  assert.equal(expiredSession.failureCode, 'SESSION_EXPIRED');
  assert.equal(isTimestampExpired('invalid-date'), true);

  const authorizedRs = validateAuthenticatedStaffSession(baseValidSession, 'serbia');
  assert.equal(authorizedRs.valid, true);
  assert.equal(authorizedRs.session?.activeRole, 'RS_LEAD');
  assert.equal(authorizedRs.session?.office, 'RS');
  assert.equal(pickAuthorizedRoleForWorkspace(baseValidSession, 'administration'), 'SUPER_ADMIN');
});

test('ADM-03/ADM-04: transient network errors vs auth invalidation vs aborted requests are cleanly distinguished', () => {
  const netErr = new OwbdApiError({
    operationId: 'A78',
    code: 'NETWORK_UNAVAILABLE',
    message: 'Offline',
  });
  assert.equal(isTransientNetworkError(netErr), true);
  assert.equal(isAuthInvalidationError(netErr), false);

  const server503 = new OwbdApiError({
    operationId: 'A78',
    status: 503,
    code: 'HTTP_503',
    message: 'Upstream error',
  });
  assert.equal(isTransientNetworkError(server503), true);
  assert.equal(isAuthInvalidationError(server503), false);

  const abortErr = new OwbdApiError({
    operationId: 'A78',
    code: 'ABORTED',
    message: 'Aborted',
  });
  assert.equal(isTransientNetworkError(abortErr), false);
  assert.equal(isAuthInvalidationError(abortErr), false);

  const revokedErr = new OwbdApiError({
    operationId: 'A78',
    status: 401,
    code: 'SESSION_REVOKED',
    message: 'Revoked',
  });
  assert.equal(isTransientNetworkError(revokedErr), false);
  assert.equal(isAuthInvalidationError(revokedErr), true);
});

test('ADM-02/ADM-04/B06: executeConnectedRequest attaches Bearer/revision/idempotency headers and handles 401 & ABORTED envelopes', async () => {
  const originalFetch = globalThis.fetch;
  const authFailures: string[] = [];
  setAuthTokenProvider(() => 'bearer-live-token-xyz');
  setAuthFailureHandler((reason) => {
    authFailures.push(reason);
  });

  try {
    let capturedHeaders: Record<string, string> = {};
    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          ok: true,
          operationId: 'A47',
          requestId: 'req-1',
          timestamp: '2026-06-01T10:00:00Z',
          data: { released: true },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const okRes = await executeConnectedRequest<{ released: boolean }>({
      operationId: 'A47',
      method: 'POST',
      path: '/reports/rep-1/release',
      expectedRevision: 7,
      idempotencyKey: 'idem-rep-1',
      body: { reason: 'Authorized release' },
    });
    assert.equal(okRes.data?.released, true);
    assert.equal(capturedHeaders.Authorization, 'Bearer bearer-live-token-xyz');
    assert.equal(capturedHeaders['Content-Type'], 'application/json');
    assert.equal(capturedHeaders['X-OWBD-Operation-Id'], 'A47');
    assert.equal(capturedHeaders['X-OWBD-Expected-Revision'], '7');
    assert.equal(capturedHeaders['Idempotency-Key'], 'idem-rep-1');

    // Bodyless DELETE/GET omits Content-Type and handles HTTP 204 cleanly
    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    const noContentRes = await executeConnectedRequest<void>({
      operationId: 'A06',
      method: 'DELETE',
      path: '/uploads/lnk-1',
    });
    assert.equal(noContentRes.ok, true);
    assert.equal(capturedHeaders['Content-Type'], undefined);
    assert.equal(capturedHeaders.Authorization, 'Bearer bearer-live-token-xyz');

    // Post-logout / missing bearer token fails closed locally without firing fetch (ADM-B01-05)
    let fetchFiredWithoutToken = false;
    globalThis.fetch = (async () => {
      fetchFiredWithoutToken = true;
      return new Response(null, { status: 200 });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        executeConnectedRequest({
          operationId: 'A21',
          method: 'GET',
          path: '/bd/queue',
          accessToken: '   ',
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'UNAUTHENTICATED' && err.status === 401,
    );
    assert.equal(fetchFiredWithoutToken, false);

    // Public A74 sign-in explicitly sets requiresAuth: false and transmits without Authorization header
    globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({ ok: true, operationId: 'A74', requestId: 'req-auth', timestamp: '2026-06-01T10:00:00Z', data: baseValidSession }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const loginRes = await executeConnectedRequest<StaffSession>({
      operationId: 'A74',
      method: 'POST',
      path: '/auth/staff/sign-in',
      accessToken: null,
      requiresAuth: false,
      body: { email: baseValidSession.email, password: 'valid-password' },
    });
    assert.equal(loginRes.ok, true);
    assert.equal(capturedHeaders.Authorization, undefined);

    // Matches actual observed unauthenticated live edge response envelope {"error":{"code":"UNAUTHENTICATED"}}
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    await assert.rejects(
      () =>
        executeConnectedRequest({
          operationId: 'A21',
          method: 'GET',
          path: '/bd/queue',
        }),
      (err: unknown) => {
        assert.ok(err instanceof OwbdApiError);
        assert.equal(err.code, 'UNAUTHENTICATED');
        assert.equal(err.status, 401);
        return true;
      },
    );
    assert.deepEqual(authFailures, ['EXPIRED']);

    // Revocation envelope triggers REVOKED callback
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: 'SESSION_REVOKED', message: 'Staff session revoked' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    await assert.rejects(() =>
      executeConnectedRequest({ operationId: 'A78', method: 'GET', path: '/session/access' }),
    );
    assert.deepEqual(authFailures, ['EXPIRED', 'REVOKED']);

    // Fetch AbortError produces ABORTED rather than NETWORK_UNAVAILABLE
    globalThis.fetch = (async () => {
      const abort = new Error('The operation was aborted');
      abort.name = 'AbortError';
      throw abort;
    }) as typeof fetch;

    await assert.rejects(
      () => executeConnectedRequest({ operationId: 'A78', method: 'GET', path: '/session/access' }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'ABORTED',
    );
  } finally {
    globalThis.fetch = originalFetch;
    setAuthTokenProvider(() => null);
    setAuthFailureHandler(null);
  }
});

test('ADM-09: all 68 ADMIN_OPERATIONS_REGISTRY entries reconcile 1:1 with adminApi.ts methods, HTTP verbs, and routes', () => {
  assert.equal(ADMIN_OPERATIONS_REGISTRY.length, 68);
  const apiSrc = fs.readFileSync('src/api/endpoints/adminApi.ts', 'utf8');
  const blocks = apiSrc.split('executeConnectedRequest');

  const implMap = new Map<
    string,
    Array<{ method: string; path: string; hasRevision: boolean; hasIdem: boolean }>
  >();

  for (const chunk of blocks.slice(1)) {
    const windowChunk = chunk.slice(0, 700);
    const opM = windowChunk.match(/operationId:\s*'([^']+)'/);
    const methM = windowChunk.match(/method:\s*'([^']+)'/);
    const pathM = windowChunk.match(/path:\s*([`'])([^`']+)\1/);
    if (!opM || !methM || !pathM) continue;
    const normPath = pathM[2]
      .replace(/\$\{qs\.toString\(\).*$/, '')
      .replace(/\$\{[^}]+\}/g, '{param}')
      .replace(/\?.*$/, '');
    const arr = implMap.get(opM[1]) ?? [];
    arr.push({
      method: methM[1],
      path: normPath,
      hasRevision: windowChunk.includes('expectedRevision'),
      hasIdem: windowChunk.includes('idempotencyKey'),
    });
    implMap.set(opM[1], arr);
  }

  for (const spec of ADMIN_OPERATIONS_REGISTRY) {
    const impls = implMap.get(spec.operationId);
    assert.ok(impls && impls.length > 0, `Missing connected implementation for ${spec.operationId}`);
    const expectedNorm = spec.route.replace(/\{[^}]+\}/g, '{param}');
    const matched = impls.some((i) => {
      if (i.method !== spec.method) return false;
      if (i.path === expectedNorm) return true;
      if (spec.route.includes('{kind}') && i.path.startsWith('/admin/config/')) return true;
      if (spec.route.includes('{subjectId}') && i.path.startsWith('/admin/access/')) return true;
      if (
        spec.route.includes('{policyId}') &&
        i.path.startsWith('/admin/policies/') &&
        i.path.endsWith('/version')
      ) {
        return true;
      }
      return false;
    });
    assert.ok(
      matched,
      `Contract mismatch for ${spec.operationId}: expected ${spec.method} ${spec.route}, got ${JSON.stringify(impls)}`,
    );
  }

  for (const idemOp of ['A01', 'A08', 'A09', 'A10', 'A29', 'A30', 'A47']) {
    const impls = implMap.get(idemOp) ?? [];
    assert.ok(
      impls.some((i) => i.hasIdem),
      `Expected Idempotency-Key on ${idemOp}`,
    );
  }
  for (const revOp of ['A02', 'A03', 'A08', 'A22', 'A32', 'A44', 'A45', 'A47', 'A48', 'A54', 'A57', 'OW13-A10']) {
    const impls = implMap.get(revOp) ?? [];
    assert.ok(
      impls.some((i) => i.hasRevision),
      `Expected expectedRevision support on ${revOp}`,
    );
  }

  // Ensure connected endpoints never serialize client-side actor session objects into request bodies
  const rawActorBodyLeaks = [...apiSrc.matchAll(/executeConnectedRequest[\s\S]{0,420}body:\s*params\s*,/g)].filter(
    (m) => !m[0].includes("operationId: 'A56'"),
  );
  assert.equal(
    rawActorBodyLeaks.length,
    0,
    'Connected API requests must strip actor session metadata from request bodies',
  );
});

test('ADM-10: router basename normalization and safe deep-link login redirect prevent open redirects and loops', () => {
  assert.equal(resolveRouterBasename('/'), undefined);
  assert.equal(resolveRouterBasename('./'), undefined);
  assert.equal(resolveRouterBasename('/One-World.BD-Admin/'), '/One-World.BD-Admin');
  assert.equal(resolveRouterBasename('One-World.BD-Admin'), '/One-World.BD-Admin');

  assert.equal(
    resolveSafeLoginReturnPath('/serbia/cases/case-rs-2001?tab=2', '/bangladesh'),
    '/serbia/cases/case-rs-2001?tab=2',
  );
  assert.equal(resolveSafeLoginReturnPath('/login', '/bangladesh'), '/bangladesh');
  assert.equal(resolveSafeLoginReturnPath('/unauthorized', '/bangladesh'), '/bangladesh');
  assert.equal(resolveSafeLoginReturnPath('//evil.example/phish', '/bangladesh'), '/bangladesh');
  assert.equal(resolveSafeLoginReturnPath('https://evil.example', '/bangladesh'), '/bangladesh');
});

test('ADM-B01-02: cross-office isolation and action-level route guards deny unauthorized access', () => {
  const bdReviewer: StaffSession = {
    ...baseValidSession,
    staffId: 'stf-bd-rev',
    activeRole: 'BD_REVIEWER',
    authorizedRoles: ['BD_REVIEWER'],
    office: 'BD',
    authorizedWorkspaces: ['bangladesh'],
  };
  const rsInspector: StaffSession = {
    ...baseValidSession,
    staffId: 'stf-rs-ins',
    activeRole: 'RS_INSPECTOR',
    authorizedRoles: ['RS_INSPECTOR'],
    office: 'RS',
    authorizedWorkspaces: ['serbia'],
  };
  const superAdminOnly: StaffSession = {
    ...baseValidSession,
    staffId: 'stf-sa-only',
    activeRole: 'SUPER_ADMIN',
    authorizedRoles: ['SUPER_ADMIN'],
    office: 'GLOBAL',
    authorizedWorkspaces: ['administration'],
  };

  // BD_REVIEWER can access Bangladesh workspace and save reviews, but NOT assisted intake route or Serbia/Admin
  assert.equal(canAccessWorkspace(bdReviewer, 'bangladesh'), true);
  assert.equal(canAccessWorkspace(bdReviewer, 'serbia'), false);
  assert.equal(canAccessWorkspace(bdReviewer, 'administration'), false);
  assert.equal(
    canPerformAction({ session: bdReviewer, action: 'BD_ASSISTED_CREATE', requiredOffice: 'BD' }),
    false,
  );
  assert.equal(
    canPerformAction({ session: bdReviewer, action: 'BD_SAVE_REVIEW', requiredOffice: 'BD' }),
    true,
  );

  // RS_INSPECTOR cannot access BD or Super Admin workspaces or perform BD/Admin actions
  assert.equal(canAccessWorkspace(rsInspector, 'serbia'), true);
  assert.equal(canAccessWorkspace(rsInspector, 'bangladesh'), false);
  assert.equal(canAccessWorkspace(rsInspector, 'administration'), false);
  assert.equal(
    canPerformAction({ session: rsInspector, action: 'BD_TRANSFER_TO_SERBIA', requiredOffice: 'BD' }),
    false,
  );
  assert.equal(
    canPerformAction({ session: rsInspector, action: 'ADMIN_MANAGE_STAFF', requiredOffice: 'GLOBAL' }),
    false,
  );

  // SUPER_ADMIN does not inherit BD or RS office operational mutations
  assert.equal(canAccessWorkspace(superAdminOnly, 'administration'), true);
  assert.equal(canAccessWorkspace(superAdminOnly, 'bangladesh'), false);
  assert.equal(canAccessWorkspace(superAdminOnly, 'serbia'), false);
  assert.equal(
    canPerformAction({ session: superAdminOnly, action: 'RS_LOCK_INSPECTION', requiredOffice: 'RS' }),
    false,
  );
  assert.equal(
    canPerformAction({ session: superAdminOnly, action: 'BD_ASSISTED_CREATE', requiredOffice: 'BD' }),
    false,
  );
});

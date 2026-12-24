import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  executeConnectedRequest,
  OwbdApiError,
  setAuthFailureHandler,
  setAuthTokenProvider,
} from '../api/client/apiClient';
import {
  normalizeHttpErrorCode,
  sanitizeUserFacingErrorMessage,
  validateApiEnvelope,
  validateLogoutPayload,
  validateOperationContract,
  validatePaginatedPayload,
  validateRequestContext,
  validateStaffSessionPayload,
} from '../api/client/runtimeValidation';
import { ADMIN_OPERATIONS_REGISTRY } from '../api/contracts/operationsRegistry';
import {
  resolveLocalizedErrorMessage,
  resolveLocalizedFieldErrors,
} from '../localization/errorMessages';
import { EN_TRANSLATIONS } from '../localization/locales/en';
import { BN_BD_TRANSLATIONS } from '../localization/locales/bn-BD';
import { SR_CYRL_RS_TRANSLATIONS } from '../localization/locales/sr-Cyrl-RS';
import type { TranslationKey } from '../localization/translations';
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

  // Fail-closed expiry: missing, empty, or malformed expiresAt MUST be treated as expired
  assert.equal(isTimestampExpired(undefined), true);
  assert.equal(isTimestampExpired(null), true);
  assert.equal(isTimestampExpired(''), true);
  assert.equal(isTimestampExpired('   '), true);
  assert.equal(isTimestampExpired('invalid-date'), true);

  const missingExpirySession = validateAuthenticatedStaffSession({
    ...baseValidSession,
    expiresAt: '',
  });
  assert.equal(missingExpirySession.valid, false);
  assert.equal(missingExpirySession.failureCode, 'MISSING_EXPIRES_AT');

  // Strict backend authorization: NEVER locally rewrite activeRole or office
  const workspaceMismatch = validateAuthenticatedStaffSession(baseValidSession, 'serbia');
  assert.equal(workspaceMismatch.valid, false);
  assert.equal(workspaceMismatch.failureCode, 'WORKSPACE_NOT_AUTHORIZED');

  const officeMismatch = validateAuthenticatedStaffSession({
    ...baseValidSession,
    activeRole: 'RS_LEAD',
    office: 'BD',
  });
  assert.equal(officeMismatch.valid, false);
  assert.equal(officeMismatch.failureCode, 'INCONSISTENT_OFFICE_SCOPE');

  const backendAlignedRs = validateAuthenticatedStaffSession(
    {
      ...baseValidSession,
      activeRole: 'RS_LEAD',
      office: 'RS',
    },
    'serbia',
  );
  assert.equal(backendAlignedRs.valid, true);
  assert.equal(backendAlignedRs.session?.activeRole, 'RS_LEAD');
  assert.equal(backendAlignedRs.session?.office, 'RS');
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

  const rsReleaser: StaffSession = {
    ...baseValidSession,
    activeRole: 'RS_RELEASER',
    authorizedRoles: ['RS_RELEASER'],
    office: 'RS',
    authorizedWorkspaces: ['serbia'],
  };
  const rsLegal: StaffSession = {
    ...baseValidSession,
    activeRole: 'RS_LEGAL',
    authorizedRoles: ['RS_LEGAL'],
    office: 'RS',
    authorizedWorkspaces: ['serbia'],
  };
  const bdGovRecorder: StaffSession = {
    ...baseValidSession,
    activeRole: 'BD_GOV_RECORDER',
    authorizedRoles: ['BD_GOV_RECORDER'],
    office: 'BD',
    authorizedWorkspaces: ['bangladesh'],
  };
  assert.equal(
    resolveSafeLoginReturnPath('/serbia/legal?tab=2', '/serbia', ['serbia'], rsReleaser),
    '/serbia',
    'A Serbia releaser must not inherit the prior legal officer’s protected route',
  );
  assert.equal(
    resolveSafeLoginReturnPath('/serbia/cases/case-rs-2001/legal', '/serbia', ['serbia'], rsReleaser),
    '/serbia',
  );
  assert.equal(
    resolveSafeLoginReturnPath('/serbia/legal?tab=2', '/serbia', ['serbia'], rsLegal),
    '/serbia/legal?tab=2',
  );
  assert.equal(
    resolveSafeLoginReturnPath('/serbia/cases/case-rs-2001?tab=2', '/serbia', ['serbia'], rsReleaser),
    '/serbia/cases/case-rs-2001?tab=2',
    'Shared Serbia case detail remains available within the authorized workspace',
  );
  assert.equal(
    resolveSafeLoginReturnPath('/bd/cases/case-bd-2001/translation', '/bangladesh', ['bangladesh'], bdGovRecorder),
    '/bangladesh',
    'A legacy Bangladesh translation alias must respect the new staff role',
  );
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

  // Inconsistent office vs activeRole fails closed in permission checks too
  const tamperedOffice: StaffSession = {
    ...bdReviewer,
    office: 'RS',
  };
  assert.equal(canAccessWorkspace(tamperedOffice, 'bangladesh'), false);
  assert.equal(
    canPerformAction({ session: tamperedOffice, action: 'BD_SAVE_REVIEW', requiredOffice: 'BD' }),
    false,
  );
});

test('Task 05/06: runtime envelope validation, contract alignment, error sanitization, and in-flight mutation deduplication', async () => {
  // Envelope validation rejects non-objects and missing boolean ok
  assert.equal(validateApiEnvelope(null, 'A74').valid, false);
  assert.equal(validateApiEnvelope('plain text', 'A74').valid, false);
  assert.equal(validateApiEnvelope({ data: {} }, 'A74').valid, false);
  assert.equal(validateApiEnvelope({ ok: false, error: 'bad-shape' }, 'A74').valid, false);

  const validOk = validateApiEnvelope<{ ready: boolean }>(
    { ok: true, operationId: 'A74', requestId: 'r1', timestamp: '2026-12-13T00:00:00Z', data: { ready: true } },
    'A74',
  );
  assert.equal(validOk.valid, true);
  assert.equal(validOk.envelope?.data?.ready, true);

  // Contract alignment against canonical 68-operation registry
  assert.equal(validateOperationContract('A74', 'POST', '/auth/staff/sign-in').valid, true);
  assert.equal(validateOperationContract('A74', 'GET', '/auth/staff/sign-in').valid, false);
  assert.equal(validateOperationContract('A999', 'GET', '/invented').valid, false);

  // Error sanitization strips raw stack traces / JS TypeError internals
  assert.equal(
    sanitizeUserFacingErrorMessage('TypeError: Failed to fetch\n  at app.js:1', 'Safe fallback'),
    'Safe fallback',
  );
  assert.equal(
    sanitizeUserFacingErrorMessage('Invalid staff credentials.', 'Safe fallback'),
    'Invalid staff credentials.',
  );

  // In-flight mutation deduplication coalesces duplicate concurrent POST calls
  const originalFetch = globalThis.fetch;
  setAuthTokenProvider(() => 'bearer-dedupe-token');
  let fetchCalls = 0;
  try {
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return new Response(
        JSON.stringify({
          ok: true,
          operationId: 'A47',
          requestId: 'req-dedupe',
          timestamp: '2026-12-13T10:00:00Z',
          data: { released: true },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const [r1, r2] = await Promise.all([
      executeConnectedRequest<{ released: boolean }>({
        operationId: 'A47',
        method: 'POST',
        path: '/reports/rep-9/release',
        idempotencyKey: 'idem-same-key',
        body: { reason: 'Release' },
      }),
      executeConnectedRequest<{ released: boolean }>({
        operationId: 'A47',
        method: 'POST',
        path: '/reports/rep-9/release',
        idempotencyKey: 'idem-same-key',
        body: { reason: 'Release' },
      }),
    ]);

    assert.equal(fetchCalls, 1);
    assert.equal(r1.data?.released, true);
    assert.equal(r2.data?.released, true);

    // Malformed 200 OK JSON fails with INVALID_ENVELOPE instead of blind cast
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ unexpected: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    await assert.rejects(
      () =>
        executeConnectedRequest({
          operationId: 'A78',
          method: 'GET',
          path: '/session/access',
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_ENVELOPE',
    );
  } finally {
    globalThis.fetch = originalFetch;
    setAuthTokenProvider(() => null);
  }
});

test('V1.4 Task 01 (ADM-05): strict A77 logout never fabricates signedOut and requires authoritative server confirmation', async () => {
  // Payload validator rejects empty, non-boolean, and false/missing signedOut shapes
  assert.equal(validateLogoutPayload(null).valid, false);
  assert.equal(validateLogoutPayload({}).valid, false);
  assert.equal(validateLogoutPayload({ signedOut: 'true' }).valid, false);
  assert.deepEqual(validateLogoutPayload({ signedOut: false }), {
    valid: true,
    data: { signedOut: false },
  });
  assert.deepEqual(validateLogoutPayload({ signedOut: true }), {
    valid: true,
    data: { signedOut: true },
  });

  // Verify A77 source contract: never fabricates { signedOut: true } when token missing,
  // and AuthContext defaults serverRevoked to false rather than true
  const apiSrc = fs.readFileSync('src/api/endpoints/adminApi.ts', 'utf8');
  const logoutSection = apiSrc.slice(apiSrc.indexOf('async logoutStaff'), apiSrc.indexOf('async logoutStaff') + 1600);
  assert.match(logoutSection, /validateLogoutPayload/);
  assert.match(logoutSection, /LOGOUT_REVOCATION_UNCONFIRMED/);
  assert.equal(/if\s*\(\s*!token\s*\)\s*\{\s*return\s*\{[\s\S]{0,160}signedOut:\s*true/.test(logoutSection), false);

  const authSrc = fs.readFileSync('src/features/authentication/AuthContext.tsx', 'utf8');
  assert.match(authSrc, /let serverRevoked = false;/);
  assert.match(authSrc, /localCleared: true/);

  // Connected A77 execution rejects missing token locally, rejects malformed {}, and accepts { signedOut: true }
  const originalFetch = globalThis.fetch;
  setAuthTokenProvider(() => null);
  try {
    await assert.rejects(
      () =>
        executeConnectedRequest({
          operationId: 'A77',
          method: 'POST',
          path: '/session/revoke-file-grants',
          responseValidator: validateLogoutPayload,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'UNAUTHENTICATED' && err.status === 401,
    );

    setAuthTokenProvider(() => 'valid-logout-token');
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          operationId: 'A77',
          requestId: 'req-a77-bad',
          timestamp: '2026-12-13T10:00:00Z',
          data: {},
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    await assert.rejects(
      () =>
        executeConnectedRequest({
          operationId: 'A77',
          method: 'POST',
          path: '/session/revoke-file-grants',
          responseValidator: validateLogoutPayload,
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_RESPONSE_SCHEMA',
    );

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          operationId: 'A77',
          requestId: 'req-a77-ok',
          timestamp: '2026-12-13T10:00:00Z',
          data: { signedOut: true },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    const confirmed = await executeConnectedRequest({
      operationId: 'A77',
      method: 'POST',
      path: '/session/revoke-file-grants',
      responseValidator: validateLogoutPayload,
    });
    assert.equal(confirmed.ok, true);
    assert.equal(confirmed.data?.signedOut, true);
  } finally {
    globalThis.fetch = originalFetch;
    setAuthTokenProvider(() => null);
  }
});

test('V1.4 Task 03 (ADM-09): strict runtime envelope, payload, and request context validators reject all malformed cases', async () => {
  // Case 1: Mismatched operationId, bad requestId, or unparseable timestamp
  assert.equal(
    validateApiEnvelope(
      { ok: true, operationId: 'A99', requestId: 'r1', timestamp: '2026-12-13T10:00:00Z', data: {} },
      'A74',
    ).valid,
    false,
  );
  assert.equal(
    validateApiEnvelope(
      { ok: true, operationId: 'A74', requestId: 12345, timestamp: '2026-12-13T10:00:00Z', data: {} },
      'A74',
    ).valid,
    false,
  );
  assert.equal(
    validateApiEnvelope(
      { ok: true, operationId: 'A74', requestId: 'r1', timestamp: 'not-a-timestamp', data: {} },
      'A74',
    ).valid,
    false,
  );

  // Case 2: ok: true with missing data or contradictory error object
  assert.equal(
    validateApiEnvelope(
      { ok: true, operationId: 'A74', requestId: 'r1', timestamp: '2026-12-13T10:00:00Z' },
      'A74',
    ).valid,
    false,
  );
  assert.equal(
    validateApiEnvelope(
      {
        ok: true,
        operationId: 'A74',
        requestId: 'r1',
        timestamp: '2026-12-13T10:00:00Z',
        data: { ready: true },
        error: { code: 'CONFLICT', message: 'Contradictory' },
      },
      'A74',
    ).valid,
    false,
  );

  // Case 3: ok: false without structured error object or non-empty error.code or valid details
  assert.equal(
    validateApiEnvelope({ ok: false, operationId: 'A74' }, 'A74').valid,
    false,
  );
  assert.equal(
    validateApiEnvelope({ ok: false, operationId: 'A74', error: { message: 'missing code' } }, 'A74').valid,
    false,
  );
  assert.equal(
    validateApiEnvelope(
      { ok: false, operationId: 'A74', error: { code: 'VALIDATION_ERROR', details: [{ field: 123 }] } },
      'A74',
    ).valid,
    false,
  );

  // Reusable payload validators: StaffSession & PaginatedResult
  assert.equal(validateStaffSessionPayload(baseValidSession).valid, true);
  assert.equal(
    validateStaffSessionPayload({ ...baseValidSession, accessToken: undefined }).valid,
    false,
  );
  assert.equal(
    validateStaffSessionPayload(
      { ...baseValidSession, accessToken: undefined },
      { allowFallbackToken: true },
    ).valid,
    true,
  );
  assert.equal(
    validateStaffSessionPayload({ ...baseValidSession, office: 'INVALID_OFFICE' }).valid,
    false,
  );

  assert.equal(
    validatePaginatedPayload({ items: [{ id: 1 }], page: 0, pageSize: 10, total: 1 }).valid,
    true,
  );
  assert.equal(
    validatePaginatedPayload({ items: 'not-array', page: 0, pageSize: 10, total: 1 }).valid,
    false,
  );
  assert.equal(
    validatePaginatedPayload({ items: [], page: -1, pageSize: 10, total: 0 }).valid,
    false,
  );
  assert.equal(
    validatePaginatedPayload({ items: [{ id: 1 }, { id: 2 }], page: 0, pageSize: 10, total: 1 }).valid,
    false,
  );

  // Request context validation rejects negative/float revision and empty idempotency key
  assert.equal(validateRequestContext({ expectedRevision: -1 }).valid, false);
  assert.equal(validateRequestContext({ expectedRevision: 1.5 }).valid, false);
  assert.equal(validateRequestContext({ idempotencyKey: '   ' }).valid, false);
  assert.equal(validateRequestContext({ expectedRevision: 3, idempotencyKey: 'idem-ok' }).valid, true);

  // Unexpected HTTP 204 rejected on payload-returning GET endpoints
  const originalFetch = globalThis.fetch;
  setAuthTokenProvider(() => 'bearer-strict-token');
  try {
    globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;
    await assert.rejects(
      () =>
        executeConnectedRequest({
          operationId: 'A78',
          method: 'GET',
          path: '/session/access',
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_ENVELOPE',
    );
  } finally {
    globalThis.fetch = originalFetch;
    setAuthTokenProvider(() => null);
  }
});

test('V1.4 Task 03 & Task 05: canonical HTTP 401/403/404/409/422/429/5xx codes localize cleanly in EN, BN, and SR without raw leaks', () => {
  assert.equal(normalizeHttpErrorCode(401), 'UNAUTHENTICATED');
  assert.equal(normalizeHttpErrorCode(403), 'FORBIDDEN');
  assert.equal(normalizeHttpErrorCode(404), 'NOT_FOUND');
  assert.equal(normalizeHttpErrorCode(409), 'REVISION_CONFLICT');
  assert.equal(normalizeHttpErrorCode(422), 'VALIDATION_ERROR');
  assert.equal(normalizeHttpErrorCode(429), 'RATE_LIMITED');
  assert.equal(normalizeHttpErrorCode(503), 'SERVER_ERROR');

  const dicts = {
    en: (k: TranslationKey) => EN_TRANSLATIONS[k],
    'bn-BD': (k: TranslationKey) => BN_BD_TRANSLATIONS[k],
    'sr-Cyrl-RS': (k: TranslationKey) => SR_CYRL_RS_TRANSLATIONS[k],
  };

  const statuses = [401, 403, 404, 409, 422, 429, 500] as const;
  for (const status of statuses) {
    const apiErr = new OwbdApiError({
      operationId: 'A21',
      status,
      code: normalizeHttpErrorCode(status),
      message: 'TypeError: internal stack trace',
    });
    for (const [locale, t] of Object.entries(dicts)) {
      const resolved = resolveLocalizedErrorMessage(apiErr, t);
      assert.ok(resolved.trim().length > 8, `Empty localized error for ${status} in ${locale}`);
      assert.equal(
        /TypeError|stack trace|HTTP_500/i.test(resolved),
        false,
        `Raw technical error leaked for ${status} in ${locale}: ${resolved}`,
      );
      if (locale === 'bn-BD') {
        assert.match(resolved, /[\u0980-\u09FF]/, `Expected Bengali script for ${status}`);
      }
      if (locale === 'sr-Cyrl-RS') {
        assert.match(resolved, /[\u0400-\u04FF]/, `Expected Serbian Cyrillic script for ${status}`);
      }
    }
  }

  // Raw JS Error fallback must never leak error.message directly
  const rawJsErr = new TypeError("Cannot read properties of undefined (reading 'foo')");
  for (const t of Object.values(dicts)) {
    const resolved = resolveLocalizedErrorMessage(rawJsErr, t);
    assert.equal(resolved.includes('Cannot read properties'), false);
  }
});

test('V1.5 Fixes 04 & 05: null payload rejection and zero arbitrary backend detail appending on localized errors', () => {
  // Reject explicit null data payloads when data is required
  assert.equal(
    validateApiEnvelope(
      {
        meta: {
          contractVersion: '1.1',
          requestId: '12345678-1234-4234-8234-123456789abc',
          serverTime: '2026-12-13T10:00:00Z',
        },
        data: null,
      },
      'A74',
    ).valid,
    false,
  );
  assert.equal(
    validateApiEnvelope(
      {
        ok: true,
        operationId: 'A78',
        requestId: 'req-null',
        timestamp: '2026-12-13T10:00:00Z',
        data: null,
      },
      'A78',
    ).valid,
    false,
  );
  assert.equal(
    validateStaffSessionPayload({ ...baseValidSession, authorizedRoles: ['UNKNOWN_ROLE' as never] }).valid,
    false,
  );
  assert.equal(
    validateStaffSessionPayload({ ...baseValidSession, authorizedWorkspaces: [] }).valid,
    false,
  );

  const dicts = {
    en: (k: TranslationKey) => EN_TRANSLATIONS[k],
    'bn-BD': (k: TranslationKey) => BN_BD_TRANSLATIONS[k],
    'sr-Cyrl-RS': (k: TranslationKey) => SR_CYRL_RS_TRANSLATIONS[k],
  };

  const apiErrWithRawDetails = new OwbdApiError({
    operationId: 'A02',
    status: 422,
    code: 'VALIDATION_FAILED',
    message: 'Arbitrary server English message',
    details: [
      {
        field: 'F-0017',
        code: 'REQUIRED',
        message: 'Arbitrary unlocalized backend detail string XYZ',
      },
      {
        field: 'F-0260',
        code: 'INVALID_FILE_TYPE',
        message: 'Raw server MIME rejection detail',
      },
    ],
  });

  for (const [locale, t] of Object.entries(dicts)) {
    const resolved = resolveLocalizedErrorMessage(apiErrWithRawDetails, t);
    assert.equal(resolved, t('errorValidationFailed'));
    assert.equal(
      resolved.includes('Arbitrary unlocalized backend detail string XYZ'),
      false,
      `resolveLocalizedErrorMessage must not append raw backend detail in ${locale}`,
    );

    const fieldErrors = resolveLocalizedFieldErrors(apiErrWithRawDetails, t);
    assert.equal(fieldErrors.length, 2);
    assert.equal(fieldErrors[0].field, 'F-0017');
    assert.equal(fieldErrors[0].message, t('docMissingRequired'));
    assert.equal(fieldErrors[1].field, 'F-0260');
    assert.equal(fieldErrors[1].message, t('docInvalidTypeError'));
    assert.equal(fieldErrors[0].message.includes('Arbitrary unlocalized'), false);
  }
});



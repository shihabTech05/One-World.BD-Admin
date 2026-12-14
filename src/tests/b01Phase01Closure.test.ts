import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseManagedProviderTokenPayload,
  refreshSupabaseSession,
  revokeSupabaseProviderSession,
  signInWithSupabasePassword,
  verifyProviderIdentityBinding,
} from '../features/authentication/managedAuthAdapter';
import {
  createCrossTabAuthSync,
  parseCrossTabAuthEvent,
} from '../features/authentication/crossTabSync';
import {
  isNonStaffIdentityRecord,
  validateAuthenticatedStaffSession,
} from '../features/authentication/sessionSecurity';
import {
  isValidAuditActivityItem,
  isValidEscalationTaskItem,
  isValidQueueCaseItem,
  validateFileGrantPayload,
  validateStaffSessionPayload,
  validateUploadStagePayload,
} from '../api/client/runtimeValidation';
import {
  executeConnectedRequest,
  OwbdApiError,
  redactDiagnosticText,
  resetApiClientRuntimeStateForTests,
  setAuthTokenProvider,
  setWorkspaceContextProvider,
} from '../api/client/apiClient';
import { adminApi } from '../api/endpoints/adminApi';
import {
  resolveAppEnvironment,
  setRuntimeEnvironmentOverrideForTests,
} from '../app/configuration/env';
import { formatStatusLabel } from '../utilities/formatters';
import type { OfficeCode, StaffRole, StaffSession } from '../api/contracts/types';

function makeMeta(requestId: string) {
  return {
    contractVersion: '1.1',
    requestId,
    serverTime: new Date().toISOString(),
  };
}

function makeSession(overrides: Partial<StaffSession> = {}): StaffSession {
  return {
    staffId: 'STF-P01-01',
    employeeId: 'OWBD-BD-01',
    authSubjectId: 'sub-uid-bd-01',
    fullName: 'Farhana Rahman',
    email: 'farhana.lead@oneworld.bd',
    activeRole: 'BD_LEAD',
    office: 'BD',
    authorizedRoles: ['BD_LEAD', 'BD_REVIEWER', 'RS_LEAD'],
    authorizedWorkspaces: ['bangladesh', 'serbia'],
    sessionId: 'SES-P01-01',
    accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.phase01-valid-bearer-token.signature',
    refreshToken: 'refresh-tok-phase01-001',
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    status: 'ACTIVE',
    ...overrides,
  };
}

function makeJwtWithRole(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ role, iss: 'supabase' })).toString('base64url');
  return `${header}.${payload}.fakesignature`;
}

test('Task 01/02: env rejects private sb_secret_ and service_role keys in browser configuration', () => {
  const withSecret = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
    VITE_OWBD_SUPABASE_ANON_KEY: 'sb_secret_never_allow_in_browser',
  });
  assert.equal(withSecret.configurationErrorCode, 'FORBIDDEN_PRIVATE_KEY');
  assert.ok(withSecret.configurationError);

  const withServiceRoleJwt = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
    VITE_OWBD_SUPABASE_ANON_KEY: makeJwtWithRole('service_role'),
  });
  assert.equal(withServiceRoleJwt.configurationErrorCode, 'FORBIDDEN_PRIVATE_KEY');

  const withPublicAnonJwt = resolveAppEnvironment({
    PROD: true,
    VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
    VITE_OWBD_SUPABASE_ANON_KEY: makeJwtWithRole('anon'),
  });
  assert.equal(withPublicAnonJwt.configurationErrorCode, null);
  assert.equal(withPublicAnonJwt.supabaseUrl, 'https://kxnwyeqyutuedowmrjll.supabase.co');
  assert.ok(withPublicAnonJwt.supabaseAnonKey);
});

test('Task 02: managedAuthAdapter parses provider payload without trusting user_metadata/app_metadata roles', () => {
  const parsed = parseManagedProviderTokenPayload(
    {
      access_token: 'eyJhbGciOiJIUzI1NiJ9.managed-token.sig',
      refresh_token: 'rt-managed-01',
      expires_in: 3600,
      user: {
        id: 'sub-uid-bd-01',
        email: 'Farhana.Lead@OneWorld.BD',
        user_metadata: { role: 'SUPER_ADMIN', authorizedWorkspaces: ['administration'] },
        app_metadata: { role: 'SUPER_ADMIN' },
      },
    },
    'A74',
  );

  assert.equal(parsed.providerUserId, 'sub-uid-bd-01');
  assert.equal(parsed.providerEmail, 'farhana.lead@oneworld.bd');
  assert.equal(parsed.refreshToken, 'rt-managed-01');
  assert.equal('role' in parsed, false);
  assert.equal('authorizedWorkspaces' in parsed, false);

  assert.equal(
    verifyProviderIdentityBinding(parsed, {
      authSubjectId: 'sub-uid-bd-01',
      email: 'farhana.lead@oneworld.bd',
    }).valid,
    true,
  );
  assert.deepEqual(
    verifyProviderIdentityBinding(parsed, {
      authSubjectId: 'sub-uid-other-person',
      email: 'farhana.lead@oneworld.bd',
    }),
    { valid: false, code: 'IDENTITY_MISMATCH' },
  );
  assert.deepEqual(
    verifyProviderIdentityBinding(parsed, {
      authSubjectId: 'sub-uid-bd-01',
      email: 'spoofed@oneworld.bd',
    }),
    { valid: false, code: 'IDENTITY_MISMATCH' },
  );
});

test('Task 02 & Task 06: loginStaff with managed Supabase auth binds identity, rejects mismatch + revokes provider, and logout revokes both A77 + provider', async () => {
  const originalFetch = globalThis.fetch;
  const anonKey = makeJwtWithRole('anon');

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: true,
        VITE_OWBD_DATA_MODE: 'connected',
        VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
        VITE_OWBD_SUPABASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co',
        VITE_OWBD_SUPABASE_ANON_KEY: anonKey,
      }),
    );

    // 1. Happy path: Supabase password grant -> A78 /session/access -> bound StaffSession
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      calls.push(url);
      if (url.includes('/auth/v1/token?grant_type=password')) {
        const headers = new Headers(init?.headers);
        assert.equal(headers.get('apikey'), anonKey);
        return new Response(
          JSON.stringify({
            access_token: 'eyJhbGciOiJIUzI1NiJ9.managed-access-01.sig',
            refresh_token: 'rt-managed-01',
            expires_in: 3600,
            user: { id: 'sub-uid-bd-01', email: 'farhana.lead@oneworld.bd' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/session/access')) {
        return new Response(
          JSON.stringify({
            meta: makeMeta('12345678-1234-4234-8234-123456789aa1'),
            data: makeSession({
              accessToken: undefined,
              authSubjectId: 'sub-uid-bd-01',
            }),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    const loginRes = await adminApi.loginStaff('farhana.lead@oneworld.bd', 'StrongPass#123');
    assert.equal(loginRes.ok, true);
    assert.equal(loginRes.data?.accessToken, 'eyJhbGciOiJIUzI1NiJ9.managed-access-01.sig');
    assert.equal(loginRes.data?.refreshToken, 'rt-managed-01');
    assert.equal(calls.length, 2);

    // 2. Identity mismatch during login -> rejects with IDENTITY_MISMATCH and immediately revokes provider token
    let providerRevokedOnMismatch = false;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/v1/token?grant_type=password')) {
        return new Response(
          JSON.stringify({
            access_token: 'eyJhbGciOiJIUzI1NiJ9.mismatch-token.sig',
            expires_in: 3600,
            user: { id: 'sub-uid-attacker', email: 'attacker@oneworld.bd' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/session/access')) {
        return new Response(
          JSON.stringify({
            meta: makeMeta('12345678-1234-4234-8234-123456789aa2'),
            data: makeSession({ authSubjectId: 'sub-uid-victim' }),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/auth/v1/logout?scope=local')) {
        providerRevokedOnMismatch = true;
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    await assert.rejects(
      () => adminApi.loginStaff('attacker@oneworld.bd', 'Pass#123'),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'IDENTITY_MISMATCH',
    );
    assert.equal(providerRevokedOnMismatch, true);

    // 3. Logout must attempt provider logout even when A77 fails, and must NOT report signedOut=true if A77 fails
    let providerLogoutCalled = false;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/session/revoke-file-grants')) {
        return new Response(
          JSON.stringify({
            meta: makeMeta('12345678-1234-4234-8234-123456789aa3'),
            error: {
              code: 'SERVER_ERROR',
              messageKey: 'SERVER_ERROR',
              retryable: true,
            },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/auth/v1/logout?scope=local')) {
        providerLogoutCalled = true;
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    await assert.rejects(
      () => adminApi.logoutStaff(makeSession()),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'SERVER_ERROR',
    );
    assert.equal(providerLogoutCalled, true);

    // 4. Direct helper checks for refreshSupabaseSession & revokeSupabaseProviderSession
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/v1/token?grant_type=refresh_token')) {
        return new Response(
          JSON.stringify({
            access_token: 'eyJhbGciOiJIUzI1NiJ9.refreshed-token.sig',
            refresh_token: 'rt-managed-02',
            expires_in: 3600,
            user: { id: 'sub-uid-bd-01', email: 'farhana.lead@oneworld.bd' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/auth/v1/logout?scope=local')) {
        return new Response(null, { status: 204 });
      }
      if (url.includes('/auth/v1/token?grant_type=password')) {
        return new Response(
          JSON.stringify({ error: 'invalid_grant', error_code: 'invalid_credentials' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    const refreshed = await refreshSupabaseSession({
      supabaseUrl: 'https://kxnwyeqyutuedowmrjll.supabase.co',
      supabaseAnonKey: anonKey,
      refreshToken: 'rt-managed-01',
    });
    assert.equal(refreshed.accessToken, 'eyJhbGciOiJIUzI1NiJ9.refreshed-token.sig');
    assert.equal(refreshed.refreshToken, 'rt-managed-02');

    const revoked = await revokeSupabaseProviderSession({
      supabaseUrl: 'https://kxnwyeqyutuedowmrjll.supabase.co',
      supabaseAnonKey: anonKey,
      accessToken: refreshed.accessToken,
    });
    assert.equal(revoked.revoked, true);

    await assert.rejects(
      () =>
        signInWithSupabasePassword({
          supabaseUrl: 'https://kxnwyeqyutuedowmrjll.supabase.co',
          supabaseAnonKey: anonKey,
          email: 'bad@oneworld.bd',
          password: 'wrong',
        }),
      (err: unknown) => err instanceof OwbdApiError && err.code === 'INVALID_CREDENTIALS',
    );
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

test('Task 02/03/04: Citizen/non-staff identities and unbacked workspaces are strictly rejected', () => {
  assert.equal(isNonStaffIdentityRecord({ userType: 'CITIZEN' }), true);
  assert.equal(isNonStaffIdentityRecord({ accountType: 'applicant' }), true);
  assert.equal(isNonStaffIdentityRecord({ portalScope: 'COMPANY' }), true);
  assert.equal(isNonStaffIdentityRecord({ actorType: 'STAFF' }), false);

  const citizenSession = {
    ...makeSession(),
    userType: 'CITIZEN',
  } as unknown as StaffSession;

  assert.equal(validateStaffSessionPayload(citizenSession).valid, false);
  assert.deepEqual(validateAuthenticatedStaffSession(citizenSession), {
    valid: false,
    failureCode: 'CITIZEN_IDENTITY_FORBIDDEN',
  });

  // Workspace not backed by authorizedRoles must fail closed
  const unbackedWorkspaceSession = makeSession({
    activeRole: 'BD_REVIEWER',
    office: 'BD',
    authorizedRoles: ['BD_REVIEWER'],
    authorizedWorkspaces: ['bangladesh', 'administration'],
  });
  assert.deepEqual(validateAuthenticatedStaffSession(unbackedWorkspaceSession), {
    valid: false,
    failureCode: 'WORKSPACE_NOT_AUTHORIZED',
  });
});

test('Task 04: operation-specific validators reject malformed upload, file-grant, queue, audit, and escalation payloads', () => {
  assert.equal(validateUploadStagePayload({ stageId: 'STG-001' }).valid, true);
  assert.equal(validateUploadStagePayload({ documentId: 'DOC-1' }).valid, false);

  assert.equal(
    validateFileGrantPayload({
      opaqueToken: 'grant-opaque-001',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }).valid,
    true,
  );
  assert.equal(validateFileGrantPayload({ opaqueToken: '', expiresAt: 'invalid' }).valid, false);

  assert.equal(
    isValidQueueCaseItem({
      caseId: 'BD-CASE-1',
      referenceNumber: 'OWBD-2026-0001',
      revision: 1,
    }),
    true,
  );
  assert.equal(isValidQueueCaseItem({ caseId: 'BD-CASE-1', revision: -1 }), false);

  assert.equal(
    isValidAuditActivityItem({
      activityId: 'AUD-1',
      timestamp: new Date().toISOString(),
      action: 'STATUS_CHANGE',
      category: 'REVIEW',
    }),
    true,
  );
  assert.equal(isValidAuditActivityItem({ activityId: 'AUD-1' }), false);

  assert.equal(
    isValidEscalationTaskItem({
      taskId: 'ESC-1',
      caseId: 'RS-CASE-1',
      ageDays: 32,
      revision: 1,
    }),
    true,
  );
  assert.equal(isValidEscalationTaskItem({ taskId: 'ESC-1', caseId: 'RS-1', ageDays: -1, revision: 1 }), false);
});

test('Task 03 & Task 04: apiClient attaches X-OWBD-Context and apikey headers, redacts secrets, and isolates concurrent mutations across workspace/session/validator scopes', async () => {
  const originalFetch = globalThis.fetch;
  const anonKey = makeJwtWithRole('anon');

  try {
    setRuntimeEnvironmentOverrideForTests(
      resolveAppEnvironment({
        PROD: true,
        VITE_OWBD_DATA_MODE: 'connected',
        VITE_OWBD_API_BASE_URL: 'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
        VITE_OWBD_SUPABASE_ANON_KEY: anonKey,
      }),
    );

    const capturedHeaders: Array<{ context: string | null; apikey: string | null }> = [];
    const resolvers: Array<() => void> = [];

    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      capturedHeaders.push({
        context: headers.get('X-OWBD-Context'),
        apikey: headers.get('apikey'),
      });
      await new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
      return new Response(
        JSON.stringify({
          meta: makeMeta(`12345678-1234-4234-8234-12345678900${capturedHeaders.length}`),
          data: { updated: true },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    setAuthTokenProvider(() => 'eyJhbGciOiJIUzI1NiJ9.token-alpha.sig');
    setWorkspaceContextProvider(() => ({
      workspace: 'bangladesh',
      role: 'BD_LEAD',
      office: 'BD',
      sessionId: 'SES-ALPHA',
    }));

    const p1 = executeConnectedRequest<{ updated: boolean }>({
      operationId: 'A47',
      method: 'POST',
      path: '/reports/rep-1/release',
      body: { reason: 'Verified release' },
      expectedRevision: 1,
      idempotencyKey: 'idem-same-key',
      responseValidator: (raw) => ({ valid: true, data: raw as { updated: boolean } }),
    });

    // Switch active workspace context for the same actor/token -> MUST NOT coalesce with p1
    setWorkspaceContextProvider(() => ({
      workspace: 'serbia',
      role: 'RS_LEAD',
      office: 'RS',
      sessionId: 'SES-BETA',
    }));

    const p2 = executeConnectedRequest<{ updated: boolean }>({
      operationId: 'A47',
      method: 'POST',
      path: '/reports/rep-1/release',
      body: { reason: 'Verified release' },
      expectedRevision: 1,
      idempotencyKey: 'idem-same-key',
      responseValidator: (raw) => ({ valid: true, data: raw as { updated: boolean } }),
    });

    await new Promise((r) => setTimeout(r, 10));
    assert.equal(capturedHeaders.length, 2);
    assert.equal(capturedHeaders[0]?.context, 'admin:bangladesh:BD:BD_LEAD');
    assert.equal(capturedHeaders[0]?.apikey, anonKey);
    assert.equal(capturedHeaders[1]?.context, 'admin:serbia:RS:RS_LEAD');

    for (const resolve of resolvers) resolve();
    await Promise.all([p1, p2]);

    const redacted = redactDiagnosticText(
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.secret.sig apikey=sb_publishable_123 refresh_token=rt_secret_456',
    );
    assert.equal(redacted.includes('eyJhbGciOiJIUzI1NiJ9'), false);
    assert.equal(redacted.includes('sb_publishable_123'), false);
    assert.equal(redacted.includes('rt_secret_456'), false);
  } finally {
    globalThis.fetch = originalFetch;
    setRuntimeEnvironmentOverrideForTests(null);
    resetApiClientRuntimeStateForTests();
  }
});

test('Task 06: crossTabSync validates non-secret events strictly and ignores own-tab echoes', () => {
  const validLogout = parseCrossTabAuthEvent({
    type: 'SIGNED_OUT',
    originTabId: 'tab-a',
    timestamp: Date.now(),
    reason: 'USER_LOGOUT',
  });
  assert.equal(validLogout?.type, 'SIGNED_OUT');

  const validWorkspace = parseCrossTabAuthEvent({
    type: 'WORKSPACE_CHANGED',
    originTabId: 'tab-a',
    timestamp: Date.now(),
    staffId: 'STF-1',
    workspace: 'serbia',
  });
  assert.equal(validWorkspace?.type, 'WORKSPACE_CHANGED');

  assert.equal(
    parseCrossTabAuthEvent({
      type: 'WORKSPACE_CHANGED',
      originTabId: 'tab-a',
      timestamp: Date.now(),
      staffId: 'STF-1',
      workspace: 'invalid-workspace',
    }),
    null,
  );
  assert.equal(
    parseCrossTabAuthEvent({
      type: 'UNKNOWN_EVENT',
      originTabId: 'tab-a',
      timestamp: Date.now(),
    }),
    null,
  );

  const sync = createCrossTabAuthSync();
  let receivedOwnEcho = false;
  const unsub = sync.subscribe(() => {
    receivedOwnEcho = true;
  });
  sync.publish({ type: 'SIGNED_OUT', reason: 'USER_LOGOUT' });
  assert.equal(receivedOwnEcho, false);
  unsub();
  sync.close();
});

test('Task 08: all 9 StaffRole and 3 OfficeCode labels render localized in EN, bn-BD, and sr-Cyrl-RS', () => {
  const roles: StaffRole[] = [
    'BD_INTAKE',
    'BD_REVIEWER',
    'BD_LEAD',
    'RS_INTAKE',
    'RS_LEAD',
    'RS_INSPECTOR',
    'RS_DECIDER',
    'RS_RELEASER',
    'SUPER_ADMIN',
  ];
  const offices: OfficeCode[] = ['BD', 'RS', 'GLOBAL'];

  for (const code of [...roles, ...offices]) {
    const en = formatStatusLabel(code, 'en');
    const bn = formatStatusLabel(code, 'bn-BD');
    const sr = formatStatusLabel(code, 'sr-Cyrl-RS');

    assert.equal(en.includes('_'), false, `EN label for ${code} must not contain raw enum underscores`);
    assert.match(bn, /[\u0980-\u09FF]/, `bn-BD label for ${code} must contain Bengali script`);
    assert.match(sr, /[\u0400-\u04FF]/, `sr-Cyrl-RS label for ${code} must contain Cyrillic script`);
  }
});

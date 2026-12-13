import test from 'node:test';
import assert from 'node:assert/strict';
import { validateApiEnvelope } from '../api/client/runtimeValidation';
import { executeConnectedRequest, setAuthTokenProvider } from '../api/client/apiClient';

const meta = {
  contractVersion: '1.1',
  requestId: '12345678-1234-4234-8234-123456789abc',
  serverTime: '2026-12-13T10:00:00Z',
};

test('ADM-09 canonical FINAL R3 envelopes preserve the server request ID and clock', () => {
  const success = validateApiEnvelope<{ items: unknown[] }>({ meta, data: { items: [] } }, 'A21');
  assert.equal(success.valid, true);
  assert.equal(success.envelope?.ok, true);
  assert.equal(success.envelope?.requestId, meta.requestId);
  assert.equal(success.envelope?.timestamp, meta.serverTime);
  assert.deepEqual(success.envelope?.data, { items: [] });
  const failure = validateApiEnvelope({ meta, error: { code: 'VALIDATION_FAILED', messageKey: 'VALIDATION_FAILED', retryable: false, fieldErrors: [{ fieldId: 'F-0017', key: 'required' }] } }, 'A02');
  assert.equal(failure.valid, true);
  assert.equal(failure.envelope?.ok, false);
  assert.equal(failure.envelope?.error?.details?.[0].field, 'F-0017');
  for (const malformed of [
    { meta, data: {}, error: {} },
    { meta },
    { meta: { ...meta, contractVersion: 'unsupported' }, data: {} },
    { meta: { ...meta, requestId: '' }, data: {} },
    { meta: { ...meta, serverTime: 'invalid' }, data: {} },
    { meta, error: { code: 'FAIL', messageKey: 'FAIL', fieldErrors: [null], retryable: false } },
    { ok: true, data: {} },
    { ok: true, operationId: 'A22', requestId: 'r1', timestamp: meta.serverTime, data: {} },
  ]) assert.equal(validateApiEnvelope(malformed, 'A21').valid, false);
});

test('ADM-02/04: changed payloads and separate actors do not share a mutation result', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  setAuthTokenProvider(() => 'synthetic-a');
  try {
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      calls++;
      const actor = new Headers(init?.headers).get('Authorization');
      const body = init?.body;
      await new Promise(resolve => setTimeout(resolve, 10));
      return new Response(JSON.stringify({ meta, data: { actor, body } }), { status: 200 });
    }) as typeof fetch;
    const common = { operationId: 'A47', method: 'POST' as const, path: '/reports/rep-1/release', expectedRevision: 1, idempotencyKey: 'synthetic-key' };
    const [a, b] = await Promise.all([
      executeConnectedRequest({ ...common, body: { reason: 'one' } }),
      executeConnectedRequest({ ...common, body: { reason: 'two' } }),
    ]);
    assert.equal(calls, 2);
    assert.notDeepEqual(a.data, b.data);
    await Promise.all([
      executeConnectedRequest({ ...common, accessToken: 'synthetic-a', body: { reason: 'one' } }),
      executeConnectedRequest({ ...common, accessToken: 'synthetic-b', body: { reason: 'one' } }),
    ]);
    assert.equal(calls, 4);
    await Promise.all([
      executeConnectedRequest({ ...common, body: { reason: 'one' } }),
      executeConnectedRequest({ ...common, body: { reason: 'one' } }),
    ]);
    assert.equal(calls, 5, 'identical same-session mutations may still share one request');

    // Different expectedRevision or operationId must never coalesce
    await Promise.all([
      executeConnectedRequest({ ...common, expectedRevision: 1, body: { reason: 'same' } }),
      executeConnectedRequest({ ...common, expectedRevision: 2, body: { reason: 'same' } }),
      executeConnectedRequest({
        operationId: 'A48',
        method: 'POST',
        path: '/reports/rep-1/withdraw',
        expectedRevision: 1,
        idempotencyKey: 'synthetic-key',
        body: { reason: 'same' },
      }),
    ]);
    assert.equal(calls, 8);
  } finally { globalThis.fetch = originalFetch; setAuthTokenProvider(() => null); }
});

test('Fix 03: in-flight mutation keys never expose raw bearer tokens and isolate auth context & public requests', async () => {
  const originalFetch = globalThis.fetch;
  const originalMapSet = Map.prototype.set;
  const recordedKeys: string[] = [];
  const authHeadersSeen: Array<string | null> = [];
  let calls = 0;

  setAuthTokenProvider(() => 'secret-bearer-token-alpha-991');

  Map.prototype.set = function <K, V>(this: Map<K, V>, key: K, value: V) {
    if (typeof key === 'string' && key.includes(':A74:')) {
      recordedKeys.push(key);
    }
    return originalMapSet.call(this, key, value) as Map<K, V>;
  };

  try {
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      calls += 1;
      authHeadersSeen.push(new Headers(init?.headers).get('Authorization'));
      await new Promise((resolve) => setTimeout(resolve, 15));
      return new Response(
        JSON.stringify({ meta, data: { ok: true, calls } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    await Promise.all([
      executeConnectedRequest({
        operationId: 'A74',
        method: 'POST',
        path: '/auth/staff/sign-in',
        requiresAuth: false,
        body: { email: 'staff@oneworldbd.test', password: 'password123' },
      }),
      executeConnectedRequest({
        operationId: 'A74',
        method: 'POST',
        path: '/auth/staff/sign-in',
        requiresAuth: true,
        accessToken: 'secret-bearer-token-alpha-991',
        body: { email: 'staff@oneworldbd.test', password: 'password123' },
      }),
    ]);

    assert.equal(calls, 2, 'requiresAuth: false and requiresAuth: true must never coalesce');
    assert.deepEqual(
      authHeadersSeen.slice().sort(),
      ['Bearer secret-bearer-token-alpha-991', null].sort(),
      'public requiresAuth: false request must not inherit registered session bearer token',
    );
    assert.ok(recordedKeys.length >= 2);
    for (const key of recordedKeys) {
      assert.equal(
        key.includes('secret-bearer-token-alpha-991'),
        false,
        `Raw bearer token leaked into inFlightMutations key: ${key}`,
      );
    }
  } finally {
    Map.prototype.set = originalMapSet;
    globalThis.fetch = originalFetch;
    setAuthTokenProvider(() => null);
  }
});


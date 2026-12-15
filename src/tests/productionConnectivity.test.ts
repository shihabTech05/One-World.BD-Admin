import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runReleaseGate, APPROVED_SUPABASE_HOST } from '../../scripts/release-gate.mjs';
const base = `https://${APPROVED_SUPABASE_HOST}/functions/v1/owbd-api`;
const help = `${base}/help?locale=EN`;
const envelope = () => Response.json({ data: { items: [] }, meta: { contractVersion: '1.1', requestId: 'a61-regression', serverTime: new Date().toISOString() } });
async function withGate(fn: (rootDir: string) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owbd-a61-'));
  try {
    fs.writeFileSync(path.join(dir, 'bun.lock'), '# test lock\n');
    fs.mkdirSync(path.join(dir, 'dist'));
    fs.writeFileSync(path.join(dir, 'dist', 'index.html'), '<!doctype html>');
    await fn(dir);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
test('D22 uses canonical A61 GET; root 404 is not a valid probe target', async () => withGate(async rootDir => {
  const calls: string[] = [];
  const result = await runReleaseGate({rootDir, env: {VITE_OWBD_API_BASE_URL: base}, fetchImpl: async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push(String(url)); assert.equal(init?.method, 'GET'); assert.equal(init?.redirect, 'error');
    return String(url) === help ? envelope() : new Response(null, {status: 404});
  }});
  assert.deepEqual(calls, [help]); assert.equal(result.passed, true);
}));
test('D22 still rejects unavailable A61 and D10 still requires hosted evidence', async () => withGate(async rootDir => {
  const env = {VITE_OWBD_API_BASE_URL: base};
  const absent = await runReleaseGate({rootDir, env, fetchImpl: async () => new Response(null,{status:404})});
  assert.equal(absent.passed, false);
  assert.ok(absent.failures.some((s: string) => s.includes('HTTP 404')));
  const uncertified = await runReleaseGate({rootDir, env, fetchImpl: async () => envelope(), requireHostedAcceptance: true});
  assert.equal(uncertified.passed, false);
  assert.ok(uncertified.failures.some((s: string) => s.includes('HOSTED_ACCEPTANCE_BLOCKED')));
}));
test('D24 rejects candidate endpoint before any network request', async () => withGate(async rootDir => {
  let calls = 0;
  const result = await runReleaseGate({rootDir, env: {VITE_OWBD_API_BASE_URL: `${base}-candidate`}, fetchImpl: async () => {calls++; return envelope();}});
  assert.equal(result.passed, false); assert.equal(calls, 0);
}));

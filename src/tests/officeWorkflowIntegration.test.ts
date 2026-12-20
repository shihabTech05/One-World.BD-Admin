import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOfficeApiClient, type OfficeView } from '../api/office/office-client.mjs';
import { createAdminOfficeAdapter } from '../api/office/admin-office-adapter.mjs';
import { officeCommandKey, officeUploadKey, requireOfficeView } from '../api/office/officeWorkflow';

const id = (n: number) => '550e8400-e29b-41d4-a716-' + String(n).padStart(12, '0');
const view: OfficeView = {
  caseId: id(1), companyId: id(2), profileVersionId: id(3), applicationVersionId: id(4),
  inspectionId: id(5), stage: 'LEGAL', revision: 4, previewDigest: 'a'.repeat(64), allowedActions: ['N02', 'N03'],
};
const meta = { contractVersion: '1.1', requestId: id(6), serverTime: '2026-12-21T00:00:00Z' };

test('office actions require the exact visible case, revision and permission', () => {
  assert.equal(requireOfficeView(view, id(1), 4, 'N02'), view);
  for (const [caseId, revision, action] of [[id(9), 4, 'N02'], [id(1), 5, 'N02'], [id(1), 4, 'N08']] as const)
    assert.throws(() => requireOfficeView(view, caseId, revision, action));
  assert.throws(() => requireOfficeView(undefined, id(1), 4, 'N02'));
});

test('retry keys remain stable for the same action and isolate sessions and files', () => {
  const file = new File(['%PDF-1.7'], 'legal.pdf', { type: 'application/pdf' });
  assert.equal(officeUploadKey(file), officeUploadKey(file));
  assert.notEqual(officeUploadKey(file), officeUploadKey(new File([file], 'other.pdf')));
  const a = officeCommandKey('session-a', 'N02', view, ['summary']);
  assert.equal(a, officeCommandKey('session-a', 'N02', view, ['summary']));
  assert.notEqual(a, officeCommandKey('session-b', 'N02', view, ['summary']));
  assert.notEqual(a, officeCommandKey('session-a', 'N02', view, ['changed']));
});

test('office adapter sends selected bytes before a revision-bound draft command', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input); calls.push({ url, init });
    return Response.json({ data: url.includes('/files/') ? { fileId: id(7) } : { caseId: id(1), revision: 5 }, meta });
  };
  const client = createOfficeApiClient({ url: 'https://example.invalid', publicKey: 'public',
    getAccessToken: async () => 'managed-token', fetchImpl });
  const adapter = createAdminOfficeAdapter(client);
  const file = new File(['%PDF-1.7 synthetic'], 'legal.pdf', { type: 'application/pdf' });
  await adapter.saveLegalDraft({ caseId: id(1), view, requestKey: id(8), uploadKeys: { english: id(9) },
    files: { english: file }, text: { enSummary: 'English summary', srSummary: 'Serbian summary' } });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init?.body, file);
  assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, 'Bearer managed-token');
  assert.match((calls[0].init?.headers as Record<string, string>)['X-OWBD-SHA256'], /^[0-9a-f]{64}$/);
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { expectedVersion: 4, requestKey: id(8),
    fields: { enSummary: 'English summary', srSummary: 'Serbian summary', english: id(7) } });
});

test('office transport rejects unauthenticated requests before network and validates queue roles', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => { calls++; return Response.json({ data: {}, meta }); };
  const client = createOfficeApiClient({ url: 'https://example.invalid', publicKey: 'public',
    getAccessToken: async () => null, fetchImpl });
  await assert.rejects(async () => client.legalView(id(1), 'EN'), /UNAUTHENTICATED/);
  assert.throws(() => client.queue('SUPER_ADMIN' as never));
  assert.equal(calls, 0);
});

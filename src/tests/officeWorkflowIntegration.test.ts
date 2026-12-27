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

test('office assignment commands bind the selected duty, case, and revision to the managed session', async () => {
  const calls: {url:string;init?:RequestInit}[]=[];
  const client=createOfficeApiClient({url:'https://example.invalid',publicKey:'public',getAccessToken:async()=> 'managed-token',
    fetchImpl:async(input,init)=>{calls.push({url:String(input),init});return Response.json({data:{},meta});}});
  await client.leadCases({after:id(2),search:'Case'});
  assert.match(calls[0].url,/\/office\/lead-cases\?after=.*&search=Case$/);
  await client.assignmentDirectory(id(1),'RS_LEGAL');
  assert.ok(calls[1].url.endsWith('/office/cases/'+id(1)+'/assignments/RS_LEGAL'));
  const payload={expectedRevision:4,requestKey:id(3),officerId:id(4),reason:'Workload reassignment',priorId:id(5),priorRevision:2};
  await client.changeAssignment(id(1),'RS_LEGAL',payload);
  assert.equal(calls[2].init?.method,'POST');
  assert.equal((calls[2].init?.headers as Record<string,string>).Authorization,'Bearer managed-token');
  assert.deepEqual(JSON.parse(String(calls[2].init?.body)),payload);
  assert.throws(()=>client.assignmentDirectory(id(1),'SUPER_ADMIN' as never));
  assert.throws(()=>client.assignmentDirectory('invalid','RS_LEGAL'));
});

test('escalation commands use the managed session and reject unsupported modes',async()=>{
  const calls:{url:string;init?:RequestInit}[]=[];
  const client=createOfficeApiClient({url:'https://example.invalid',publicKey:'public',getAccessToken:async()=> 'managed-token',
    fetchImpl:async(input,init)=>{calls.push({url:String(input),init});return Response.json({data:{},meta});}});
  await client.escalations('ADMIN');
  await client.designateEscalation(id(1),{expectedRevision:1,requestKey:id(2),adminId:id(3),reason:'Synthetic designation'});
  await client.acknowledgeEscalation(id(1),{expectedRevision:2,requestKey:id(4)});
  assert.ok(calls[0].url.endsWith('/office/escalations?mode=ADMIN'));
  assert.ok(calls[1].url.endsWith('/'+id(1)+'/designate'));
  assert.ok(calls[2].url.endsWith('/'+id(1)+'/ack'));
  assert.equal((calls[2].init?.headers as Record<string,string>).Authorization,'Bearer managed-token');
  assert.throws(()=>client.escalations('SUPER_ADMIN' as never));
});
test('RS_FINAL can access final review and referral while evidence requests remain RS_DECIDER-only', async () => {
  const paths: string[] = [];
  const client = createOfficeApiClient({ url: 'https://example.invalid', publicKey: 'public',
    getAccessToken: async () => 'managed-token',
    fetchImpl: async input => { paths.push(new URL(String(input)).pathname); return Response.json({ data: {}, meta }); },
  });
  await client.queue('RS_FINAL');
  await client.reviewView(id(1), 'RS_FINAL');
  await client.refer(id(1), { expectedVersion: 4, requestKey: id(8), previewDigest: 'a'.repeat(64), reason: 'Refer to Government review.' });
  await client.evidenceContext(id(1), 'RS_DECIDER');
  assert.deepEqual(paths, [
    '/functions/v1/owbd-api/office/queue/RS_FINAL',
    '/functions/v1/owbd-api/office/cases/' + id(1) + '/review/RS_FINAL',
    '/functions/v1/owbd-api/cases/' + id(1) + '/referral',
    '/functions/v1/owbd-api/office/cases/' + id(1) + '/evidence-requests/RS_DECIDER',
  ]);
  assert.throws(() => client.evidenceContext(id(1), 'RS_FINAL' as never));
});

test('OW14 legal, referral, translation, government and company routes use the production office contracts', async () => {
  const calls: { path: string; method: string; body: unknown }[] = [];
  const company = { id: id(10), profileId: id(11), registrationNumber: 'SYN-001', legalName: 'Synthetic company', caseCount: 2 };
  const client = createOfficeApiClient({ url: 'https://example.invalid', publicKey: 'public',
    getAccessToken: async () => 'managed-token',
    fetchImpl: async (input, init) => {
      const url = new URL(String(input));
      calls.push({ path: url.pathname.replace('/functions/v1/owbd-api', '') + url.search,
        method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
      return Response.json({ data: url.pathname.endsWith('/office/companies') ? [company] : {}, meta });
    } });
  const preview = { expectedVersion: 4, requestKey: id(8), previewDigest: 'a'.repeat(64) };
  await client.legalView(id(1), 'EN');
  await client.saveLegal(id(1), { expectedVersion: 4, requestKey: id(8), fields: { enSummary: 'EN', srSummary: 'SR' } });
  await client.submitLegal(id(1), preview);
  await client.refer(id(1), { ...preview, reason: 'Pending case requires review.' });
  await client.translationView(id(1), 'BN');
  await client.saveTranslation(id(1), { expectedVersion: 4, requestKey: id(8), fields: { banglaText: 'বাংলা' } });
  await client.submitTranslation(id(1), preview);
  await client.recordGovernmentDecision(id(1), { ...preview, outcome: 'APPROVE', provenance: 'SIM-1',
    evidenceNote: 'Synthetic evidence record', sourceDecisionDate: '2026-12-20' });
  const companies = await client.companies({ search: 'Synthetic', after: id(9) });
  assert.deepEqual(companies.data, [company]);
  assert.deepEqual(calls.map(c => [c.method, c.path]), [
    ['GET', '/cases/' + id(1) + '/legal?locale=EN'],
    ['PATCH', '/cases/' + id(1) + '/legal'],
    ['POST', '/cases/' + id(1) + '/legal/submit'],
    ['POST', '/cases/' + id(1) + '/referral'],
    ['GET', '/cases/' + id(1) + '/translation?locale=BN'],
    ['PATCH', '/cases/' + id(1) + '/translation'],
    ['POST', '/cases/' + id(1) + '/translation/submit'],
    ['POST', '/cases/' + id(1) + '/government-decision'],
    ['GET', '/office/companies?search=Synthetic&after=' + id(9)],
  ]);
  assert.deepEqual(calls[2].body, preview);
  assert.deepEqual(calls[3].body, { ...preview, reason: 'Pending case requires review.' });
  assert.deepEqual(calls[5].body, { expectedVersion: 4, requestKey: id(8), fields: { banglaText: 'বাংলা' } });
});

test('company search rejects malformed, duplicate and stale cursor pages', async () => {
  const row = { id: id(10), profileId: id(11), registrationNumber: 'SYN-001', legalName: 'Synthetic company', caseCount: 2 };
  for (const rows of [[{ ...row, profileId: 'invalid' }], [row, row], [{ ...row, caseCount: -1 }]]) {
    const client = createOfficeApiClient({ url: 'https://example.invalid', publicKey: 'public',
      getAccessToken: async () => 'managed-token',
      fetchImpl: async () => Response.json({ data: rows, meta }) });
    await assert.rejects(() => client.companies(), /INVALID_OFFICE_RESPONSE/);
  }
  const client = createOfficeApiClient({ url: 'https://example.invalid', publicKey: 'public',
    getAccessToken: async () => 'managed-token',
    fetchImpl: async () => Response.json({ data: [row], meta }) });
  await assert.rejects(() => client.companies({ after: id(10) }), /INVALID_OFFICE_RESPONSE/);
  assert.deepEqual((await client.companies({ after: id(9) })).data, [row]);
});

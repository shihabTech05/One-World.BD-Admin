import test from 'node:test';
import assert from 'node:assert/strict';
import {runHostedAcceptanceHandoff,HOSTED_ACCEPTANCE_JOURNEYS} from '../../scripts/hosted-acceptance-handoff.mjs';
import {createHostedAcceptanceMock,TEST_FILE_ID} from './helpers/hostedAcceptanceMock.ts';
const origin='https://kxnwyeqyutuedowmrjll.supabase.co';
const api=origin+'/functions/v1/owbd-api';
const env={VITE_OWBD_DATA_MODE:'connected',VITE_OWBD_API_BASE_URL:api,VITE_OWBD_SUPABASE_URL:origin,VITE_OWBD_SUPABASE_ANON_KEY:'unit-test-public',EXPECTED_SOURCE_COMMIT:'24ec4158deae822e89af1eaa2d302aa01f62b7b4',OWBD_FRONTEND_VERSION:'v4.8.0',OWBD_BACKEND_VERSION:'r42-unit',OWBD_TEST_BD_EMAIL:'bd-synth@example.invalid',OWBD_TEST_RS_EMAIL:'rs-synth@example.invalid',OWBD_TEST_ADMIN_EMAIL:'admin-synth@example.invalid',OWBD_TEST_BD_PASSWORD:'unit-test',OWBD_TEST_RS_PASSWORD:'unit-test',OWBD_TEST_ADMIN_PASSWORD:'unit-test',OWBD_TEST_FILE_ID:TEST_FILE_ID};
const supplemental=HOSTED_ACCEPTANCE_JOURNEYS.filter((j:{automatedByRunner:boolean})=>!j.automatedByRunner).map((j:{id:string})=>({id:j.id,status:'PASS',detail:`Unit transport validator exercise for ${j.id}; no hosted claim.`,executedAt:new Date().toISOString()}));
const j=(r: Awaited<ReturnType<typeof runHostedAcceptanceHandoff>>,id:string)=>r.evidence?.testResults.find((x:{id:string})=>x.id.startsWith(id))?.status;
test('canonical R3 runner executes correct A78 scopes, required locale, config kind and actual grant lifecycle in order',async()=>{
  const m=createHostedAcceptanceMock(api);const r=await runHostedAcceptanceHandoff({env,fetchImpl:m.fetchImpl,supplementalJourneyResults:supplemental});
  assert.equal(r.passed,true,r.errors.join('; '));
  const grants=m.calls.filter(c=>c.route.startsWith('/files/grants/'));
  assert.deepEqual(grants.map(c=>c.phase),['active','revoked','logged-out']);
  assert.ok(grants.every(c=>c.route==='/files/grants/[opaque]'));
  assert.ok(m.calls.some(c=>c.route==='/admin/config/settings?locale=EN'));
  assert.ok(!JSON.stringify(r.evidence).includes('b'.repeat(64)));
});
for(const [name,change] of [['missing file id',{OWBD_TEST_FILE_ID:''}],['invalid file id',{OWBD_TEST_FILE_ID:'invalid'}]] as const){test(`J15 fails when ${name}`,async()=>{const m=createHostedAcceptanceMock(api);const r=await runHostedAcceptanceHandoff({env:{...env,...change},fetchImpl:m.fetchImpl,supplementalJourneyResults:supplemental});assert.equal(r.passed,false);assert.equal(j(r,'J15'),'FAIL');});}
for(const [name,opts,id] of [['initial grant not readable',{grantPrecheckFails:true},'J15'],['grant leaked before logout',{grantStillWorks:true},'J15'],['provider logout ineffective',{denyAfterLogout:false},'J15'],['grant URL not same origin',{foreignGrant:true},'J15'],['A78 wrong identity',{wrongSubject:true},'J01'],['A78 nonstaff role',{wrongScope:true},'J01'],['wrong denial error',{wrongDenialCode:true},'J05']] as const){test(`${id} rejects ${name}`,async()=>{const m=createHostedAcceptanceMock(api,opts);const r=await runHostedAcceptanceHandoff({env,fetchImpl:m.fetchImpl,supplementalJourneyResults:supplemental});assert.equal(r.passed,false);assert.equal(j(r,id),'FAIL');});}

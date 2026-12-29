import test from 'node:test';
import assert from 'node:assert/strict';
import { exerciseOfficeTransfer } from './office-hosted-transfer.mjs';
const caseId='11111111-1111-4111-8111-111111111111';
const versionId='22222222-2222-4222-8222-222222222222';
const receiptId='33333333-3333-4333-8333-333333333333';
const transferId='44444444-4444-4444-8444-444444444444';
const requestKey='55555555-5555-4555-8555-555555555555';
const state={caseId,versionId,receiptId};
const marker='ABCDEF123456';
const envelope=data=>({status:200,json:{meta:{contractVersion:'1.1',requestId:requestKey,
  serverTime:'2026-12-21T00:00:00Z'},data}});
test('Transfer acknowledges only the exact paid case and verifies idempotent readback',async()=>{
  const calls=[];let received=false;
  const call=async(token,method,route,body)=>{
    calls.push({token,method,route,body});
    if(method==='GET') {
      assert.match(route,/search=Synthetic\+ABCDEF1234/);
      return envelope({items:received?[]:[{caseId,transferId,revision:1}]});
    }
    assert.equal(route,'/handoff/'+transferId+'/receive');
    assert.deepEqual(body,{expectedVersion:1,requestKey});
    received=true;
    return envelope({transferId,applicationVersionId:versionId,status:'RECEIVED',revision:2,
      receivedAt:'2026-12-21T00:00:00Z'});
  };
  const r=await exerciseOfficeTransfer({call,token:'synthetic',state,marker,newId:()=>requestKey});
  assert.equal(r.status,'PASS');
  assert.deepEqual(calls.map(c=>c.method),['GET','POST','POST','GET']);
});
test('Transfer refuses missing authorization and unrelated queue rows before writing',async()=>{
  let calls=0;
  const call=async(_token,method)=>{calls++;assert.equal(method,'GET');
    return envelope({items:[{caseId:'other',transferId,revision:1}]});};
  assert.equal((await exerciseOfficeTransfer({call,state,marker})).status,'BLOCKED');
  assert.equal(calls,0);
  assert.equal((await exerciseOfficeTransfer({call,token:'synthetic',state,marker})).status,'FAIL');
  assert.equal(calls,1);
});
test('A mismatched transfer version cannot certify the journey',async()=>{
  const call=async(_token,method)=>method==='GET'?envelope({items:[{caseId,transferId,revision:1}]}):
    envelope({transferId,applicationVersionId:caseId,status:'RECEIVED',revision:2,
      receivedAt:'2026-12-21T00:00:00Z'});
  assert.equal((await exerciseOfficeTransfer({call,token:'synthetic',state,marker,newId:()=>requestKey})).status,'FAIL');
});
test('Office v3 and production login v4 require the complete hosted journey account matrix',async()=>{
  const {validateHostedHandoffConfig,usesFullOfficeWorkflowAcceptance}=await import('./hosted-acceptance-handoff.mjs');
  for(const backendVersion of ['owbd-api-office-v3','owbd-api-login-v4','owbd-api-manual-handoff-v1']){
    assert.equal(usesFullOfficeWorkflowAcceptance(backendVersion),true);
    const env={
      VITE_OWBD_DATA_MODE:'connected',
      VITE_OWBD_API_BASE_URL:'https://kxnwyeqyutuedowmrjll.supabase.co/functions/v1/owbd-api',
      VITE_OWBD_SUPABASE_URL:'https://kxnwyeqyutuedowmrjll.supabase.co',
      VITE_OWBD_SUPABASE_ANON_KEY:'public-test',
      EXPECTED_SOURCE_COMMIT:'a'.repeat(40),OWBD_BACKEND_VERSION:backendVersion,
      OWBD_TEST_BD_EMAIL:'bd',OWBD_TEST_BD_PASSWORD:'test',OWBD_TEST_RS_EMAIL:'rs',
      OWBD_TEST_RS_PASSWORD:'test',OWBD_TEST_ADMIN_EMAIL:'admin',OWBD_TEST_ADMIN_PASSWORD:'test'
    };
    const missing=validateHostedHandoffConfig(env);
    assert.equal(missing.ok,false);
    assert.ok(missing.errors.some(e=>e.includes('OWBD_TEST_RS_INTAKE_EMAIL')));
    assert.ok(missing.errors.some(e=>e.includes('OWBD_TEST_RS_INTAKE_PASSWORD')));
    const withIntake={...env,OWBD_TEST_RS_INTAKE_EMAIL:'intake',OWBD_TEST_RS_INTAKE_PASSWORD:'test'};
    assert.equal(validateHostedHandoffConfig(withIntake).ok,false);
    for(const role of ['RS_LEAD','RS_INSPECTOR','RS_LEGAL','RS_DECIDER','RS_RELEASER','CLIENT','FOREIGN_CLIENT']){
      withIntake['OWBD_TEST_'+role+'_EMAIL']=role.toLowerCase();
      withIntake['OWBD_TEST_'+role+'_PASSWORD']='test';
    }
    assert.equal(validateHostedHandoffConfig(withIntake).ok,true);
  }
  assert.equal(usesFullOfficeWorkflowAcceptance('owbd-api-office-v1'),false);
});

test('Main deployment requires successful ADM-121 hosted acceptance and D10 release gate',async()=>{
  const {readFile}=await import('node:fs/promises');
  const workflow=await readFile(new URL('../.github/workflows/admin-pages.yml',import.meta.url),'utf8');
  const queueRunner=await readFile(new URL('./connected-queue-acceptance.mjs',import.meta.url),'utf8');
  const hostedQueue=workflow.split('  hosted-queue:')[1];
  assert.ok(hostedQueue,'Hosted queue job is required.');
  assert.match(workflow,/github\.ref == 'refs\/heads\/main' \|\| github\.event_name == 'pull_request' \|\| github\.event_name == 'workflow_dispatch'/);
  assert.match(workflow,/needs\.hosted-acceptance\.result == 'success' && needs\.release-gate\.result == 'success'/);
  assert.doesNotMatch(workflow,/needs\.hosted-acceptance\.result == 'success' \|\| needs\.hosted-acceptance\.result == 'skipped'/);
  assert.match(hostedQueue,/OWBD_BACKEND_VERSION: \$\{\{ inputs\.expected_backend_version \|\| vars\.EXPECTED_BACKEND_VERSION \|\| 'owbd-api-manual-handoff-v1' \}\}/);
  assert.match(queueRunner,/process\.env\.OWBD_BACKEND_VERSION/);
  assert.doesNotMatch(queueRunner,/owbd-api-queue-v3/);
});

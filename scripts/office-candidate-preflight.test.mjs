import test from 'node:test';
import assert from 'node:assert/strict';
import {runOfficeCandidatePreflight} from './office-candidate-preflight.mjs';

const env={OWBD_RUN_CANDIDATE_SYNTHETIC:'YES',VITE_OWBD_SUPABASE_ANON_KEY:'public',
  OWBD_TEST_BD_EMAIL:'bd',OWBD_TEST_BD_PASSWORD:'test',OWBD_TEST_RS_EMAIL:'rs',
  OWBD_TEST_RS_PASSWORD:'test',OWBD_TEST_ADMIN_EMAIL:'admin',OWBD_TEST_ADMIN_PASSWORD:'test'};
for(const role of ['RS_INTAKE','RS_LEAD','RS_INSPECTOR','RS_LEGAL','RS_DECIDER','RS_RELEASER','CLIENT','FOREIGN_CLIENT']){
  env['OWBD_TEST_'+role+'_EMAIL']=role.toLowerCase();
  env['OWBD_TEST_'+role+'_PASSWORD']='test';
}

test('Candidate preflight does not connect without explicit synthetic opt-in and credentials',async()=>{
  let calls=0;
  const fetchImpl=async()=>{calls++;throw Error('unexpected');};
  assert.equal((await runOfficeCandidatePreflight({env:{},fetchImpl})).passed,false);
  assert.equal((await runOfficeCandidatePreflight({env:{...env,OWBD_TEST_BD_PASSWORD:''},fetchImpl})).passed,false);
  assert.equal((await runOfficeCandidatePreflight({env:{...env,VITE_OWBD_SUPABASE_ANON_KEY:'sb_secret_private'},fetchImpl})).passed,false);
  assert.equal(calls,0);
});

test('Candidate preflight rejects a different deployed version before sign-in',async()=>{
  const urls=[];
  const fetchImpl=async(url,options)=>{urls.push(url);assert.equal(options.redirect,'error');
    return Response.json({meta:{backendVersion:'owbd-api-office-candidate-v11'}});};
  const result=await runOfficeCandidatePreflight({env,fetchImpl});
  assert.equal(result.passed,false);
  assert.equal(urls.length,1);
  assert.match(urls[0],/\/owbd-api-candidate\/help/);
});

test('Non-synthetic managed identities cannot perform candidate writes',async()=>{
  const urls=[];
  const fetchImpl=async(url)=>{urls.push(url);
    if(url.includes('/help?'))return Response.json({meta:{backendVersion:'owbd-api-office-candidate-v20'}});
    if(url.includes('/auth/v1/token'))return Response.json({access_token:'token',user:{id:'subject',app_metadata:{}}});
    if(url.includes('/auth/v1/logout'))return Response.json({});
    throw Error('Unexpected request');
  };
  const result=await runOfficeCandidatePreflight({env,fetchImpl});
  assert.equal(result.passed,false);
  assert.equal(urls.some(url=>url.includes('/office/')),false);
});

test('An incomplete Serbia intake credential pair is rejected before connecting',async()=>{
  let calls=0;
  const fetchImpl=async()=>{calls++;throw Error('unexpected');};
  const result=await runOfficeCandidatePreflight({env:{...env,OWBD_TEST_RS_INTAKE_EMAIL:'intake',OWBD_TEST_RS_INTAKE_PASSWORD:''},fetchImpl});
  assert.equal(result.passed,false);
  assert.match(result.reason,/Both Serbia intake credentials/);
  assert.equal(calls,0);
});

test('Incomplete office identities are rejected before any sign-in or mutation',async()=>{
  const urls=[];
  const result=await runOfficeCandidatePreflight({env:{...env,OWBD_TEST_RS_LEAD_PASSWORD:''},
    fetchImpl:async url=>{urls.push(url);return Response.json({meta:{backendVersion:'owbd-api-office-candidate-v20'}});}});
  assert.equal(result.passed,false);assert.match(result.reason,/synthetic office and client credentials/);
  assert.equal(urls.length,1);assert.match(urls[0],/\/help/);
});

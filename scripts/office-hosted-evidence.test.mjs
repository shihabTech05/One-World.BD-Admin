import test from 'node:test';
import assert from 'node:assert/strict';
import {exerciseOfficeEvidence} from './office-hosted-evidence.mjs';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const state={caseId:id(1),versionId:id(2),receiptId:id(3)};
const envelope=data=>({status:200,json:{meta:{contractVersion:'1.1',requestId:id(90),
  serverTime:'2026-12-21T12:00:00Z'},data:JSON.parse(JSON.stringify(data))}});
const forbidden=()=>({status:403,json:{error:{code:'FORBIDDEN'}}});

function scenario({issued=true,leak=false,brokenVersion=false}={}){
  let item,reviewRevision=1,seq=100,posts=new Map();
  const calls=[];
  const call=async(token,method,route,body)=>{
    calls.push({token,method,route});
    if(token==='foreign')return leak?envelope({items:[]}):forbidden();
    if(route.endsWith('/evidence-requests/RS_LEAD')){
      if(method==='GET')return envelope({caseId:state.caseId,reviewRevision,clientIssued:issued,
        canIssue:issued,items:item?[item]:[]});
      if(token!=='lead')return forbidden();
      if(body.action==='ISSUE'){
        if(!item){item={requestId:id(4),caseId:state.caseId,revision:1,status:'OPEN',
          responses:[],allowedActions:['A27']};reviewRevision++;}
      }else if(body.action==='RESOLVE'){
        assert.equal(body.expectedRevision,item.revision);
        const last=item.responses.at(-1);
        last.status=body.disposition==='ACCEPT'?'ACCEPTED':'REJECTED';
        item.status=body.disposition==='ACCEPT'?'RESOLVED':'OPEN';item.revision++;
      }else throw Error('Unexpected command');
      return envelope(item);
    }
    if(route.startsWith('/cases/')&&method==='GET')return envelope({items:item?[item]:[]});
    if(route.startsWith('/me/requests/')&&method==='POST'){
      if(token!=='client')return forbidden();
      if(posts.has(body.requestKey))return envelope(item);
      assert.equal(body.expectedVersion,item.revision);
      const previous=item.responses.at(-1),n=item.responses.length+1;
      item.responses.push({responseId:id(10+n),text:body.fields['F-0473'],status:'RECEIVED',
        responseVersion:brokenVersion?99:n,intakeVersionId:state.versionId,
        ...(previous?{supersedesResponseId:previous.responseId}:{})});
      item.status='RESPONDED';item.revision++;posts.set(body.requestKey,true);
      return envelope(item);
    }
    throw Error('Unexpected route');
  };
  const run=()=>exerciseOfficeEvidence({call,leadToken:'lead',clientToken:'client',foreignToken:'foreign',
    state,marker:'ABCDEF123456',newId:()=>id(seq++)});
  return {run,calls};
}
test('Q12 verifies scoped requests, replay and immutable response versions',async()=>{
  const {run,calls}=scenario();assert.equal((await run()).status,'PASS');
  assert.ok(calls.some(c=>c.token==='foreign'&&c.method==='POST'));
});
test('Q12 stays blocked until the client is activated',async()=>{
  const {run,calls}=scenario({issued:false});assert.equal((await run()).status,'BLOCKED');
  assert.equal(calls.filter(c=>c.method==='POST').length,0);
});
test('Q12 fails closed on cross-client visibility or missing version evidence',async()=>{
  assert.equal((await scenario({leak:true}).run()).status,'FAIL');
  assert.equal((await scenario({brokenVersion:true}).run()).status,'FAIL');
});
test('Q12 never calls the API without isolated sessions and a paid case',async()=>{
  let calls=0;
  const r=await exerciseOfficeEvidence({call:async()=>{calls++;},leadToken:'same',clientToken:'same',
    foreignToken:'foreign',state,marker:'ABCDEF123456'});
  assert.equal(r.status,'BLOCKED');assert.equal(calls,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {issueManualHandoff,tryManualFirstTime,tryManualSetPassword,tryManualLogin} from '../backend/manual-handoff/manual-handoff.mjs';
const caseId='11111111-1111-4111-8111-111111111111',key='22222222-2222-4222-8222-222222222222';
const subject='33333333-3333-4333-8333-333333333333';
const phone='+8801712345678';
function context(handler){
 return {url:'https://example.invalid',serviceKey:'server-secret',publicKey:'public-key',
  fetchImpl:async(url,options={})=>{
   const body=options.body?JSON.parse(options.body):undefined;
   const result=await handler(new URL(url).pathname,body,options);
   return new Response(JSON.stringify(result.data),{status:result.status??200,headers:{'Content-Type':'application/json'}});
  }};
}
test('staff issuance is deterministic for a request and sends only a keyed digest to SQL',async()=>{
 let calls=[];
 const ctx=context((path,body)=>{calls.push(body);assert.match(path,/manual_issue$/);
  return {data:{caseId,receiptId:key,expiresAt:'2030-01-01T00:00:00Z'}};});
 const args={actor:subject,session:key,caseId,key};
 const first=await issueManualHandoff(ctx,args),again=await issueManualHandoff(ctx,args);
 assert.match(first.loginCode,/^\d{6}$/);assert.equal(first.loginCode,again.loginCode);
 assert.match(calls[0].p_digest,/^[a-f0-9]{64}$/);assert.equal(calls[0].p_digest,calls[1].p_digest);
 assert.equal(calls[0].p_loginCode,undefined);
});
test('unrecognized code falls back without issuing a setup token',async()=>{
 const ctx=context(()=>({status:403,data:{code:'42501'}}));
 assert.equal(await tryManualFirstTime(ctx,phone,'123456'),null);
});
test('valid code produces an opaque token with only its digest stored',async()=>{
 let input;
 const ctx=context((path,body)=>{input=body;return {data:{caseId}};});
 const result=await tryManualFirstTime(ctx,phone,'123456');
 assert.equal(result.next,'CREATE_PASSWORD');assert.match(result.setupToken,/^[a-f0-9]{64}$/);
 assert.notEqual(input.p_setup,result.setupToken);assert.match(input.p_digest,/^[a-f0-9]{64}$/);
});
test('existing account password is never reset when credentials fail',async()=>{
 const paths=[];
 const ctx=context((path)=>{paths.push(path);
  if(path.endsWith('manual_context'))return {data:{phone,caseId,authEmail:'existing@example.invalid'}};
  return {status:400,data:{error:'invalid_credentials'}};
 });
 await assert.rejects(()=>tryManualSetPassword(ctx,{setupToken:'a'.repeat(64),password:'incorrect'},x=>x,()=>true));
 assert.equal(paths.filter(x=>x.includes('/admin/users/')).length,0);
 assert.equal(paths.filter(x=>x.endsWith('manual_complete')).length,0);
});
test('new applicant is claimed only after managed sign-in succeeds',async()=>{
 const paths=[];let attempts=0;
 const ctx=context((path,body)=>{paths.push(path);
  if(path.endsWith('manual_context'))return {data:{phone,caseId,alias:'owbd-office-'+caseId+'@example.invalid'}};
  if(path==='/auth/v1/token'){return {data:{user:{id:subject,email:'owbd-office-'+caseId+'@example.invalid',email_confirmed_at:'now'},access_token:'access',refresh_token:'refresh'}};}
  if(path.endsWith('/admin/users'))return {data:{id:subject}};
  if(path.endsWith('manual_complete')){assert.equal(body.p_subject,subject);return {data:{caseId}};}
  throw Error(path);
 });
 const result=await tryManualSetPassword(ctx,{setupToken:'a'.repeat(64),password:'password123'},x=>x,()=>true);
 assert.equal(result.next,'PROFILE');assert.equal(result.caseId,caseId);
 assert.ok(paths.indexOf('/rest/v1/rpc/owbd_service_manual_complete')>paths.indexOf('/auth/v1/admin/users'));
});
test('returning login requires an authorized manual subject',async()=>{
 const ctx=context(path=>{
  if(path.endsWith('manual_login_allowed'))return {data:{subjectId:subject,email:'existing@example.invalid'}};
  if(path==='/auth/v1/token')return {data:{user:{id:subject,email:'existing@example.invalid',email_confirmed_at:'now'},access_token:'a',refresh_token:'r'}};
  if(path.endsWith('manual_subject_allowed'))return {data:false};
  throw Error(path);
 });
 await assert.rejects(()=>tryManualLogin(ctx,phone,'password123',x=>x));
});

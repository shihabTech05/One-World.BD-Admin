// Local contract tests only. These results never certify hosted acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { validateOfficeAccess, checkOfficeWorkspaces, checkOfficeGrantRevocation } from './office-hosted-workspaces.mjs';
import { exerciseOfficeIntake } from './office-hosted-intake.mjs';

const origin='https://kxnwyeqyutuedowmrjll.supabase.co';
const base=origin+'/functions/v1/owbd-api';
const env=(data)=>({data,meta:{contractVersion:'1.1',requestId:randomUUID(),serverTime:new Date().toISOString()}});
const response=(data,status=200)=>Response.json(data,{status});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

function officeMock() {
  const ids=Array.from({length:9},randomUUID);
  const [companyId,profileId,caseId,applicationVersionId,orderId,attemptId,receiptId,officeId]=ids;
  let rev=1, status='DRAFT', orderStatus='OPEN', orderRevision=1, attempt, loggedOut=false, cancelled=0, agencyLicense;
  const docs=new Map(), stages=new Map(), grants=new Map(), profiles=new Map(), requests=[];
  let revoked=false, omissions=0, uploads=0;
  const view=()=>({caseId,applicationVersionId,revision:rev,status,documents:[...docs.values()],
    ...(agencyLicense?{officeAgencyLicense:agencyLicense}:{})});
  const order=()=>({orderId,revision:orderRevision,orderStatus,...(attempt?{attempt}:{}),
    ...(orderStatus==='PAID'?{receiptId}:{})});
  const json=async(options)=>options.body ? JSON.parse(options.body) : {};
  async function fetchImpl(url,options={}) {
    const u=new URL(url), path=u.pathname.replace('/functions/v1/owbd-api',''), method=options.method??'GET';
    requests.push([method,path]);
    if (u.pathname==='/auth/v1/logout') {loggedOut=true;return response({});}
    if (loggedOut) return response({error:{code:'UNAUTHENTICATED'}},401);
    const ok=data=>response(env(data)), bad=(code='VALIDATION_FAILED',n=422)=>response({error:{code}},n);
    if(path==='/session/access')return ok({subjectId:officeId});
    if(path==='/session/revoke-file-grants'){revoked=true;return ok({accepted:true});}
    if(path==='/office/intake-context')return ok({consent:{version:'demo-v1'},references:[
      {set:'project_division',code:'PBD-D03'},{set:'project_district',code:'PBD-D03-01',parentCode:'PBD-D03'}]});
    if(path==='/office/profiles'){
      const b=await json(options);
      if(!profiles.has(b.requestKey))profiles.set(b.requestKey,profiles.size===0?{companyId,profileId}:
        {companyId:randomUUID(),profileId:randomUUID()});
      return ok(profiles.get(b.requestKey));
    }
    if(/^\/office\/companies\/[^/]+\/profiles\/[^/]+\/files\//.test(path))return ok({fileId:randomUUID()});
    if(/^\/office\/companies\/[^/]+\/confirm$/.test(path))return ok({confirmed:true});
    if(path===`/office/companies/${companyId}/intake`)return ok(view());
    if(path===`/cases/${caseId}/draft`){rev++;return ok(view());}
    if(path===`/cases/${caseId}/preview`||path===`/cases/${caseId}`)return ok(view());
    if(path==='/uploads/stage'){
      const b=await json(options), stageId=randomUUID();
      stages.set(stageId,{...b,stageId});
      return ok({stageId,uploadUrl:base+'/uploads/'+stageId+'/bytes',maxBytes:10485760});
    }
    let m;
    if((m=path.match(/^\/uploads\/([^/]+)\/bytes$/))){
      const st=stages.get(m[1]);st.bytes=Buffer.from(await options.body.arrayBuffer());return ok({});
    }
    if((m=path.match(/^\/uploads\/([^/]+)\/attach$/))){
      const st=stages.get(m[1]), old=docs.get(st.fieldId);
      if(old)for(const grant of grants.values())if(grant.fileId===old.fileId)grant.invalid=true;
      rev++;uploads++;
      const doc={fileId:randomUUID(),linkId:randomUUID(),fieldId:st.fieldId,status:'VERIFIED',
        sizeBytes:st.bytes.length,sha256:sha(st.bytes),mimeType:st.mimeType,bytes:st.bytes};
      docs.set(st.fieldId,doc);return ok({...doc,parentVersion:rev});
    }
    if((m=path.match(/^\/uploads\/([^/]+)$/))&&method==='DELETE'){
      for(const [slot,doc] of docs)if(doc.linkId===m[1]){docs.delete(slot);rev++;}
      return ok({parentVersion:rev});
    }
    if(path===`/cases/${caseId}/finalize`){
      if(docs.size!==6||!agencyLicense){omissions++;return bad();}
      status='SUBMITTED';rev++;return ok(view());
    }
    if(path===`/office/cases/${caseId}/agency-license`){
      const b=await json(options), agency=[...profiles.values()].find(p=>p.companyId===b.agencyId&&p.profileId===b.profileId);
      if(!agency||agency.companyId===companyId||!b.verified||docs.get('OW14-F02')?.fileId!==b.documentId)return bad();
      agencyLicense={agencyId:b.agencyId};rev++;return ok(agencyLicense);
    }
    if(path==='/reference/payment_method')return ok({items:[{code:'BANK_BRANCH',enabled:true}]});
    if(path===`/payments/${caseId}/order`)return ok(order());
    if(path===`/orders/${orderId}/simulate`){
      const b=await json(options);
      if(!attempt||orderStatus==='OPEN'){attempt={attemptId:randomUUID(),key:b.requestKey,status:'PENDING'};orderRevision++;orderStatus='PENDING';}
      return ok(order());
    }
    if(/^\/attempts\/[^/]+\/cancel$/.test(path)){
      cancelled++;orderStatus='OPEN';orderRevision++;return ok(order());
    }
    if(path===`/orders/${orderId}/status`){
      if(orderStatus==='PENDING'){orderStatus='PAID';orderRevision++;}return ok(order());
    }
    if(path===`/cases/${caseId}/receipt`)return ok({receiptId,caseId,isSimulated:true});
    if(path===`/office/cases/${caseId}/simulated-access`)return ok({caseId,receipt:`SIM-${receiptId}`,loginCode:'654321',expiresAt:new Date(Date.now()+24*60*60*1000).toISOString()});
    if((m=path.match(/^\/files\/([^/]+)\/grant$/))){
      const doc=[...docs.values()].find(d=>d.fileId===m[1]);
      if(!doc||options.headers.Authorization==='Bearer rs')return bad('UNAVAILABLE',404);
      const key=sha(Buffer.from(randomUUID()));grants.set(key,{fileId:doc.fileId,bytes:doc.bytes});
      return ok({fileId:doc.fileId,mimeType:doc.mimeType,expiresAt:new Date(Date.now()+60000).toISOString(),
        grantUrl:base+'/files/grants/'+key});
    }
    if((m=path.match(/^\/files\/grants\/(.+)$/))){
      const g=grants.get(m[1]);
      if(!g||g.invalid||revoked)return bad('UNAVAILABLE',404);
      return new Response(g.bytes,{headers:{'content-type':'application/pdf'}});
    }
    throw Error('Unexpected mock request '+method+' '+path);
  }
  const call=async(token,method,path,body)=>{
    const r=await fetchImpl(base+path,{method,headers:{Authorization:'Bearer '+token},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:r.status,json:await r.json()};
  };
  return {fetchImpl,call,requests,stats:()=>({omissions,uploads,cancelled})};
}

test('Office access requires the correct managed subject and an isolated office role',()=>{
  const id=randomUUID(), officeId=randomUUID(), e=env({subjectId:id,officeIds:[officeId],
    activeRoles:['RS_LEGAL'],allowedWorkspaces:['RS'],allowedActions:['A77','A78'],
    assurance:'AAL1',deviceVerified:false,networkVerified:false});
  assert.equal(validateOfficeAccess(e,id,'RS').ok,true);
  assert.equal(validateOfficeAccess(e,randomUUID(),'RS').ok,false);
  assert.equal(validateOfficeAccess(e,id,'BD').ok,false);
  e.data.activeRoles.push('SUPER_ADMIN');
  assert.equal(validateOfficeAccess(e,id,'RS').ok,false);
});

test('Empty synthetic queues certify retrieval only',async()=>{
  const call=async(token,method,route)=>{
    if((token==='rs'&&route.includes('intake'))||(token==='bd'&&route.includes('queue/RS_'))||
      (token==='bd'&&route.includes('/admin/'))||(token==='admin'&&route.includes('/office/')))
      return {status:404,json:{error:{code:'UNAVAILABLE'}}};
    if(route.includes('intake-context'))return {status:200,json:env({consent:{version:'v'},references:[]})};
    return {status:200,json:env({items:[],nextCursor:null})};
  };
  const r=await checkOfficeWorkspaces({call,tokens:{bd:'bd',rs:'rs',admin:'admin'},
    scopes:{rs:{activeRoles:['RS_LEGAL']}},search:'Synthetic company ABCDEF012345',caseId:randomUUID()});
  assert.equal(r.J05_WRONG_OFFICE_DENIAL.status,'PASS');
  assert.equal(r.J06_AUTHORITATIVE_QUEUES.status,'PASS');
});

test('Office intake exercises six omissions, private bytes, replacement, simulated payment and revocation',async()=>{
  const mock=officeMock(), cfg={supabaseUrl:origin,apiBaseUrl:base,anonKey:'public'};
  const tokens={bd:'bd',rs:'rs',admin:'admin'};
  const {results,state}=await exerciseOfficeIntake({cfg,tokens,...mock,
    makeSnapshot:()=>({contactRoute:'PHONE'}),
    makeForms:()=>[{formId:'FM03',fields:{}},{formId:'FM04',fields:{}},{formId:'FM05',fields:{}}],
    makePdf:lines=>Buffer.from(lines.join(' ')),sleep:async()=>{}});
  assert.equal(results.J07_ASSISTED_APPLICATION.status,'PASS',JSON.stringify(results));
  assert.equal(results.J08_PRIVATE_DOCUMENT_LIFECYCLE.status,'PASS',JSON.stringify(results));
  assert.equal(results.J09_SIMULATED_PAYMENTS.status,'PASS',JSON.stringify(results));
  assert.equal(mock.stats().omissions,6);
  assert.equal(mock.stats().cancelled,1);
  const rev=await checkOfficeGrantRevocation({cfg,tokens,...mock,fixture:state.lastDocument});
  assert.equal(rev.status,'PASS',JSON.stringify(rev));
});

test('Revocation cannot pass without a verified file fixture',async()=>{
  const r=await checkOfficeGrantRevocation({fixture:{fileId:randomUUID()}});
  assert.equal(r.status,'BLOCKED');
});

test('Queue reconciliation refuses to enumerate records without a unique synthetic marker',async()=>{
  const routes=[];
  const call=async(token,method,route)=>{
    routes.push([token,route]);
    if(route.includes('/office/intake-context'))return {status:200,json:env({consent:{version:'v'},references:[]})};
    return {status:200,json:env({items:[],nextCursor:null})};
  };
  const r=await checkOfficeWorkspaces({call,tokens:{bd:'bd',rs:'rs',admin:'admin'},
    scopes:{rs:{activeRoles:['RS_LEGAL']}},search:'',caseId:randomUUID()});
  assert.equal(r.J06_AUTHORITATIVE_QUEUES.status,'FAIL');
  assert.ok(routes.every(([token,route])=>!(token==='bd'&&route.startsWith('/office/intake-queue/BD_INTAKE'))&&
    !(token==='rs'&&route.startsWith('/office/queue/'))));
});

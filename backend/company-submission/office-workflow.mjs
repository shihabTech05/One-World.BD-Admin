import {issueManualHandoff} from './manual-handoff.mjs';
import {handleOfficeClosure} from './office-closure.mjs';
import {uuid} from './routes.mjs';
import {readVerifiedBytes} from './upload-bytes.mjs';

// Explicit, service-owned routes. No caller-selected RPCs or actor overrides.
const id=x=>typeof x==='string'&&uuid.test(x);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,required,optional=[])=>object(x)&&required.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
const text=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
const revision=x=>Number.isSafeInteger(x)&&x>=0;
const mime=x=>['application/pdf','image/jpeg','image/png'].includes(x);
const digest=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const isoDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
 Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const roles=['RS_LEGAL','RS_FINAL','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER'];
const actions=['ACCEPT','REJECT','PENDING'];
const encodePath=p=>p.split('/').map(encodeURIComponent).join('/');

async function jsonBody(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))throw Error('validation');
 const reader=req.body?.getReader();if(!reader)throw Error('validation');
 const parts=[];let size=0;
 try{while(true){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>131072){await reader.cancel();throw Error('validation');}parts.push(p.value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}

export async function handleOfficeWorkflow({req,path,url,serviceKey,fetchImpl,scanFormat,actor,session,respond,fail,cors}){
 const headers={apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'};
 const rpc=async(name,args)=>{
  const r=await fetchImpl(url+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args),signal:AbortSignal.timeout(20000)});
  if(!r.ok){const e=await r.json().catch(()=>({}));const err=Error('rpc');err.status=r.status;err.code=e.code;throw err;}
  return r.json();
 };
 const base={p_actor:actor,p_session:session};
 const bad=()=>fail(422,'VALIDATION_FAILED');
 const reply=data=>respond(200,{data});
 try{
  const u=new URL(req.url);const q=u.searchParams;
  const closure=await handleOfficeClosure({req,path,q,base,rpc,reply,bad,fail,jsonBody,id,keys,text,revision,digest,isoDate,fetchImpl,url,serviceKey,scanFormat,readVerifiedBytes,cors});
  if(closure!==null)return closure;
  const manual=path.match(/^\/office\/cases\/([^/]+)\/manual-access$/);
  if(req.method==='POST'&&manual){
   if(!id(manual[1])||q.size)return bad();
   const b=await jsonBody(req);
   if(!keys(b,['requestKey'])||!id(b.requestKey))return bad();
   return reply(await issueManualHandoff({url,serviceKey,fetchImpl},{
    actor,session,caseId:manual[1],key:b.requestKey}));
  }
  let m;
   // N01–N08 keep their published case paths. The database checks the preview
   // against the pinned revision inside the same transaction as the command.
   const named=path.match(/^\/cases\/([^/]+)\/(legal|translation|referral|government-decision)(\/submit)?$/);
   if(named){
    const [,caseId,section,submit]=named;
    if(!id(caseId))return bad();
    if(req.method==='GET'&&!submit&&['legal','translation'].includes(section)){
     if(q.getAll('locale').length!==1||[...q.keys()].some(k=>k!=='locale')||!['EN','BN'].includes(q.get('locale')))return bad();
     const role=section==='legal'?'RS_LEGAL':'BD_TRANSLATION_VIEW';
     const details=await rpc('owbd_office_draft_details',{...base,p_case:caseId,p_role:role});
     const summary=await rpc('owbd_office_case_summary',{...base,p_case:caseId,p_role:role});
     return reply({...summary,...details,locale:q.get('locale')});
    }
    if(q.size)return bad();
    if(req.method==='PATCH'&&!submit&&['legal','translation'].includes(section)){
     const b=await jsonBody(req),slots=section==='legal'?['english','serbian']:['bangla'];
     const textSlots=section==='legal'?['enSummary','srSummary']:['banglaText'];
     if(!keys(b,['expectedVersion','requestKey','fields'])||!revision(b.expectedVersion)||!id(b.requestKey)||
      !object(b.fields)||!Object.keys(b.fields).length||!Object.keys(b.fields).every(k=>
       slots.includes(k)?id(b.fields[k]):textSlots.includes(k)&&typeof b.fields[k]==='string'&&b.fields[k].length<=32000))return bad();
     return reply(await rpc('owbd_office_draft_command',{...base,p_case:caseId,p_expected:b.expectedVersion,
      p_action:section==='legal'?'LEGAL_SAVE':'BN_SAVE',p_key:b.requestKey,p_fields:b.fields,p_preview:null}));
    }
    if(req.method==='POST'&&((submit&&['legal','translation'].includes(section))||
     (!submit&&['referral','government-decision'].includes(section)))){
     const b=await jsonBody(req);
     const required=['expectedVersion','requestKey','previewDigest',
      ...(section==='referral'?['reason']:section==='government-decision'?['outcome','provenance','evidenceNote','sourceDecisionDate']:[])];
     if(!keys(b,required,section==='government-decision'?['evidenceFileName']:[])||!revision(b.expectedVersion)||!id(b.requestKey)||!digest(b.previewDigest)||
      (section==='referral'&&!text(b.reason,1000))||
      (section==='government-decision'&&(!['APPROVE','REJECT'].includes(b.outcome)||!text(b.provenance,255)||b.provenance.trim().length<4||
       !text(b.evidenceNote,1000)||b.evidenceNote.trim().length<10||!isoDate(b.sourceDecisionDate)||
       (b.evidenceFileName!==undefined&&!text(b.evidenceFileName,255)))))return bad();
     const action=section==='legal'?'LEGAL_SUBMIT':section==='translation'?'BN_SUBMIT':
      section==='referral'?'REFER':b.outcome==='APPROVE'?'GOV_APPROVE':'GOV_REJECT';
     if(section==='government-decision')return reply(await rpc('owbd_office_government_decision_v2',{
      ...base,p_case:caseId,p_expected:b.expectedVersion,p_action:action,p_key:b.requestKey,
      p_provenance:b.provenance,p_note:b.evidenceNote,p_filename:b.evidenceFileName??null,p_preview:b.previewDigest,p_source_date:b.sourceDecisionDate}));
     const fields=section==='referral'?{reason:b.reason}:{};
     return reply(await rpc(['LEGAL_SUBMIT','BN_SUBMIT'].includes(action)?'owbd_office_draft_command':'owbd_office_transition',{...base,p_case:caseId,p_expected:b.expectedVersion,
      p_action:action,p_key:b.requestKey,p_fields:fields,p_preview:b.previewDigest}));
    }
    return fail(404,'UNAVAILABLE');
   }
  if(req.method==='GET'&&path==='/office/clock-notices'){
   if(q.size)return bad();
   return reply(await rpc('owbd_office_clock_notices',base));
  }
  if(req.method==='GET'&&path==='/office/clock-notices'){
   if(q.size)return bad();
   return reply(await rpc('owbd_office_clock_notices',base));
  }
  if(req.method==='GET'&&path==='/office/escalations'){
   if(q.getAll('mode').length!==1||[...q.keys()].some(k=>k!=='mode')||!['ADMIN','LEAD'].includes(q.get('mode')))return bad();
   return reply(await rpc('owbd_office_escalations',{...base,p_mode:q.get('mode')}));
  }
  const escalationPath=path.match(/^\/office\/escalations\/([^/]+)\/(designate|ack)$/);
  if(escalationPath){
   const [,task,action]=escalationPath;
   if(!id(task)||q.size||req.method!=='POST')return bad();
   const b=await jsonBody(req),designate=action==='designate';
   if(!keys(b,designate?['expectedRevision','requestKey','adminId','reason']:['expectedRevision','requestKey'])||
    !revision(b.expectedRevision)||b.expectedRevision<1||!id(b.requestKey)||
    (designate&&(!id(b.adminId)||!text(b.reason,1000)||b.reason.trim().length<10)))return bad();
   return reply(await rpc('owbd_office_escalation_command',{...base,p_task:task,p_expected:b.expectedRevision,
    p_action:designate?'DESIGNATE':'ACK',p_admin:designate?b.adminId:null,p_reason:designate?b.reason:null,p_key:b.requestKey}));
  }
  if(req.method==='GET'&&path==='/office/lead-cases'){
   if([...q.keys()].some(k=>!['after','search'].includes(k))||q.getAll('after').length>1||q.getAll('search').length>1)return bad();
   const after=q.get('after'),search=q.get('search')??'';
   if((after!==null&&!id(after))||search.length>128)return bad();
   return reply(await rpc('owbd_office_lead_cases',{...base,p_after:after,p_search:search,p_limit:50}));
  }
  const assignmentPath=path.match(/^\/office\/cases\/([^/]+)\/assignments\/([^/]+)$/);
  if(assignmentPath){
   const [,caseId,duty]=assignmentPath;
   if(!id(caseId)||q.size||!['RS_INSPECTION','RS_LEGAL','RS_DECISION','BD_TRANSLATOR','BD_GOV_RECORDER','RS_RELEASE'].includes(duty))return bad();
   if(req.method==='GET')return reply(await rpc('owbd_office_assignment_directory',{...base,p_case:caseId,p_duty:duty}));
   if(req.method==='POST'){
    const b=await jsonBody(req);
    if(!keys(b,['expectedRevision','requestKey','officerId','reason','priorId','priorRevision'])||
     !revision(b.expectedRevision)||!id(b.requestKey)||!id(b.officerId)||!text(b.reason,1000)||b.reason.trim().length<10||
     !((b.priorId===null&&b.priorRevision===null)||(id(b.priorId)&&revision(b.priorRevision))))return bad();
    return reply(await rpc('owbd_office_assignment_change',{...base,p_case:caseId,p_duty:duty,
     p_expected:b.expectedRevision,p_prior:b.priorId,p_prior_revision:b.priorRevision,p_officer:b.officerId,
     p_reason:b.reason,p_key:b.requestKey}));
   }
   return fail(404,'UNAVAILABLE');
  }
  const holdPath=path.match(/^\/office\/cases\/([^/]+)\/hold(\/release)?$/);
  if(holdPath){
   const [,caseId,release]=holdPath;
   if(!id(caseId)||q.size)return bad();
   if(req.method==='GET'&&!release)return reply(await rpc('owbd_office_hold_view',{...base,p_case:caseId}));
   if(req.method==='POST'){
    const b=await jsonBody(req),required=['expectedRevision','requestKey','reason',...(release?['holdId']:[])];
    if(!keys(b,required)||!revision(b.expectedRevision)||!id(b.requestKey)||!text(b.reason,1000)||
     b.reason.trim().length<10||(release&&!id(b.holdId)))return bad();
    return reply(await rpc('owbd_office_hold_command',{...base,p_case:caseId,p_expected:b.expectedRevision,
     p_action:release?'RELEASE':'HOLD',p_hold:release?b.holdId:null,p_reason:b.reason,p_key:b.requestKey}));
   }
   return fail(404,'UNAVAILABLE');
  }
  if(req.method==='GET'&&path==='/office/pending-notices'){
   if(q.size)return bad();
   const notices=await rpc('owbd_office_pending_notices',base);
   return notices===null?fail(403,'FORBIDDEN'):reply(notices);
  }
  if(req.method==='GET'&&path==='/office/intake-context'){
   if(q.size)return bad();
   return reply(await rpc('owbd_office_intake_context',base));
  }
  if(req.method==='GET'&&(m=path.match(/^\/office\/intake-queue\/(BD_INTAKE|BD_REVIEWER|BD_LEAD)$/))){
   if([...q.keys()].some(k=>!['after','search'].includes(k))||q.getAll('after').length>1||q.getAll('search').length>1)return bad();
   const after=q.get('after'),search=q.get('search')??'';
   if((after!==null&&!id(after))||search.length>128)return bad();
   return reply(await rpc('owbd_office_bd_intake_queue',{...base,p_role:m[1],p_after:after,p_search:search,p_limit:50}));
  }
  if(req.method==='GET'&&path==='/office/companies'){
   if([...q.keys()].some(k=>!['after','search'].includes(k))||q.getAll('after').length>1||q.getAll('search').length>1)return bad();
   const after=q.get('after'),search=q.get('search')??'';
   if((after!==null&&!id(after))||search.length>128)return bad();
   return reply(await rpc('owbd_office_companies',{...base,p_after:after,p_search:search}));
  }
  if(req.method==='GET'&&(m=path.match(/^\/office\/companies\/([^/]+)\/roster$/))){
   if(!id(m[1])||[...q.keys()].some(k=>k!=='after')||q.getAll('after').length>1||(q.has('after')&&!id(q.get('after'))))return bad();
   return reply(await rpc('owbd_office_roster',{...base,p_company:m[1],p_after:q.get('after')}));
  }
  if(req.method==='GET'&&(m=path.match(/^\/office\/files\/([^/]+)$/))){
   const role=q.get('role');
   if(!id(m[1])||q.getAll('role').length!==1||[...q.keys()].some(k=>k!=='role')||!['BD_INTAKE',...roles].includes(role))return bad();
   if(typeof scanFormat!=='function')return fail(503,'TEMPORARILY_UNAVAILABLE',true);
   const args={...base,p_file:m[1],p_role:role};
   const descriptor=await rpc('owbd_office_workflow_file_resolve',args);
   if(descriptor?.bucket!=='owbd-evidence'||typeof descriptor.storageKey!=='string'||!descriptor.storageKey||
    descriptor.storageKey.split('/').some(s=>!s||s==='.'||s==='..')||!mime(descriptor.mimeType)||
    !Number.isSafeInteger(descriptor.sizeBytes)||descriptor.sizeBytes<1||descriptor.sizeBytes>10485760||
    !digest(descriptor.sha256)||typeof descriptor.filename!=='string')throw Error('descriptor');
   const objectUrl=url+'/storage/v1/object/authenticated/owbd-evidence/'+encodePath(descriptor.storageKey);
   const stored=await fetchImpl(objectUrl,{headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey},signal:AbortSignal.timeout(20000)});
   if(!stored.ok)return stored.status>=500||stored.status===429?fail(503,'TEMPORARILY_UNAVAILABLE',true):fail(404,'UNAVAILABLE');
   let bytes;try{bytes=await readVerifiedBytes(stored.body,descriptor,scanFormat);}catch{return fail(404,'UNAVAILABLE');}
   const current=await rpc('owbd_office_workflow_file_resolve',args);
   if(!current||['bucket','storageKey','mimeType','sizeBytes','sha256','filename'].some(k=>current[k]!==descriptor[k]))return fail(404,'UNAVAILABLE');
   const filename=encodeURIComponent(descriptor.filename).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
   return new Response(bytes,{status:200,headers:{...cors,'Content-Type':descriptor.mimeType,'Content-Disposition':"attachment; filename*=UTF-8''"+filename,'X-Content-Type-Options':'nosniff','Access-Control-Expose-Headers':'Content-Disposition, Content-Type'}});
  }

  if(req.method==='GET'&&(m=path.match(/^\/office\/queue\/([^/]+)$/))){
   const role=m[1],after=q.get('after'),search=q.get('search')??'';
   if(!['RS_LEGAL','RS_FINAL','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER'].includes(role)||
    [...q.keys()].some(k=>!['after','search'].includes(k))||q.getAll('after').length>1||
    q.getAll('search').length>1||(after!==null&&!id(after))||search.length>128)return bad();
   return reply(await rpc('owbd_office_queue',{...base,p_role:role,p_after:after,p_search:search,p_limit:100}));
  }
  if(q.size)return bad();
  if(req.method==='POST'&&(m=path.match(/^\/office\/cases\/([^/]+)\/simulated-report\/prepare$/))){
   if(!id(m[1]))return bad();
   const b=await jsonBody(req);
   if(!keys(b,['decisionId','expectedVersion','requestKey'])||!id(b.decisionId)||
    !revision(b.expectedVersion)||!id(b.requestKey))return bad();
   return reply(await rpc('owbd_office_simulated_report_prepare',{...base,p_case:m[1],
    p_decision:b.decisionId,p_expected:b.expectedVersion,p_key:b.requestKey}));
  }
  if(req.method==='POST'&&(m=path.match(/^\/office\/cases\/([^/]+)\/simulated-review-reference$/))){
   if(!id(m[1]))return bad();
   const b=await jsonBody(req);
   if(!keys(b,['inspectionId','expectedVersion','category','reference','requestKey'])||
    !id(b.inspectionId)||!revision(b.expectedVersion)||!id(b.requestKey)||!text(b.reference,128)||
    typeof b.category!=='string'||(!['INSPECTION_REPORT','WORKPLACE_PHOTO','ACCOMMODATION_PHOTO',
     'LEGAL_EN','LEGAL_SR','TRANSLATION_BN'].includes(b.category)&&!/^(EM|WO|AC)(0[1-9]|10)$/.test(b.category)))return bad();
   return reply(await rpc('owbd_office_simulated_review_reference',{...base,p_case:m[1],p_inspection:b.inspectionId,
    p_expected:b.expectedVersion,p_category:b.category,p_reference:b.reference,p_key:b.requestKey}));
  }
  if(req.method==='GET'&&(m=path.match(/^\/office\/cases\/([^/]+)\/simulated-references$/))){
   if(!id(m[1]))return bad();
   return reply(await rpc('owbd_office_staff_references',{...base,p_case:m[1]}));
  }
  if((m=path.match(/^\/office\/cases\/([^/]+)\/simulated-reference$/))&&req.method==='POST'){
   if(!id(m[1]))return bad();
   const b=await jsonBody(req);
   if(!keys(b,['expectedVersion','fieldId','reference','result','requestKey'],['previousFileId'])||
    !revision(b.expectedVersion)||!id(b.requestKey)||!text(b.reference,128)||
    !['F-0260','F-0261','F-0262','F-0263','F-0264','OW14-F01','OW14-F02','OW14-F03'].includes(b.fieldId)||
    !['ACCEPTED','REJECTED'].includes(b.result)||(b.previousFileId!=null&&!id(b.previousFileId)))return bad();
   return reply(await rpc('owbd_office_staff_reference',{...base,p_case:m[1],
    p_expected:b.expectedVersion,p_field:b.fieldId,p_reference:b.reference,p_result:b.result,
    p_previous:b.previousFileId??null,p_key:b.requestKey}));
  }
  if(req.method==='POST'&&path==='/office/individual/intake'){
   const b=await jsonBody(req);
   if(!keys(b,['authorityAccepted','requestKey'])||b.authorityAccepted!==true||!id(b.requestKey))return bad();
   return reply(await rpc('owbd_office_intake',{...base,p_company:null,p_profile:null,p_authority:true,p_key:b.requestKey}));
  }
  if(req.method==='POST'&&(m=path.match(/^\/office\/cases\/([^/]+)\/company-submission$/))){
   if(!id(m[1]))return bad();
   const b=await jsonBody(req);
   if(!keys(b,['operation','args'])||!['READ','ADD','FINALIZE','ORDER'].includes(b.operation)||!object(b.args))return bad();
   return reply(await rpc('owbd_office_company_submission',{...base,p_case:m[1],p_operation:b.operation,p_args:b.args}));
  }
  if(req.method==='POST'&&(m=path.match(/^\/office\/cases\/([^/]+)\/intake-command$/))){
   if(!id(m[1]))return bad();
   const b=await jsonBody(req);
   if(!keys(b,['operation','args'],['resourceId'])||
    !['A02','A03','A07','A08','A09','A10','A11','A12','A14','A17'].includes(b.operation)||
    !object(b.args)||(b.resourceId!=null&&!id(b.resourceId))||
    (['A10','A11','A12'].includes(b.operation)&&!id(b.resourceId)))return bad();
   return reply(await rpc('owbd_office_intake_command',{...base,p_case:m[1],
    p_operation:b.operation,p_resource:b.resourceId??null,p_args:b.args}));
  }
  if(req.method==='POST'&&(m=path.match(/^\/office\/cases\/([^/]+)\/simulated-access$/))){
   if(!id(m[1]))return bad();
   const b=await jsonBody(req);
   if(!keys(b,['requestKey'])||!id(b.requestKey))return bad();
   return reply(await rpc('owbd_service_office_simulation_handoff',{...base,p_case:m[1],p_key:b.requestKey}));
  }
  if(req.method==='POST'&&path==='/office/profiles'){
   const b=await jsonBody(req);
   if(!keys(b,['fields','consentVersion','accepted','requestKey'],['companyId','previousProfileId'])||
    !object(b.fields)||!text(b.consentVersion,255)||b.accepted!==true||!id(b.requestKey)||
    !((b.companyId==null&&b.previousProfileId==null)||(id(b.companyId)&&id(b.previousProfileId))))return bad();
   return reply(await rpc('owbd_office_profile',{...base,p_company:b.companyId??null,p_previous:b.previousProfileId??null,p_fields:b.fields,p_consent:b.consentVersion,p_accepted:true,p_key:b.requestKey}));
  }
  if(req.method==='POST'&&(m=path.match(/^\/office\/companies\/([^/]+)\/intake$/))){
   const b=await jsonBody(req);
   if(!id(m[1])||!keys(b,['profileId','authorityAccepted','requestKey'])||!id(b.profileId)||b.authorityAccepted!==true||!id(b.requestKey))return bad();
   return reply(await rpc('owbd_office_intake',{...base,p_company:m[1],p_profile:b.profileId,p_authority:true,p_key:b.requestKey}));
  }
  if(req.method==='POST'&&(m=path.match(/^\/office\/companies\/([^/]+)\/confirm$/))){
   const b=await jsonBody(req);
   if(!id(m[1])||!keys(b,['profileId','registrationId','representativeId','consentVersion','requestKey'])||
    ![b.profileId,b.registrationId,b.representativeId,b.requestKey].every(id)||b.registrationId===b.representativeId||!text(b.consentVersion,255))return bad();
   return reply(await rpc('owbd_office_registry_confirm',{...base,p_company:m[1],p_profile:b.profileId,p_registration:b.registrationId,p_representative:b.representativeId,p_consent:b.consentVersion,p_key:b.requestKey}));
  }
  if(req.method==='GET'&&(m=path.match(/^\/office\/cases\/([^/]+)\/review\/([^/]+)$/))){
   if(!id(m[1])||!roles.includes(m[2]))return bad();
   return reply(await rpc('owbd_office_case_summary',{...base,p_case:m[1],p_role:m[2]}));
  }
  if(req.method==='POST'&&(m=path.match(/^\/office\/cases\/([^/]+)\/review$/))){
   const b=await jsonBody(req);
   if(!id(m[1])||!keys(b,['expectedRevision','action','requestKey','previewDigest'],['reason'])||
    !revision(b.expectedRevision)||!actions.includes(b.action)||!id(b.requestKey)||!digest(b.previewDigest)||
    (b.action==='REJECT'?!text(b.reason,1000):b.reason!==undefined))return bad();
   return reply(await rpc('owbd_office_final_decision',{...base,p_case:m[1],p_expected:b.expectedRevision,
    p_action:b.action,p_key:b.requestKey,p_reason:b.reason??null,p_preview:b.previewDigest}));
  }
  if(req.method==='POST'&&(m=path.match(/^\/office\/cases\/([^/]+)\/assign$/))){
   const b=await jsonBody(req);
   if(!id(m[1])||!keys(b,['versionId','inspectionId','expectedRevision','role','officerId','reason','requestKey'])||
    ![b.versionId,b.inspectionId,b.officerId,b.requestKey].every(id)||!revision(b.expectedRevision)||
    !['RS_LEGAL','BD_TRANSLATOR','BD_GOV_RECORDER'].includes(b.role)||!text(b.reason,1000))return bad();
   const assignmentId=await rpc('owbd_office_assign',{...base,p_case:m[1],p_version:b.versionId,p_inspection:b.inspectionId,p_expected:b.expectedRevision,p_role:b.role,p_officer:b.officerId,p_reason:b.reason,p_key:b.requestKey});
   if(!id(assignmentId))throw Error('response');return reply({assignmentId});
  }
  const registry=path.match(/^\/office\/companies\/([^/]+)\/profiles\/([^/]+)\/files\/(REGISTRATION|REP_AUTH)\/([^/]+)$/);
  const report=path.match(/^\/office\/cases\/([^/]+)\/versions\/([^/]+)\/inspections\/([^/]+)\/files\/(LEGAL_EN|LEGAL_SR|TRANSLATION_BN)\/([^/]+)$/);
  if(req.method==='PUT'&&(registry||report)){
   if(typeof scanFormat!=='function')return fail(503,'TEMPORARILY_UNAVAILABLE',true);
   const match=registry??report;
   if(!match.slice(1).every(x=>id(x)||['REGISTRATION','REP_AUTH','LEGAL_EN','LEGAL_SR','TRANSLATION_BN'].includes(x)))return bad();
   const contentType=req.headers.get('content-type')||'',sha=req.headers.get('x-owbd-sha256'),sizeRaw=req.headers.get('x-owbd-size')||'';
   if(!mime(contentType)||!digest(sha)||!/^\d+$/.test(sizeRaw))return bad();
   const size=Number(sizeRaw);if(!Number.isSafeInteger(size)||size<1||size>10485760)return bad();
   let storageKey,attach;
   if(registry){
    const [,company,profile,slot,key]=registry;
    const d=await rpc('owbd_office_registry_file_descriptor',{...base,p_company:company,p_profile:profile,p_slot:slot,p_key:key,p_mime:contentType,p_size:size,p_sha:sha});
    const expected=['office-registry',company,profile,actor,key,slot].join('/');
    if(d?.bucket!=='owbd-evidence'||d.storageKey!==expected)throw Error('descriptor');
    storageKey=expected;
    attach=()=>rpc('owbd_office_registry_file_attach',{...base,p_company:company,p_profile:profile,p_slot:slot,p_key:key,p_mime:contentType,p_size:size,p_sha:sha,p_clean:true});
   }else{
    const [,caseId,version,inspection,category,key]=report;
    const rev=req.headers.get('x-owbd-revision')||'',ref=req.headers.get('x-owbd-referral');
    if(!/^\d+$/.test(rev)||!revision(Number(rev))||(ref!==null&&!id(ref))||contentType!=='application/pdf')return bad();
    const d=await rpc('owbd_office_report_upload_descriptor',{...base,p_case:caseId,p_version:version,p_inspection:inspection,p_expected:Number(rev),p_referral:ref,p_category:category,p_key:key,p_mime:contentType,p_size:size,p_digest:sha});
    storageKey=['office',caseId,version,inspection,actor,key,category+'.pdf'].join('/');
    if(d?.bucket!=='owbd-evidence'||d.storageKey!==storageKey)throw Error('descriptor');
    attach=()=>rpc('owbd_office_file',{...base,p_case:caseId,p_version:version,p_inspection:inspection,p_expected:Number(rev),p_referral:ref,p_category:category,p_key:key,p_mime:contentType,p_size:size,p_digest:sha,p_clean:true});
   }
   const descriptor={sizeBytes:size,sha256:sha,mimeType:contentType};
   let bytes;try{bytes=await readVerifiedBytes(req.body,descriptor,scanFormat);}catch{return bad();}
   const objectUrl=url+'/storage/v1/object/owbd-evidence/'+encodePath(storageKey);
   const authHeaders={apikey:serviceKey,Authorization:'Bearer '+serviceKey};
   const uploaded=await fetchImpl(objectUrl,{method:'POST',headers:{...authHeaders,'Content-Type':contentType,'x-upsert':'false'},body:bytes,signal:AbortSignal.timeout(20000)});
   if(!uploaded.ok){
    const e=await uploaded.json().catch(()=>({}));
    if(uploaded.status!==409&&!(uploaded.status===400&&['Duplicate','ResourceAlreadyExists'].includes(e.code??e.error)))throw Error('storage');
    const existing=await fetchImpl(url+'/storage/v1/object/authenticated/owbd-evidence/'+encodePath(storageKey),{headers:authHeaders,signal:AbortSignal.timeout(20000)});
    if(!existing.ok)throw Error('storage');
    try{await readVerifiedBytes(existing.body,descriptor,scanFormat);}catch{return fail(409,'INVALID_STATE');}
   }
   const fileId=await attach();if(!id(fileId))throw Error('response');
   return reply({fileId,sha256:sha,sizeBytes:size,mimeType:contentType});
  }
  return fail(404,'UNAVAILABLE');
 }catch(e){
  if(e.code==='42501')return fail(404,'UNAVAILABLE');
  if(e.code==='40001')return fail(409,'STALE_VERSION');
  if(e.code==='23505')return fail(409,'IDEMPOTENCY_CONFLICT');
  if(e.code==='55000')return fail(409,'INVALID_STATE');
  if((typeof e.code==='string'&&e.code.startsWith('22'))||['23514','23502'].includes(e.code)||e.message==='validation'||e instanceof SyntaxError)return bad();
  if(e.status===429)return fail(429,'RATE_LIMIT',true);
  return fail(503,'TEMPORARILY_UNAVAILABLE',true);
 }
}


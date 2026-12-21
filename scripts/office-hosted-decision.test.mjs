import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {exerciseOfficeDecision,checkOfficePersistence} from './office-hosted-decision.mjs';
import {makeSyntheticPdf,makeSyntheticSitePng} from './hosted-acceptance-handoff.mjs';

const origin='https://kxnwyeqyutuedowmrjll.supabase.co';
const base=origin+'/functions/v1/owbd-api-candidate';
const env=data=>({meta:{contractVersion:'1.1',requestId:randomUUID(),serverTime:new Date().toISOString()},data});
const sha=b=>createHash('sha256').update(b).digest('hex');
const required=['rsLead','rsInspector','rsLegal','rsDecider','rsReleaser','client','foreignClient'];
function scenario(){
 const subjects=Object.fromEntries(required.map(k=>[k,randomUUID()]));
 const tokens=Object.fromEntries(required.map(k=>[k,k]));
 const state={caseId:randomUUID(),versionId:randomUUID(),receiptId:randomUUID()};
 const marker='ABCDEF123456',sites=['WORKPLACE','ACCOMMODATION'].map(type=>({id:randomUUID(),type,address:'Synthetic '+type}));
 const labels=Array.from({length:30},(_,n)=>({id:'C'+String(n+1).padStart(2,'0'),area:['EMPLOYER','WORKPLACE','ACCOMMODATION'][n%3],en:'Criterion',bn:'মানদণ্ড'}));
 const files=new Map(),stages=new Map(),assignments=new Map(),calls=[];
 const file=(bytes,extra={})=>{const id=randomUUID(),b=Buffer.from(bytes);
  const f={fileId:id,filename:id+'.pdf',sizeBytes:b.length,sha256:sha(b),status:'VERIFIED',...extra};
  files.set(id,{f,bytes:b});return f;};
 const source=file('synthetic source');
 let revision=1,caseRevision=1,inspection=null,attested=false,verified=false,createdSites=0,legalFiles,submitted=false,
  decided=false,summary,rendered=false,released=false,withdrawn=false;
 const inspectionView=()=>({inspectionId:inspection.id,applicationVersionId:state.versionId,revision,
  status:inspection.status,fields:inspection.fields,access:inspection.access,criteria:inspection.criteria,
  evidence:inspection.evidence,allowedActions:['A37']});
 const context=()=>({caseId:state.caseId,caseVersionRevision:caseRevision,canStart:verified&&!inspection,
  attested,sites,criterionLabels:labels,inspection:inspection?inspectionView():null});
 const wrap=d=>Response.json(env(d));
 const body=async o=>typeof o.body==='string'?JSON.parse(o.body):{};
 async function fetchImpl(url,o={}){
  const u=new URL(url),p=u.pathname.replace('/functions/v1/owbd-api-candidate',''),method=o.method??'GET';
  const actor=o.headers?.Authorization?.replace('Bearer ','');calls.push({p,method,actor});
  assert.equal(u.origin,origin);
  if(p.endsWith('/serbia-preparation')&&method==='GET')return wrap({caseId:state.caseId,revision:caseRevision,
   canVerify:!verified,canAddSite:verified,employerId:verified?subjects.rsLead:undefined,
   declaredEmployer:{country:'RS',name:'Synthetic employer '+marker,registration:'SYNTH-REG-'+marker},sourceFiles:[source],sites:sites.slice(0,createdSites)});
  if(p.endsWith('/serbia-preparation/employer')){verified=true;caseRevision++;return wrap({employerId:subjects.rsLead});}
  if(p.endsWith('/serbia-preparation/sites')){const b=await body(o);sites[createdSites].address=b.address;createdSites++;caseRevision++;return wrap({siteId:sites[createdSites-1].id});}
  let m;
  if((m=p.match(/\/assignments\/([^/]+)$/))){
   const duty=m[1],current=assignments.get(duty);
   if(method==='GET')return wrap({caseId:state.caseId,caseRevision,canChange:true,current,
    candidates:Object.values(subjects).map(id=>({id}))});
   const b=await body(o),a={assignmentId:randomUUID(),revision:1,officerId:b.officerId};
   assignments.set(duty,a);caseRevision++;return wrap({assignmentId:a.assignmentId});
  }
  if(p.endsWith('/physical')&&method==='GET')return wrap(context());
  if(p.endsWith('/physical/start')){inspection={id:randomUUID(),status:'DRAFT',fields:{},access:[],criteria:[],evidence:[]};
   revision=1;return wrap(context());}
  if(p.endsWith('/physical/attest')){attested=true;revision++;return wrap(context());}
  if(p==='/uploads/stage'){
   const b=await body(o),stageId=randomUUID();stages.set(stageId,{...b});
   return wrap({stageId,uploadUrl:base+'/uploads/'+stageId+'/bytes',maxBytes:10485760});
  }
  if((m=p.match(/^\/uploads\/([^/]+)\/bytes$/))){
   const s=stages.get(m[1]);s.bytes=Buffer.from(await o.body.arrayBuffer());return wrap({});
  }
  if((m=p.match(/^\/uploads\/([^/]+)\/attach$/))){
   const s=stages.get(m[1]);revision++;
   const f=file(s.bytes,{fieldId:s.fieldId,criterionId:s.criterionId,linkId:randomUUID(),mimeType:s.mimeType,parentVersion:revision});
   inspection.evidence.push({...f,fieldId:s.fieldId==='CRITERION_EVIDENCE'?'F-0457':s.fieldId});
   return wrap(f);
  }
  if((m=p.match(/^\/inspections\/([^/]+)(?:\/(access|lock))?$/))){
   const b=await body(o);revision++;
   if(m[2]==='access'){inspection.access.push({area:b.area,result:b.result,actualVisitAt:b.actualVisitAt});
    inspection.fields['F-0448']='2026-12-21';}
   else if(m[2]==='lock')inspection.status='LOCKED';
   else if(b.formId==='FM17')inspection.criteria.push({criterionId:b.criterionId,result:b.fields['F-0455'],
    comment:b.fields['F-0456'],evidenceId:b.fields['F-0457']});
   else Object.assign(inspection.fields,b.fields);
   return wrap(inspectionView());
  }
  if(p.includes('/files/')&&method==='GET'){
   const key=p.split('/').at(-1),f=files.get(key)??files.get(key==='EN'?legalFiles?.english.fileId:legalFiles?.serbian.fileId);
   assert.ok(f,'Unknown file');return new Response(f.bytes);
  }
  if(/\/versions\/[^/]+\/inspections\/[^/]+\/files\//.test(p)&&method==='PUT'){
   const bytes=Buffer.from(await o.body.arrayBuffer()),f=file(bytes);
   legalFiles??={};legalFiles[p.split('/').at(-2)==='LEGAL_EN'?'english':'serbian']=f;
   return wrap(f);
  }
  if(p.endsWith('/legal')&&method==='GET')return wrap({caseId:state.caseId,applicationVersionId:state.versionId,
   inspectionId:inspection.id,revision:legalFiles?1:0,previewDigest:'a'.repeat(64),
   allowedActions:legalFiles?['N02','N03']:['N02'],legalAssessment:{enFile:legalFiles?.english,srFile:legalFiles?.serbian}});
  if(p.endsWith('/legal')&&method==='PATCH')return wrap({caseId:state.caseId,revision:1});
  if(p.endsWith('/legal/submit')){submitted=true;return wrap({caseId:state.caseId,stage:'FINAL'});}
  if(p.endsWith('/review/RS_DECIDER'))return wrap({caseId:state.caseId,revision:2,previewDigest:'b'.repeat(64),allowedActions:['A42']});
  if(p.endsWith('/review')){assert.ok(submitted);decided=true;return wrap({caseId:state.caseId,stage:'DECIDED',decisionId:subjects.rsDecider});}
  if(p.endsWith('/public-summary')&&method==='GET'){
   const en=legalFiles.english,sr=legalFiles.serbian;
   return wrap({caseId:state.caseId,caseRevision,decisionId:subjects.rsDecider,englishFileId:en.fileId,
    serbianFileId:sr.fileId,englishFile:{...en,language:'EN'},serbianFile:{...sr,language:'SR'},
    previewDigest:'c'.repeat(64),canApprove:!summary,summary});
  }
  if(p.endsWith('/public-summary')&&method==='POST'){const b=await body(o);assert.ok(decided);summary=b.summary;
   return wrap({caseId:state.caseId,decisionId:subjects.rsDecider});}
  if(p==='/reports/render'){rendered=true;return wrap({reportId:subjects.rsReleaser,status:'DRAFT'});}
  if(p.endsWith('/preview'))return wrap({reportId:subjects.rsReleaser,status:released?'VALID':'DRAFT',
   revision:3,fields:{'F-0505':subjects.rsDecider}});
  if(p.endsWith('/release')){assert.ok(rendered);released=true;return wrap({reportId:subjects.rsReleaser,status:'VALID'});}
  if(p.endsWith('/distribution')){
   return wrap({items:['OWBD','BD_MINISTRY','BMET','RS_OFFICE','ARCHIVE'].map(recipient=>({
    recipient,status:'SIMULATED',copyEvidence:{acknowledgedAt:'2026-12-21T12:00:00Z',ackDigest:'d'.repeat(64)}}))});
  }
  if(p.endsWith('/released-report')){
   if(actor==='foreignClient'||withdrawn)return Response.json({error:{code:'UNAVAILABLE'}},{status:403});
   return wrap({status:'VALID',projection:'CITIZEN',locale:u.searchParams.get('locale')});
  }
  if(p.endsWith('/withdraw')){released=false;withdrawn=true;return wrap({status:'WITHDRAWN'});}
  throw Error('Unexpected '+method+' '+p);
 }
 const call=async(token,method,path,b)=>{const r=await fetchImpl(base+path,{method,headers:{Authorization:'Bearer '+token},
  ...(b===undefined?{}:{body:JSON.stringify(b)})});return {status:r.status,json:await r.json()};};
 return {args:{cfg:{supabaseUrl:origin,apiBaseUrl:base,anonKey:'public',acceptanceScope:'candidate'},
  tokens,subjects,state,marker,fetchImpl,call,makePdf:makeSyntheticPdf,makePng:makeSyntheticSitePng},calls};
}
test('Synthetic decision runner completes only the scoped case and reads five copies',async()=>{
 const {args,calls}=scenario(),r=await exerciseOfficeDecision(args);
 assert.deepEqual(Object.values(r).map(x=>x.status),['PASS','PASS','PASS'],JSON.stringify(r));
 assert.equal(calls.filter(c=>c.p.includes('/uploads/')&&c.p.endsWith('/attach')).length,33);
 assert.equal(calls.filter(c=>c.p.endsWith('/released-report')).length,5);
});
test('Missing or duplicate identities never make requests',async()=>{
 const {args,calls}=scenario();args.subjects.rsLegal=args.subjects.rsInspector;
 const r=await exerciseOfficeDecision(args);
 assert.equal(r.J12_SERBIA_INSPECTION_DECISION.status,'BLOCKED');assert.equal(calls.length,0);
});
test('SQL proof requires matching case, version and every true relational check',async()=>{
 const {args}=scenario(),state=args.state;
 const checks=Object.fromEntries(['lockedIntake','simulatedPayment','receivedTransfer','lockedInspection','thirtyCriteria',
  'physicalAttestation','decision','approvedSummary','fiveRetainedCopies','acknowledgedCopies','withdrawnRelease',
  'distinctAssignments','resolvedEvidence'].map(k=>[k,true]));
 const call=async()=>({status:200,json:env({caseId:state.caseId,versionId:state.versionId,checks,passed:true})});
 assert.equal((await checkOfficePersistence({call,adminToken:'admin',state})).status,'PASS');
 checks.distinctAssignments=false;
 assert.equal((await checkOfficePersistence({call,adminToken:'admin',state})).status,'FAIL');
 assert.equal((await checkOfficePersistence({call,adminToken:'',state})).status,'BLOCKED');
});

// Browser transport for the office workflow. Supply a managed session token, never a service key.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const roles=['BD_INTAKE','RS_LEGAL','RS_FINAL','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER'];
const slots=['REGISTRATION','REP_AUTH'];
const categories=['LEGAL_EN','LEGAL_SR','TRANSLATION_BN'];
const mime=['application/pdf','image/jpeg','image/png'];
const intakeSlots=['F-0260','F-0261','F-0262','F-0263','F-0264','OW14-F01','OW14-F02','OW14-F03'];
const intakeOperations=['A02','A03','A07','A08','A09','A10','A11','A12','A14','A17','A83'];
const reviewCategories=[
 'INSPECTION_REPORT','WORKPLACE_PHOTO','ACCOMMODATION_PHOTO',
 ...Array.from({length:10},(_,i)=>'EM'+String(i+1).padStart(2,'0')),
 ...Array.from({length:10},(_,i)=>'WO'+String(i+1).padStart(2,'0')),
 ...Array.from({length:10},(_,i)=>'AC'+String(i+1).padStart(2,'0')),
 'LEGAL_EN','LEGAL_SR','TRANSLATION_BN',
];
const sixDigitCode=/^\d{6}$/;
const invalid=()=>{throw Error('VALIDATION_FAILED');};
const validId=x=>typeof x==='string'&&uuid.test(x);
const id=x=>validId(x)?x:invalid();
const choice=(x,options)=>options.includes(x)?x:invalid();
const rev=x=>Number.isSafeInteger(x)&&x>=0?String(x):invalid();
const cleanRef=x=>typeof x==='string'&&x.trim().length>=1&&x.trim().length<=255&&!/[\x00-\x1f]/.test(x)?x.trim():invalid();
const makeError=(code,status)=>{const err=Error(typeof code==='string'&&/^[A-Z_]+$/.test(code)?code:'TEMPORARILY_UNAVAILABLE');err.code=err.message;if(typeof status==='number')err.status=status;return err;};
const assertEnvelope=payload=>{if(!payload||typeof payload!=='object'||!('data' in payload))throw makeError('INVALID_RESPONSE');return payload;};
const hash=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
export function createOfficeApiClient({url,publicKey,getAccessToken,slug='owbd-api',fetchImpl=fetch}){
 const origin=new URL(url);
 if(origin.protocol!=='https:'||origin.username||origin.password||origin.search||origin.hash||origin.pathname!=='/'||
  !['owbd-api','owbd-api-candidate'].includes(slug)||!publicKey||typeof getAccessToken!=='function')invalid();
 const base=origin.origin+'/functions/v1/'+slug;
 async function send(path,{method='GET',body,headers={},signal}={}){
  const token=await getAccessToken();if(typeof token!=='string'||!token||/\s/.test(token))throw makeError('UNAUTHENTICATED',401);
  const safeHeaders={...headers};delete safeHeaders['X-OWBD-Context'];delete safeHeaders['x-owbd-context'];
  const response=await fetchImpl(base+path,{method,headers:{apikey:publicKey,Authorization:'Bearer '+token,...safeHeaders},...(body===undefined?{}:{body}),...(signal?{signal}:{})});
  if(!response.ok){const payload=await response.json().catch(()=>null);throw makeError(payload?.error?.code??(response.status===401?'UNAUTHENTICATED':response.status===403?'FORBIDDEN':response.status===409?'STALE_VERSION':response.status===422?'VALIDATION_FAILED':response.status===429?'RATE_LIMITED':'TEMPORARILY_UNAVAILABLE'),response.status);}
  return response;
 }
 const json=async(path,body)=>(await send(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
 const patch=async(path,body)=>(await send(path,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
 const casePath=caseId=>'/cases/'+id(caseId);
 const localeQuery=locale=>'?locale='+choice(locale,['EN','BN']);
 async function upload(path,file,extra={}){
  if(!(file instanceof Blob)||!mime.includes(file.type)||file.size<1||file.size>10485760)invalid();
  const headers={'Content-Type':file.type,'X-OWBD-Size':String(file.size),'X-OWBD-SHA256':await hash(file),...extra};
  return (await send(path,{method:'PUT',headers,body:file})).json();
 }
 return {
  intakeContext:()=>json('/office/intake-context'),
  intakeOptions:(set,locale)=>json('/reference/'+choice(set,['passport_type','salary_currency'])+
   '?'+new URLSearchParams({locale:choice(locale,['EN','BN']),limit:'50'})),
  paymentMethods:(group,locale)=>json('/reference/payment_method?'+new URLSearchParams({
   locale:choice(locale,['EN','BN']),parent:choice(group,['MOBILE','BANKING','CARD','BRANCH']),limit:'50'})),
  readReceipt:(caseId,locale)=>json('/cases/'+id(caseId)+'/receipt'+localeQuery(locale)),
  readIntake:(caseId,locale)=>json('/cases/'+id(caseId)+'?locale='+choice(locale,['EN','BN'])),
  saveIntakeForm:(caseId,body)=>patch('/cases/'+id(caseId)+'/draft',body),
  finalizeIntake:(caseId,body)=>json('/cases/'+id(caseId)+'/finalize',body),
  cancelIntake:(caseId,body)=>json('/cases/'+id(caseId)+'/cancel',body),
  createPayment:(caseId,body)=>json('/payments/'+id(caseId)+'/order',body),
  simulatePayment:(orderId,body)=>json('/orders/'+id(orderId)+'/simulate',body),
  paymentStatus:orderId=>json('/orders/'+id(orderId)+'/status'),
  cancelPayment:(attemptId,body)=>json('/attempts/'+id(attemptId)+'/cancel',body),
  removeIntakeFile:async(linkId,revision,requestKey)=>{
   id(linkId);rev(revision);id(requestKey);
   const result=await (await send('/uploads/'+linkId,{method:'DELETE',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({expectedVersion:revision,requestKey})})).json();
   if(!Number.isSafeInteger(result?.data?.parentVersion)||result.data.parentVersion<=revision)throw Error('INVALID_RESPONSE');
   return result;
  },
  downloadIntake:async(document,requestKey)=>{
   id(document?.fileId);id(requestKey);
   if(!/^[0-9a-f]{64}$/.test(document.sha256)||!Number.isSafeInteger(document.sizeBytes))invalid();
   const grant=(await json('/files/'+document.fileId+'/grant',{purpose:'INTAKE',requestKey})).data;
   const prefix=base+'/files/grants/';
   if(typeof grant?.grantUrl!=='string'||!grant.grantUrl.startsWith(prefix)||
      !/^[0-9a-f]{64}$/.test(grant.grantUrl.slice(prefix.length))||grant.fileId!==document.fileId)throw Error('INVALID_RESPONSE');
   const blob=await (await send('/files/grants/'+grant.grantUrl.slice(prefix.length))).blob();
   if(blob.size!==document.sizeBytes||await hash(blob)!==document.sha256)throw Error('INVALID_RESPONSE');
   return blob;
  },
  uploadIntake:async(version,revision,field,file,stageKey,attachKey)=>{
   id(version);rev(revision);id(stageKey);id(attachKey);
   if(!['F-0260','F-0261','F-0262','F-0263','F-0264','OW14-F01','OW14-F02','OW14-F03'].includes(field)||
      !(file instanceof Blob)||!mime.includes(file.type)||file.size<1||file.size>10485760||
      typeof file.name!=='string'||!file.name||file.name.length>255||/[\x00-\x1f/\\]/.test(file.name))invalid();
   const sha256=await hash(file);
   const staged=await json('/uploads/stage',{parentType:'APPLICATION_DRAFT',parentId:version,
    expectedVersion:revision,fieldId:field,filename:file.name,mimeType:file.type,sizeBytes:file.size,sha256,requestKey:stageKey});
   const d=staged?.data;
   if(!d||!uuid.test(d.stageId)||d.uploadUrl!==base+'/uploads/'+d.stageId+'/bytes'||d.maxBytes<file.size)throw Error('INVALID_RESPONSE');
   await send('/uploads/'+d.stageId+'/bytes',{method:'PUT',headers:{'Content-Type':file.type},body:file});
   const attached=await json('/uploads/'+d.stageId+'/attach',{expectedVersion:revision,requestKey:attachKey});
   const a=attached?.data;
   if(!a||!uuid.test(a.fileId)||!uuid.test(a.linkId)||a.fieldId!==field||a.sha256!==sha256||
      a.sizeBytes!==file.size||a.mimeType!==file.type||!Number.isSafeInteger(a.parentVersion)||a.parentVersion<=revision)throw Error('INVALID_RESPONSE');
   return attached;
  },
  bdIntakeQueue:(role,{after,search='',signal}={})=>{
   choice(role,['BD_INTAKE','BD_REVIEWER','BD_LEAD']);if(after!==undefined)id(after);
   if(typeof search!=='string'||search.length>128)invalid();
   const q=new URLSearchParams({search,...(after?{after}:{})});return send('/office/intake-queue/'+role+'?'+q,{signal}).then(response=>response.json());
  },
  companies:async({after,search=''}={})=>{
   if(after!==undefined)id(after);if(typeof search!=='string'||search.length>128)invalid();
   const q=new URLSearchParams({search,...(after?{after}:{})});
   const response=await json('/office/companies?'+q),rows=response?.data;
   if(!Array.isArray(rows)||rows.length>20||rows.some((r,i)=>!r||!validId(r.id)||!validId(r.profileId)||
     typeof r.registrationNumber!=='string'||typeof r.legalName!=='string'||!r.legalName.trim()||
     !Number.isSafeInteger(r.caseCount)||r.caseCount<0||(i>0&&rows[i-1].id>=r.id)||(after&&r.id<=after)))
    throw Error('INVALID_OFFICE_RESPONSE');
   return response;
  },
  companySubmission:(caseId,operation,args={})=>{
   choice(operation,['READ','ADD','FINALIZE','ORDER']);
   return json('/office/cases/'+id(caseId)+'/company-submission',{operation,args});
  },
  roster:(company,after)=>json('/office/companies/'+id(company)+'/roster'+(after?'?after='+id(after):'')),
  saveProfile:body=>json('/office/profiles',body),
  confirmProfile:(company,body)=>json('/office/companies/'+id(company)+'/confirm',body),
  createIntake:(company,body)=>json('/office/companies/'+id(company)+'/intake',body),
  queue:(role,{after,search='',signal}={})=>{
   choice(role,['RS_LEGAL','RS_FINAL','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER']);if(after!==undefined)id(after);
   if(typeof search!=='string'||search.length>128)invalid();
   const q=new URLSearchParams({search,...(after?{after}:{})});return send('/office/queue/'+role+'?'+q,{signal}).then(response=>response.json());
  },
  clockNotices:({signal}={})=>send('/office/clock-notices',{signal}).then(response=>response.json()),
  escalations:mode=>json('/office/escalations?mode='+choice(mode,['ADMIN','LEAD'])),
  designateEscalation:(task,body)=>json('/office/escalations/'+id(task)+'/designate',body),
  acknowledgeEscalation:(task,body)=>json('/office/escalations/'+id(task)+'/ack',body),
  leadCases:({after,search=''}={})=>{
   if(typeof search!=='string'||search.length>128)invalid();
   const q=new URLSearchParams();if(after)q.set('after',id(after));if(search)q.set('search',search);
   return json('/office/lead-cases'+(q.size?'?'+q:''));
  },
  assignmentDirectory:(caseId,duty)=>json('/office/cases/'+id(caseId)+'/assignments/'+choice(duty,['RS_INSPECTION','RS_LEGAL','RS_DECISION','BD_TRANSLATOR','BD_GOV_RECORDER','RS_RELEASE'])),
  changeAssignment:(caseId,duty,body)=>json('/office/cases/'+id(caseId)+'/assignments/'+choice(duty,['RS_INSPECTION','RS_LEGAL','RS_DECISION','BD_TRANSLATOR','BD_GOV_RECORDER','RS_RELEASE']),body),
  evidenceContext:(caseId,role,after)=>json('/office/cases/'+id(caseId)+'/evidence-requests/'+choice(role,['RS_LEAD','RS_INSPECTOR','RS_DECIDER'])+(after?'?after='+id(after):'')),
  evidenceCommand:(caseId,role,body)=>json('/office/cases/'+id(caseId)+'/evidence-requests/'+choice(role,['RS_LEAD','RS_INSPECTOR','RS_DECIDER']),body),
  evidenceFile:async(caseId,role,fileId)=>(await send('/office/cases/'+id(caseId)+'/evidence-requests/'+choice(role,['RS_LEAD','RS_INSPECTOR','RS_DECIDER'])+'/files/'+id(fileId))).blob(),
  holdView:caseId=>json('/office/cases/'+id(caseId)+'/hold'),
  holdCommand:(caseId,release,body)=>json('/office/cases/'+id(caseId)+'/hold'+(release?'/release':''),body),
  pendingNotices:()=>json('/office/pending-notices'),
  reviewView:(caseId,role)=>json('/office/cases/'+id(caseId)+'/review/'+choice(role,roles.slice(1))),
  review:(caseId,body)=>{choice(body?.action,['ACCEPT','REJECT','PENDING']);return json('/office/cases/'+id(caseId)+'/review',body);},
  legalView:(caseId,locale)=>json(casePath(caseId)+'/legal'+localeQuery(locale)),
  saveLegal:(caseId,body)=>patch(casePath(caseId)+'/legal',body),
  submitLegal:(caseId,body)=>json(casePath(caseId)+'/legal/submit',body),
  refer:(caseId,body)=>json(casePath(caseId)+'/referral',body),
  translationView:(caseId,locale)=>json(casePath(caseId)+'/translation'+localeQuery(locale)),
  saveTranslation:(caseId,body)=>patch(casePath(caseId)+'/translation',body),
  submitTranslation:(caseId,body)=>json(casePath(caseId)+'/translation/submit',body),
  recordGovernmentDecision:(caseId,body)=>json(casePath(caseId)+'/government-decision',body),
  assign:(caseId,body)=>json('/office/cases/'+id(caseId)+'/assign',body),
  uploadRegistry:(company,profile,slot,key,file)=>upload('/office/companies/'+id(company)+'/profiles/'+id(profile)+'/files/'+choice(slot,slots)+'/'+id(key),file),
  uploadReport:(caseId,version,inspection,category,key,revision,referral,file)=>{
   const headers={'X-OWBD-Revision':rev(revision),...(referral?{'X-OWBD-Referral':id(referral)}:{})};
   if(file?.type!=='application/pdf')invalid();
   return upload('/office/cases/'+id(caseId)+'/versions/'+id(version)+'/inspections/'+id(inspection)+'/files/'+choice(category,categories)+'/'+id(key),file,headers);
  },
  agencyLicenses:(caseId,agency)=>json('/office/cases/'+id(caseId)+'/agency-licenses/'+id(agency)),
  linkAgencyLicense:(caseId,body)=>json('/office/cases/'+id(caseId)+'/agency-license',body),
  policyQueue:(kind,{after,search='',role,signal}={})=>{
   choice(kind,['physical','government','release','referral','transfer']);if(after!==undefined)id(after);
   if(typeof search!=='string'||search.length>128)invalid();
   const paths={transfer:'transfer-queue',physical:'physical-queue',government:'government-corrections',release:'release-queue',referral:'referral-exceptions'};
   const q=new URLSearchParams({search,...(after?{after}:{})});
   if(kind==='referral')q.set('role',choice(role,['RS_FINAL','RS_LEAD','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER']));
   return send('/office/'+paths[kind]+'?'+q,{signal}).then(response=>response.json());
  },
  receiveTransfer:(transferId,body)=>json('/handoff/'+id(transferId)+'/receive',body),
  physical:caseId=>json('/office/cases/'+id(caseId)+'/physical'),
  startPhysical:(caseId,body)=>json('/office/cases/'+id(caseId)+'/physical/start',body),
  attestPhysical:(caseId,body)=>json('/office/cases/'+id(caseId)+'/physical/attest',body),
  saveInspection:(inspection,body)=>patch('/inspections/'+id(inspection),body),
  recordAccess:(inspection,body)=>json('/inspections/'+id(inspection)+'/access',body),
  lockInspection:(inspection,body)=>json('/inspections/'+id(inspection)+'/lock',body),
  uploadInspection:async(inspection,revision,field,file,stageKey,attachKey,scope={})=>{
   id(inspection);rev(revision);id(stageKey);id(attachKey);
   choice(field,['F-0276','F-0277','F-0279','F-0281','F-0282','CRITERION_EVIDENCE']);
   if(!(file instanceof Blob)||!mime.includes(file.type)||file.size<1||file.size>10485760||
     typeof file.name!=='string'||!file.name||file.name.length>255||/[\x00-\x1f/\\]/.test(file.name))invalid();
   if(field==='F-0279'&&file.type!=='application/pdf')invalid();
   if(['F-0276','F-0277'].includes(field)&&(!file.type.startsWith('image/')||file.size>8388608))invalid();
   if(field==='CRITERION_EVIDENCE'){if(typeof scope.criterionId!=='string'||!['EMPLOYER','WORKPLACE','ACCOMMODATION'].includes(scope.area))invalid();}
   else if(Object.keys(scope).length)invalid();
   const sha256=await hash(file);
   const stage=(await json('/uploads/stage',{parentType:'INSPECTION',parentId:inspection,expectedVersion:revision,
     fieldId:field,filename:file.name,mimeType:file.type,sizeBytes:file.size,sha256,requestKey:stageKey,...scope})).data;
   if(!stage||!uuid.test(stage.stageId)||stage.uploadUrl!==base+'/uploads/'+stage.stageId+'/bytes'||stage.maxBytes<file.size)throw Error('INVALID_RESPONSE');
   await send('/uploads/'+stage.stageId+'/bytes',{method:'PUT',headers:{'Content-Type':file.type},body:file});
   const attached=await json('/uploads/'+stage.stageId+'/attach',{expectedVersion:revision,requestKey:attachKey});
   const a=attached.data;
   if(!a||!uuid.test(a.fileId)||!uuid.test(a.linkId)||a.fieldId!==field||a.sha256!==sha256||
      a.sizeBytes!==file.size||a.mimeType!==file.type||a.parentVersion!==revision+1)throw Error('INVALID_RESPONSE');
   return attached;
  },
  referralException:(caseId,role)=>json('/office/cases/'+id(caseId)+'/referral-exception?role='+choice(role,['RS_LEAD','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER'])),
  reviewReferral:(caseId,role,body)=>json('/office/cases/'+id(caseId)+'/referral-exception?role='+choice(role,['RS_LEAD','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER']),body),
  serbiaPreparation:caseId=>json('/office/cases/'+id(caseId)+'/serbia-preparation'),
  verifyEmployer:(caseId,body)=>json('/office/cases/'+id(caseId)+'/serbia-preparation/employer',body),
  addSite:(caseId,body)=>json('/office/cases/'+id(caseId)+'/serbia-preparation/sites',body),
  governmentCorrection:caseId=>json('/office/cases/'+id(caseId)+'/government-correction'),
  correctGovernment:(caseId,body)=>json('/office/cases/'+id(caseId)+'/government-correction',body),
  publicSummary:caseId=>json('/office/cases/'+id(caseId)+'/public-summary'),
  approveSummary:(caseId,body)=>json('/office/cases/'+id(caseId)+'/public-summary',body),
  policyFile:async(caseId,kind,file,role)=>{
   id(caseId);choice(kind,['physical','referral-exception','serbia-preparation','public-summary']);
   const tail=kind==='public-summary'?choice(file.language,['EN','SR']):id(file.fileId);
   const q=kind==='referral-exception'?'?role='+choice(role,['RS_LEAD','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER']):'';
   const blob=await (await send('/office/cases/'+caseId+'/'+kind+'/files/'+tail+q)).blob();
   if(blob.size!==file.sizeBytes||await hash(blob)!==file.sha256)throw Error('INVALID_RESPONSE');
   return blob;
  },
  renderReport:body=>json('/reports/render',body),
  reportPreview:(report,locale)=>json('/reports/'+id(report)+'/preview'+localeQuery(locale)),
  releaseReport:(report,body)=>json('/reports/'+id(report)+'/release',body),
  download:async(fileId,role)=>(await send('/office/files/'+id(fileId)+'?role='+choice(role,roles))).blob(),
  // v50 candidate restricted-simulation endpoints (isolated to owbd-api-candidate)
  createIndividualIntake:async body=>{
   if(body?.authorityAccepted!==true)invalid();
   const requestKey=id(body.requestKey);
   const env=assertEnvelope(await json('/office/individual/intake',{authorityAccepted:true,requestKey}));
   const d=env.data;
   if(!d||!uuid.test(d.caseId)||!uuid.test(d.applicationVersionId)||!Number.isSafeInteger(d.revision))throw makeError('INVALID_RESPONSE');
   return env;
  },
  intakeCommand:async(caseId,body)=>{
   id(caseId);
   const operation=choice(body?.operation,intakeOperations);
   if(!body?.args||typeof body.args!=='object'||Array.isArray(body.args))invalid();
   const payload={operation,args:body.args,...(body.resourceId!==undefined?{resourceId:id(body.resourceId)}:{})};
   return assertEnvelope(await json('/office/cases/'+caseId+'/intake-command',payload));
  },
  recordSimulatedReference:async(caseId,body)=>{
   id(caseId);
   const expectedVersion=Number(rev(body?.expectedVersion));
   const fieldId=choice(body?.fieldId,intakeSlots);
   const reference=cleanRef(body?.reference);
   const result=choice(body?.result,['ACCEPTED','REJECTED']);
   const requestKey=id(body?.requestKey);
   const previousFileId=body?.previousFileId!==undefined?id(body.previousFileId):undefined;
   const env=assertEnvelope(await json('/office/cases/'+caseId+'/simulated-reference',{
    expectedVersion,fieldId,reference,result,requestKey,
    ...(previousFileId?{previousFileId}:{}),
   }));
   const d=env.data;
   if(!d||typeof d!=='object')throw makeError('INVALID_RESPONSE');
   if(d.parentVersion!==undefined&&(!Number.isSafeInteger(d.parentVersion)||d.parentVersion<=expectedVersion))throw makeError('INVALID_RESPONSE');
   return env;
  },
  simulatedReferences:async caseId=>{
   id(caseId);
   const env=assertEnvelope(await json('/office/cases/'+caseId+'/simulated-references'));
   const d=env.data;
   if(!d||!Array.isArray(d.references)||!Number.isSafeInteger(d.parentVersion))throw makeError('INVALID_RESPONSE');
   return env;
  },
  issueManualAccess:async(caseId,body)=>{
   id(caseId);const requestKey=id(body?.requestKey);
   const env=assertEnvelope(await json('/office/cases/'+caseId+'/manual-access',{requestKey}));
   const d=env.data;
   if(!d||d.caseId!==caseId||!sixDigitCode.test(String(d.loginCode??''))||
      !validId(d.receiptId)||typeof d.expiresAt!=='string'||Number.isNaN(Date.parse(d.expiresAt)))
     throw makeError('INVALID_RESPONSE');
   return env;
  },
  issueSimulatedAccess:async(caseId,body)=>{
   id(caseId);
   const requestKey=id(body?.requestKey);
   const env=assertEnvelope(await json('/office/cases/'+caseId+'/simulated-access',{requestKey}));
   const d=env.data;
   const receipt=d?.receipt??d?.receiptRef??d?.receiptReference;
   if(!d||d.caseId!==caseId||!sixDigitCode.test(String(d.loginCode??''))||
      typeof receipt!=='string'||!receipt.trim()||
      typeof d.expiresAt!=='string'||Number.isNaN(Date.parse(d.expiresAt)))throw makeError('INVALID_RESPONSE');
   return env;
  },
  recordSimulatedReviewReference:async(caseId,body)=>{
   id(caseId);
   const inspectionId=id(body?.inspectionId);
   const expectedVersion=Number(rev(body?.expectedVersion));
   const category=choice(body?.category,reviewCategories);
   const reference=cleanRef(body?.reference);
   const requestKey=id(body?.requestKey);
   const env=assertEnvelope(await json('/office/cases/'+caseId+'/simulated-review-reference',{
    inspectionId,expectedVersion,category,reference,requestKey,
   }));
   const d=env.data;
   if(!d||!uuid.test(d.fileId)||typeof d.simulatedReference!=='string'||!d.simulatedReference.trim())throw makeError('INVALID_RESPONSE');
   return env;
  },
  prepareSimulatedReport:async(caseId,body)=>{
   id(caseId);
   const decisionId=id(body?.decisionId);
   const expectedVersion=Number(rev(body?.expectedVersion));
   const requestKey=id(body?.requestKey);
   return assertEnvelope(await json('/office/cases/'+caseId+'/simulated-report/prepare',{
    decisionId,expectedVersion,requestKey,
   }));
  },
 };
}

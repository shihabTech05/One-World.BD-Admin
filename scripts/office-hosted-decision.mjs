// Synthetic office acceptance. The caller must authenticate distinct, server-authorized
// test identities before invoking this runner. Candidate results never certify a release.
import { createHash, randomUUID } from 'node:crypto';
import { createOfficeApiClient } from '../src/api/office/office-client.mjs';
import { createAdminOfficeAdapter } from '../src/api/office/admin-office-adapter.mjs';
import { physicalReadiness } from '../src/api/office/physical-readiness.mjs';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUIRED=['rsLead','rsInspector','rsLegal','rsDecider','rsReleaser','client','foreignClient'];
const ensure=(ok,why)=>{if(!ok)throw Error(why);};
const canonical=e=>e?.meta?.contractVersion==='1.1'&&UUID.test(e.meta.requestId??'')&&
 Number.isFinite(Date.parse(e.meta.serverTime))&&e.data&&!e.error;
const data=e=>{ensure(canonical(e),'Invalid office response.');return e.data;};
const digest=async blob=>createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex');

export async function exerciseOfficeDecision({cfg,tokens,subjects,state,marker,fetchImpl,call,
 makePdf,makePng,newId=randomUUID}) {
 const results={};
 const ids=['J12_SERBIA_INSPECTION_DECISION','J13_REPORT_RELEASE_DISTRIBUTION','J14_CITIZEN_VISIBILITY_SYNC'];
 const block=(from,detail)=>{for(const id of ids.slice(from))results[id]={status:'BLOCKED',detail};};
 if(!UUID.test(state?.caseId??'')||!UUID.test(state?.versionId??'')||
    !UUID.test(state?.receiptId??'')||!/^[A-F0-9]{12}$/.test(marker??'')||
    REQUIRED.some(k=>!tokens?.[k]||!UUID.test(subjects?.[k]??''))||
    new Set(REQUIRED.map(k=>subjects[k])).size!==REQUIRED.length){
  block(0,'Distinct authorized synthetic office and client sessions are required.');return results;
 }
 const slug=cfg?.acceptanceScope==='candidate'?'owbd-api-candidate':'owbd-api';
 const origin='https://kxnwyeqyutuedowmrjll.supabase.co';
 const base=origin+'/functions/v1/'+slug;
 if(cfg?.supabaseUrl!==origin||cfg?.apiBaseUrl!==base||typeof fetchImpl!=='function'||
    typeof makePdf!=='function'||typeof makePng!=='function'){
  block(0,'The approved gateway and synthetic file builders are required.');return results;
 }
 const transport=(url,options={})=>{
  const u=new URL(url);
  ensure(u.origin===origin&&u.pathname.startsWith('/functions/v1/'+slug+'/'),
   'Request left the approved gateway.');
  return fetchImpl(url,{...options,redirect:'error'});
 };
 const client=key=>createOfficeApiClient({url:origin,publicKey:cfg.anonKey,slug,
  getAccessToken:async()=>tokens[key],fetchImpl:transport});
 const lead=client('rsLead'), inspector=client('rsInspector'), legal=client('rsLegal'),
  decider=client('rsDecider'), releaser=client('rsReleaser');
 const caseId=state.caseId;
 const pdf=label=>new File([makePdf(['SYNTHETIC ACCEPTANCE ONLY',marker,label])],
  'synthetic-'+marker+'-'+label+'.pdf',{type:'application/pdf'});
 const image=label=>new File([makePng(label)],'synthetic-'+marker+'-'+label+'.png',{type:'image/png'});
 const assign=async(duty,subject)=>{
  const d=data(await lead.assignmentDirectory(caseId,duty));
  ensure(d.caseId===caseId&&Number.isSafeInteger(d.caseRevision),'Invalid assignment directory.');
  if(d.current?.officerId===subject)return;
  ensure(d.canChange&&Array.isArray(d.candidates)&&d.candidates.some(c=>c.id===subject),
   'The designated synthetic officer is not an eligible distinct candidate for '+duty+'.');
  const r=data(await lead.changeAssignment(caseId,duty,{expectedRevision:d.caseRevision,
   requestKey:newId(),officerId:subject,reason:'Synthetic acceptance assignment '+marker,
   priorId:d.current?.assignmentId??null,priorRevision:d.current?.revision??null}));
  ensure(UUID.test(r.assignmentId??''),'Assignment was not recorded.');
  const after=data(await lead.assignmentDirectory(caseId,duty));
  ensure(after.current?.assignmentId===r.assignmentId&&after.current.officerId===subject,
   'Assignment did not persist.');
 };
 let reportId,decisionId;
 try{
  let prep=data(await lead.serbiaPreparation(caseId));
  ensure(prep.caseId===caseId&&prep.canVerify&&prep.declaredEmployer?.country==='RS'&&
   prep.declaredEmployer.name==='Synthetic employer '+marker&&
   prep.declaredEmployer.registration==='SYNTH-REG-'+marker&&prep.sourceFiles?.length,
   'The synthetic employer or its source evidence did not match.');
  for(const f of prep.sourceFiles)await lead.policyFile(caseId,'serbia-preparation',f);
  const verified=data(await lead.verifyEmployer(caseId,{expectedVersion:prep.revision,requestKey:newId(),
   name:prep.declaredEmployer.name,code:prep.declaredEmployer.registration,url:'https://apr.gov.rs/',
   note:'Synthetic acceptance record '+marker+' using generated case evidence only.'}));
  prep=data(await lead.serbiaPreparation(caseId));
  ensure(UUID.test(verified.employerId??'')&&prep.employerId===verified.employerId&&prep.canAddSite,
   'Employer verification was not bound to the case.');
  for(const type of ['WORKPLACE','ACCOMMODATION']){
   const address='Synthetic '+type+' '+marker;
   const created=data(await lead.addSite(caseId,{expectedVersion:prep.revision,requestKey:newId(),
    type,address,provenance:'Generated synthetic acceptance source '+marker}));
   prep=data(await lead.serbiaPreparation(caseId));
   ensure(prep.sites.some(s=>s.type===type&&s.address===address)&&created,'Site was not persisted.');
  }
  await assign('RS_INSPECTION',subjects.rsInspector);
  let ctx=data(await inspector.physical(caseId));
  ensure(ctx.caseId===caseId&&ctx.canStart,'Physical inspection could not start.');
  ctx=data(await inspector.startPhysical(caseId,{expectedVersion:ctx.caseVersionRevision,requestKey:newId()}));
  const refresh=async()=>{ctx=data(await inspector.physical(caseId));
   ensure(ctx.caseId===caseId&&UUID.test(ctx.inspection?.inspectionId??'')&&
    Number.isSafeInteger(ctx.inspection.revision),'Invalid inspection context.');return ctx.inspection;};
  let ins=await refresh();
  const workplace=ctx.sites.find(s=>s.type==='WORKPLACE'),accommodation=ctx.sites.find(s=>s.type==='ACCOMMODATION');
  ensure(workplace&&accommodation,'Required synthetic sites were unavailable.');
  const save=async(formId,fields,criterionId)=>{
   const out=data(await inspector.saveInspection(ins.inspectionId,{expectedVersion:ins.revision,
    requestKey:newId(),formId,fields,...(criterionId?{criterionId}:{})}));
   ensure(out.inspectionId===ins.inspectionId&&out.revision>ins.revision,'Inspection save did not advance.');
   ins=await refresh();
  };
  await save('FM16',{'F-0445':workplace.id,'F-0446':accommodation.id,
   'F-0449':'Synthetic Belgrade sites '+marker,'F-0275':'SATISFACTORY'});
  await save('FM18',{'F-0278':'Synthetic findings '+marker,'F-0280':'Generated test data only.'});
  for(const area of ['EMPLOYER','WORKPLACE','ACCOMMODATION']){
   const out=data(await inspector.recordAccess(ins.inspectionId,{expectedVersion:ins.revision,
    requestKey:newId(),area,result:'GRANTED',actualVisitAt:new Date(Date.now()-60000).toISOString(),
    note:'Synthetic access simulation '+marker}));
   ensure(out.access?.some(a=>a.area===area&&a.result==='GRANTED'),'Access event did not persist.');
   ins=await refresh();
  }
  const upload=async(field,file,scope={})=>{
   const out=data(await inspector.uploadInspection(ins.inspectionId,ins.revision,field,file,newId(),newId(),scope));
   ensure(UUID.test(out.fileId??'')&&out.sha256===await digest(file),'Inspection file hash did not match.');
   ins=await refresh();
   ensure(ins.evidence.some(f=>f.fileId===out.fileId&&f.sha256===out.sha256),'Inspection file did not persist.');
   return out;
  };
  await upload('F-0276',image('workplace'));
  await upload('F-0277',image('accommodation'));
  const physical=await upload('F-0279',pdf('serbian-physical'));
  const labels=ctx.criterionLabels;
  ensure(Array.isArray(labels)&&labels.length===30&&new Set(labels.map(l=>l.id)).size===30,
   'The pinned checklist did not contain 30 unique criteria.');
  for(const label of labels){
   const evidence=await upload('CRITERION_EVIDENCE',pdf('criterion-'+label.id),{criterionId:label.id,area:label.area});
   await save('FM17',{'F-0455':'SATISFACTORY','F-0456':'Synthetic evidence reviewed '+marker,
    'F-0457':evidence.fileId},label.id);
  }
  const reviewed=await client('rsInspector').policyFile(caseId,'physical',physical);
  ensure(await digest(reviewed)===physical.sha256,'The Serbian physical PDF did not read back.');
  const attested=data(await inspector.attestPhysical(caseId,{inspectionId:ins.inspectionId,
   expectedVersion:ins.revision,requestKey:newId(),fileId:physical.fileId,confirmed:true}));
  ensure(attested.attested===true&&physicalReadiness(attested).length===0,'Physical readiness was incomplete.');
  ins=attested.inspection;
  const locked=data(await inspector.lockInspection(ins.inspectionId,{expectedVersion:ins.revision,requestKey:newId()}));
  ensure(locked.status==='LOCKED'&&locked.criteria?.length===30,'Inspection did not lock.');
  await assign('RS_LEGAL',subjects.rsLegal);
  let view=data(await legal.legalView(caseId,'EN'));
  ensure(view.caseId===caseId&&view.allowedActions?.includes('N02'),'Legal draft was unavailable.');
  const adapter=createAdminOfficeAdapter(legal);
  data(await adapter.saveLegalDraft({caseId,view,requestKey:newId(),
   files:{english:pdf('legal-english'),serbian:pdf('legal-serbian')},
   uploadKeys:{english:newId(),serbian:newId()},text:{enSummary:'Synthetic legal assessment '+marker,
    srSummary:'Sinteticka pravna procena '+marker}}));
  view=data(await legal.legalView(caseId,'EN'));
  ensure(view.allowedActions?.includes('N03')&&view.legalAssessment?.enFile&&view.legalAssessment?.srFile,
   'Distinct legal PDFs and summaries were not ready.');
  const submit=data(await legal.submitLegal(caseId,{expectedVersion:view.revision,requestKey:newId(),
   previewDigest:view.previewDigest}));
  ensure(submit.stage==='FINAL','Legal submission did not enter final review.');
  await assign('RS_DECISION',subjects.rsDecider);
  view=data(await decider.reviewView(caseId,'RS_DECIDER'));
  ensure(view.caseId===caseId&&view.allowedActions?.includes('A42'),'Final review was unavailable.');
  const decision=data(await decider.review(caseId,{expectedVersion:view.revision,requestKey:newId(),
   action:'ACCEPT',previewDigest:view.previewDigest}));
  decisionId=decision.decisionId;
  ensure(decision.stage==='DECIDED'&&UUID.test(decisionId??''),'Direct decision did not persist.');
  results[ids[0]]={status:'PASS',detail:'Scoped employer, 30 criteria, access, Serbian PDF attestation, legal review and direct decision verified.'};
 }catch(e){
  results[ids[0]]={status:'FAIL',detail:e instanceof Error?e.message:'Inspection failed.'};
  block(1,'The direct decision was not verified.');return results;
 }
 try{
  await assign('RS_RELEASE',subjects.rsReleaser);
  let summary=data(await releaser.publicSummary(caseId));
  ensure(summary.caseId===caseId&&summary.decisionId===decisionId&&summary.canApprove&&
   summary.englishFileId!==summary.serbianFileId,'Release summary context was invalid.');
  for(const f of [summary.englishFile,summary.serbianFile]){
   const blob=await releaser.policyFile(caseId,'public-summary',f);
   ensure(await digest(blob)===f.sha256,'A legal PDF did not read back.');
  }
  const publicText={en:'Synthetic case approved for acceptance testing only. '+marker,
   bn:'শুধু পরীক্ষার জন্য অনুমোদিত। '+marker};
  const approved=data(await releaser.approveSummary(caseId,{expectedRevision:summary.caseRevision,
   requestKey:newId(),previewDigest:summary.previewDigest,summary:publicText}));
  ensure(approved.decisionId===decisionId,'Public summary was not bound to the decision.');
  summary=data(await releaser.publicSummary(caseId));
  ensure(summary.summary?.en===publicText.en&&summary.summary?.bn===publicText.bn,'Public summary did not persist.');
  const rendered=data(await releaser.renderReport({decisionId,locale:'EN',requestKey:newId()}));
  reportId=rendered.reportId;
  ensure(UUID.test(reportId??'')&&rendered.status==='DRAFT','Report rendering did not produce a draft.');
  const preview=data(await releaser.reportPreview(reportId,'EN'));
  ensure(preview.reportId===reportId&&preview.status==='DRAFT'&&preview.fields?.['F-0505']===decisionId,
   'Report preview did not match the decision.');
  const released=data(await releaser.releaseReport(reportId,{expectedVersion:preview.revision,
   requestKey:newId(),expectedDecisionId:decisionId,publicExplanation:publicText}));
  ensure(released.reportId===reportId&&released.status==='VALID','Report release did not persist.');
  let rows=[];
  for(let attempt=0;attempt<60;attempt++){
   const distribution=await call(tokens.rsReleaser,'GET','/cases/'+caseId+'/distribution?locale=EN&limit=50');
   ensure(distribution.status===200&&canonical(distribution.json)&&Array.isArray(distribution.json.data.items),
    'The simulated distribution ledger was unavailable.');
   rows=distribution.json.data.items;
   if(rows.some(r=>r.status==='FAILED'))throw Error('A simulated destination failed.');
   if(rows.length===5&&rows.every(r=>['AVAILABLE','SIMULATED'].includes(r.status)&&
      r.copyEvidence?.acknowledgedAt&&/^[0-9a-f]{64}$/.test(r.copyEvidence?.ackDigest??'')))break;
   if(attempt<59)await new Promise(resolve=>setTimeout(resolve,2000));
  }
  ensure(rows.length===5&&['OWBD','BD_MINISTRY','BMET','RS_OFFICE','ARCHIVE'].every(k=>
   rows.some(r=>r.recipient===k&&['AVAILABLE','SIMULATED'].includes(r.status)&&r.copyEvidence?.acknowledgedAt&&
    /^[0-9a-f]{64}$/.test(r.copyEvidence?.ackDigest??''))),
   'The five acknowledged simulated destination records were not verified.');
  results[ids[1]]={status:'PASS',detail:'Approved bilingual summary, rendered release and five simulated destinations verified.'};
 }catch(e){
  results[ids[1]]={status:'FAIL',detail:e instanceof Error?e.message:'Release failed.'};
  block(2,'The release was not verified.');return results;
 }
 try{
  const route='/cases/'+caseId+'/released-report';
  for(const locale of ['EN','BN']){
   const r=await call(tokens.client,'GET',route+'?locale='+locale);
   ensure(r.status===200&&canonical(r.json)&&r.json.data.status==='VALID'&&
    r.json.data.projection==='CITIZEN'&&r.json.data.locale===locale,
    'Citizen report projection was not visible.');
   const foreign=await call(tokens.foreignClient,'GET',route+'?locale='+locale);
   ensure([403,404].includes(foreign.status),'A foreign client could read the report.');
  }
  const preview=data(await releaser.reportPreview(reportId,'EN'));
  const withdrawn=await call(tokens.rsReleaser,'POST','/reports/'+reportId+'/withdraw',{
   expectedVersion:preview.revision,requestKey:newId(),reason:'Synthetic withdrawal verification '+marker});
  ensure(withdrawn.status===200&&canonical(withdrawn.json)&&withdrawn.json.data.status==='WITHDRAWN',
   'Withdrawal did not persist.');
  const after=await call(tokens.client,'GET',route+'?locale=EN');
  ensure([403,404].includes(after.status),'A withdrawn report remained visible to the client.');
  results[ids[2]]={status:'PASS',detail:'Both citizen language projections, foreign denial and withdrawal verified.'};
 }catch(e){results[ids[2]]={status:'FAIL',detail:e instanceof Error?e.message:'Visibility failed.'};}
 return results;
}

export async function checkOfficePersistence({call,adminToken,state}){
 if(!adminToken||!UUID.test(state?.caseId??'')||!UUID.test(state?.versionId??''))
  return {status:'BLOCKED',detail:'A scoped synthetic case and managed Super Admin are required.'};
 try{
  const r=await call(adminToken,'GET','/office/cases/'+state.caseId+'/acceptance-persistence');
  ensure(r.status===200&&canonical(r.json)&&r.json.data.caseId===state.caseId&&
   r.json.data.versionId===state.versionId,'The relational proof did not match the synthetic case.');
  const checks=r.json.data.checks;
  const required=['lockedIntake','simulatedPayment','receivedTransfer','lockedInspection','thirtyCriteria',
   'physicalAttestation','decision','approvedSummary','fiveRetainedCopies','acknowledgedCopies',
   'withdrawnRelease','distinctAssignments','resolvedEvidence'];
  ensure(checks&&required.every(k=>checks[k]===true)&&r.json.data.passed===true,
   'Relational checks failed: '+required.filter(k=>checks?.[k]!==true).join(', '));
  return {status:'PASS',detail:'Scoped PostgreSQL read-back verified the current synthetic case, version, payment, inspection, decision, copies, withdrawal and assignments.'};
 }catch(e){return {status:'FAIL',detail:e instanceof Error?e.message:'Relational proof failed.'};}
}

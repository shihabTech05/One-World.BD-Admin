// Synthetic, managed-session office intake checks. The caller must verify the
// managed identities' server-owned synthetic and acceptance flags first.
import { randomUUID, createHash } from 'node:crypto';
import { createOfficeApiClient } from '../src/api/office/office-client.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLOTS = ['F-0260','F-0261','F-0262','F-0263','F-0264','OW14-F02'];
const ensure = (condition, message) => { if (!condition) throw Error(message); };
const data = response => {
  ensure(response?.meta?.contractVersion === '1.1' && response.data &&
    typeof response.meta.requestId === 'string', 'Invalid office response envelope.');
  return response.data;
};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sleepDefault = ms => new Promise(resolve => setTimeout(resolve,ms));

export async function exerciseOfficeIntake({
  cfg, tokens, call, fetchImpl, makeSnapshot, makeForms, makePdf,
  sleep = sleepDefault, newId = randomUUID, marker = newId().replace(/-/g,'').slice(0,12).toUpperCase(),
}) {
  const results = {};
  const check = async (id, fn) => {
    try { const detail = await fn(); results[id] = {status:'PASS',detail}; return true; }
    catch (e) { results[id] = {status:'FAIL',detail:e instanceof Error ? e.message : 'Request failed.'}; return false; }
  };
  const blocked = (id, detail) => { results[id] = {status:'BLOCKED',detail}; };
  // A candidate preflight is explicitly isolated from production evidence.
  const slug = cfg.acceptanceScope === 'candidate' ? 'owbd-api-candidate' : 'owbd-api';
  const prefix = '/functions/v1/'+slug;
  ensure(cfg.apiBaseUrl === cfg.supabaseUrl+prefix, 'Invalid office gateway.');
  const transport = (url, options={}) => {
    const u = new URL(url);
    ensure(u.origin === cfg.supabaseUrl && u.pathname.startsWith(prefix+'/'),
      'Office request left the approved gateway.');
    return fetchImpl(url,{...options,redirect:'error'});
  };
  const client = createOfficeApiClient({url:cfg.supabaseUrl,publicKey:cfg.anonKey,slug,
    getAccessToken:async()=>tokens.bd,fetchImpl:transport});
  const file = (slot, suffix='') => new File([
    makePdf(['OWBD synthetic acceptance',marker,slot,suffix])
  ],`synthetic-${marker}-${slot}${suffix}.pdf`,{type:'application/pdf'});
  let view, ctx, company, agency, receipt, lastDocument, snapshot;
  const refresh = async () => {
    const next = data(await client.readIntake(view.caseId,'EN'));
    ensure(next.caseId === view.caseId && UUID.test(next.applicationVersionId ?? '') &&
      Number.isSafeInteger(next.revision) && Array.isArray(next.documents), 'Invalid persisted intake.');
    view = next; return next;
  };
  const attach = async (slot, suffix='') => {
    const f = file(slot,suffix);
    const attached = data(await client.uploadIntake(view.applicationVersionId,view.revision,slot,f,newId(),newId()));
    ensure(UUID.test(attached.fileId ?? '') && attached.fieldId === slot, 'Attachment did not match its slot.');
    await refresh();
    const doc = view.documents.find(d => d.fieldId === slot && d.fileId === attached.fileId && d.status === 'VERIFIED');
    ensure(doc && doc.sizeBytes === f.size && doc.sha256 === sha(Buffer.from(await f.arrayBuffer())),
      'Persisted attachment bytes did not match.');
    return doc;
  };
  const prepared = await check('J07_ASSISTED_APPLICATION',async () => {
    ctx = data(await client.intakeContext());
    ensure(typeof ctx.consent?.version === 'string' && Array.isArray(ctx.references), 'Intake consent or references missing.');
    const division = ctx.references.find(r => r.set === 'project_division' && r.code === 'PBD-D03') ??
      ctx.references.find(r => r.set === 'project_division');
    const district = ctx.references.find(r => r.set === 'project_district' && r.parentCode === division?.code);
    ensure(division && district, 'Published division and district are unavailable.');
    const fields = {'OW13-F02':`Synthetic company ${marker}`,'OW13-F03':'BD',
      'OW13-F04':`SYNTH-${marker}`,'OW13-F21':'Synthetic registry',
      'OW13-F07':'Synthetic address','OW13-F08':division.code,'OW13-F09':district.code,
      'OW13-F13':'Synthetic representative'};
    const profileBody = {fields,consentVersion:ctx.consent.version,accepted:true,requestKey:newId()};
    company = data(await client.saveProfile(profileBody));
    const replay = data(await client.saveProfile(profileBody));
    ensure(UUID.test(company.companyId ?? '') && UUID.test(company.profileId ?? '') &&
      replay.companyId === company.companyId && replay.profileId === company.profileId,
      'Company profile replay did not preserve identity.');
    const reg = data(await client.uploadRegistry(company.companyId,company.profileId,'REGISTRATION',newId(),file('REGISTRATION')));
    const rep = data(await client.uploadRegistry(company.companyId,company.profileId,'REP_AUTH',newId(),file('REP_AUTH')));
    ensure(UUID.test(reg.fileId ?? '') && UUID.test(rep.fileId ?? '') && reg.fileId !== rep.fileId,
      'Registry evidence was not distinct.');
    data(await client.confirmProfile(company.companyId,{profileId:company.profileId,registrationId:reg.fileId,
      representativeId:rep.fileId,consentVersion:ctx.consent.version,requestKey:newId()}));
    // The submitting company and licensed recruiting agency are independent
    // synthetic registry entries, with independently verified evidence.
    agency=data(await client.saveProfile({fields:{...fields,'OW13-F02':`Synthetic agency ${marker}`,
      'OW13-F04':`AGENCY-${marker}`},consentVersion:ctx.consent.version,accepted:true,requestKey:newId()}));
    ensure(UUID.test(agency.companyId??'')&&agency.companyId!==company.companyId,'Agency identity was not distinct.');
    const agencyReg=data(await client.uploadRegistry(agency.companyId,agency.profileId,'REGISTRATION',newId(),file('AGENCY-REG')));
    const agencyRep=data(await client.uploadRegistry(agency.companyId,agency.profileId,'REP_AUTH',newId(),file('AGENCY-REP')));
    data(await client.confirmProfile(agency.companyId,{profileId:agency.profileId,registrationId:agencyReg.fileId,
      representativeId:agencyRep.fileId,consentVersion:ctx.consent.version,requestKey:newId()}));
    const intakeBody = {profileId:company.profileId,authorityAccepted:true,requestKey:newId()};
    view = data(await client.createIntake(company.companyId,intakeBody));
    const repeated = data(await client.createIntake(company.companyId,intakeBody));
    ensure(UUID.test(view.caseId ?? '') && view.caseId === repeated.caseId && view.status === 'DRAFT',
      'Intake replay did not preserve the draft.');
    snapshot = makeSnapshot(marker,`Synthetic employer ${marker}`);
    snapshot.division = division.code; snapshot.district = district.code; snapshot.representativeActing = true;
    for (const form of makeForms(snapshot)) {
      const fields = {...form.fields,...(form.formId==='FM04'?{R7X01:true}:{})};
      const body = {formId:form.formId,fields,expectedVersion:view.revision,requestKey:newId(),
        ...(form.formId==='FM03'?{contactRoute:snapshot.contactRoute}:{})};
      const next = data(await client.saveIntakeForm(view.caseId,body));
      ensure(next.caseId === view.caseId && next.revision > view.revision, 'Draft revision did not advance.');
      view = next;
    }
    await refresh();
    const preview = await call(tokens.bd,'GET',`/cases/${view.caseId}/preview?locale=EN`);
    ensure(preview.status === 200 && preview.json?.data?.caseId === view.caseId &&
      preview.json.data.revision === view.revision, 'Preview did not match the saved draft.');
    return `Draft ${view.caseId} was created and reopened.`;
  });
  if (!prepared) {
    for (const id of ['J08_PRIVATE_DOCUMENT_LIFECYCLE','J09_SIMULATED_PAYMENTS'])
      blocked(id,'Synthetic intake setup did not complete.');
    return {results,state:null};
  }
  const filesOk = await check('J08_PRIVATE_DOCUMENT_LIFECYCLE',async () => {
    for (const slot of SLOTS) lastDocument = await attach(slot);
    const first = view.documents.find(d => d.fieldId === SLOTS[0] && d.status === 'VERIFIED');
    ensure(first, 'First document missing.');
    const grant = await call(tokens.bd,'POST',`/files/${first.fileId}/grant`,{purpose:'INTAKE',requestKey:newId()});
    const url = grant.json?.data?.grantUrl, prefix = cfg.apiBaseUrl+'/files/grants/';
    ensure(grant.status===200 && typeof url==='string' && url.startsWith(prefix) &&
      /^[0-9a-f]{64}$/.test(url.slice(prefix.length)), 'Private grant was invalid.');
    const stream = () => transport(url,{method:'GET',headers:{apikey:cfg.anonKey,Authorization:'Bearer '+tokens.bd}});
    const before = await stream();
    ensure(before.status===200 && sha(Buffer.from(await before.arrayBuffer()))===first.sha256,
      'Private stream did not match the uploaded bytes.');
    const foreign = await call(tokens.rs,'POST',`/files/${first.fileId}/grant`,{purpose:'INTAKE',requestKey:newId()});
    ensure([403,404].includes(foreign.status), 'A foreign office could grant access to the draft.');
    await attach(SLOTS[0],'-replacement');
    const revoked = await stream();
    ensure([403,404,410].includes(revoked.status), 'The replaced document grant remained readable.');
    lastDocument = view.documents.find(d => d.fieldId===SLOTS[0] && d.status==='VERIFIED');
    return 'Six synthetic files were uploaded and read back; foreign access and the replaced grant were denied.';
  });
  if (!filesOk) {
    results.J07_ASSISTED_APPLICATION = {status:'FAIL',detail:'Draft saved, but required document verification failed.'};
    blocked('J09_SIMULATED_PAYMENTS','Required document verification failed.');
    return {results,state:{caseId:view.caseId,lastDocument}};
  }
  const submitted = await check('J07_ASSISTED_APPLICATION',async () => {
    // An unlinked license cannot satisfy the sixth required category.
    let missingLicenseRejected=false;
    try { await client.finalizeIntake(view.caseId,{expectedVersion:view.revision,
      consentVersion:ctx.consent.version,consentAccepted:true,requestKey:newId()}); }
    catch(e){missingLicenseRejected=e instanceof Error&&e.message==='VALIDATION_FAILED';}
    ensure(missingLicenseRejected,'An unverified agency license was accepted.');
    const license=view.documents.find(d=>d.fieldId==='OW14-F02'&&d.status==='VERIFIED');
    ensure(license,'Agency license evidence missing.');
    data(await client.linkAgencyLicense(view.caseId,{expectedVersion:view.revision,requestKey:newId(),
      agencyId:agency.companyId,profileId:agency.profileId,verified:true,documentId:license.fileId,
      number:'SYNTH-LIC-'+marker,issuer:'Synthetic authority',validFrom:'2020-01-01',validUntil:'2099-12-31'}));
    await refresh();
    ensure(view.officeAgencyLicense?.agencyId===agency.companyId,'Verified agency link did not persist.');
    // Each applicant-specific omission must fail independently. A verified
    // agency license can be reused through its explicit link.
    for (const slot of SLOTS.filter(s=>s!=='OW14-F02')) {
      const doc = view.documents.find(d => d.fieldId===slot && d.status==='VERIFIED');
      ensure(doc, 'Required document missing before omission check.');
      data(await client.removeIntakeFile(doc.linkId,view.revision,newId()));
      await refresh();
      let rejected = false;
      try {
        await client.finalizeIntake(view.caseId,{expectedVersion:view.revision,consentVersion:ctx.consent.version,
          consentAccepted:true,requestKey:newId()});
      } catch (e) { rejected = e instanceof Error && e.message==='VALIDATION_FAILED'; }
      ensure(rejected, 'A missing required document was not rejected.');
      await attach(slot,'-restored');
    }
    view = data(await client.finalizeIntake(view.caseId,{expectedVersion:view.revision,
      consentVersion:ctx.consent.version,consentAccepted:true,requestKey:newId()}));
    ensure(view.status === 'SUBMITTED' || view.status === 'AWAITING_PAYMENT', 'Intake did not finalize.');
    await refresh();
    lastDocument = view.documents.find(d => d.fieldId===SLOTS[0] && d.status==='VERIFIED');
    ensure(lastDocument, 'Finalized document was not returned.');
    return `Case ${view.caseId} finalized after five document omissions and the independent license-link check.`;
  });
  if (!submitted) {
    blocked('J09_SIMULATED_PAYMENTS','The synthetic intake did not finalize.');
    return {results,state:{caseId:view.caseId,lastDocument}};
  }
  await check('J09_SIMULATED_PAYMENTS',async () => {
    const methods = data(await client.paymentMethods('BRANCH','EN')).items;
    const method = methods?.find(m => m.code==='BANK_BRANCH' && m.enabled);
    ensure(method, 'The simulated branch payment method is unavailable.');
    const orderBody = {expectedVersion:view.revision,requestKey:newId()};
    let order = data(await client.createPayment(view.caseId,orderBody));
    const repeated = data(await client.createPayment(view.caseId,orderBody));
    ensure(UUID.test(order.orderId ?? '') && repeated.orderId===order.orderId, 'Order replay changed identity.');
    const start = async current => {
      const body = {expectedVersion:current.revision,requestKey:newId(),channel:'BRANCH',method:'BANK_BRANCH'};
      const result = data(await client.simulatePayment(current.orderId,body));
      const again = data(await client.simulatePayment(current.orderId,body));
      ensure(result.orderId===current.orderId && again.orderId===current.orderId &&
        result.attempt?.attemptId===again.attempt?.attemptId, 'Payment replay created another attempt.');
      return again;
    };
    order = await start(order);
    if (order.orderStatus==='PENDING' && UUID.test(order.attempt?.attemptId ?? '')) {
      try {
        const cancelled = data(await client.cancelPayment(order.attempt.attemptId,{expectedVersion:1,requestKey:newId()}));
        ensure(cancelled.orderStatus==='OPEN' || cancelled.orderStatus==='EXPIRED', 'Cancellation returned an invalid state.');
        order = cancelled;
        if (order.orderStatus==='OPEN') order = await start(order);
      } catch (e) {
        if (!(e instanceof Error) || !['STALE_VERSION','INVALID_STATE'].includes(e.message)) throw e;
        order = data(await client.paymentStatus(order.orderId));
      }
    }
    for (let i=0;i<45 && order.orderStatus==='PENDING';i++) {
      await sleep(2000); order = data(await client.paymentStatus(order.orderId));
    }
    ensure(order.orderStatus==='PAID' && UUID.test(order.receiptId ?? ''), 'Simulated settlement or receipt was not observed.');
    receipt = data(await client.readReceipt(view.caseId,'EN'));
    const reread = data(await client.readReceipt(view.caseId,'BN'));
    ensure(receipt.isSimulated===true && receipt.receiptId===order.receiptId &&
      reread.receiptId===receipt.receiptId && receipt.caseId===view.caseId, 'Receipt did not reconcile.');
    return `Simulated order ${order.orderId} and receipt ${receipt.receiptId} reconciled.`;
  });
  return {results,state:{caseId:view.caseId,versionId:view.applicationVersionId,receiptId:receipt?.receiptId,lastDocument,applicantMobile:snapshot?.applicantMobile},company,agency,context:ctx};
}

// Runs only with the authorized synthetic office account and synthetic registry
// identities created by exerciseOfficeIntake. Both applicants share one order.
export async function exerciseCompanySubmission({cfg,tokens,fetchImpl,makeSnapshot,makeForms,makePdf,
  company,agency,context,marker,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}) {
  const id=randomUUID;
  const ensure=(condition,message)=>{if(!condition)throw Error(message);};
  const data=r=>{ensure(r?.meta?.contractVersion==='1.1'&&r.data,'Invalid company response.');return r.data;};
  const slug=cfg.acceptanceScope==='candidate'?'owbd-api-candidate':'owbd-api';
  const client=createOfficeApiClient({url:cfg.supabaseUrl,publicKey:cfg.anonKey,slug,
    getAccessToken:async()=>tokens.bd,fetchImpl});
  const first=data(await client.createIntake(company.companyId,{profileId:company.profileId,authorityAccepted:true,requestKey:id()}));
  const added=data(await client.companySubmission(first.caseId,'ADD',{requestKey:id()}));
  const secondId=added.addedCaseId;
  ensure(added.members.length===2&&secondId&&secondId!==first.caseId,'Company grouping failed.');
  const division=context.references.find(r=>r.set==='project_division'&&r.code==='PBD-D03') ??
    context.references.find(r=>r.set==='project_division');
  const district=context.references.find(r=>r.set==='project_district'&&r.parentCode===division?.code);
  ensure(division&&district,'Synthetic location references missing.');
  for(const [index,caseId] of [first.caseId,secondId].entries()){
    let v=data(await client.readIntake(caseId,'EN'));
    const suffix=(index?'B':'A')+marker.slice(0,9);
    const snapshot=makeSnapshot(suffix,'Synthetic company employer '+marker);
    snapshot.passportNumber='SYNTH-'+suffix;
    snapshot.applicantMobile='+88017'+String(parseInt(marker.slice(0,8),16)%100000000).padStart(7,'0').slice(-7)+String(index);
    snapshot.contactRoute='PHONE';snapshot.division=division.code;snapshot.district=district.code;
    snapshot.representativeActing=true;
    for(const form of makeForms(snapshot)){
      v=data(await client.saveIntakeForm(caseId,{formId:form.formId,
        fields:{...form.fields,...(form.formId==='FM04'?{R7X01:true}:{})},
        expectedVersion:v.revision,requestKey:id(),...(form.formId==='FM03'?{contactRoute:'PHONE'}:{})}));
    }
    for(const slot of SLOTS){
      const file=new File([makePdf(['OWBD synthetic company',marker,String(index),slot])],
        'synthetic-'+suffix+'-'+slot+'.pdf',{type:'application/pdf'});
      const attached=data(await client.uploadIntake(v.applicationVersionId,v.revision,slot,file,id(),id()));
      v=data(await client.readIntake(caseId,'EN'));
      ensure(v.documents.some(d=>d.fileId===attached.fileId),'Company document did not persist.');
    }
    const license=v.documents.find(d=>d.fieldId==='OW14-F02');
    ensure(license,'Synthetic agency evidence missing.');
    data(await client.linkAgencyLicense(caseId,{expectedVersion:v.revision,requestKey:id(),
      agencyId:agency.companyId,profileId:agency.profileId,verified:true,documentId:license.fileId,
      number:'SYNTH-LIC-'+marker,issuer:'Synthetic authority',validFrom:'2020-01-01',validUntil:'2099-12-31'}));
  }
  const review=data(await client.companySubmission(first.caseId,'READ'));
  let rejected=false;
  try{await client.companySubmission(first.caseId,'FINALIZE',{members:[review.members[0]],
    consentVersion:context.consent.version,consentAccepted:true});}catch{rejected=true;}
  ensure(rejected,'Partial company submission was accepted.');
  const submitted=data(await client.companySubmission(first.caseId,'FINALIZE',{
    members:review.members.map(m=>({caseId:m.caseId,revision:m.revision})),
    consentVersion:context.consent.version,consentAccepted:true}));
  ensure(submitted.state==='SUBMITTED','Company did not submit.');
  const ordered=data(await client.companySubmission(first.caseId,'ORDER'));
  const repeated=data(await client.companySubmission(first.caseId,'ORDER'));
  ensure(ordered.orderId===repeated.orderId&&Number(ordered.total)===review.members.reduce((s,m)=>s+Number(m.amount),0),
    'Consolidated order or total did not reconcile.');
  let payment=data(await client.simulatePayment(ordered.orderId,{expectedVersion:ordered.payment.revision,
    requestKey:id(),channel:'BRANCH',method:'BANK_BRANCH'}));
  for(let i=0;i<45&&payment.orderStatus==='PENDING';i++){
    await sleep(2000);payment=data(await client.paymentStatus(ordered.orderId));
  }
  ensure(payment.orderStatus==='PAID'&&payment.receiptId,'Consolidated payment did not settle.');
  const receipts=await Promise.all([first.caseId,secondId].map(async c=>data(await client.readReceipt(c,'EN'))));
  ensure(receipts.every(r=>r.receiptId===payment.receiptId&&Number(r.total)===Number(ordered.total)),
    'Applicants did not share the consolidated receipt.');
  const access=data(await client.issueManualAccess(secondId,{requestKey:id()}));
  ensure(access.caseId===secondId&&/^\d{6}$/.test(access.loginCode),'Second applicant handoff failed.');
  return 'Two synthetic applicants shared one order, payment and receipt; second applicant handoff passed.';
}

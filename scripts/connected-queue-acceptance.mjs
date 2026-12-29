// Hosted synthetic acceptance for the Bangladesh applications queue.
// Writes require an explicit opt-in and a server-marked synthetic staff identity.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createOfficeApiClient} from '../src/api/office/office-client.mjs';
import {signInManagedAccount,makeSyntheticApplicationSnapshot,canonicalAssistedDraftForms,makeSyntheticPdf} from './hosted-acceptance-handoff.mjs';

const origin='https://kxnwyeqyutuedowmrjll.supabase.co';
const base=origin+'/functions/v1/owbd-api';
const key=process.env.VITE_OWBD_SUPABASE_ANON_KEY;
const email=process.env.OWBD_TEST_BD_EMAIL;
const password=process.env.OWBD_TEST_BD_PASSWORD;
const expectedBackendVersion=String(process.env.OWBD_BACKEND_VERSION??'owbd-api-manual-handoff-v1').trim();
const exercise=process.argv.includes('--exercise');
const marker=randomUUID().replaceAll('-','').slice(0,8).toUpperCase();
const sessions=[];
let stage='startup';
const data=r=>{assert.equal(r?.meta?.contractVersion,'1.1');assert.ok(r.data);return r.data;};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const safeFetch=(url,options={})=>{
 const u=new URL(url);
 assert.equal(u.origin,origin);
 assert.ok(u.pathname.startsWith('/functions/v1/owbd-api/')||
  ['/auth/v1/token','/auth/v1/logout'].includes(u.pathname));
 return fetch(url,{...options,redirect:'error'});
};
async function signIn(mail,pass){
 assert.ok(mail&&pass&&key,'Synthetic staff credentials and public key are required.');
 const who=await signInManagedAccount(origin,key,mail,pass,safeFetch);
 assert.equal(who.synthetic,true,'Only server-marked synthetic accounts may run acceptance.');
 sessions.push(who.accessToken);return who.accessToken;
}
async function logout(token){
 const r=await safeFetch(origin+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token}});
 assert.ok(r.ok,'Synthetic session logout failed.');
}
async function run(){
 if(exercise)assert.equal(process.env.OWBD_RUN_QUEUE_SYNTHETIC,'YES');
 assert.ok(key&&!/sb_secret_|service_role/i.test(key),'A public key is required.');
 stage='public API version';
 const probe=await safeFetch(base+'/help?locale=EN',{headers:{apikey:key}});
 const body=await probe.json();
 assert.equal(probe.status,200);
 assert.equal(body.meta?.backendVersion,expectedBackendVersion,'Unexpected production API version.');
 if(process.argv.includes('--public'))return {status:'PASS',scope:'public production API version'};
 stage='synthetic staff sign-in';
 let token=await signIn(email,password);
 const client=createOfficeApiClient({url:origin,publicKey:key,slug:'owbd-api',getAccessToken:async()=>token,fetchImpl:safeFetch});
 const queue=async search=>{
  const rows=[];let after;const seen=new Set();
  do {
   const page=data(await client.bdIntakeQueue('BD_INTAKE',{search,after}));
   assert.ok(Array.isArray(page.items));rows.push(...page.items);
   after=page.nextCursor??undefined;
   if(after){assert.ok(!seen.has(after));seen.add(after);}
  }while(after);
  return rows;
 };
 await queue('');
 if(!exercise)return {status:'PASS',scope:'authenticated queue read'};
 stage='intake context';
 const ctx=data(await client.intakeContext());
 const division=ctx.references.find(x=>x.set==='project_division');
 const district=ctx.references.find(x=>x.set==='project_district'&&x.parentCode===division?.code);
 assert.ok(division&&district&&ctx.consent?.version);
 const file=label=>new File([makeSyntheticPdf(['OWBD synthetic queue acceptance',marker,label])],
  'synthetic-'+marker+'-'+label+'.pdf',{type:'application/pdf'});
 async function register(label){
  stage='synthetic company registration';
  const fields={'OW13-F02':'Synthetic queue '+label+' '+marker,'OW13-F03':'BD',
   'OW13-F04':'SYNTH-'+label+'-'+marker,'OW13-F21':'Synthetic registry','OW13-F07':'Synthetic address',
   'OW13-F08':division.code,'OW13-F09':district.code,'OW13-F13':'Synthetic representative'};
  const company=data(await client.saveProfile({fields,consentVersion:ctx.consent.version,accepted:true,requestKey:randomUUID()}));
  const reg=data(await client.uploadRegistry(company.companyId,company.profileId,'REGISTRATION',randomUUID(),file(label+'-reg')));
  const rep=data(await client.uploadRegistry(company.companyId,company.profileId,'REP_AUTH',randomUUID(),file(label+'-rep')));
  data(await client.confirmProfile(company.companyId,{profileId:company.profileId,registrationId:reg.fileId,
   representativeId:rep.fileId,consentVersion:ctx.consent.version,requestKey:randomUUID()}));
  return company;
 }
 const company=await register('COMPANY');
 const cases=[],receipts=[];
 const command=async(caseId,operation,args,resourceId)=>data(await client.intakeCommand(caseId,
  {operation,args,...(resourceId?{resourceId}:{})}));
 for(let i=1;i<=2;i++){
  stage=`case ${i} creation and draft forms`;
  const create={profileId:company.profileId,authorityAccepted:true,requestKey:randomUUID()};
  let v=data(await client.createIntake(company.companyId,create));
  assert.equal(data(await client.createIntake(company.companyId,create)).caseId,v.caseId);
  const caseId=v.caseId;cases.push(caseId);
  const snapshot=makeSyntheticApplicationSnapshot(marker+String(i),'Synthetic employer '+marker);
  snapshot.division=division.code;snapshot.district=district.code;snapshot.representativeActing=true;
  for(const form of canonicalAssistedDraftForms(snapshot)){
   v=await command(caseId,'A02',{formId:form.formId,fields:{...form.fields,...(form.formId==='FM04'?{R7X01:true}:{})},
    expectedVersion:v.revision,requestKey:randomUUID(),...(form.contactRoute?{contactRoute:form.contactRoute}:{})});
  }
  stage=`case ${i} required document uploads`;
  for(const slot of ['F-0260','F-0261','F-0262','F-0263','F-0264','OW14-F02']){
   const pdf=new File([makeSyntheticPdf(['OWBD synthetic queue acceptance',marker,String(i),slot])],
    `synthetic-${marker}-${i}-${slot}.pdf`,{type:'application/pdf'});
   const attached=data(await client.uploadIntake(v.applicationVersionId,v.revision,slot,pdf,randomUUID(),randomUUID()));
   assert.equal(attached.fieldId,slot,'Uploaded document returned a different slot.');
   v=await command(caseId,'A17',{locale:'EN'});
   assert.ok(v.documents?.some(d=>d.fieldId===slot&&d.fileId===attached.fileId&&d.status==='VERIFIED'),
    'Required document was not verified after upload.');
  }
  stage=`case ${i} finalization`;
  v=await command(caseId,'A08',{expectedVersion:v.revision,consentVersion:ctx.consent.version,
   consentAccepted:true,requestKey:randomUUID()});
  let order=await command(caseId,'A09',{expectedVersion:v.revision,requestKey:randomUUID()});
  stage=`case ${i} simulated payment`;
  order=await command(caseId,'A10',{expectedVersion:order.revision,channel:'BRANCH',method:'BANK_BRANCH',requestKey:randomUUID()},order.orderId);
  for(let n=0;n<45&&order.orderStatus==='PENDING';n++){
   await sleep(2000);order=await command(caseId,'A12',{},order.orderId);
  }
  assert.equal(order.orderStatus,'PAID');assert.ok(order.receiptId);receipts.push(order.receiptId);
  const receipt=await command(caseId,'A14',{locale:'EN'});assert.equal(receipt.receiptId,order.receiptId);
 }
 assert.notEqual(cases[0],cases[1]);assert.notEqual(receipts[0],receipts[1]);
 await logout(token);sessions.splice(sessions.indexOf(token),1);
 stage='synthetic staff re-login and queue refresh';
 token=await signIn(email,password);
 const rows=await queue(marker);
 for(const caseId of cases){
  const row=rows.find(r=>r.caseId===caseId);assert.ok(row?.paid,'Paid case missing from the refreshed queue.');
  const view=await command(caseId,'A17',{locale:'EN'});assert.equal(row.status,view.status);
 }
 if(process.env.OWBD_TEST_RS_EMAIL&&process.env.OWBD_TEST_RS_PASSWORD){
  stage='cross-role queue scope';
  const rs=await signIn(process.env.OWBD_TEST_RS_EMAIL,process.env.OWBD_TEST_RS_PASSWORD);
  const denied=createOfficeApiClient({url:origin,publicKey:key,slug:'owbd-api',getAccessToken:async()=>rs,fetchImpl:safeFetch});
  await assert.rejects(()=>denied.bdIntakeQueue('BD_INTAKE',{}),e=>[403,404].includes(e.status));
 }
 return {status:'PASS',scope:'two company cases, distinct receipts, re-login and scoped queue'};
}
try{console.log(JSON.stringify(await run()));}
catch(e){console.error(`Hosted queue acceptance failed during ${stage}:`,e?.code??e?.message??'unknown');process.exitCode=1;}
finally{await Promise.allSettled(sessions.map(logout));}

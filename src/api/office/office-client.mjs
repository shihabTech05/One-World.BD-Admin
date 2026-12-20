// Browser transport for the office workflow. Supply a managed session token, never a service key.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const roles=['BD_INTAKE','RS_LEGAL','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER'];
const slots=['REGISTRATION','REP_AUTH'];
const categories=['LEGAL_EN','LEGAL_SR','TRANSLATION_BN'];
const mime=['application/pdf','image/jpeg','image/png'];
const invalid=()=>{throw Error('VALIDATION_FAILED');};
const id=x=>typeof x==='string'&&uuid.test(x)?x:invalid();
const choice=(x,options)=>options.includes(x)?x:invalid();
const rev=x=>Number.isSafeInteger(x)&&x>=0?String(x):invalid();
const hash=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
export function createOfficeApiClient({url,publicKey,getAccessToken,slug='owbd-api',fetchImpl=fetch}){
 const origin=new URL(url);
 if(origin.protocol!=='https:'||origin.username||origin.password||origin.search||origin.hash||origin.pathname!=='/'||
  !['owbd-api','owbd-api-candidate'].includes(slug)||!publicKey||typeof getAccessToken!=='function')invalid();
 const base=origin.origin+'/functions/v1/'+slug;
 async function send(path,{method='GET',body,headers={}}={}){
  const token=await getAccessToken();if(typeof token!=='string'||!token||/\s/.test(token))throw Error('UNAUTHENTICATED');
  const response=await fetchImpl(base+path,{method,headers:{apikey:publicKey,Authorization:'Bearer '+token,...headers},...(body===undefined?{}:{body})});
  if(!response.ok){const payload=await response.json().catch(()=>null);throw Error(payload?.error?.code??'TEMPORARILY_UNAVAILABLE');}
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
  companies:({after,search=''}={})=>{if(after!==undefined)id(after);if(typeof search!=='string'||search.length>128)invalid();const q=new URLSearchParams({search,...(after?{after}:{})});return json('/office/companies?'+q);},
  roster:(company,after)=>json('/office/companies/'+id(company)+'/roster'+(after?'?after='+id(after):'')),
  saveProfile:body=>json('/office/profiles',body),
  confirmProfile:(company,body)=>json('/office/companies/'+id(company)+'/confirm',body),
  createIntake:(company,body)=>json('/office/companies/'+id(company)+'/intake',body),
  queue:(role,{after,search=''}={})=>{
   choice(role,['RS_LEGAL','RS_DECIDER','BD_TRANSLATOR','BD_GOV_RECORDER']);if(after!==undefined)id(after);
   if(typeof search!=='string'||search.length>128)invalid();
   const q=new URLSearchParams({search,...(after?{after}:{})});return json('/office/queue/'+role+'?'+q);
  },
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
  download:async(fileId,role)=>(await send('/office/files/'+id(fileId)+'?role='+choice(role,roles))).blob(),
 };
}

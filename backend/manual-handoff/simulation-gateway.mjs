import {tryManualFirstTime,tryManualSetPassword,tryManualLogin} from './manual-handoff.mjs';
// Restricted candidate only. Passwords go directly to managed Auth.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const paths=new Set(['/account/simulation/first-time','/account/simulation/set-password',
 '/account/simulation/login','/account/simulation/forgot-password']);
export const isSimulationLoginPath=p=>paths.has(p);
export function normalizeLoginPhone(value){
 if(typeof value!=='string'||value.length>40)return null;
 let s=value.trim().replace(/[০-৯]/g,c=>String(c.charCodeAt(0)-0x09e6)).replace(/[ ()-]/g,'');
 if(/^01[3-9][0-9]{8}$/.test(s))s='+88'+s;
 else if(/^8801[3-9][0-9]{8}$/.test(s))s='+'+s;
 return /^\+[1-9][0-9]{6,14}$/.test(s)?s:null;
}
export function validPassword(s){
 return typeof s==='string'&&[...s].length>=8&&new TextEncoder().encode(s).length<=72&&!/[\u0000-\u001f\u007f]/.test(s);
}
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const digest=async s=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
function exact(body,keys){return body&&typeof body==='object'&&!Array.isArray(body)&&
 Object.keys(body).length===keys.length&&keys.every(k=>Object.hasOwn(body,k));}
async function read(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))throw Error('validation');
 const reader=req.body?.getReader();if(!reader)throw Error('validation');
 let size=0;const chunks=[];
 try{while(true){const p=await reader.read();if(p.done)break;size+=p.value.length;
  if(size>4096){await reader.cancel();throw Error('validation');}chunks.push(p.value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
export async function handleSimulationLogin({req,path,url,publicKey,serviceKey,fetchImpl,respond,fail}){
 const headers={apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'};
 const request=(path,options={})=>fetchImpl(url+path,{...options,signal:AbortSignal.timeout(20000)});
 const rpc=async(name,args)=>{
  const r=await request('/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args)});
  const b=await r.json().catch(()=>null);
  if(!r.ok){const e=Error('rpc');e.code=b?.code;e.status=r.status;throw e;}return b;
 };
 const alias=id=>'owbd-sim-'+id+'@example.invalid';
 const metadata=id=>({owbd_synthetic:true,owbd_acceptance:true,owbd_simulation_person_id:id});
 const checkUser=(u,id,person)=>u?.id===id&&u.email?.toLowerCase()===alias(person)&&!!u.email_confirmed_at&&
  u.app_metadata?.owbd_synthetic===true&&u.app_metadata?.owbd_acceptance===true&&u.app_metadata?.owbd_simulation_person_id===person;
 const getUser=async id=>{
  if(!uuid.test(id||''))throw Error('identity');
  const r=await request('/auth/v1/admin/users/'+id,{headers});
  if(!r.ok)throw Error('identity');const b=await r.json();return b.user??b;
 };
 const signIn=async(person,subject,password)=>{
  const r=await request('/auth/v1/token?grant_type=password',{method:'POST',
   headers:{apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({email:alias(person),password})});
  if(!r.ok){
   const body=await r.json().catch(()=>null),e=Error('credentials');
   e.status=r.status;e.authCode=body?.error_code??body?.code;throw e;
  }
  const s=await r.json();
  if(!checkUser(s.user,subject,person)||typeof s.access_token!=='string'||typeof s.refresh_token!=='string')throw Error('identity');
  return {access_token:s.access_token,refresh_token:s.refresh_token,token_type:s.token_type,
   expires_in:s.expires_in,expires_at:s.expires_at};
 };
 try{
  let b;try{b=await read(req);}catch{return fail(422,'VALIDATION_FAILED');}
  if(path==='/account/simulation/forgot-password'){
   if(!exact(b,[]))return fail(422,'VALIDATION_FAILED');
   return fail(503,'RECOVERY_UNAVAILABLE',false);
  }
  if(path==='/account/simulation/first-time'){
   if(!exact(b,['phone','code'])||!normalizeLoginPhone(b.phone)||typeof b.code!=='string'||!/^\d{6}$/.test(b.code))
    return fail(422,'VALIDATION_FAILED');
  }else if(path==='/account/simulation/set-password'){
   if(!exact(b,['setupToken','password','confirmPassword'])||typeof b.setupToken!=='string'||!/^[0-9a-f]{64}$/.test(b.setupToken))
    return fail(422,'VALIDATION_FAILED');
   if(b.password!==b.confirmPassword)return fail(422,'PASSWORD_MISMATCH');
   if(!validPassword(b.password))return fail(422,'PASSWORD_POLICY');
  }else if(path==='/account/simulation/login'){
   if(!exact(b,['phone','password'])||!normalizeLoginPhone(b.phone)||typeof b.password!=='string'||
    !b.password.length||new TextEncoder().encode(b.password).length>72)return fail(422,'VALIDATION_FAILED');
  }else return fail(404,'UNAVAILABLE');
  const address=(req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')||'unknown').slice(0,128);
  if(await rpc('owbd_service_office_simulation_attempt',{p_bucket:await digest(address)})!==true)return fail(429,'RATE_LIMIT',true);
  const manualContext={url,publicKey,serviceKey,fetchImpl};
  if(path==='/account/simulation/first-time'){
   const phone=normalizeLoginPhone(b.phone);
   const manual=await tryManualFirstTime(manualContext,phone,b.code);
   if(manual)return respond(200,{data:manual});
   const pair=await rpc('owbd_service_login_pair',{p_phone:phone,p_code:b.code});
   if(!uuid.test(pair?.personId||''))throw Error('identity');
   if(pair.setupComplete===true)return respond(200,{data:{next:'LOGIN'}});
   let subject=pair.authUserId;
   if(!subject){
    const r=await request('/auth/v1/admin/users',{method:'POST',headers,body:JSON.stringify({
     email:alias(pair.personId),email_confirm:true,app_metadata:metadata(pair.personId)})});
    if(r.ok){const u=await r.json();subject=(u.user??u).id;}
    else{
     // Resolve a concurrent creation of the same private synthetic identity.
     const again=await rpc('owbd_service_office_simulation_prepare',{p_code:b.code});
     if(again?.personId!==pair.personId)throw Error('identity');subject=again.authUserId;
    }
   }
   if(!checkUser(await getUser(subject),subject,pair.personId))throw Error('identity');
   const token=hex(crypto.getRandomValues(new Uint8Array(32)));
   const result=await rpc('owbd_service_login_start',{p_phone:phone,p_code:b.code,p_subject:subject,p_digest:await digest(token)});
   if(result?.next==='LOGIN')return respond(200,{data:{next:'LOGIN'}});
   if(result?.next!=='CREATE_PASSWORD')throw Error('state');
   return respond(200,{data:{next:'CREATE_PASSWORD',setupToken:token}});
  }
  if(path==='/account/simulation/set-password'){
   const manual=await tryManualSetPassword(manualContext,b,normalizeLoginPhone,validPassword);
   if(manual)return respond(200,{data:manual});
   const d=await digest(b.setupToken),lease=crypto.randomUUID();
   const g=await rpc('owbd_service_login_reserve',{p_digest:d,p_lease:lease});
   if(!uuid.test(g?.subjectId||'')||!uuid.test(g?.personId||'')||!uuid.test(g?.grantId||''))throw Error('identity');
   const user=await getUser(g.subjectId);if(!checkUser(user,g.subjectId,g.personId))throw Error('identity');
   let session;
   if(g.authApplied){
    try{session=await signIn(g.personId,g.subjectId,b.password);}
    catch(e){
     // Only a definitive credential mismatch permits replacing the password.
     // The SQL lease and current setup code still authorize this unfinished setup.
     if(![400,401].includes(e.status)||e.authCode!=='invalid_credentials'){
      if([400,401,403].includes(e.status))await rpc('owbd_service_login_release',{p_digest:d,p_lease:lease});
      throw e;
     }
    }
   }
   if(!session){
    const r=await request('/auth/v1/admin/users/'+g.subjectId,{method:'PUT',headers,body:JSON.stringify({
     password:b.password,app_metadata:{...user.app_metadata,owbd_password_setup_grant:g.grantId}})});
    if(!r.ok){
     const e=await r.json().catch(()=>({}));
     if(e.code==='weak_password'||e.error_code==='weak_password'||e.code==='validation_failed'){
      await rpc('owbd_service_login_release',{p_digest:d,p_lease:lease});return fail(422,'PASSWORD_POLICY');
     }
     throw Error('auth');
    }
    const updated=await r.json();if(!checkUser(updated.user??updated,g.subjectId,g.personId))throw Error('identity');
    session=await signIn(g.personId,g.subjectId,b.password);
   }
   if(await rpc('owbd_service_login_complete',{p_digest:d,p_lease:lease})!==true)throw Error('state');
   return respond(200,{data:{next:'PROFILE',session}});
  }
  const manual=await tryManualLogin(manualContext,normalizeLoginPhone(b.phone),b.password,normalizeLoginPhone);
  if(manual)return respond(200,{data:manual});
  const found=await rpc('owbd_service_login_lookup',{p_phone:normalizeLoginPhone(b.phone)});
  if(!uuid.test(found?.personId||'')||!uuid.test(found?.subjectId||''))throw Error('identity');
  const session=await signIn(found.personId,found.subjectId,b.password);
  if(await rpc('owbd_service_login_access',{p_subject:found.subjectId})!==true)throw Error('state');
  return respond(200,{data:{next:'PROFILE',session}});
 }catch(e){
  if(e.code==='42501'||e.status===400||e.status===401||e.status===403)return fail(401,'UNAVAILABLE');
  if(e.code==='55000')return fail(409,'SETUP_BUSY',true);
  if(e.status===429)return fail(429,'RATE_LIMIT',true);
  return fail(503,'TEMPORARILY_UNAVAILABLE',true);
 }
}

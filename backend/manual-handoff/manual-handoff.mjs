// Server-only paid-office handoff. Never log codes, passwords or setup tokens.
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
async function mac(secret,value){
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(value)));
}
const codeDigest=async(secret,code)=>hex(await mac(secret,'OWBD_MANUAL_CODE_V1:'+code));
const rpcFactory=({url,serviceKey,fetchImpl})=>async(name,args)=>{
 const r=await fetchImpl(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{
  apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'},
  body:JSON.stringify(args),signal:AbortSignal.timeout(20000)});
 const data=await r.json().catch(()=>null);
 if(!r.ok){const e=Error('rpc');e.code=data?.code;e.status=r.status;throw e;}return data;
};
export async function issueManualHandoff(ctx,{actor,session,caseId,key}){
 if(!uuid.test(caseId)||!uuid.test(key))throw Error('VALIDATION_FAILED');
 const bytes=await mac(ctx.serviceKey,'OWBD_MANUAL_ISSUE_V1:'+caseId+':'+key);
 const code=String(new DataView(bytes.buffer,bytes.byteOffset,4).getUint32(0)%1000000).padStart(6,'0');
 const data=await rpcFactory(ctx)('owbd_service_manual_issue',{
  p_actor:actor,p_session:session,p_case:caseId,p_key:key,p_digest:await codeDigest(ctx.serviceKey,code)});
 return {...data,loginCode:code};
}
export async function tryManualFirstTime(ctx,phone,code){
 try{
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  const data=await rpcFactory(ctx)('owbd_service_manual_prepare',{
   p_phone:phone,p_digest:await codeDigest(ctx.serviceKey,code),p_setup:await digest(token)});
  return {next:'CREATE_PASSWORD',setupToken:token,caseId:data.caseId,expiresInSeconds:600};
 }catch(e){if(e.code==='42501')return null;throw e;}
}
export async function tryManualSetPassword(ctx,body,normalizePhone,validPassword){
 const rpc=rpcFactory(ctx),d=await digest(body.setupToken);
 let info;
 try{info=await rpc('owbd_service_manual_context',{p_setup:d});}
 catch(e){if(e.code==='42501')return null;throw e;}
 if(!info?.phone||normalizePhone(info.phone)!==info.phone)throw Error('identity');
 const headers={apikey:ctx.serviceKey,Authorization:'Bearer '+ctx.serviceKey,'Content-Type':'application/json'};
 const request=(path,opts)=>ctx.fetchImpl(ctx.url+path,{...opts,signal:AbortSignal.timeout(20000)});
 const email=info.authEmail??info.alias;
 const signIn=async()=>{
  const r=await request('/auth/v1/token?grant_type=password',{method:'POST',
   headers:{apikey:ctx.publicKey,'Content-Type':'application/json'},
   body:JSON.stringify({email,password:body.password})});
  if(!r.ok){const e=Error('credentials');e.status=r.status;throw e;}
  const s=await r.json();
  if(!uuid.test(s.user?.id||'')||s.user.email?.toLowerCase()!==email.toLowerCase()||
    !s.user?.email_confirmed_at||!s.access_token||!s.refresh_token)throw Error('identity');
  return s;
 };
 let session;
 if(info.authEmail){
  // Existing accounts must prove their password. Never reset existing credentials.
  session=await signIn();
 }else{
  const r=await request('/auth/v1/admin/users',{method:'POST',headers,body:JSON.stringify({
   email, email_confirm:true,password:body.password,app_metadata:{owbd_manual_case_id:info.caseId}})});
  if(!r.ok){const err=Error('credentials');err.status=401;throw err;}
  session=await signIn();
 }
 const result=await rpc('owbd_service_manual_complete',{p_setup:d,p_subject:session.user.id});
 return {next:'PROFILE',caseId:result.caseId,session:{access_token:session.access_token,
  refresh_token:session.refresh_token,token_type:session.token_type,expires_in:session.expires_in,expires_at:session.expires_at}};
}
export async function tryManualLogin(ctx,phone,password,normalizePhone){
 const rpc=rpcFactory(ctx);
 // Only accept accounts with a completed manual handoff.
 const allowed=await rpc('owbd_service_manual_login_allowed',{p_phone:phone});
 if(!allowed)return null;
 const r=await ctx.fetchImpl(ctx.url+'/auth/v1/token?grant_type=password',{method:'POST',
  headers:{apikey:ctx.publicKey,'Content-Type':'application/json'},body:JSON.stringify({email:allowed.email,password}),
  signal:AbortSignal.timeout(20000)});
 if(!r.ok){const e=Error('credentials');e.status=401;throw e;}
 const s=await r.json();
 if(!uuid.test(s.user?.id||'')||s.user.id!==allowed.subjectId||s.user.email?.toLowerCase()!==allowed.email.toLowerCase()||
  !s.user?.email_confirmed_at||!s.access_token||!s.refresh_token||
  await rpc('owbd_service_manual_subject_allowed',{p_subject:s.user.id})!==true)throw Error('identity');
 return {next:'PROFILE',session:{access_token:s.access_token,refresh_token:s.refresh_token,
  token_type:s.token_type,expires_in:s.expires_in,expires_at:s.expires_at}};
}

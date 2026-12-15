import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCanonicalStaffSession } from '../features/authentication/canonicalStaffAccess';
import { adminApi } from '../api/endpoints/adminApi';
import { OwbdApiError, resetApiClientRuntimeStateForTests, setWorkspaceContextProvider } from '../api/client/apiClient';
import { resolveAppEnvironment, setRuntimeEnvironmentOverrideForTests } from '../app/configuration/env';
const origin = 'https://kxnwyeqyutuedowmrjll.supabase.co';
const endpoint = `${origin}/functions/v1/owbd-api`;
const subject = '10000000-0000-4000-8000-000000000001';
const session = '10000000-0000-4000-8000-000000000002';
const officeBD = '10000000-0000-4000-8000-000000000003';
const officeRS = '10000000-0000-4000-8000-000000000004';
const requestId = '10000000-0000-4000-8000-000000000005';
const email = 'staff-unit@example.invalid';
const token = (claims: Record<string,unknown> = {}) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({sub:subject,session_id:session,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,...claims})).toString('base64url')}.unit-signature`;
const access = (overrides: Record<string,unknown> = {}) => ({subjectId:subject,activeRoles:['BD_LEAD','RS_LEAD'],officeIds:[officeBD,officeRS],assurance:'AAL1',deviceVerified:false,networkVerified:false,allowedWorkspaces:['BD','RS'],allowedActions:['A21','A31','A77','A78'],allowedContexts:['INDIVIDUAL'],effectiveContext:'INDIVIDUAL',...overrides});
const identity={providerUserId:subject,providerEmail:email};
const isCode=(code:string)=>(error:unknown)=>error instanceof OwbdApiError && error.code===code;
const envelope=(data:unknown)=>Response.json({data,meta:{contractVersion:'1.1',requestId,serverTime:new Date().toISOString()}});

test('A78 projects real verified subject, session, office scope and JWT expiry; A76 selects only server-authorized roles',()=>{
 const t=token();const p=projectCanonicalStaffSession(access(),t,identity);
 assert.equal(p.staffId,subject);assert.equal(p.authSubjectId,subject);assert.equal(p.sessionId,session);assert.equal(p.accessToken,t);assert.equal(p.fullName,email);assert.equal(p.employeeId,undefined);
 assert.deepEqual(p.authorizedRoles,['BD_LEAD','RS_LEAD']);assert.deepEqual(p.authorizedWorkspaces,['bangladesh','serbia']);assert.equal(p.office,'BD');
 const switched=projectCanonicalStaffSession(access(),t,identity,'RS_LEAD');assert.equal(switched.office,'RS');assert.equal(switched.activeRole,'RS_LEAD');
 assert.throws(()=>projectCanonicalStaffSession(access(),t,identity,'SUPER_ADMIN'),isCode('FORBIDDEN'));
});
test('A78 rejects unverified identities, wrong session claims, inactive/citizen/company roles and inconsistent workspace scopes',()=>{
 const t=token();
 assert.throws(()=>projectCanonicalStaffSession(access(),t,{...identity,providerUserId:officeBD}),isCode('IDENTITY_MISMATCH'));
 assert.throws(()=>projectCanonicalStaffSession(access(),token({sub:officeBD}),identity),isCode('INVALID_TOKEN_RESPONSE'));
 assert.throws(()=>projectCanonicalStaffSession(access(),token({session_id:'invented'}),identity),isCode('INVALID_TOKEN_RESPONSE'));
 assert.throws(()=>projectCanonicalStaffSession(access(),token({exp:1}),identity),isCode('SESSION_EXPIRED'));
 assert.throws(()=>projectCanonicalStaffSession(access({activeRoles:['CITIZEN']}),t,identity),isCode('CITIZEN_IDENTITY_FORBIDDEN'));
 assert.throws(()=>projectCanonicalStaffSession(access({activeRoles:[]}),t,identity),isCode('CITIZEN_IDENTITY_FORBIDDEN'));
 assert.throws(()=>projectCanonicalStaffSession(access({allowedContexts:['INDIVIDUAL','COMPANY'],effectiveContext:'COMPANY'}),t,identity),isCode('CITIZEN_IDENTITY_FORBIDDEN'));
 assert.throws(()=>projectCanonicalStaffSession(access({allowedWorkspaces:['ADMIN']}),t,identity),isCode('FORBIDDEN'));
 assert.throws(()=>projectCanonicalStaffSession(access({officeIds:[]}),t,identity),isCode('INVALID_RESPONSE_SCHEMA'));
 assert.throws(()=>projectCanonicalStaffSession(access({allowedActions:[]}),t,identity),isCode('INVALID_RESPONSE_SCHEMA'));
});
for(const corsSafe of ['true','false']) test(`Managed A74/A78/A76/refresh/A77 use actual canonical wire, CORS flag ${corsSafe}`,async()=>{
 const original=globalThis.fetch;const t=token();let projection=access();let verifiedUserReads=0;let revokes=0;let providerRevokes=0;
 setRuntimeEnvironmentOverrideForTests(resolveAppEnvironment({PROD:true,VITE_OWBD_API_BASE_URL:endpoint,VITE_OWBD_SUPABASE_URL:origin,VITE_OWBD_SUPABASE_ANON_KEY:'unit-public',VITE_OWBD_CORS_SAFE_HEADERS:corsSafe}));
 setWorkspaceContextProvider(()=>({workspace:'bangladesh',role:'BD_LEAD',office:'BD',sessionId:session}));
 globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
   const url=String(input);const h=new Headers(init?.headers);assert.equal(h.get('apikey'),'unit-public');assert.equal(init?.redirect,'error');
   if(url===`${origin}/auth/v1/token?grant_type=password`||url===`${origin}/auth/v1/token?grant_type=refresh_token`) return Response.json({access_token:t,refresh_token:'unit-refresh',expires_in:3600,user:{id:subject,email,user_metadata:{role:'SUPER_ADMIN'}}});
   assert.equal(h.get('authorization'),`Bearer ${t}`);
   if(url===`${origin}/auth/v1/user`){verifiedUserReads++;return Response.json({id:subject,email,is_anonymous:false,user_metadata:{role:'SUPER_ADMIN'}});}
   if(url===`${origin}/auth/v1/logout?scope=local`){providerRevokes++;return new Response(null,{status:204});}
   // The actual Edge handler does not allow any legacy metadata headers or query/body keys on these routes.
   for(const key of h.keys()) assert.ok(['accept','apikey','authorization','content-type','x-client-info'].includes(key),`Unexpected header ${key}`);
   if(url===`${endpoint}/session/access`){assert.equal(init?.method,'GET');assert.equal(init?.body,undefined);return envelope(projection);}
   if(url===`${endpoint}/session/revoke-file-grants`){assert.equal(init?.method,'POST');assert.deepEqual(JSON.parse(String(init?.body)),{});revokes++;return envelope({accepted:true});}
   throw Error(`Unexpected route ${url}`);
 }) as typeof fetch;
 try{
   const login=await adminApi.loginStaff(email,'unit-password');assert.equal(login.data?.staffId,subject);assert.equal(login.data?.refreshToken,'unit-refresh');assert.equal(login.data?.activeRole,'BD_LEAD');
   const restored=await adminApi.restoreStaffSession(t);assert.equal(restored.data?.sessionId,session);assert.equal(verifiedUserReads,1);
   const switched=await adminApi.validateStaffSessionScope({accessToken:t,workspace:'serbia',role:'RS_LEAD'});assert.equal(switched.data?.activeRole,'RS_LEAD');assert.equal(verifiedUserReads,2);
   const refreshed=await adminApi.refreshStaffSession({accessToken:t,refreshToken:'unit-refresh'});assert.equal(refreshed.data?.sessionId,session);assert.equal(verifiedUserReads,2);
   const logout=await adminApi.logoutStaff(restored.data);assert.equal(logout.data?.remoteSessionTerminated,true);assert.equal(revokes,1);assert.equal(providerRevokes,1);
   projection=access({activeRoles:['CITIZEN'],allowedWorkspaces:['CITIZEN']});
   await assert.rejects(()=>adminApi.loginStaff(email,'unit-password'),isCode('CITIZEN_IDENTITY_FORBIDDEN'));assert.equal(providerRevokes,2);
 }finally{globalThis.fetch=original;setRuntimeEnvironmentOverrideForTests(null);resetApiClientRuntimeStateForTests();}
});

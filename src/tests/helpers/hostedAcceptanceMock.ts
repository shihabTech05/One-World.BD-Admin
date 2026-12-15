// Local unit-test transport only; never use for a hosted acceptance artifact.
import assert from 'node:assert/strict';
export const TEST_FILE_ID = '550e8400-e29b-41d4-a716-446655440009';
export const TEST_SUBJECTS = {bd:'550e8400-e29b-41d4-a716-446655440001',rs:'550e8400-e29b-41d4-a716-446655440002',admin:'550e8400-e29b-41d4-a716-446655440003'};
const OFFICES = {bd:'550e8400-e29b-41d4-a716-446655440011',rs:'550e8400-e29b-41d4-a716-446655440012',admin:'550e8400-e29b-41d4-a716-446655440013'};
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const GRANT_TOKEN = 'b'.repeat(64);
const FILE_BYTES = '%PDF-1.7\nlocal unit-test binary\n%%EOF';
export function createHostedAcceptanceMock(apiBase: string, opts: {denyAfterLogout?:boolean;grantStillWorks?:boolean;grantPrecheckFails?:boolean;wrongSubject?:boolean;wrongScope?:boolean;wrongDenialCode?:boolean;foreignGrant?:boolean} = {}) {
  let revoked = false, loggedOut = false, issued = false;
  const calls: {route:string;method:string;phase:string}[] = [];
  const env = (data: unknown) => Response.json({data,meta:{contractVersion:'1.1',requestId:'local-runner-regression',serverTime:new Date().toISOString()}});
  const error = (status: number, code: string) => Response.json({error:{code},meta:{contractVersion:'1.1',requestId:'local-runner-error',serverTime:new Date().toISOString()}},{status});
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input), u = new URL(url), api = new URL(apiBase), headers = new Headers(init?.headers);
    const auth = headers.get('authorization');
    const actor = auth === 'Bearer jwt-bd' ? 'bd' : auth === 'Bearer jwt-rs' ? 'rs' : auth === 'Bearer jwt-admin' ? 'admin' : null;
    const route = url.startsWith(apiBase) ? url.slice(apiBase.length) : u.pathname + u.search;
    calls.push({route:route.replace(GRANT_TOKEN,'[opaque]'),method:init?.method ?? 'GET',phase:loggedOut?'logged-out':revoked?'revoked':'active'});
    if (u.origin !== api.origin) throw Error('unexpected origin');
    if (route === '/auth/v1/token?grant_type=password') {
      const email = JSON.parse(String(init?.body ?? '{}')).email;
      const role = email.startsWith('bd-') ? 'bd' : email.startsWith('rs-') ? 'rs' : 'admin';
      if (role === 'bd') {revoked=false;loggedOut=false;issued=false;}
      return Response.json({access_token:`jwt-${role}`,user:{id:TEST_SUBJECTS[role]}});
    }
    if (!actor) return error(401,'UNAUTHENTICATED');
    if (route === '/session/access') {
      if (actor === 'bd' && loggedOut && opts.denyAfterLogout !== false) return error(401,'UNAUTHENTICATED');
      const role = actor==='bd'?'BD_LEAD':actor==='rs'?'RS_LEAD':'SUPER_ADMIN';
      const workspace = actor==='bd'?'BD':actor==='rs'?'RS':'ADMIN';
      return env({subjectId:opts.wrongSubject&&actor==='bd'?TEST_SUBJECTS.rs:TEST_SUBJECTS[actor],activeRoles:[opts.wrongScope&&actor==='bd'?'CITIZEN':role],officeIds:[OFFICES[actor]],allowedWorkspaces:[workspace],assurance:'AAL1',deviceVerified:false,networkVerified:false,allowedActions:['A77','A78'],allowedContexts:['INDIVIDUAL'],effectiveContext:'INDIVIDUAL'});
    }
    if (route === '/bd/queue?locale=EN' || route === '/rs/queue?locale=EN' || route === '/admin/config/settings?locale=EN') {
      const expected = route.startsWith('/bd')?'bd':route.startsWith('/rs')?'rs':'admin';
      return actor===expected?env({items:[],nextCursor:null}):error(403,opts.wrongDenialCode?'VALIDATION_FAILED':'FORBIDDEN');
    }
    if (route === `/files/${TEST_FILE_ID}/grant`) {
      const body = JSON.parse(String(init?.body??'{}'));
      assert.equal(actor,'bd');assert.equal(init?.method,'POST');assert.equal(body.purpose,'INTAKE');assert.ok(UUID.test(body.requestKey));
      issued=true;
      return env({grantUrl:(opts.foreignGrant?'https://invalid.example':apiBase)+'/files/grants/'+GRANT_TOKEN,fileId:TEST_FILE_ID,filename:'test.pdf',mimeType:'application/pdf',expiresAt:new Date(Date.now()+300000).toISOString()});
    }
    if (route === '/files/grants/'+GRANT_TOKEN) {
      if (!issued || opts.grantPrecheckFails) return error(404,'UNAVAILABLE');
      if (loggedOut && opts.denyAfterLogout !== false) return error(401,'UNAUTHENTICATED');
      if (revoked && !opts.grantStillWorks) return error(404,'UNAVAILABLE');
      return new Response(FILE_BYTES,{status:200,headers:{'content-type':'application/pdf'}});
    }
    if (route === '/session/revoke-file-grants') {
      assert.equal(actor,'bd'); assert.deepEqual(JSON.parse(String(init?.body??'{}')),{});revoked=true;
      return env({accepted:true});
    }
    if (route === '/auth/v1/logout?scope=local') {assert.equal(actor,'bd');loggedOut=true;return new Response(null,{status:204});}
    return error(404,'UNAVAILABLE');
  };
  return {fetchImpl,calls};
}

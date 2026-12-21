// Restricted candidate diagnostics. Never produces production release evidence.
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { signInManagedAccount, callApi, makeSyntheticApplicationSnapshot,
  canonicalAssistedDraftForms, makeSyntheticPdf } from './hosted-acceptance-handoff.mjs';
import { validateOfficeAccess, checkOfficeWorkspaces, checkOfficeGrantRevocation } from './office-hosted-workspaces.mjs';
import { exerciseOfficeIntake } from './office-hosted-intake.mjs';
import { exerciseOfficeTransfer } from './office-hosted-transfer.mjs';
import { exerciseOfficeEvidence } from './office-hosted-evidence.mjs';

const ORIGIN = 'https://kxnwyeqyutuedowmrjll.supabase.co';
const BASE = ORIGIN+'/functions/v1/owbd-api-candidate';
const VERSION = 'owbd-api-office-candidate-v19';
const roles = ['BD','RS','ADMIN'];

export async function runOfficeCandidatePreflight({env=process.env,fetchImpl=globalThis.fetch}={}) {
  const blocked = reason => ({passed:false,scope:'candidate',reason});
  if(env.OWBD_RUN_CANDIDATE_SYNTHETIC !== 'YES')return blocked('Explicit synthetic preflight opt-in is required.');
  const anonKey=String(env.VITE_OWBD_SUPABASE_ANON_KEY??'').trim();
  if(!anonKey||/sb_secret_|service_role/i.test(anonKey))return blocked('A public Supabase key is required.');
  for(const role of roles)for(const field of ['EMAIL','PASSWORD'])
    if(!String(env['OWBD_TEST_'+role+'_'+field]??'').trim())return blocked('Authorized synthetic credentials are missing.');
  const hasIntakeEmail=!!String(env.OWBD_TEST_RS_INTAKE_EMAIL??'').trim();
  const hasIntakePassword=!!String(env.OWBD_TEST_RS_INTAKE_PASSWORD??'').trim();
  if(hasIntakeEmail!==hasIntakePassword)return blocked('Both Serbia intake credentials are required.');
  const evidenceRoles=['RS_LEAD','CLIENT','FOREIGN_CLIENT'];
  const evidenceFields=evidenceRoles.flatMap(role=>['EMAIL','PASSWORD'].map(field=>
    !!String(env['OWBD_TEST_'+role+'_'+field]??'').trim()));
  if(evidenceFields.some(Boolean)&&!evidenceFields.every(Boolean))
    return blocked('All independent evidence-test credentials are required together.');
  const hasEvidenceAccounts=evidenceFields.every(Boolean);
  // The transport is pinned to this project, the candidate function and managed auth.
  const fetchSafe=(input,options={})=>{
    const u=new URL(input);
    if(u.origin!==ORIGIN||!(u.pathname.startsWith('/functions/v1/owbd-api-candidate/')||
      ['/auth/v1/token','/auth/v1/logout'].includes(u.pathname)))throw Error('Unapproved preflight destination.');
    return fetchImpl(input,{...options,redirect:'error'});
  };
  const tokens={}, scopes={}, subjects={};
  try {
    const probe=await fetchSafe(BASE+'/help?locale=EN',{headers:{apikey:anonKey,Accept:'application/json'}});
    const body=await probe.json().catch(()=>null);
    if(probe.status!==200||body?.meta?.backendVersion!==VERSION)return blocked('Candidate version did not match.');
    for(const role of roles) {
      const who=await signInManagedAccount(ORIGIN,anonKey,env['OWBD_TEST_'+role+'_EMAIL'],
        env['OWBD_TEST_'+role+'_PASSWORD'],fetchSafe);
      tokens[role.toLowerCase()]=who.accessToken;
      subjects[role]=who.subjectId;
      if(!who.synthetic)return blocked('A managed identity lacks server-owned synthetic acceptance authorization.');
      const access=await callApi(BASE,anonKey,who.accessToken,'GET','/session/access',undefined,fetchSafe);
      const scope=access.status===200?validateOfficeAccess(access.json,who.subjectId,role):{ok:false};
      if(!scope.ok)return blocked('An authorized office scope was not verified.');
      scopes[role.toLowerCase()]=scope;
    }
    if(new Set(Object.values(scopes).map(x=>x.officeId)).size!==3)return blocked('Office scopes are not isolated.');
    if(hasIntakeEmail) {
      const who=await signInManagedAccount(ORIGIN,anonKey,env.OWBD_TEST_RS_INTAKE_EMAIL,
        env.OWBD_TEST_RS_INTAKE_PASSWORD,fetchSafe);
      tokens.rsIntake=who.accessToken;
      if(!who.synthetic)return blocked('Serbia intake lacks server-owned synthetic authorization.');
      const access=await callApi(BASE,anonKey,who.accessToken,'GET','/session/access',undefined,fetchSafe);
      const scope=access.status===200?validateOfficeAccess(access.json,who.subjectId,'RS','RS_INTAKE'):{ok:false};
      if(!scope.ok||scope.officeId!==scopes.rs.officeId||Object.values(subjects).includes(who.subjectId))
        return blocked('An independent authorized Serbia intake scope was not verified.');
      subjects.RS_INTAKE=who.subjectId;
    }
    if(hasEvidenceAccounts){
      for(const role of evidenceRoles){
        const who=await signInManagedAccount(ORIGIN,anonKey,env['OWBD_TEST_'+role+'_EMAIL'],
          env['OWBD_TEST_'+role+'_PASSWORD'],fetchSafe);
        const key={RS_LEAD:'rsLead',CLIENT:'client',FOREIGN_CLIENT:'foreignClient'}[role];
        tokens[key]=who.accessToken;
        if(!who.synthetic||Object.values(subjects).includes(who.subjectId))
          return blocked('Evidence test identities must be distinct authorized synthetic accounts.');
        subjects[role]=who.subjectId;
        if(role==='RS_LEAD'){
          const access=await callApi(BASE,anonKey,who.accessToken,'GET','/session/access',undefined,fetchSafe);
          const scope=access.status===200?validateOfficeAccess(access.json,who.subjectId,'RS','RS_LEAD'):{ok:false};
          if(!scope.ok||scope.officeId!==scopes.rs.officeId)
            return blocked('An independent authorized Serbia lead scope was not verified.');
        }
      }
    }
    const cfg={supabaseUrl:ORIGIN,apiBaseUrl:BASE,anonKey,acceptanceScope:'candidate'};
    const call=(token,method,route,body)=>callApi(BASE,anonKey,token,method,route,body,fetchSafe);
    const marker=randomUUID().replace(/-/g,'').slice(0,12).toUpperCase();
    const intake=await exerciseOfficeIntake({cfg,tokens,call,fetchImpl:fetchSafe,marker,
      makeSnapshot:(...args)=>{
        const snapshot=makeSyntheticApplicationSnapshot(...args);
        if(hasEvidenceAccounts)snapshot.applicantEmail=env.OWBD_TEST_CLIENT_EMAIL;
        return snapshot;
      },makeForms:canonicalAssistedDraftForms,makePdf:makeSyntheticPdf});
    const workspaces=await checkOfficeWorkspaces({call,tokens,scopes,search:'Synthetic company '+marker,caseId:intake.state?.caseId});
    const transfer=await exerciseOfficeTransfer({call,token:tokens.rsIntake,state:intake.state,marker});
    const evidence=transfer.status==='PASS'?
      await exerciseOfficeEvidence({call,leadToken:tokens.rsLead,clientToken:tokens.client,
        foreignToken:tokens.foreignClient,state:intake.state,marker}):
      {status:'BLOCKED',detail:'The synthetic case transfer must pass first.'};
    const revocation=await checkOfficeGrantRevocation({cfg,tokens,call,fetchImpl:fetchSafe,fixture:intake.state?.lastDocument});
    const results={...intake.results,...workspaces,J10_EVIDENCE_REQUEST_RESOLUTION:evidence,
      J11_CROSS_OFFICE_TRANSFER:transfer,J15_LOGOUT_AND_GRANT_REVOCATION:revocation};
    return {passed:Object.values(results).every(x=>x.status==='PASS'),scope:'candidate',backendVersion:VERSION,
      results,productionEvidence:false};
  } catch(e) {
    return blocked(e instanceof Error?e.message:'Candidate preflight failed.');
  } finally {
    await Promise.allSettled(Object.values(tokens).map(token=>fetchSafe(ORIGIN+'/auth/v1/logout?scope=local',{
      method:'POST',headers:{apikey:anonKey,Authorization:'Bearer '+token}})));
  }
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const result=await runOfficeCandidatePreflight();
  console.log(JSON.stringify(result,null,2));
  if(!result.passed)process.exitCode=1;
}

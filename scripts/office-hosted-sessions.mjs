// Only server-marked synthetic identities can participate in hosted acceptance.
import {validateOfficeAccess} from './office-hosted-workspaces.mjs';
export const OFFICE_ACCEPTANCE_ROLES=Object.freeze([
 ['RS_LEAD','rsLead','RS','RS_LEAD'],
 ['RS_INSPECTOR','rsInspector','RS','RS_INSPECTOR'],
 ['RS_LEGAL','rsLegal','RS','RS_LEGAL'],
 ['RS_DECIDER','rsDecider','RS','RS_DECIDER'],
 ['RS_RELEASER','rsReleaser','RS','RS_RELEASER'],
 ['CLIENT','client'],['FOREIGN_CLIENT','foreignClient'],
]);
export function missingOfficeCredentials(env){
 return OFFICE_ACCEPTANCE_ROLES.flatMap(([name])=>['EMAIL','PASSWORD'].map(k=>'OWBD_TEST_'+name+'_'+k))
  .filter(k=>!String(env[k]??'').trim());
}
export async function openOfficeSessions({env,origin,base,anonKey,fetchImpl,signIn,call,existingSubjects=[]}){
 if(missingOfficeCredentials(env).length)throw Error('Distinct authorized synthetic office and client credentials are required.');
 const tokens={},subjects={},seen=new Set(existingSubjects);
 try{
  for(const [name,key,workspace,role] of OFFICE_ACCEPTANCE_ROLES){
   const who=await signIn(origin,anonKey,env['OWBD_TEST_'+name+'_EMAIL'],env['OWBD_TEST_'+name+'_PASSWORD'],fetchImpl);
   tokens[key]=who.accessToken;
   if(!who.synthetic||seen.has(who.subjectId))throw Error('Office acceptance identities must be distinct authorized synthetic accounts.');
   seen.add(who.subjectId);subjects[key]=who.subjectId;
   if(workspace){
    const r=await call(who.accessToken,'GET','/session/access');
    const scope=r.status===200?validateOfficeAccess(r.json,who.subjectId,workspace,role):{ok:false};
    if(!scope.ok){
      const d=r.json?.data||{};
      const observedRoles=Array.isArray(d.activeRoles)?d.activeRoles.filter(x=>typeof x==='string'&&/^[A-Z_]{2,40}$/.test(x)).join(','):'none';
      const workspaces=Array.isArray(d.allowedWorkspaces)?d.allowedWorkspaces.filter(x=>typeof x==='string'&&/^[A-Z_]{2,40}$/.test(x)).join(','):'none';
      const actionFlags=Array.isArray(d.allowedActions)?['A77','A78'].filter(x=>d.allowedActions.includes(x)).join(',')||'none':'none';
      throw Error('The required synthetic '+role+' scope was not verified (HTTP '+r.status+'; roles='+observedRoles+'; workspaces='+workspaces+'; access='+actionFlags+').');
    }
   }
  }
  return {tokens,subjects};
 }catch(e){
  await Promise.allSettled(Object.values(tokens).map(token=>fetchImpl(origin+'/auth/v1/logout?scope=local',{
   method:'POST',redirect:'error',headers:{apikey:anonKey,Authorization:'Bearer '+token}})));
  throw e;
 }
}

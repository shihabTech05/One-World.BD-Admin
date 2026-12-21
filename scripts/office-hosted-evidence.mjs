// Q12: exercise only the paid synthetic case created by this preflight.
// The client and foreign client must have independently verified managed sessions.
import { randomUUID } from 'node:crypto';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const canonical=r=>r?.status===200&&r.json?.meta?.contractVersion==='1.1'&&
  typeof r.json.meta.requestId==='string'&&Number.isFinite(Date.parse(r.json.meta.serverTime))&&
  r.json.data!==null&&typeof r.json.data==='object'&&!r.json.error;
const denied=r=>[403,404].includes(r?.status)&&!!r.json?.error&&!r.json?.data;
const revision=n=>Number.isSafeInteger(n)&&n>0;
const ensure=(ok,message)=>{if(!ok)throw Error(message);};

export async function exerciseOfficeEvidence({call,leadToken,clientToken,foreignToken,state,marker,newId=randomUUID}){
  if(!leadToken||!clientToken||!foreignToken||new Set([leadToken,clientToken,foreignToken]).size!==3||
    !UUID.test(state?.caseId??'')||!UUID.test(state?.versionId??'')||!UUID.test(state?.receiptId??'')||
    !/^[A-F0-9]{12}$/.test(marker??'')){
    return {status:'BLOCKED',detail:'An activated synthetic client, independent foreign client and authorized Serbia lead are required.'};
  }
  const caseId=state.caseId;
  const route='/office/cases/'+caseId+'/evidence-requests/RS_LEAD';
  const clientList='/cases/'+caseId+'/requests?locale=EN&limit=50';
  const getContext=()=>call(leadToken,'GET',route);
  const list=()=>call(clientToken,'GET',clientList);
  const find=(r,id)=>canonical(r)&&Array.isArray(r.json.data.items)?
    r.json.data.items.find(x=>x.requestId===id):undefined;
  try{
    const context=await getContext();
    ensure(canonical(context)&&context.json.data.caseId===caseId&&revision(context.json.data.reviewRevision),
      'The scoped Serbia evidence context was unavailable.');
    if(!context.json.data.clientIssued||!context.json.data.canIssue){
      return {status:'BLOCKED',detail:'The synthetic client must complete approved activation before evidence can be issued.'};
    }
    const own=await list(),foreign=await call(foreignToken,'GET',clientList);
    ensure(canonical(own)&&Array.isArray(own.json.data.items)&&denied(foreign),
      'Client ownership and cross-client denial were not verified.');
    const fields={'F-0464':'INFORMATION','F-0466':{
      en:'Synthetic evidence clarification '+marker,bn:'পরীক্ষামূলক তথ্যের ব্যাখ্যা '+marker}};
    const issueBody={action:'ISSUE',expectedRevision:context.json.data.reviewRevision,requestKey:newId(),fields};
    const issued=await call(leadToken,'POST',route,issueBody);
    ensure(canonical(issued)&&UUID.test(issued.json.data.requestId??'')&&issued.json.data.caseId===caseId&&
      issued.json.data.status==='OPEN'&&revision(issued.json.data.revision),'The issued request did not match the case.');
    const id=issued.json.data.requestId;
    const replay=await call(leadToken,'POST',route,issueBody);
    ensure(canonical(replay)&&replay.json.data.requestId===id,'Issuance replay created a different request.');
    const visible=find(await list(),id);
    ensure(visible?.caseId===caseId&&visible.status==='OPEN'&&visible.allowedActions?.includes('A27'),
      'The assigned client could not see the open request.');
    const responseRoute='/me/requests/'+id+'/response';
    const responseBody={expectedVersion:visible.revision,requestKey:newId(),fields:{'F-0473':'Synthetic response '+marker}};
    const attempted=await call(foreignToken,'POST',responseRoute,responseBody);
    ensure(denied(attempted),'A foreign client was able to respond.');
    const first=await call(clientToken,'POST',responseRoute,responseBody);
    const response1=canonical(first)&&first.json.data.responses?.find(x=>x.text==='Synthetic response '+marker);
    ensure(canonical(first)&&first.json.data.status==='RESPONDED'&&UUID.test(response1?.responseId??'')&&
      response1.responseVersion===1&&response1.intakeVersionId===state.versionId,
      'The first response was not bound to the locked intake version.');
    const responseReplay=await call(clientToken,'POST',responseRoute,responseBody);
    ensure(canonical(responseReplay)&&responseReplay.json.data.responses?.length===1&&
      responseReplay.json.data.responses[0].responseId===response1.responseId,'Response replay changed history.');
    const reject=await call(leadToken,'POST',route,{action:'RESOLVE',requestId:id,
      expectedRevision:first.json.data.revision,requestKey:newId(),disposition:'REJECT',reason:'Synthetic clarification required.'});
    ensure(canonical(reject)&&reject.json.data.status==='OPEN'&&
      reject.json.data.responses?.some(x=>x.responseId===response1.responseId&&x.status==='REJECTED'),
      'The rejected response was not retained.');
    const second=await call(clientToken,'POST',responseRoute,{expectedVersion:reject.json.data.revision,
      requestKey:newId(),fields:{'F-0473':'Updated synthetic response '+marker}});
    const response2=canonical(second)&&second.json.data.responses?.find(x=>x.text==='Updated synthetic response '+marker);
    ensure(canonical(second)&&second.json.data.status==='RESPONDED'&&UUID.test(response2?.responseId??'')&&
      response2.responseVersion===2&&response2.supersedesResponseId===response1.responseId&&
      response2.intakeVersionId===state.versionId,'The replacement response did not preserve its version chain.');
    const accepted=await call(leadToken,'POST',route,{action:'RESOLVE',requestId:id,
      expectedRevision:second.json.data.revision,requestKey:newId(),disposition:'ACCEPT'});
    const final=find(await list(),id);
    ensure(canonical(accepted)&&accepted.json.data.status==='RESOLVED'&&final?.status==='RESOLVED'&&
      final.responses?.length===2&&final.responses.some(x=>x.responseId===response1.responseId&&x.status==='REJECTED')&&
      final.responses.some(x=>x.responseId===response2.responseId&&x.status==='ACCEPTED'),
      'Resolution or the immutable response history did not persist.');
    return {status:'PASS',detail:'Scoped issuance, cross-client denial, idempotent replay, versioned response and resolution verified.'};
  }catch(e){
    return {status:'FAIL',detail:e instanceof Error?e.message:'Evidence verification failed.'};
  }
}

import {useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {createScopedQueryKey} from '../../api/client/queryKeys';
import {useAuth} from '../authentication/AuthContext';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import {OwButton} from '../../design-system/components/OwButton';
import {OwCheckboxField} from '../../shared/forms/OwCheckboxField';
import type {PolicyQueueRow,PolicyRole} from '../../api/office/office-client.mjs';
import {PolicyDateField,PolicyField,PolicyFiles,PolicyQueryState,PolicySelect,useOfficeSimulationMode,usePolicyClient,usePolicyCommand,
 usePolicyQuery,usePolicyWords,validReason} from './PolicyTools';

export function SerbiaPreparationPanel({caseId}:{caseId:string}){
 const tr=usePolicyWords();const client=usePolicyClient();
 const query=usePolicyQuery('serbia-preparation',caseId,()=>client.serbiaPreparation(caseId));
 const cache=useQueryClient();const {session}=useAuth();
 const command=usePolicyCommand(()=>{
  void query.refetch();
  void cache.invalidateQueries({queryKey:createScopedQueryKey(session,'serbia','office-policy','physical',caseId)});
 });
 const [name,setName]=useState('');const [code,setCode]=useState('');const [url,setUrl]=useState('');
 const [note,setNote]=useState('');const [verified,setVerified]=useState(false);
 const [type,setType]=useState<'WORKPLACE'|'ACCOMMODATION'>('WORKPLACE');
 const [address,setAddress]=useState('');const [source,setSource]=useState('');
 const d=query.data;
 return <Stack spacing={2} sx={{my:2}}>
  <Typography variant="h6">{tr('Employer and sites','নিয়োগকর্তা ও স্থান','Послодавац и локације')}</Typography>
  <PolicyQueryState loading={query.isLoading} error={query.isError} retry={()=>void query.refetch()}/>{command.notice}
  {d&&<>
   <Typography>{d.declaredEmployer?.name} · {d.declaredEmployer?.registration} · {d.declaredEmployer?.country}</Typography>
   <PolicyFiles files={d.sourceFiles} load={f=>client.policyFile(caseId,'serbia-preparation',f)}/>
   {d.canVerify&&<>
    <PolicyField id="verify-employer-name" label={tr('Registered name','নিবন্ধিত নাম','Регистровани назив')}
     value={name} onChange={setName} limit={500}/>
    <PolicyField id="verify-employer-code" label={tr('APR registration number','APR নিবন্ধন নম্বর','APR матични број')}
     value={code} onChange={setCode} limit={128}/>
    <PolicyField id="verify-employer-url" label={tr('APR source URL','APR উৎসের URL','APR изворна адреса')}
     value={url} onChange={setUrl} limit={2048}/>
    <PolicyField id="verify-employer-note" label={tr('Verification findings','যাচাইয়ের ফলাফল','Налаз провере')}
     value={note} onChange={setNote} multiline/>
    <OwCheckboxField id="verify-employer-confirm" checked={verified} onChange={setVerified}
     label={tr('I checked the employer against the APR record and case evidence.','আমি APR রেকর্ড ও আবেদনের প্রমাণ মিলিয়েছি।','Проверио сам послодавца у APR евиденцији и доказима предмета.')}/>
    <OwButton disabled={command.busy||!name.trim()||!code.trim()||!/^https:\/\/([a-z0-9-]+\.)?apr\.gov\.rs(\/\S*)?$/.test(url)||!validReason(note)||!verified}
     onClick={()=>void command.run('VERIFY_EMPLOYER',[d.revision,name,code,url,note],key=>
      client.verifyEmployer(caseId,{expectedVersion:d.revision,requestKey:key,name:name.trim(),code:code.trim(),url,note:note.trim()}))}>
     {tr('Verify employer','নিয়োগকর্তা যাচাই','Провери послодавца')}</OwButton>
   </>}
   {d.employerId&&<Alert severity="success">{tr('Employer verified','নিয়োগকর্তা যাচাইকৃত','Послодавац је проверен')}</Alert>}
   {d.sites.map(s=><Typography key={s.siteId}>{s.type} · {s.address}</Typography>)}
   {d.canAddSite&&<>
    <PolicySelect id="site-type" label={tr('Site type','স্থানের ধরন','Врста локације')} value={type}
     options={[{value:'WORKPLACE',label:tr('Workplace','কর্মস্থল','Радно место')},
      {value:'ACCOMMODATION',label:tr('Accommodation','আবাসন','Смештај')}]} onChange={v=>setType(v as typeof type)}/>
    <PolicyField id="site-address" label={tr('Address','ঠিকানা','Адреса')} value={address} onChange={setAddress} limit={500}/>
    <PolicyField id="site-source" label={tr('Source of address','ঠিকানার উৎস','Извор адресе')} value={source} onChange={setSource}/>
    <OwButton disabled={command.busy||!address.trim()||!source.trim()} onClick={()=>void command.run('ADD_SITE',
     [d.revision,type,address,source],key=>client.addSite(caseId,{expectedVersion:d.revision,requestKey:key,type,
      address:address.trim(),provenance:source.trim()}))}>{tr('Add site','স্থান যোগ করুন','Додај локацију')}</OwButton>
   </>}
  </>}
 </Stack>;}

export function ReferralPolicyPanel({caseId,role}:{caseId:string;role:PolicyRole}){
 const tr=usePolicyWords();const client=usePolicyClient();
 const query=usePolicyQuery('referral-'+role,caseId,()=>client.referralException(caseId,role));
 const command=usePolicyCommand(()=>{void query.refetch();});
 const [reason,setReason]=useState('');const [confirmed,setConfirmed]=useState(false);const d=query.data;
 function submit(action:'REQUEST'|'UPHOLD'|'RETURN'){
  if(!d)return;
  void command.run(action,[d.revision,d.requestId,reason],key=>client.reviewReferral(caseId,role,{
   expectedRevision:d.revision,requestKey:key,action,reason:reason.trim(),
   ...(action!=='REQUEST'&&d.requestId?{requestId:d.requestId}:{})}));
 }
 return <Stack spacing={2}>
  <PolicyQueryState loading={query.isLoading} error={query.isError} retry={()=>void query.refetch()}/>{command.notice}
  {d&&<>
   <Typography>{tr('Original referral','মূল রেফারেল','Изворно упућивање')} · {d.referralReason}</Typography>
   <PolicyFiles files={d.sources} load={f=>client.policyFile(caseId,'referral-exception',f,role)}/>
   {d.requestReason&&<Alert severity="info">{d.requestReason} {d.resolutionReason}</Alert>}
   {(d.canRequest||d.canResolve)&&<>
    <PolicyField id="referral-exception-reason" label={tr('Reason for this action','এই কাজের কারণ','Разлог за радњу')}
     value={reason} onChange={setReason} multiline/>
    <OwCheckboxField id="referral-exception-confirm" checked={confirmed} onChange={setConfirmed}
     label={tr('I reviewed the original referral and evidence.','আমি মূল রেফারেল ও প্রমাণ পর্যালোচনা করেছি।','Прегледао сам изворно упућивање и доказе.')}/>
    {d.canRequest&&<OwButton disabled={command.busy||!confirmed||!validReason(reason)} onClick={()=>submit('REQUEST')}>
     {tr('Request exception review','ব্যতিক্রম পর্যালোচনার অনুরোধ','Затражи разматрање изузетка')}</OwButton>}
    {d.canResolve&&<Stack direction="row" spacing={1}>
     <OwButton disabled={command.busy||!confirmed||!validReason(reason)} onClick={()=>submit('UPHOLD')}>
      {tr('Uphold referral','রেফারেল বহাল রাখুন','Потврди упућивање')}</OwButton>
     <OwButton intent="secondary" disabled={command.busy||!confirmed||!validReason(reason)} onClick={()=>submit('RETURN')}>
      {tr('Return for review','পর্যালোচনায় ফেরত','Врати на преглед')}</OwButton>
    </Stack>}
   </>}
  </>}
 </Stack>;}

export function GovernmentPolicyPanel({caseId}:{caseId:string}){
 const tr=usePolicyWords();const client=usePolicyClient();
 const query=usePolicyQuery('government-correction',caseId,()=>client.governmentCorrection(caseId));
 const command=usePolicyCommand(()=>{void query.refetch();});
 const [outcome,setOutcome]=useState<'APPROVED'|'NOT_APPROVED'>('APPROVED');
 const [date,setDate]=useState('');const [provenance,setProvenance]=useState('');
 const [note,setNote]=useState('');const [reason,setReason]=useState('');const [confirm,setConfirm]=useState(false);
 const d=query.data;
 function submit(action:'PROPOSE'|'APPROVE'){
  if(!d)return;
  const body={expectedRevision:d.caseRevision,previewDigest:d.previewDigest,action,
   ...(action==='APPROVE'?{proposalId:d.proposalId}:{outcome,sourceDecisionDate:date,
    provenance:provenance.trim(),note:note.trim(),reason:reason.trim()})};
  void command.run(action,body,key=>client.correctGovernment(caseId,{...body,requestKey:key}));
 }
 return <Stack spacing={2}>
  <PolicyQueryState loading={query.isLoading} error={query.isError} retry={()=>void query.refetch()}/>{command.notice}
  {d&&<>
   <Typography>{d.outcome} · {d.sourceDecisionDate} · {d.provenance}</Typography><Typography>{d.evidenceNote}</Typography>
   {d.proposalId&&<Alert severity="info">{d.proposedOutcome} · {d.proposedSourceDate} · {d.proposedProvenance}<br/>
    {d.proposedNote}<br/>{d.proposedReason}</Alert>}
   {d.allowedActions.includes('PROPOSE')&&<>
    <PolicySelect id="government-correction-outcome" label={tr('Corrected outcome','সংশোধিত ফলাফল','Исправљени исход')} value={outcome}
     options={[{value:'APPROVED',label:tr('Approved','অনুমোদিত','Одобрено')},
      {value:'NOT_APPROVED',label:tr('Not approved','অননুমোদিত','Није одобрено')}]}
     onChange={v=>setOutcome(v as typeof outcome)}/>
    <PolicyDateField id="government-correction-date" label={tr('Source decision date','মূল সিদ্ধান্তের তারিখ','Датум изворне одлуке')}
     value={date} onChange={setDate}/>
    <PolicyField id="government-correction-source" label={tr('Provenance reference','উৎসের রেফারেন্স','Референца извора')}
     value={provenance} onChange={setProvenance} limit={255}/>
    <PolicyField id="government-correction-note" label={tr('Evidence note','প্রমাণের মন্তব্য','Белешка о доказу')} value={note} onChange={setNote} multiline/>
    <PolicyField id="government-correction-reason" label={tr('Correction reason','সংশোধনের কারণ','Разлог исправке')} value={reason} onChange={setReason} multiline/>
   </>}
   {(d.allowedActions.includes('PROPOSE')||d.allowedActions.includes('APPROVE'))&&
    <OwCheckboxField id="government-correction-confirm" checked={confirm} onChange={setConfirm}
     label={tr('I reviewed the evidence and the proposed correction.','আমি প্রমাণ ও প্রস্তাবিত সংশোধন পর্যালোচনা করেছি।','Прегледао сам доказе и предложену исправку.')}/>}
   {d.allowedActions.includes('PROPOSE')&&<OwButton disabled={command.busy||!confirm||!date||provenance.trim().length<4||!validReason(note)||!validReason(reason)}
    onClick={()=>submit('PROPOSE')}>{tr('Propose correction','সংশোধন প্রস্তাব','Предложи исправку')}</OwButton>}
   {d.allowedActions.includes('APPROVE')&&<OwButton disabled={command.busy||!confirm} onClick={()=>submit('APPROVE')}>
    {tr('Approve linked correction','সংযুক্ত সংশোধন অনুমোদন','Одобри повезану исправку')}</OwButton>}
  </>}
 </Stack>;}

export function ReleasePolicyPanel({row,refresh}:{row:PolicyQueueRow;refresh:()=>void}){
 const tr=usePolicyWords();const client=usePolicyClient();const isSim=useOfficeSimulationMode();
 const query=usePolicyQuery('public-summary',row.caseId,()=>client.publicSummary(row.caseId));
 const preview=usePolicyQuery('release-preview-'+(row.reportId??'none'),row.reportId??'',
  ()=>client.reportPreview(row.reportId!,'EN'));
 const command=usePolicyCommand(()=>{void query.refetch();if(row.reportId)void preview.refetch();refresh();});
 const d=query.data;
 const [en,setEn]=useState('');const [bn,setBn]=useState('');const [confirmed,setConfirmed]=useState(false);
 const [releaseConfirmed,setReleaseConfirmed]=useState(false);
 return <Stack spacing={2}>
  <PolicyQueryState loading={query.isLoading} error={query.isError} retry={()=>void query.refetch()}/>{command.notice}
  {d&&<>
   <Typography>{d.caseReference} · {d.outcome} · {d.decidedAt}</Typography>
   <PolicyFiles files={[d.englishFile,d.serbianFile]} load={f=>client.policyFile(row.caseId,'public-summary',f)}/>
   {d.canApprove?<>
    <PolicyField id="summary-en" label={tr('Public summary · English','প্রকাশ্য সারাংশ · ইংরেজি','Јавни сажетак · енглески')}
     value={en} onChange={setEn} multiline/>
    <PolicyField id="summary-bn" label={tr('Public summary · Bangla','প্রকাশ্য সারাংশ · বাংলা','Јавни сажетак · бенгалски')}
     value={bn} onChange={setBn} multiline/>
    <OwCheckboxField id="summary-confirm" checked={confirmed} onChange={setConfirmed}
     label={tr('I checked both legal sources and the publishable text.','আমি দুটি আইনি উৎস ও প্রকাশযোগ্য লেখা যাচাই করেছি।','Проверио сам оба правна извора и текст за објаву.')}/>
    <OwButton disabled={command.busy||!confirmed||!en.trim()||!bn.trim()} onClick={()=>void command.run('APPROVE_SUMMARY',
     [d.caseRevision,d.previewDigest,en,bn],key=>client.approveSummary(row.caseId,{expectedRevision:d.caseRevision,
      requestKey:key,previewDigest:d.previewDigest,summary:{en:en.trim(),bn:bn.trim()}}))}>
     {tr('Approve public summary','প্রকাশ্য সারাংশ অনুমোদন','Одобри јавни сажетак')}</OwButton>
   </>:d.summary&&<><Typography>{d.summary.en}</Typography><Typography>{d.summary.bn}</Typography></>}
   {d.summary&&!row.reportId&&<OwButton disabled={command.busy} onClick={()=>void command.run(
    isSim?'PREPARE_SIMULATED_REPORT':'RENDER_REPORT',[d.decisionId,d.caseRevision],
    key=>isSim
     ?client.prepareSimulatedReport(row.caseId,{decisionId:d.decisionId,expectedVersion:d.caseRevision,requestKey:key})
     :client.renderReport({decisionId:d.decisionId,locale:'EN',requestKey:key}))}>
    {isSim
     ?tr('Prepare simulated report snapshot','অনুকরণ প্রতিবেদন স্ন্যাপশট প্রস্তুত করুন','Припреми симулирани снимак извештаја')
     :tr('Render report set','প্রতিবেদন তৈরি করুন','Изради извештаје')}</OwButton>}
   {d.summary&&row.reportId&&<>
    <PolicyQueryState loading={preview.isLoading} error={preview.isError} retry={()=>void preview.refetch()}/>
    {preview.data&&<Typography>{String(preview.data.fields['F-0503']??'')} · {preview.data.status} · {preview.data.revision}</Typography>}
    {row.reportStatus==='DRAFT'&&preview.data?.status==='DRAFT'&&<>
     <OwCheckboxField id="release-confirm" checked={releaseConfirmed} onChange={setReleaseConfirmed}
      label={tr('I confirm the approved summary and decision for release.','আমি প্রকাশের জন্য অনুমোদিত সারাংশ ও সিদ্ধান্ত নিশ্চিত করছি।','Потврђујем одобрени сажетак и одлуку за објаву.')}/>
     <OwButton disabled={command.busy||!releaseConfirmed||preview.data.fields['F-0505']!==d.decisionId}
      onClick={()=>{const r=preview.data;const summary=d.summary;if(r&&summary)void command.run('RELEASE',
       [row.reportId,r.revision,d.decisionId,summary],key=>client.releaseReport(row.reportId!,{
        expectedVersion:r.revision,requestKey:key,expectedDecisionId:d.decisionId,publicExplanation:summary}));}}>
      {tr('Release reports','প্রতিবেদন প্রকাশ','Објави извештаје')}</OwButton>
    </>}
   </>}
  </>}
 </Stack>;}

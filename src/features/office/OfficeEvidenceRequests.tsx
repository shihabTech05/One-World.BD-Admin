import {useState} from 'react';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import {OwButton} from '../../design-system/components/OwButton';
import {OwSurfaceCard} from '../../design-system/components/OwSurfaceCard';
import type {OfficeEvidenceFields,OfficeEvidenceRequest,OfficeEvidenceRole} from '../../api/office/office-client.mjs';
import {PolicyField,PolicyQueryState,PolicySelect,usePolicyClient,usePolicyCommand,usePolicyQuery,usePolicyWords} from './PolicyTools';

const documentTypes=['PASSPORT_SCAN','VISA_SCAN','INVITATION_LETTER','CONTRACT_LETTER','POWER_OF_ATTORNEY','SUPPORTING_1','SUPPORTING_2'];
const documentNames:Record<string,[string,string,string]>={
 PASSPORT_SCAN:['Passport scan','পাসপোর্ট স্ক্যান','Скенирани пасош'],
 VISA_SCAN:['Visa scan','ভিসা স্ক্যান','Скенирана виза'],
 INVITATION_LETTER:['Invitation letter','আমন্ত্রণপত্র','Позивно писмо'],
 CONTRACT_LETTER:['Contract letter','চুক্তিপত্র','Уговор'],
 POWER_OF_ATTORNEY:['Power of attorney','আমমোক্তারনামা','Пуномоћје'],
 SUPPORTING_1:['Supporting document 1','সহায়ক নথি ১','Додатни документ 1'],
 SUPPORTING_2:['Supporting document 2','সহায়ক নথি ২','Додатни документ 2']};

export function OfficeEvidenceRequests({caseId,role}:{caseId:string;role:OfficeEvidenceRole}){
 const tr=usePolicyWords(),client=usePolicyClient();
 const [pages,setPages]=useState<string[]>([]),after=pages.at(-1);
 const query=usePolicyQuery('evidence-'+role+'-'+(after??'first'),caseId,()=>client.evidenceContext(caseId,role,after));
 const refresh=()=>{void query.refetch();};
 const command=usePolicyCommand(refresh);
 const [type,setType]=useState<'INFORMATION'|'DOCUMENT'>('INFORMATION'),[doc,setDoc]=useState(documentTypes[0]);
 const [en,setEn]=useState(''),[bn,setBn]=useState(''),[due,setDue]=useState('');
 const ctx=query.data;
 const dueValid=!due||(Number.isFinite(new Date(due).getTime())&&new Date(due).getTime()>Date.now());
 const issue=()=>{
  if(!ctx?.canIssue||!en.trim()||!bn.trim()||!dueValid)return;
  const fields:OfficeEvidenceFields={'F-0464':type,'F-0466':{en:en.trim(),bn:bn.trim()},
   ...(type==='DOCUMENT'?{'F-0465':doc}:{}),...(due?{'F-0467':new Date(due).toISOString()}: {})};
  void command.run('ISSUE',[ctx.reviewRevision,fields],key=>
   client.evidenceCommand(caseId,role,{action:'ISSUE',expectedRevision:ctx.reviewRevision,requestKey:key,fields})
    .then(r=>{setEn('');setBn('');setDue('');setPages([]);return r;}));
 };
 return <OwSurfaceCard title={tr('Client requests','ক্লায়েন্টের অনুরোধ','Захтеви клијенту')}>
  <Stack spacing={2}>
   <PolicyQueryState loading={query.isLoading} error={query.isError} retry={refresh}/>
   {command.notice}
   {ctx&&!ctx.clientIssued&&<Alert severity="info">{tr('The client must complete activation before a request can be issued.','অনুরোধ পাঠানোর আগে ক্লায়েন্টকে অ্যাক্টিভেশন সম্পন্ন করতে হবে।','Клијент мора активирати налог пре слања захтева.')}</Alert>}
   {ctx?.canIssue&&<Stack spacing={1}>
    <PolicySelect id={'evidence-type-'+caseId} label={tr('Request type','অনুরোধের ধরন','Врста захтева')} value={type}
     onChange={v=>setType(v as 'INFORMATION'|'DOCUMENT')} options={[
      {value:'INFORMATION',label:tr('Information','তথ্য','Информације')},
      {value:'DOCUMENT',label:tr('Document','নথি','Документ')}]}/>
    {type==='DOCUMENT'&&<PolicySelect id={'evidence-document-'+caseId} label={tr('Document type','নথির ধরন','Врста документа')}
     value={doc} onChange={setDoc} options={documentTypes.map(v=>({value:v,label:tr(...documentNames[v])}))}/>}
    <PolicyField id={'evidence-en-'+caseId} label={tr('Instructions in English','ইংরেজিতে নির্দেশনা','Упутство на енглеском')}
     value={en} onChange={setEn} multiline limit={2000}/>
    <PolicyField id={'evidence-bn-'+caseId} label={tr('Instructions in Bangla','বাংলায় নির্দেশনা','Упутство на бенгалском')}
     value={bn} onChange={setBn} multiline limit={2000}/>
    <PolicyField id={'evidence-due-'+caseId} label={tr('Due in local time (optional)','শেষ সময়, স্থানীয় সময়ে (ঐচ্ছিক)','Рок по локалном времену (опционо)')}
     type="datetime-local" value={due} onChange={setDue}/>
    <OwButton disabled={command.busy||!en.trim()||!bn.trim()||!dueValid} onClick={issue}>
     {tr('Issue request','অনুরোধ পাঠান','Пошаљи захтев')}</OwButton>
   </Stack>}
   {ctx?.items.length===0&&<Typography>{tr('No client requests.','কোনো অনুরোধ নেই।','Нема захтева.')}</Typography>}
   {ctx?.items.map(item=><EvidenceItem key={item.requestId} caseId={caseId} role={role} item={item} refresh={refresh}/>)}
   {ctx&&<Stack direction="row" spacing={1}>
    <OwButton intent="secondary" disabled={!pages.length} onClick={()=>setPages(p=>p.slice(0,-1))}>{tr('Previous','আগেরটি','Претходно')}</OwButton>
    <OwButton intent="secondary" disabled={!ctx.nextCursor} onClick={()=>{const n=ctx.nextCursor;if(n)setPages(p=>[...p,n]);}}>{tr('Next','পরবর্তী','Следеће')}</OwButton>
   </Stack>}
  </Stack>
 </OwSurfaceCard>;
}
function EvidenceItem({caseId,role,item,refresh}:{caseId:string;role:OfficeEvidenceRole;item:OfficeEvidenceRequest;refresh:()=>void}){
 const tr=usePolicyWords(),client=usePolicyClient(),command=usePolicyCommand(refresh);
 const [reason,setReason]=useState(''),[action,setAction]=useState<'ACCEPT'|'REJECT'|'CANCEL'|'SUPERSEDE'>('ACCEPT');
 const [fileError,setFileError]=useState(false);
 const labels:Record<string,[string,string,string]>={
  ACCEPT:['Accept response','উত্তর গ্রহণ','Прихвати одговор'],REJECT:['Reject response','উত্তর প্রত্যাখ্যান','Одбиј одговор'],
  CANCEL:['Cancel request','অনুরোধ বাতিল','Откажи захтев'],SUPERSEDE:['Supersede request','অনুরোধ প্রতিস্থাপন','Замени захтев']};
 const statuses:Record<string,[string,string,string]>={OPEN:['Open','খোলা','Отворен'],RESPONDED:['Responded','উত্তর এসেছে','Одговорено'],
  RESOLVED:['Resolved','সমাধান হয়েছে','Решен'],CANCELLED:['Cancelled','বাতিল','Отказан'],SUPERSEDED:['Superseded','প্রতিস্থাপিত','Замењен']};
 const options=(item.status==='RESPONDED'?['ACCEPT','REJECT','CANCEL','SUPERSEDE']:['CANCEL','SUPERSEDE'])
  .map(v=>({value:v,label:tr(...labels[v])}));
 const selected=options.some(o=>o.value===action)?action:options[0].value as typeof action;
 async function download(fileId:string,filename:string){
  setFileError(false);
  try{const blob=await client.evidenceFile(caseId,role,fileId),url=URL.createObjectURL(blob);
   const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{setFileError(true);}
 }
 return <Stack spacing={1}>
  <Typography variant="subtitle2">{statuses[item.status]?tr(...statuses[item.status]):item.status} · {item.requestId}</Typography>
  <Typography>{item.instructions.en}</Typography><Typography>{item.instructions.bn}</Typography>
  {item.dueAt&&<Typography>{new Date(item.dueAt).toLocaleString()}</Typography>}
  {item.responses.map(r=><Stack key={r.responseId} spacing={1}>
   {r.responseVersion!==undefined&&<Typography variant="caption">{tr('Response version','উত্তরের সংস্করণ','Верзија одговора')} {r.responseVersion}</Typography>}
   {r.text&&<Typography>{r.text}</Typography>}
   {r.document&&<OwButton intent="secondary" onClick={()=>void download(r.document!.fileId,r.document!.filename)}>{r.document.filename}</OwButton>}
  </Stack>)}
  {fileError&&<Alert severity="error">{tr('Unable to download the file.','ফাইল ডাউনলোড করা যায়নি।','Датотека није преузета.')}</Alert>}
  {item.allowedActions.includes('A28')&&<Stack spacing={1}>
   <PolicySelect id={'evidence-action-'+item.requestId} label={tr('Resolution','নিষ্পত্তি','Решење')} value={selected}
    onChange={v=>setAction(v as typeof action)} options={options}/>
   <PolicyField id={'evidence-reason-'+item.requestId} label={tr('Reason','কারণ','Разлог')} value={reason} onChange={setReason} multiline limit={2000}/>
   <OwButton intent="secondary" disabled={command.busy||(selected!=='ACCEPT'&&!reason.trim())}
    onClick={()=>void command.run('RESOLVE',[item.revision,selected,reason],key=>client.evidenceCommand(caseId,role,
     {action:'RESOLVE',expectedRevision:item.revision,requestKey:key,requestId:item.requestId,disposition:selected,
      ...(reason.trim()?{reason:reason.trim()}:{})}))}>{tr('Save resolution','নিষ্পত্তি সংরক্ষণ','Сачувај решење')}</OwButton>
   {command.notice}
  </Stack>}
 </Stack>;
}

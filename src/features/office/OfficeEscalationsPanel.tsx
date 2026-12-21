import { useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import { createConnectedOfficeWorkflow, runOffice } from '../../api/office/officeWorkflow';
import type { OfficeEscalation, OfficeEscalations } from '../../api/office/office-client.mjs';
import { OwButton } from '../../design-system/components/OwButton';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from '../authentication/AuthContext';

const labels:Record<string,[string,string,string]>={
 title:['Day 31 escalations','৩১তম দিনের এসকেলেশন','Ескалације 31. дана'],
 deadline:['Acknowledgement due','স্বীকৃতির সময়সীমা','Рок за потврду'],
 admin:['Designated Super Admin','নির্ধারিত সুপার অ্যাডমিন','Одређени супер администратор'],
 none:['Not designated','নির্ধারিত নয়','Није одређен'],
 reason:['Designation reason','নির্ধারণের কারণ','Разлог одређивања'],
 designate:['Save designation','নির্ধারণ সংরক্ষণ','Сачувај одређивање'],
 ack:['Acknowledge','স্বীকৃতি দিন','Потврди'],
 acknowledged:['Acknowledged','স্বীকৃত','Потврђено'],
 saved:['Escalation updated.','এসকেলেশন আপডেট হয়েছে।','Ескалација је ажурирана.'],
 error:['Could not load or update the escalation. Reload and retry.','এসকেলেশন লোড বা আপডেট করা যায়নি। আবার চেষ্টা করুন।','Ескалација није учитана или ажурирана. Покушајте поново.'],
 reload:['Reload','আবার লোড করুন','Учитај поново'],
};
export function OfficeEscalationsPanel({mode}:{mode:'ADMIN'|'LEAD'}){
 const {session}=useAuth();const {locale,formatDateTime}=useLocalization();
 const tr=(k:string)=>labels[k][locale==='bn-BD'?1:locale==='sr-Cyrl-RS'?2:0];
 const client=useMemo(()=>createConnectedOfficeWorkflow().client,[]);
 const query=useQuery({queryKey:createScopedQueryKey(session,mode==='ADMIN'?'administration':session?.office==='BD'?'bangladesh':'serbia','office-escalations',mode),
  enabled:!!session,refetchInterval:60_000,queryFn:()=>runOffice('OFFICE_ESCALATIONS',async()=>{
   const d=(await client.escalations(mode)).data;if(!Array.isArray(d.items)||!Array.isArray(d.admins))throw Error('INVALID_RESPONSE');return d;
  })});
 if(query.isError)return <Alert severity="error" action={<OwButton intent="secondary" onClick={()=>void query.refetch()}>{tr('reload')}</OwButton>}>{tr('error')}</Alert>;
 if(!query.data?.items.length)return null;
 return <OwSurfaceCard title={tr('title')}><Stack spacing={2}>
  {query.data.items.map(row=><EscalationRow key={row.taskId} row={row} admins={query.data.admins} client={client} tr={tr}
   mode={mode} date={formatDateTime(row.acknowledgeBy,'Europe/Belgrade')} onSaved={()=>void query.refetch()}/>)}
 </Stack></OwSurfaceCard>;
}
function EscalationRow({row,admins,client,tr,date,onSaved,mode}:{mode:'ADMIN'|'LEAD';row:OfficeEscalation;admins:OfficeEscalations['admins'];
 client:ReturnType<typeof createConnectedOfficeWorkflow>['client'];tr:(key:string)=>string;date:string;onSaved:()=>void}){
 const [admin,setAdmin]=useState('');const [reason,setReason]=useState('');
 const request=useRef<{signature:string;key:string}|null>(null);
 const command=useMutation({mutationFn:(action:'DESIGNATE'|'ACK')=>runOffice('OFFICE_ESCALATION_COMMAND',async()=>{
  const signature=JSON.stringify([row.taskId,row.revision,action,admin,reason.trim()]);
  if(request.current?.signature!==signature)request.current={signature,key:crypto.randomUUID()};
  const body={expectedRevision:row.revision,requestKey:request.current.key};
  return action==='ACK'?client.acknowledgeEscalation(row.taskId,body):
   client.designateEscalation(row.taskId,{...body,adminId:admin,reason:reason.trim()});
 }),onSuccess:()=>{request.current=null;setAdmin('');setReason('');onSaved();},onError:onSaved});
 return <Stack spacing={1} sx={{mb:2}}>
  <Typography variant="subtitle1">{row.reference}</Typography>
  <Typography variant="body2">{tr('deadline')} · {date}</Typography>
  {mode==='ADMIN'&&<Typography variant="body2">{tr('admin')} · {admins.find(a=>a.id===row.designatedAdmin)?.name??tr('none')}</Typography>}
  {row.acknowledgedAt&&<Typography>{tr('acknowledged')}</Typography>}
  {row.canDesignate&&<>
   <OwSelectField id={'escalation-admin-'+row.taskId} label={tr('admin')} value={admin}
    options={admins.map(a=>({value:a.id,label:a.name}))} onChange={setAdmin}/>
   <OwTextField id={'escalation-reason-'+row.taskId} label={tr('reason')} value={reason} multiline minRows={2}
    onChange={e=>setReason(e.target.value)}/>
   <OwButton intent="secondary" disabled={!admin||reason.trim().length<10||reason.length>1000||command.isPending}
    onClick={()=>command.mutate('DESIGNATE')}>{tr('designate')}</OwButton>
  </>}
  {row.canAcknowledge&&<OwButton intent="secondary" disabled={command.isPending} onClick={()=>command.mutate('ACK')}>{tr('ack')}</OwButton>}
  {command.isError&&<Alert severity="error">{tr('error')}</Alert>}
  {command.isSuccess&&<Alert severity="success">{tr('saved')}</Alert>}
 </Stack>;
}

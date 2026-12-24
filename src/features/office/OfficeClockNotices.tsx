import { useMemo } from 'react';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import { createConnectedOfficeWorkflow, runOffice } from '../../api/office/officeWorkflow';
import { OwButton } from '../../design-system/components/OwButton';
import { OwSurfaceCard } from '../../design-system/components/OwSurfaceCard';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from '../authentication/AuthContext';

const roles=['BD_INTAKE','BD_REVIEWER','BD_LEAD','BD_TRANSLATOR','BD_GOV_RECORDER',
 'RS_INTAKE','RS_LEAD','RS_INSPECTOR','RS_LEGAL','RS_FINAL','RS_DECIDER','RS_RELEASER'];
export function OfficeClockNotices(){
 const {session}=useAuth();const {locale,formatDateTime}=useLocalization();
 const tr=(en:string,bn:string,sr:string)=>locale==='bn-BD'?bn:locale==='sr-Cyrl-RS'?sr:en;
 const client=useMemo(()=>createConnectedOfficeWorkflow().client,[]);
 const enabled=!!session&&roles.includes(session.activeRole);
 const query=useQuery({queryKey:createScopedQueryKey(session,session?.office==='BD'?'bangladesh':'serbia','clock-notices'),enabled,refetchInterval:60_000,
  queryFn:({signal})=>runOffice('OFFICE_CLOCK_NOTICES',async()=>{
   const data=(await client.clockNotices({signal})).data;
   if(!Array.isArray(data)||data.some(x=>!x.caseId||!x.reference||!Number.isFinite(Date.parse(x.dueAt))||
    !['ORANGE','RED'].includes(x.phase)))throw Error('INVALID_RESPONSE');
   return data;
  })});
 if(!enabled)return null;
 if(query.isError)return <Alert severity="warning" sx={{mb:2}} action={<OwButton intent="secondary" size="small"
  onClick={()=>void query.refetch()}>{tr('Retry','আবার চেষ্টা','Покушај поново')}</OwButton>}>
  {tr('Office reminders could not be loaded.','অফিসের অনুস্মারক লোড করা যায়নি।','Подсетници канцеларије нису учитани.')}</Alert>;
 if(!query.data?.length)return null;
 return <OwSurfaceCard title={tr('Office reminders','অফিসের অনুস্মারক','Подсетници канцеларије')}>
  <Stack spacing={1}>
   {query.data.slice(0,5).map((n,i)=><Typography key={n.caseId+n.dueAt+n.phase+i} variant="body2">
    {n.reference} · {n.phase==='ORANGE'?tr('Orange','কমলা','Наранџасто'):tr('Red','লাল','Црвено')} · {formatDateTime(n.dueAt,'Europe/Belgrade')}
   </Typography>)}
   {query.data.length>5&&<details><summary>{tr('More reminders','আরও অনুস্মারক','Још подсетника')}</summary>
    {query.data.slice(5).map((n,i)=><Typography key={n.caseId+n.dueAt+n.phase+i} variant="body2">
     {n.reference} · {n.phase==='ORANGE'?tr('Orange','কমলা','Наранџасто'):tr('Red','লাল','Црвено')} · {formatDateTime(n.dueAt,'Europe/Belgrade')}
    </Typography>)}</details>}
  </Stack>
 </OwSurfaceCard>;
}

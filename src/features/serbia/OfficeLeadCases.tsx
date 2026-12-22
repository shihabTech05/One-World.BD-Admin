import {OfficeEvidenceRequests} from '../office/OfficeEvidenceRequests';
import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import { createConnectedOfficeWorkflow, runOffice } from '../../api/office/officeWorkflow';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwTextField } from '../../shared/forms/OwTextField';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from '../authentication/AuthContext';
import { OfficeAssignmentPanel } from '../office/OfficeAssignmentPanel';
import { SerbiaPreparationPanel } from '../office/OfficePolicyPanels';

export function OfficeLeadCases(){
  const {session}=useAuth();const {locale,t}=useLocalization();
  const tr=(en:string,bn:string,sr:string)=>locale==='bn-BD'?bn:locale==='sr-Cyrl-RS'?sr:en;
  const [search,setSearch]=useState('');const [cursors,setCursors]=useState<string[]>([]);
  const [selected,setSelected]=useState<{caseId:string;reference:string}|null>(null);
  const client=useMemo(()=>createConnectedOfficeWorkflow().client,[]);
  const after=cursors.at(-1);
  const query=useQuery({queryKey:createScopedQueryKey(session,'serbia','office-lead-cases',after,search),
    enabled:!!session&&session.activeRole==='RS_LEAD',queryFn:()=>runOffice('OFFICE_LEAD_CASES',async()=>{
      const data=(await client.leadCases({after,search})).data;
      if(!Array.isArray(data.items))throw Error('INVALID_RESPONSE');return data;
    })});
  return <Stack spacing={2}>
    <OwPageHeader title={tr('Office assignments','অফিসের দায়িত্ব','Задужења канцеларије')} subtitle={t('navRsDashboard')}/>
    <OwTextField id="office-lead-case-search" label={t('searchLabel')} value={search}
      onChange={e=>{setSearch(e.target.value.slice(0,128));setCursors([]);}}/>
    {query.isLoading&&<Typography>…</Typography>}
    {query.isError&&<Alert severity="error" action={<OwButton intent="secondary" onClick={()=>void query.refetch()}>{t('retry')}</OwButton>}>
      {tr('Cases could not be loaded.','আবেদনগুলো লোড করা যায়নি।','Предмети нису учитани.')}</Alert>}
    {query.data?.items.map(row=><Stack key={row.caseId} direction="row" spacing={2} sx={{alignItems:'center'}}>
      <Typography sx={{flex:1}}>{row.reference} · {row.applicantName}</Typography>
      <OwButton intent="secondary" onClick={()=>setSelected(row)}>{t('viewDetails')}</OwButton>
    </Stack>)}
    {query.data?.items.length===0&&<Typography>{t('noRecords')}</Typography>}
    <Stack direction="row" spacing={1}>
      <OwButton intent="secondary" disabled={!cursors.length} onClick={()=>setCursors(v=>v.slice(0,-1))}>
        {tr('Previous','আগেরটি','Претходно')}</OwButton>
      <OwButton intent="secondary" disabled={!query.data?.nextCursor} onClick={()=>{
        const next=query.data?.nextCursor;if(next)setCursors(v=>[...v,next]);
      }}>{tr('Next','পরবর্তী','Следеће')}</OwButton>
    </Stack>
    <OwDialog open={!!selected} onClose={()=>setSelected(null)} title={selected?.reference??t('viewDetails')}
      size="review" closeLabel={tr('Close','বন্ধ করুন','Затвори')}>
      {selected&&<><SerbiaPreparationPanel key={"prep-"+selected.caseId} caseId={selected.caseId}/><OfficeAssignmentPanel key={selected.caseId} caseId={selected.caseId} country="RS"/><OfficeEvidenceRequests caseId={selected.caseId} role="RS_LEAD"/></>}
    </OwDialog>
  </Stack>;
}

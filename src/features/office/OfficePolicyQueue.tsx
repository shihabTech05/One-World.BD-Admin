import {useState} from 'react';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import {useQuery} from '@tanstack/react-query';
import {createScopedQueryKey} from '../../api/client/queryKeys';
import {runOffice} from '../../api/office/officeWorkflow';
import type {PolicyQueueKind,PolicyRole} from '../../api/office/office-client.mjs';
import {OwButton} from '../../design-system/components/OwButton';
import {OwSurfaceCard} from '../../design-system/components/OwSurfaceCard';
import {OwDialog} from '../../shared/overlays/OwDialog';
import {useAuth} from '../authentication/AuthContext';
import {PhysicalPolicyPanel} from './PhysicalPolicyPanel';
import {GovernmentPolicyPanel,ReferralPolicyPanel,ReleasePolicyPanel,SerbiaPreparationPanel} from './OfficePolicyPanels';
import {PolicyField,PolicyQueryState,usePolicyClient,usePolicyCommand,usePolicyWords} from './PolicyTools';

export function OfficePolicyQueue({kind,role}:{kind:PolicyQueueKind;role?:PolicyRole}){
 const tr=usePolicyWords();const {session}=useAuth();const client=usePolicyClient();
 const [search,setSearch]=useState('');const [cursors,setCursors]=useState<string[]>([]);
 const [selected,setSelected]=useState('');const after=cursors.at(-1);
 const query=useQuery({queryKey:createScopedQueryKey(session,session?.office==='BD'?'bangladesh':'serbia',
  'office-policy-queue',kind,role,after,search),enabled:!!session,queryFn:({signal})=>runOffice('POLICY_QUEUE',async()=>{
   const d=(await client.policyQueue(kind,{after,search,role,signal})).data;
   if(!Array.isArray(d.items))throw Error('INVALID_RESPONSE');return d;
  })});
 const command=usePolicyCommand(()=>{void query.refetch();});
 const titles:Record<PolicyQueueKind,[string,string,string]>={
  transfer:['Transfers awaiting receipt','প্রাপ্তির অপেক্ষায় স্থানান্তর','Преноси који чекају пријем'],
  physical:['Physical inspections','শারীরিক পরিদর্শন','Физички прегледи'],
  government:['Government evidence corrections','সরকারি প্রমাণ সংশোধন','Исправке државних доказа'],
  release:['Report releases','প্রতিবেদন প্রকাশ','Објављивање извештаја'],
  referral:['Referral exceptions','রেফারেল ব্যতিক্রম','Изузеци упућивања']};
 const row=query.data?.items.find(r=>r.caseId===selected);
 return <OwSurfaceCard title={tr(...titles[kind])}><Stack spacing={2}>
  <PolicyField id={'policy-search-'+kind} label={tr('Search reference','রেফারেন্স খুঁজুন','Претражи референцу')}
   value={search} limit={128} onChange={v=>{setSearch(v);setCursors([]);setSelected('');}}/>
  {command.notice}
  <PolicyQueryState loading={query.isLoading} error={query.isError} retry={()=>void query.refetch()}/>
  {query.data?.items.length===0&&<Typography>{tr('No cases found.','কোনো আবেদন পাওয়া যায়নি।','Нема предмета.')}</Typography>}
  {kind==='physical'&&!!query.data?.items.length&&<TableContainer><Table size="small" aria-label={tr('Physical review applications','শারীরিক পর্যালোচনার আবেদন','Предмети за физички преглед')}>
   <TableHead><TableRow>
    <TableCell>{tr('Reference','রেফারেন্স','Референца')}</TableCell>
    <TableCell>{tr('Applicant','আবেদনকারী','Подносилац')}</TableCell>
    <TableCell>{tr('Status','অবস্থা','Статус')}</TableCell>
    <TableCell align="right">{tr('Action','কাজ','Радња')}</TableCell>
   </TableRow></TableHead>
   <TableBody>{query.data.items.map(r=><TableRow key={r.caseId}>
    <TableCell sx={{overflowWrap:'anywhere'}}>{r.reference}</TableCell>
    <TableCell>{r.applicantName||'—'}</TableCell>
    <TableCell>{r.status}</TableCell>
    <TableCell align="right"><OwButton size="small" intent="secondary" onClick={()=>setSelected(r.caseId)}>
     {tr('Open review','পর্যালোচনা খুলুন','Отвори преглед')}</OwButton></TableCell>
   </TableRow>)}</TableBody>
  </Table></TableContainer>}
  {kind!=='physical'&&query.data?.items.map(r=><Stack key={r.caseId} direction="row" spacing={2} sx={{alignItems:'center'}}>
   <Typography sx={{flex:1}}>{r.reference} · {r.applicantName??r.outcome??r.stage??r.status??''}</Typography>
   {kind==='transfer'&&r.transferId
    ?<OwButton intent="secondary" disabled={command.busy} onClick={()=>void command.run('RECEIVE_TRANSFER',
      [r.transferId,r.revision],key=>client.receiveTransfer(r.transferId!,{expectedVersion:r.revision!,requestKey:key}))}>
      {tr('Acknowledge receipt','প্রাপ্তি স্বীকার করুন','Потврди пријем')}</OwButton>
    :<OwButton intent="secondary" onClick={()=>setSelected(r.caseId)}>{tr('View details','বিস্তারিত দেখুন','Детаљи')}</OwButton>}
  </Stack>)}
  <Stack direction="row" spacing={1}>
   <OwButton intent="secondary" disabled={!cursors.length} onClick={()=>{setCursors(x=>x.slice(0,-1));setSelected('');}}>
    {tr('Previous','আগেরটি','Претходно')}</OwButton>
   <OwButton intent="secondary" disabled={!query.data?.nextCursor} onClick={()=>{
    const next=query.data?.nextCursor;if(next){setCursors(x=>[...x,next]);setSelected('');}
   }}>{tr('Next','পরবর্তী','Следеће')}</OwButton>
  </Stack>
  <OwDialog open={!!row} onClose={()=>setSelected('')} title={row?.reference??''} size="review"
   closeLabel={tr('Close','বন্ধ করুন','Затвори')}>
   {row&&kind==='physical'&&<>
    <SerbiaPreparationPanel key={'prep-'+row.caseId} caseId={row.caseId}/>
    <PhysicalPolicyPanel key={row.caseId} caseId={row.caseId}/>
   </>}
   {row&&kind==='government'&&<GovernmentPolicyPanel key={row.caseId} caseId={row.caseId}/>}
   {row&&kind==='referral'&&role&&<ReferralPolicyPanel key={row.caseId} caseId={row.caseId} role={role}/>}
   {row&&kind==='release'&&<ReleasePolicyPanel key={row.caseId} row={row} refresh={()=>void query.refetch()}/>}
   {query.isError&&<Alert severity="warning" action={<OwButton size="small" intent="text" onClick={()=>void query.refetch()}>{tr('Retry','আবার চেষ্টা করুন','Покушај поново')}</OwButton>}>{tr('Refresh the case before continuing.','এগোনোর আগে আবেদনটি রিফ্রেশ করুন।','Освежите предмет пре наставка.')}</Alert>}
  </OwDialog>
 </Stack></OwSurfaceCard>;}

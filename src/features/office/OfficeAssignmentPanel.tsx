import { useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import { createConnectedOfficeWorkflow, runOffice } from '../../api/office/officeWorkflow';
import type { OfficeDuty } from '../../api/office/office-client.mjs';
import { OwButton } from '../../design-system/components/OwButton';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { useLocalization } from '../../localization/LocalizationContext';
import { useAuth } from '../authentication/AuthContext';

const rsDuties:OfficeDuty[]=['RS_INSPECTION','RS_LEGAL','RS_DECISION','RS_RELEASE'];
const bdDuties:OfficeDuty[]=['BD_TRANSLATOR','BD_GOV_RECORDER'];
const words:Record<string,[string,string,string]>={
  title:['Staff assignments','কর্মী নিয়োগ','Расподела службеника'],
  duty:['Duty','দায়িত্ব','Задужење'], officer:['Named officer','নির্ধারিত কর্মী','Именовани службеник'],
  reason:['Assignment or delegation reason','নিয়োগ বা দায়িত্ব হস্তান্তরের কারণ','Разлог за доделу или пренос'],
  save:['Save assignment','নিয়োগ সংরক্ষণ','Сачувај задужење'],
  current:['Current officer','বর্তমান কর্মী','Тренутни службеник'],
  none:['Unassigned','নিয়োগ হয়নি','Није додељено'],
  closed:['This duty is not open for assignment.','এই দায়িত্বে নিয়োগ এখন সম্ভব নয়।','Задужење тренутно није отворено.'],
  error:['Could not save or load the assignment. Reload and retry.','নিয়োগ লোড বা সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।','Задужење није учитано или сачувано. Покушајте поново.'],
  retry:['Reload','আবার লোড করুন','Учитај поново'], saved:['Assignment saved.','নিয়োগ সংরক্ষিত হয়েছে।','Задужење је сачувано.'],
  RS_INSPECTION:['Physical inspection','শারীরিক পরিদর্শন','Физички преглед'],
  RS_LEGAL:['Legal assessment','আইনি মূল্যায়ন','Правна процена'],
  RS_DECISION:['Final decision','চূড়ান্ত সিদ্ধান্ত','Коначна одлука'],
  BD_TRANSLATOR:['Bangla translation','বাংলা অনুবাদ','Превод на бенгалски'],
  BD_GOV_RECORDER:['Government decision recording','সরকারি সিদ্ধান্ত নথিভুক্তকরণ','Евидентирање државне одлуке'],
  RS_RELEASE:['Release','ফলাফল প্রকাশ','Објављивање'],
};
export function OfficeAssignmentPanel({caseId,country}:{caseId:string;country:'BD'|'RS'}){
  const {session}=useAuth();const {locale}=useLocalization();
  const tr=(key:string)=>words[key]?.[locale==='bn-BD'?1:locale==='sr-Cyrl-RS'?2:0]??key;
  const duties=country==='BD'?bdDuties:rsDuties;
  const [duty,setDuty]=useState<OfficeDuty>(duties[0]);
  const [officer,setOfficer]=useState('');const [reason,setReason]=useState('');
  const request=useRef<{signature:string;key:string}|null>(null);
  const client=useMemo(()=>createConnectedOfficeWorkflow().client,[]);
  const directory=useQuery({queryKey:createScopedQueryKey(session,country==='BD'?'bangladesh':'serbia','assignment-directory',caseId,duty),
    enabled:!!session,queryFn:()=>runOffice('OFFICE_ASSIGNMENT',async()=>{
      const data=(await client.assignmentDirectory(caseId,duty)).data;
      if(data.caseId!==caseId||data.duty!==duty||!Number.isSafeInteger(data.caseRevision)||!Array.isArray(data.candidates))
        throw Error('INVALID_RESPONSE');
      return data;
    })});
  const availableCandidates=useMemo(()=>{
    const language=locale==='bn-BD'?'bn-BD':locale==='sr-Cyrl-RS'?'sr-Cyrl-RS':'en';
    return (directory.data?.candidates??[])
      .filter(c=>c.id!==directory.data?.current?.officerId)
      .slice()
      .sort((a,b)=>a.name.localeCompare(b.name,language,{sensitivity:'base'}));
  },[directory.data,locale]);
  const change=useMutation({mutationFn:()=>runOffice('OFFICE_ASSIGNMENT_CHANGE',async()=>{
    const data=directory.data;
    if(!data?.canChange||!data.candidates.some(c=>c.id===officer)||reason.trim().length<10||reason.length>1000)
      throw Error('VALIDATION_FAILED');
    const body={expectedRevision:data.caseRevision,officerId:officer,reason:reason.trim(),
      priorId:data.current?.assignmentId??null,priorRevision:data.current?.revision??null};
    const signature=JSON.stringify([caseId,duty,body]);
    if(request.current?.signature!==signature)request.current={signature,key:crypto.randomUUID()};
    return client.changeAssignment(caseId,duty,{...body,requestKey:request.current.key});
  }),onSuccess:()=>{setOfficer('');setReason('');request.current=null;void directory.refetch();},
    onError:()=>{void directory.refetch();}});
  return <Stack spacing={2} sx={{my:2}}>
    <Typography variant="h6">{tr('title')}</Typography>
    <OwSelectField id="office-assignment-duty" label={tr('duty')} value={duty}
      options={duties.map(d=>({value:d,label:tr(d)}))} onChange={v=>{
        setDuty(v as OfficeDuty);setOfficer('');setReason('');request.current=null;change.reset();
      }}/>
    {directory.isLoading&&<Typography>…</Typography>}
    {directory.isError&&<Alert severity="error" action={<OwButton intent="secondary" onClick={()=>void directory.refetch()}>{tr('retry')}</OwButton>}>{tr('error')}</Alert>}
    {directory.data&&<>
      <Typography>{tr('current')} · {directory.data.current?.name??tr('none')}</Typography>
      {!directory.data.canChange?<Alert severity="info">{tr('closed')}</Alert>:<>
        {availableCandidates.length===0&&<Alert severity="info">{tr('No active staff are available for this duty.')}</Alert>}
        <OwSelectField id="office-assignment-officer" label={tr('officer')} required value={officer}
          disabled={availableCandidates.length===0}
          options={availableCandidates.map(c=>({value:c.id,label:c.name}))}
          onChange={setOfficer}/>
        <OwTextField id="office-assignment-reason" label={tr('reason')} required multiline minRows={2}
          value={reason} onChange={e=>setReason(e.target.value)}/>
        {change.isError&&<Alert severity="error">{tr('error')}</Alert>}
        {change.isSuccess&&<Alert severity="success">{tr('saved')}</Alert>}
        <OwButton intent="secondary" disabled={!officer||reason.trim().length<10||reason.length>1000||change.isPending}
          onClick={()=>change.mutate()}>{tr('save')}</OwButton>
      </>}
    </>}
  </Stack>;
}

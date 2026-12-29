import {useEffect,useMemo,useState} from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import {useQuery} from '@tanstack/react-query';
import {createScopedQueryKey} from '../../api/client/queryKeys';
import {createConnectedOfficeWorkflow,runOffice} from '../../api/office/officeWorkflow';
import type {AgencyLicense,OfficeCompany,OfficeIntakeResult} from '../../api/office/office-client.mjs';
import {OwButton} from '../../design-system/components/OwButton';
import {OwSelectField} from '../../shared/forms/OwSelectField';
import {OwTextField} from '../../shared/forms/OwTextField';
import {OwDateField} from '../../shared/forms/OwDateField';
import {useLocalization} from '../../localization/LocalizationContext';
import {intakeText} from '../../localization/connectedIntake';
import {useAuth} from '../authentication/AuthContext';

export type LicenseChoice={agencyId:string;profileId:string;verified:true;licenseId?:string;documentId?:string;
 number?:string;issuer?:string;validFrom?:string;validUntil?:string};

export function currentAgencyLicenses(licenses:readonly AgencyLicense[],today:string):AgencyLicense[]{
 return licenses.filter(item=>item.validFrom<=today&&today<=item.validUntil)
  .sort((a,b)=>b.validUntil.localeCompare(a.validUntil));
}

export function AgencyLicensePanel({view,busy,onLink}:{view:OfficeIntakeResult;busy:boolean;onLink:(choice:LicenseChoice)=>void}){
 const {session}=useAuth();const {locale,t}=useLocalization();
 const tr=(en:string,bn:string)=>intakeText(locale,en,bn);
 const client=useMemo(()=>createConnectedOfficeWorkflow().client,[]);
 const [editing,setEditing]=useState(!view.officeAgencyLicense||!!view.documents.find(d=>d.fieldId==='OW14-F02'&&d.fileId!==view.officeAgencyLicense?.documentId));
 const [search,setSearch]=useState('');const [agency,setAgency]=useState<OfficeCompany|null>(null);
 const [mode,setMode]=useState<'REUSE'|'NEW'>('REUSE');const [license,setLicense]=useState('');
 const [number,setNumber]=useState('');const [issuer,setIssuer]=useState('');
 const [from,setFrom]=useState('');const [until,setUntil]=useState('');
 const companies=useQuery({queryKey:createScopedQueryKey(session,'bangladesh','license-agencies',search),
  queryFn:()=>runOffice('AGENCIES',()=>client.companies({search})),enabled:!!session&&editing});
 const directory=useQuery({queryKey:createScopedQueryKey(session,'bangladesh','agency-licenses',view.caseId,agency?.id),
  queryFn:()=>runOffice('AGENCY_LICENSES',()=>client.agencyLicenses(view.caseId,agency!.id)),enabled:!!session&&editing&&!!agency});
 const doc=view.documents.find(d=>d.fieldId==='OW14-F02'&&d.status==='VERIFIED');
 const options=directory.data?.data.licenses??[];
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka'}).format(new Date());
 const currentOptions=currentAgencyLicenses(options,today);
 useEffect(()=>{
  if(!agency||directory.isLoading||directory.isError)return;
  if(currentOptions.length){setMode('REUSE');setLicense(currentOptions[0].id);}
  else {setMode('NEW');setLicense('');}
 },[agency?.id,directory.isLoading,directory.isError,directory.data,doc?.fileId]);
 const ready=!!agency&&(mode==='REUSE'
  ? !!license&&currentOptions.some(item=>item.id===license)
  : !!doc&&!!number.trim()&&!!issuer.trim()&&!!from&&!!until&&until>=from);
 const submit=()=>{
  if(!ready||!agency)return;
  onLink({agencyId:agency.id,profileId:agency.profileId,verified:true,...(mode==='REUSE'?{licenseId:license}:
   {documentId:doc!.fileId,number:number.trim(),issuer:issuer.trim(),validFrom:from,validUntil:until})});
 };
 return <Stack spacing={2} sx={{mt:3}}>
  <Typography variant="h6">{tr('Recruiting agency license','নিয়োগকারী এজেন্সির লাইসেন্স')}</Typography>
  {view.officeAgencyLicense&&<Alert severity="success">{view.officeAgencyLicense.licenseNumber} · {view.officeAgencyLicense.issuer} · {view.officeAgencyLicense.validUntil}</Alert>}
  {!editing?<OwButton intent="secondary" disabled={busy} onClick={()=>setEditing(true)}>{tr('Change agency link','এজেন্সির সংযোগ পরিবর্তন')}</OwButton>:<>
   <Autocomplete options={companies.data?.data??[]} value={agency} loading={companies.isLoading}
    getOptionLabel={x=>x.legalName+' · '+x.registrationNumber} isOptionEqualToValue={(a,b)=>a.id===b.id}
    onInputChange={(_,v,reason)=>{if(reason==='input')setSearch(v.slice(0,128));}}
    onChange={(_,v)=>{setAgency(v);setLicense('');setMode('REUSE');}}
    disabled={busy} renderInput={p=><TextField {...p} label={tr('Verified agency','যাচাইকৃত এজেন্সি')}/>}/>
   {companies.isError&&<Alert severity="error" action={<OwButton intent="text" onClick={()=>void companies.refetch()}>{t('retry')}</OwButton>}>{tr('Agency directory unavailable.','এজেন্সির তালিকা পাওয়া যায়নি।')}</Alert>}
   {agency&&<>
    <OwSelectField id="license-mode" label={tr('License source','লাইসেন্সের উৎস')} value={mode}
     options={[{value:'NEW',label:tr('Verify attached license','সংযুক্ত লাইসেন্স যাচাই')},
      {value:'REUSE',label:tr('Link a current verified license','বর্তমান যাচাইকৃত লাইসেন্স যুক্ত করুন'),disabled:!currentOptions.length}]}
     onChange={v=>{setMode(v as typeof mode);}} disabled={busy}/>
    {directory.isError&&<Alert severity="error" action={<OwButton intent="text" onClick={()=>void directory.refetch()}>{t('retry')}</OwButton>}>{tr('License directory unavailable.','লাইসেন্সের তালিকা পাওয়া যায়নি।')}</Alert>}
    {mode==='REUSE'?<>
     {doc&&<Alert severity="info">{tr('The attached case copy will be replaced by the selected current agency license.','সংযুক্ত কেস কপিটি নির্বাচিত বর্তমান এজেন্সি লাইসেন্স দিয়ে প্রতিস্থাপিত হবে।')}</Alert>}
     <OwSelectField id="existing-license" label={tr('Current license','বর্তমান লাইসেন্স')} value={license}
      options={currentOptions.map(l=>({value:l.id,label:l.number+' · '+l.issuer+' · '+l.validUntil}))}
      onChange={v=>{setLicense(v);}} disabled={busy}/></>:<>
     {!doc&&<Alert severity="info">{tr('Attach the agency license above before verifying it.','যাচাইয়ের আগে উপরে এজেন্সির লাইসেন্স সংযুক্ত করুন।')}</Alert>}
     <OwTextField id="license-number" label={tr('License number','লাইসেন্স নম্বর')} value={number} onChange={e=>setNumber(e.target.value)} disabled={busy}/>
     <OwTextField id="license-issuer" label={tr('Issuing authority','প্রদানকারী কর্তৃপক্ষ')} value={issuer} onChange={e=>setIssuer(e.target.value)} disabled={busy}/>
     <OwDateField id="license-from" label={tr('Valid from','কার্যকর হওয়ার তারিখ')} value={from} onChange={e=>setFrom(e.target.value)} disabled={busy}/>
     <OwDateField id="license-until" label={tr('Valid until','মেয়াদ শেষের তারিখ')} value={until} onChange={e=>setUntil(e.target.value)} disabled={busy}/>
    </>}
    <OwButton disabled={!ready||busy} onClick={submit}>{tr('Link verified license','যাচাইকৃত লাইসেন্স যুক্ত করুন')}</OwButton>
   </>}
   {view.officeAgencyLicense&&<OwButton intent="secondary" disabled={busy} onClick={()=>setEditing(false)}>{t('close')}</OwButton>}
  </>}
 </Stack>;}

import {useMemo,useRef,useState} from 'react';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import {useQuery} from '@tanstack/react-query';
import {createScopedQueryKey} from '../../api/client/queryKeys';
import {createConnectedOfficeWorkflow,isOfficeSimulationMode,runOffice} from '../../api/office/officeWorkflow';
import type {PolicyFile,PolicyRole} from '../../api/office/office-client.mjs';
import {OwButton} from '../../design-system/components/OwButton';
import {OwTextField} from '../../shared/forms/OwTextField';
import {OwDateField} from '../../shared/forms/OwDateField';
import {OwSelectField} from '../../shared/forms/OwSelectField';
import {useLocalization} from '../../localization/LocalizationContext';
import {useAuth} from '../authentication/AuthContext';

export function usePolicyWords(){
 const {locale}=useLocalization();
 return (en:string,bn:string,sr:string)=>locale==='bn-BD'?bn:locale==='sr-Cyrl-RS'?sr:en;}

export function usePolicyClient(){return useMemo(()=>createConnectedOfficeWorkflow().client,[]);}
export function useOfficeSimulationMode(){return useMemo(()=>isOfficeSimulationMode(),[]);}

export function usePolicyQuery<T>(name:string,caseId:string,load:()=>Promise<{data:T}>){
 const {session}=useAuth();
 return useQuery({queryKey:createScopedQueryKey(session,session?.office==='BD'?'bangladesh':'serbia','office-policy',name,caseId),
  enabled:!!session&&!!caseId,queryFn:()=>runOffice(name,async()=> (await load()).data)});}

export function usePolicyCommand(refresh:()=>void){
 const tr=usePolicyWords();const [busy,setBusy]=useState(false);const [state,setState]=useState<'error'|'success'|null>(null);
 const request=useRef<{signature:string;key:string}|null>(null);const running=useRef(false);
 async function run(action:string,payload:unknown,work:(key:string)=>Promise<unknown>){
  if(running.current)return;
  const signature=JSON.stringify([action,payload]);
  if(request.current?.signature!==signature)request.current={signature,key:crypto.randomUUID()};
  running.current=true;setBusy(true);setState(null);
  try{await runOffice(action,()=>work(request.current!.key));request.current=null;setState('success');refresh();}
  catch{setState('error');refresh();}
  finally{running.current=false;setBusy(false);}
 }
 const notice=state&&<Alert severity={state==='success'?'success':'error'}>{state==='success'
  ?tr('Saved successfully.','সফলভাবে সংরক্ষিত হয়েছে।','Успешно сачувано.')
  :tr('The action could not be completed. Review the refreshed information and retry.','কাজটি সম্পন্ন করা যায়নি। হালনাগাদ তথ্য দেখে আবার চেষ্টা করুন।','Радња није успела. Проверите освежене податке и покушајте поново.')}</Alert>;
 return {run,busy,notice,clear:()=>setState(null)};}

export function PolicyQueryState({loading,error,retry}:{loading:boolean;error:boolean;retry:()=>void}){
 const tr=usePolicyWords();
 return loading?<Typography>…</Typography>:error?<Alert severity="error" action={<OwButton intent="secondary" onClick={retry}>
  {tr('Retry','আবার চেষ্টা করুন','Покушај поново')}</OwButton>}>{tr('Unable to load this case.','আবেদন লোড করা যায়নি।','Предмет није учитан.')}</Alert>:null;}

export function PolicyField({id,label,value,onChange,multiline=false,type,limit=1000,disabled=false}:{
 id:string;label:string;value:string;onChange:(v:string)=>void;multiline?:boolean;type?:string;limit?:number;disabled?:boolean}){
 return <OwTextField id={id} label={label} value={value} type={type} disabled={disabled}
  multiline={multiline} minRows={multiline?2:undefined} slotProps={{htmlInput:{maxLength:limit}}}
  onChange={e=>onChange(e.target.value.slice(0,limit))}/>;}

export function PolicySelect({id,label,value,options,onChange,disabled=false}:{
 id:string;label:string;value:string;options:{value:string;label:string}[];onChange:(v:string)=>void;disabled?:boolean}){
 return <OwSelectField id={id} label={label} value={value} options={options} onChange={onChange} disabled={disabled}/>;}

export function PolicyFiles({files,load,onVerified}:{files:PolicyFile[];load:(file:PolicyFile)=>Promise<Blob>;onVerified?:(file:PolicyFile)=>void}){
 const tr=usePolicyWords();const [error,setError]=useState(false);const [busy,setBusy]=useState('');
 async function download(file:PolicyFile){
  setBusy(file.fileId);setError(false);
  try{const blob=await load(file);const url=URL.createObjectURL(blob);const a=document.createElement('a');
   a.href=url;a.download=file.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);onVerified?.(file);}
  catch{setError(true);}finally{setBusy('');}
 }
 return <Stack spacing={1}>{files.map(f=><Stack key={f.fileId} direction="row" spacing={1} sx={{alignItems:'center',flexWrap:'wrap'}}>
  <Typography sx={{flex:1,overflowWrap:'anywhere'}}>{f.language&&f.language+' · '}{f.filename}</Typography>
  <OwButton intent="secondary" disabled={!!busy} onClick={()=>void download(f)}>{tr('Download','ডাউনলোড','Преузми')}</OwButton>
 </Stack>)}{error&&<Alert severity="error">{tr('File verification failed.','ফাইল যাচাই ব্যর্থ হয়েছে।','Провера датотеке није успела.')}</Alert>}</Stack>;}

export function PolicyUpload({label,accept,onUpload,busy}:{label:string;accept:string;onUpload:(f:File)=>void;busy:boolean}){
 const tr=usePolicyWords();const [file,setFile]=useState<File|null>(null);const input=useRef<HTMLInputElement>(null);
 return <Stack spacing={1}><label>{label}<input ref={input} type="file" accept={accept} disabled={busy}
  onChange={e=>setFile(e.target.files?.[0]??null)} style={{display:'block',marginTop:8}}/></label>
  <OwButton intent="secondary" disabled={!file||busy} onClick={()=>{if(file)onUpload(file);setFile(null);if(input.current)input.current.value='';}}>
   {tr('Upload file','ফাইল আপলোড করুন','Отпреми датотеку')}</OwButton></Stack>;}

export const validReason=(v:string)=>v.trim().length>=10&&v.trim().length<=1000;

export function PolicyDateField({id,label,value,onChange}:{id:string;label:string;value:string;onChange:(v:string)=>void}){
 return <OwDateField id={id} label={label} value={value} onChange={e=>onChange(e.target.value)}/>;}

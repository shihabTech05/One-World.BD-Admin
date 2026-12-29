import {physicalReadiness,type PhysicalIssue} from '../../api/office/physical-readiness.mjs';
import {OfficeEvidenceRequests} from './OfficeEvidenceRequests';
import {useState} from 'react';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import {OwButton} from '../../design-system/components/OwButton';
import {OwCheckboxField} from '../../shared/forms/OwCheckboxField';
import type {PhysicalContext,InspectionView,SimulatedReviewCategory} from '../../api/office/office-client.mjs';
import {useQueryClient} from '@tanstack/react-query';
import {createScopedQueryPrefix} from '../../api/client/queryKeys';
import {useAuth} from '../authentication/AuthContext';
import {PolicyField,PolicyFiles,PolicyQueryState,PolicySelect,PolicyUpload,useOfficeSimulationMode,usePolicyClient,
 usePolicyCommand,usePolicyQuery,usePolicyWords,validReason} from './PolicyTools';

const areas=['EMPLOYER','WORKPLACE','ACCOMMODATION'];
const results=['SATISFACTORY','UNSATISFACTORY','NOT_APPLICABLE','UNABLE_TO_VERIFY'];
function optionLabel(v:string,tr:ReturnType<typeof usePolicyWords>){
 const names:Record<string,[string,string,string]>={
  EMPLOYER:['Employer','নিয়োগকর্তা','Послодавац'],WORKPLACE:['Workplace','কর্মস্থল','Радно место'],
  ACCOMMODATION:['Accommodation','আবাসন','Смештај'],GRANTED:['Granted','অনুমোদিত','Омогућен'],
  DENIED:['Denied','প্রত্যাখ্যাত','Одбијен'],UNCONFIRMED:['Unconfirmed','অনিশ্চিত','Непотврђен'],
  SATISFACTORY:['Satisfactory','সন্তোষজনক','Задовољавајуће'],
  UNSATISFACTORY:['Unsatisfactory','অসন্তোষজনক','Незадовољавајуће'],
  NOT_APPLICABLE:['Not applicable','প্রযোজ্য নয়','Није применљиво'],
  UNABLE_TO_VERIFY:['Unable to verify','যাচাই করা যায়নি','Није могуће проверити']};
 const n=names[v];return n?tr(...n):v;}

export function belgradeLocalToIso(value:string):string|null{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
 const [y,m,d,h,min]=value.split(/[-T:]/).map(Number);
 const target=Date.UTC(y,m-1,d,h,min);const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Belgrade',
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const match=(t:number)=>{const p=Object.fromEntries(fmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));
  return Number(p.year)===y&&Number(p.month)===m&&Number(p.day)===d&&Number(p.hour)===h&&Number(p.minute)===min;};
 const candidates=[target-3600000,target-7200000].filter(match);
 return candidates.length===1&&candidates[0]<=Date.now()?new Date(candidates[0]).toISOString():null;}

export function PhysicalPolicyPanel({caseId}:{caseId:string}){
 const tr=usePolicyWords();const client=usePolicyClient();
 const query=usePolicyQuery('physical',caseId,()=>client.physical(caseId));
 const command=usePolicyCommand(()=>{void query.refetch();});
 const ctx=query.data;
 return <Stack spacing={2}>
  <PolicyQueryState loading={query.isLoading} error={query.isError} retry={()=>void query.refetch()}/>
  {command.notice}
  {ctx?.canStart&&<OwButton disabled={command.busy} onClick={()=>void command.run('PHYSICAL_START',ctx.caseVersionRevision,
   key=>client.startPhysical(caseId,{expectedVersion:ctx.caseVersionRevision,requestKey:key}))}>
   {tr('Start physical inspection','শারীরিক পরিদর্শন শুরু করুন','Започни физички преглед')}</OwButton>}
  {ctx&&<OfficeEvidenceRequests caseId={caseId} role="RS_INSPECTOR"/>}
  {ctx?.inspection&&<PhysicalEditor key={ctx.inspection.inspectionId} caseId={caseId} context={ctx}
   inspection={ctx.inspection} refresh={()=>void query.refetch()}/>}
 </Stack>;}

function PhysicalEditor({caseId,context,inspection,refresh}:{caseId:string;context:PhysicalContext;inspection:InspectionView;refresh:()=>void}){
 const tr=usePolicyWords();const client=usePolicyClient();const isSim=useOfficeSimulationMode();const queryClient=useQueryClient();const {session}=useAuth();
 const command=usePolicyCommand(refresh);
 const lockCommand=usePolicyCommand(()=>{
  refresh();
  void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'serbia','rs-legal-queue')});
  void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'serbia','queue')});
  void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'serbia','office-policy-queue')});
  void queryClient.invalidateQueries({queryKey:createScopedQueryPrefix(session,'serbia','office-policy')});
 });
 const editable=inspection.allowedActions.includes('A37')&&inspection.status!=='LOCKED';
 const [header,setHeader]=useState<Record<string,string>>(()=>Object.fromEntries(
  ['F-0445','F-0446','F-0449','F-0275'].map(k=>[k,inspection.fields[k]??''])));
 const [notes,setNotes]=useState<Record<string,string>>(()=>Object.fromEntries(
  ['F-0278','F-0280'].map(k=>[k,inspection.fields[k]??''])));
 const [area,setArea]=useState('EMPLOYER');const [access,setAccess]=useState('GRANTED');
 const [visit,setVisit]=useState('');const [accessNote,setAccessNote]=useState('');
 const [criterion,setCriterion]=useState('');const [result,setResult]=useState('');const [comment,setComment]=useState('');
 const [evidence,setEvidence]=useState('');const [confirmed,setConfirmed]=useState(false);const [reviewed,setReviewed]=useState('');
 const [simCategory,setSimCategory]=useState<SimulatedReviewCategory>('INSPECTION_REPORT');
 const [simReference,setSimReference]=useState('');
 const found=inspection.criteria.find(c=>c.criterionId===criterion);
 const selectCriterion=(id:string)=>{const f=inspection.criteria.find(c=>c.criterionId===id);
  setCriterion(id);setResult(f?.result??'');setComment(f?.comment??'');setEvidence(f?.evidenceId??'');};
 const upload=(field:string,file:File,scope={})=>void command.run('UPLOAD_'+field,[inspection.revision,field,file.name,file.size,scope],
  key=>client.uploadInspection(inspection.inspectionId,inspection.revision,field,file,key,crypto.randomUUID(),scope));
 const save=(formId:'FM16'|'FM17'|'FM18',fields:Record<string,unknown>,criterionId?:string)=>
  void command.run(formId,[inspection.revision,fields,criterionId],key=>client.saveInspection(inspection.inspectionId,
   {expectedVersion:inspection.revision,requestKey:key,formId,fields,...(criterionId?{criterionId}:{})}));
 const options=(xs:string[])=>xs.map(v=>({value:v,label:optionLabel(v,tr)}));
 const iso=belgradeLocalToIso(visit);
 const report=inspection.evidence.filter(f=>f.fieldId==='F-0279');
 const issues=physicalReadiness(context);
 const issueLabels:Record<PhysicalIssue,[string,string,string]>={
  inspection:['Start the inspection','পরিদর্শন শুরু করুন','Започните преглед'],
  header:['Complete inspection details and findings','পরিদর্শনের তথ্য ও পর্যবেক্ষণ পূরণ করুন','Попуните детаље и налазе'],
  access:['Record granted access for all three areas','তিনটি এলাকায় প্রবেশ নথিভুক্ত করুন','Забележите приступ за све три области'],
  criteria:['Complete all 30 criteria with linked evidence and required comments','প্রমাণ ও প্রয়োজনীয় মন্তব্যসহ ৩০টি মানদণ্ড পূরণ করুন','Попуните свих 30 критеријума са доказима и напоменама'],
  areas:['At least one criterion in each area must apply','প্রতি এলাকায় অন্তত একটি প্রযোজ্য মানদণ্ড লাগবে','У свакој области бар један критеријум мора бити применљив'],
  files:['Attach workplace and accommodation photos and the Serbian report','কর্মস্থল ও আবাসনের ছবি এবং সার্বিয়ান প্রতিবেদন সংযুক্ত করুন','Приложите фотографије и српски извештај'],
  attestation:['Review and attest the Serbian report','সার্বিয়ান প্রতিবেদন পর্যালোচনা ও নিশ্চিত করুন','Прегледајте и потврдите српски извештај']};
 const selectedArea=context.criterionLabels.find(c=>c.id===criterion)?.area;
 return <Stack spacing={2}>
  <Typography variant="h6">{tr('Physical inspection','শারীরিক পরিদর্শন','Физички преглед')} · {inspection.status}</Typography>
  {command.notice}
  {editable&&<>
   {(['WORKPLACE','ACCOMMODATION'] as const).map((type,i)=>{
    const field=i?'F-0446':'F-0445';return <PolicySelect key={field} id={'site-'+field} label={optionLabel(type,tr)}
     value={header[field]} options={context.sites.filter(s=>s.type===type).map(s=>({value:s.id,label:s.address}))}
     onChange={v=>setHeader(old=>({...old,[field]:v}))}/>;})}
   <PolicyField id="physical-location" label={tr('Inspection location','পরিদর্শনের স্থান','Место прегледа')}
    value={header['F-0449']} onChange={v=>setHeader(x=>({...x,'F-0449':v}))} limit={255}/>
   <PolicySelect id="physical-employer-result" label={tr('Employer result','নিয়োগকর্তার ফলাফল','Налаз о послодавцу')}
    value={header['F-0275']} options={options(results.filter(v=>v!=='NOT_APPLICABLE'))}
    onChange={v=>setHeader(x=>({...x,'F-0275':v}))}/>
   <OwButton disabled={command.busy||Object.values(header).some(v=>!v.trim())} onClick={()=>save('FM16',header)}>
    {tr('Save inspection details','পরিদর্শনের তথ্য সংরক্ষণ','Сачувај детаље прегледа')}</OwButton>
   <Typography variant="subtitle1">{tr('Access events','প্রবেশের ঘটনা','Евиденција приступа')}</Typography>
   <PolicySelect id="physical-area" label={tr('Area','এলাকা','Област')} value={area} options={options(areas)} onChange={setArea}/>
   <PolicySelect id="physical-access" label={tr('Access result','প্রবেশের ফলাফল','Исход приступа')} value={access}
    options={options(['GRANTED','DENIED','UNCONFIRMED'])} onChange={setAccess}/>
   <PolicyField id="physical-visit" type="datetime-local" label={tr('Visit time · Europe/Belgrade','পরিদর্শনের সময় · ইউরোপ/বেলগ্রেড','Време посете · Европа/Београд')}
    value={visit} onChange={setVisit}/>
   <PolicyField id="physical-access-note" label={tr('Access note','প্রবেশের মন্তব্য','Напомена о приступу')} value={accessNote}
    multiline limit={2000} onChange={setAccessNote}/>
   <OwButton disabled={command.busy||!iso||(access!=='GRANTED'&&!accessNote.trim())}
    onClick={()=>{if(iso)void command.run('ACCESS',[inspection.revision,area,access,iso,accessNote],key=>
     client.recordAccess(inspection.inspectionId,{expectedVersion:inspection.revision,requestKey:key,area,result:access,
      actualVisitAt:iso,note:accessNote.trim()||undefined}));}}>
    {tr('Record access','প্রবেশ নথিভুক্ত করুন','Забележи приступ')}</OwButton>
   <PolicyField id="physical-findings" label={tr('Findings','পর্যবেক্ষণ','Налази')} value={notes['F-0278']} multiline limit={2000}
    onChange={v=>setNotes(x=>({...x,'F-0278':v}))}/>
   <PolicyField id="physical-comments" label={tr('Comments','মন্তব্য','Коментари')} value={notes['F-0280']} multiline limit={2000}
    onChange={v=>setNotes(x=>({...x,'F-0280':v}))}/>
   <OwButton disabled={command.busy} onClick={()=>save('FM18',notes)}>{tr('Save findings','পর্যবেক্ষণ সংরক্ষণ','Сачувај налазе')}</OwButton>
   <Typography variant="subtitle1">{tr('Checklist','যাচাই তালিকা','Контролна листа')}</Typography>
   <PolicySelect id="physical-criterion" label={tr('Criterion','মানদণ্ড','Критеријум')} value={criterion}
    options={context.criterionLabels.map(c=>({value:c.id,label:c.id+' · '+tr(c.en,c.bn,c.en)+(inspection.criteria.find(x=>x.criterionId===c.id)?.result?' ✓':'')}))}
    onChange={selectCriterion}/>
   {criterion&&<>
    <PolicySelect id="physical-criterion-result" label={tr('Result','ফলাফল','Исход')} value={result} options={options(results)} onChange={setResult}/>
    <PolicyField id="physical-criterion-note" label={tr('Comment','মন্তব্য','Коментар')} value={comment} multiline limit={2000} onChange={setComment}/>
    {selectedArea&&!isSim&&<PolicyUpload label={tr('Criterion evidence','মানদণ্ডের প্রমাণ','Доказ за критеријум')}
     accept="application/pdf,image/jpeg,image/png" busy={command.busy}
     onUpload={file=>upload('CRITERION_EVIDENCE',file,{criterionId:criterion,area:selectedArea})}/>}
    <PolicySelect id="physical-criterion-evidence" label={tr('Linked evidence','সংযুক্ত প্রমাণ','Повезани доказ')} value={evidence}
     options={inspection.evidence.filter(f=>f.criterionId===criterion).map(f=>({value:f.fileId,label:f.filename}))} onChange={setEvidence}/>
    <OwButton disabled={command.busy||!result||(['SATISFACTORY','UNSATISFACTORY'].includes(result)&&!evidence)||
      (result!=='SATISFACTORY'&&!comment.trim())}
     onClick={()=>save('FM17',{'F-0455':result,'F-0456':comment||null,'F-0457':evidence||null},criterion)}>
     {tr('Save criterion','মানদণ্ড সংরক্ষণ','Сачувај критеријум')}</OwButton>
    {found?.result&&<Typography variant="caption">{tr('Saved result','সংরক্ষিত ফলাফল','Сачувани исход')}: {optionLabel(found.result,tr)}</Typography>}
   </>}
   {isSim?<Stack spacing={1.5} data-testid="physical-sim-review-reference">
    <Alert severity="info">
     {tr(
      'Restricted simulation mode: record manual review references instead of uploading binary files. Simulated references carry no downloadable bytes.',
      'সীমাবদ্ধ সিমুলেশন মোড: ফাইল আপলোডের পরিবর্তে ম্যানুয়াল রিভিউ রেফারেন্স সংরক্ষণ করুন। সিমুলেটেড রেফারেন্সে কোনো ডাউনলোডযোগ্য বাইট থাকে না।',
      'Ограничени режим симулације: унесите ручне референце прегледа уместо отпремања датотека. Симулиране референце немају бајтове за преузимање.',
     )}
    </Alert>
    <PolicySelect id="physical-sim-category" label={tr('Reference category','রেফারেন্সের ধরন','Категорија референце')}
     value={simCategory} options={[
      {value:'INSPECTION_REPORT',label:tr('Serbian inspection report','সার্বিয়ান পরিদর্শন প্রতিবেদন','Српски извештај прегледа')},
      {value:'WORKPLACE_PHOTO',label:tr('Workplace photo','কর্মস্থলের ছবি','Фотографија радног места')},
      {value:'ACCOMMODATION_PHOTO',label:tr('Accommodation photo','আবাসনের ছবি','Фотографија смештаја')},
      ...(criterion?[{value:criterion as SimulatedReviewCategory,label:criterion+' · '+tr('Criterion evidence','মানদণ্ডের প্রমাণ','Доказ за критеријум')}]:[]),
      ...context.criterionLabels.filter(c=>c.id!==criterion).map(c=>({value:c.id as SimulatedReviewCategory,label:c.id})),
     ]} onChange={v=>setSimCategory(v as SimulatedReviewCategory)}/>
    <PolicyField id="physical-sim-ref-value" label={tr('Manual reference','ম্যানুয়াল রেফারেন্স','Ручна референца')}
     value={simReference} onChange={setSimReference} limit={255}/>
    <OwButton intent="secondary" disabled={command.busy||!simReference.trim()}
     onClick={()=>{
      const trimmed=simReference.trim();
      void command.run('SIM_REVIEW_REF',[inspection.inspectionId,inspection.revision,simCategory,trimmed],key=>
       client.recordSimulatedReviewReference(caseId,{
        inspectionId:inspection.inspectionId,
        expectedVersion:inspection.revision,
        category:simCategory,
        reference:trimmed,
        requestKey:key,
       }).then(res=>{setSimReference('');return res;}));
     }}>
     {tr('Record review reference','রিভিউ রেফারেন্স সংরক্ষণ করুন','Сачувај референцу прегледа')}</OwButton>
   </Stack>:([
    ['F-0276',tr('Workplace photos','কর্মস্থলের ছবি','Фотографије радног места'),'image/jpeg,image/png'],
    ['F-0277',tr('Accommodation photos','আবাসনের ছবি','Фотографије смештаја'),'image/jpeg,image/png'],
    ['F-0279',tr('Serbian physical report PDF','সার্বিয়ান পরিদর্শন প্রতিবেদন PDF','Српски PDF физичког извештаја'),'application/pdf'],
    ['F-0281',tr('Optional attachment 1','ঐচ্ছিক সংযুক্তি ১','Необавезни прилог 1'),'application/pdf,image/jpeg,image/png'],
    ['F-0282',tr('Optional attachment 2','ঐচ্ছিক সংযুক্তি ২','Необавезни прилог 2'),'application/pdf,image/jpeg,image/png']
   ] as const).map(([field,label,accept])=><PolicyUpload key={field} label={label} accept={accept} busy={command.busy}
     onUpload={file=>upload(field,file)}/>)}
   </>}
  <Typography variant="subtitle1">{tr('Recorded access and evidence','নথিভুক্ত প্রবেশ ও প্রমাণ','Забележени приступ и докази')}</Typography>
  {inspection.access.map((a,i)=><Typography key={i} variant="body2">{optionLabel(a.area,tr)} · {optionLabel(a.result,tr)} · {a.actualVisitAt} · {a.note}</Typography>)}
  {isSim?<Stack spacing={0.5} data-testid="physical-sim-evidence-list">
   {inspection.evidence.length===0&&<Typography variant="body2" color="text.secondary">
    {tr('No simulated review references recorded yet.','এখনও কোনো সিমুলেটেড রিভিউ রেফারেন্স সংরক্ষিত হয়নি।','Још нема забележених симулираних референци прегледа.')}
   </Typography>}
   {inspection.evidence.map(f=><Stack key={f.fileId} direction="row" spacing={1} sx={{alignItems:'center',flexWrap:'wrap'}}>
    <Typography variant="body2" sx={{flex:1,overflowWrap:'anywhere'}}>
     {f.fieldId}{f.criterionId?' · '+f.criterionId:''} · {f.filename}
    </Typography>
    {f.fieldId==='F-0279'&&<OwButton intent="secondary" onClick={()=>{setReviewed(f.fileId);setConfirmed(false);}}>
     {reviewed===f.fileId
      ?tr('Reference selected','রেফারেন্স নির্বাচিত','Референца изабрана')
      :tr('Review reference','রেফারেন্স পর্যালোচনা','Прегледај референцу')}
    </OwButton>}
   </Stack>)}
  </Stack>:<PolicyFiles files={inspection.evidence} load={f=>client.policyFile(caseId,'physical',f)}
   onVerified={f=>{if(f.fieldId==='F-0279'){setReviewed(f.fileId);setConfirmed(false);}}}/>}
  {editable&&<>
   <OwCheckboxField id="physical-attest" checked={confirmed} onChange={setConfirmed}
    label={tr('I reviewed the downloaded Serbian report and confirm its contents.','আমি ডাউনলোড করা সার্বিয়ান প্রতিবেদন পর্যালোচনা করেছি এবং এর বিষয়বস্তু নিশ্চিত করছি।','Прегледао сам преузети српски извештај и потврђујем садржај.')}/>
   <OwButton intent="secondary" disabled={command.busy||!confirmed||!report.some(f=>f.fileId===reviewed)}
    onClick={()=>void command.run('ATTEST',[inspection.revision,reviewed],key=>client.attestPhysical(caseId,
     {inspectionId:inspection.inspectionId,expectedVersion:inspection.revision,requestKey:key,fileId:reviewed,confirmed:true}))}>
    {tr('Attest report','প্রতিবেদন নিশ্চিত করুন','Потврди извештај')}</OwButton>
   {issues.length>0&&<Alert severity="info">
    <Typography variant="subtitle2">{tr('Before locking','লক করার আগে','Пре закључавања')}</Typography>
    {issues.map(issue=><Typography key={issue} variant="body2">• {tr(...issueLabels[issue])}</Typography>)}
   </Alert>}
   {lockCommand.notice}
   <OwButton disabled={command.busy||lockCommand.busy||issues.length>0} onClick={()=>void lockCommand.run('PHYSICAL_LOCK',inspection.revision,
    key=>client.lockInspection(inspection.inspectionId,{expectedVersion:inspection.revision,requestKey:key}))}>
    {tr('Complete and forward to legal','সম্পন্ন করে আইনি পর্যালোচনায় পাঠান','Заврши и проследи правној служби')}</OwButton>
  </>}
 </Stack>;}

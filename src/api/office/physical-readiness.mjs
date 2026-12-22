// Mirrors the observable prerequisites for locking an office inspection.
// The database remains authoritative for document validity and authorization.
export function physicalReadiness(context){
 const i=context?.inspection;
 if(!i)return ['inspection'];
 const issues=[],f=i.fields??{},labels=context.criterionLabels??[],evidence=i.evidence??[];
 const filled=x=>typeof x==='string'&&x.trim().length>0;
 if(!['F-0445','F-0446','F-0448','F-0449','F-0278'].every(k=>filled(f[k]))||
    !['SATISFACTORY','UNSATISFACTORY'].includes(f['F-0275']))issues.push('header');
 const access=new Map();
 for(const a of [...(i.access??[])].sort((a,b)=>Date.parse(a.actualVisitAt)-Date.parse(b.actualVisitAt)))access.set(a.area,a.result);
 if(!['EMPLOYER','WORKPLACE','ACCOMMODATION'].every(a=>access.get(a)==='GRANTED'))issues.push('access');
 const criteria=new Map((i.criteria??[]).map(c=>[c.criterionId,c]));
 const validFile=(file,field,mime)=>file?.fieldId===field&&file.status==='VERIFIED'&&
  (mime==='image/'?typeof file.mimeType==='string'&&file.mimeType.startsWith('image/'):file.mimeType===mime);
 const complete=labels.length===30&&new Set(labels.map(c=>c.id)).size===30&&labels.every(label=>{
  const c=criteria.get(label.id);
  return c&&['SATISFACTORY','UNSATISFACTORY','NOT_APPLICABLE'].includes(c.result)&&
   (c.result==='SATISFACTORY'||filled(c.comment))&&filled(c.evidenceId)&&
   evidence.some(f=>f.fileId===c.evidenceId&&f.fieldId==='F-0457'&&f.criterionId===label.id&&f.status==='VERIFIED');
 });
 if(!complete)issues.push('criteria');
 if(complete&&[...new Set(labels.map(l=>l.area))].some(area=>
   labels.filter(l=>l.area===area).every(l=>criteria.get(l.id)?.result==='NOT_APPLICABLE')))issues.push('areas');
 if(!['F-0276','F-0277'].every(field=>evidence.some(f=>validFile(f,field,'image/')))||
    !evidence.some(f=>validFile(f,'F-0279','application/pdf')))issues.push('files');
 if(!context.attested)issues.push('attestation');
 return issues;
}

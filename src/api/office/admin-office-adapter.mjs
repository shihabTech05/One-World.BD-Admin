// Backend integration helper for the Admin application. Use actual selected files.
// Keep the same request and upload keys for retries of the same user action.
export function createAdminOfficeAdapter(client){
 const requireView=(view,caseId)=>{
  if(!view||view.caseId!==caseId||!Number.isSafeInteger(view.revision)||!view.previewDigest||
   !view.applicationVersionId||!view.inspectionId)throw Error('INVALID_OFFICE_VIEW');
  return view;
 };
 const read=async(promise,key)=>{
  const envelope=await promise;
  if(!envelope?.data?.[key])throw Error('INVALID_OFFICE_RESPONSE');
  return {...envelope,data:envelope.data[key]};
 };
 async function save({caseId,view,requestKey,uploadKeys={},files={},references={},text={}},kind){
  const v=requireView(view,caseId),fields={};
  if(kind==='legal'){
   if(typeof text.enSummary==='string')fields.enSummary=text.enSummary;
   if(typeof text.srSummary==='string')fields.srSummary=text.srSummary;
  }else if(typeof text.banglaText==='string')fields.banglaText=text.banglaText;
  const slots=kind==='legal'?[['english','LEGAL_EN'],['serbian','LEGAL_SR']]:[['bangla','TRANSLATION_BN']];
  for(const [slot] of slots){
   if(files[slot]&&(!uploadKeys[slot]||!(files[slot] instanceof Blob)))throw Error('UPLOAD_KEY_AND_FILE_REQUIRED');
  }
  if(kind==='translation'&&files.bangla&&!v.referralId)throw Error('REFERRAL_REQUIRED');
  for(const [slot,category] of slots){
   if(typeof references[slot]==='string'&&references[slot].trim()){
    const refKey=uploadKeys[slot]||requestKey;
    const rec=await client.recordSimulatedReviewReference(caseId,{
     inspectionId:v.inspectionId,expectedVersion:v.revision,category,reference:references[slot].trim(),requestKey:refKey,
    });
    if(!rec?.data?.fileId)throw Error('INVALID_UPLOAD_RESPONSE');
    fields[slot]=rec.data.fileId;
    continue;
   }
   if(!files[slot])continue;
   const uploaded=await client.uploadReport(caseId,v.applicationVersionId,v.inspectionId,category,
    uploadKeys[slot],v.revision,kind==='translation'?v.referralId:null,files[slot]);
   if(!uploaded?.data?.fileId)throw Error('INVALID_UPLOAD_RESPONSE');
   fields[slot]=uploaded.data.fileId;
  }
  if(!Object.keys(fields).length)throw Error('DRAFT_FIELDS_REQUIRED');
  const body={expectedVersion:v.revision,requestKey,fields};
  return kind==='legal'?client.saveLegal(caseId,body):client.saveTranslation(caseId,body);
 }
 const preview=(caseId,view,requestKey)=>{
  const v=requireView(view,caseId);
  return {expectedVersion:v.revision,previewDigest:v.previewDigest,requestKey};
 };
 return {
  getLegalAssessment:(caseId,locale)=>read(client.legalView(caseId,locale),'legalAssessment'),
  getTranslation:(caseId,locale)=>read(client.translationView(caseId,locale),'translationRecord'),
  saveLegalDraft:params=>save(params,'legal'),
  saveTranslationDraft:params=>save(params,'translation'),
  submitLegalAssessment:({caseId,view,requestKey})=>client.submitLegal(caseId,preview(caseId,view,requestKey)),
  submitTranslation:({caseId,view,requestKey})=>client.submitTranslation(caseId,preview(caseId,view,requestKey)),
  submitCaseReferral:({caseId,view,requestKey,reason})=>client.refer(caseId,{...preview(caseId,view,requestKey),reason}),
  recordGovernmentDecision:({caseId,view,requestKey,outcome,provenance,evidenceNote,evidenceFileName,sourceDecisionDate})=>
   client.recordGovernmentDecision(caseId,{...preview(caseId,view,requestKey),outcome,provenance,evidenceNote,sourceDecisionDate,
    ...(evidenceFileName?{evidenceFileName}:{})}),
 };
}

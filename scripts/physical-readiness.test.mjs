import test from 'node:test';
import assert from 'node:assert/strict';
import {physicalReadiness} from '../src/api/office/physical-readiness.mjs';

function fixture(){
 const areas=['EMPLOYER','WORKPLACE','ACCOMMODATION'];
 const criterionLabels=Array.from({length:30},(_,n)=>({id:'C'+n,area:areas[Math.floor(n/10)]}));
 const criteria=criterionLabels.map(c=>({criterionId:c.id,result:'SATISFACTORY',evidenceId:'F'+c.id}));
 const evidence=criterionLabels.map(c=>({fileId:'F'+c.id,fieldId:'F-0457',criterionId:c.id,status:'VERIFIED'}));
 evidence.push({fieldId:'F-0276',status:'VERIFIED',mimeType:'image/png'},
  {fieldId:'F-0277',status:'VERIFIED',mimeType:'image/jpeg'},
  {fieldId:'F-0279',status:'VERIFIED',mimeType:'application/pdf'});
 return {attested:true,criterionLabels,inspection:{
  fields:{'F-0445':'site1','F-0446':'site2','F-0448':'2026-12-20','F-0449':'Location',
   'F-0278':'Findings','F-0275':'SATISFACTORY'},
  access:areas.map(area=>({area,result:'GRANTED',actualVisitAt:'2026-12-20T08:00:00Z'})),criteria,evidence}};
}
test('a complete inspection has no visible lock blockers',()=>assert.deepEqual(physicalReadiness(fixture()),[]));
test('every criterion needs its own verified linked evidence, including not-applicable findings',()=>{
 const f=fixture();f.inspection.criteria[0]={criterionId:'C0',result:'NOT_APPLICABLE',comment:'Not applicable'};
 assert.ok(physicalReadiness(f).includes('criteria'));
 const g=fixture();g.inspection.evidence[0].criterionId='C1';assert.ok(physicalReadiness(g).includes('criteria'));
});
test('a whole area cannot be marked not applicable',()=>{
 const f=fixture();for(const c of f.inspection.criteria.slice(0,10)){c.result='NOT_APPLICABLE';c.comment='Reason';}
 assert.ok(physicalReadiness(f).includes('areas'));
});
test('latest access, verified report files and attestation are checked',()=>{
 const f=fixture();f.inspection.access.push({area:'EMPLOYER',result:'DENIED',actualVisitAt:'2026-12-20T09:00:00Z'});
 f.inspection.evidence.at(-1).status='REJECTED';f.attested=false;
 assert.deepEqual(physicalReadiness(f),['access','files','attestation']);
});
test('missing or incomplete inspection fails closed',()=>{
 assert.deepEqual(physicalReadiness(null),['inspection']);
 const f=fixture();f.criterionLabels.pop();f.inspection.fields['F-0278']=' ';
 assert.ok(physicalReadiness(f).includes('header'));assert.ok(physicalReadiness(f).includes('criteria'));
});

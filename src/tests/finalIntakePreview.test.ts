import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../features/bangladesh/ConnectedAssistedIntakePage.tsx',import.meta.url),'utf8');
const preview=readFileSync(new URL('../features/bangladesh/FinalIntakePreview.tsx',import.meta.url),'utf8');
test('final preview renders full applicant sections and only offers filtering for multiple applicants',()=>{
  assert.match(preview,/multiple && <div className="ow-preview-filter"/);
  assert.match(preview,/visible\.map/);
  assert.doesNotMatch(preview,/<details/);
  assert.match(preview,/scrollIntoView/);
});
test('company preview loads each member and checks the authoritative submission total',()=>{
  assert.match(page,/Promise\.all\(previewMembers\.map/);
  assert.match(page,/Number\(companyBatch\.data\.total\)/);
  assert.match(page,/context\.data\?\.context\.previewFee/);
});
test('settled company payment issues a separate code for every member',()=>{
  assert.match(page,/client\.companySubmission\(view\.caseId,'READ'\)/);
  assert.match(page,/Promise\.allSettled\(ids\.map\(id=>requestSimulatedAccess\(false,id,true\)\)\)/);
  assert.match(page,/res\.data\.caseId!==targetCaseId/);
});

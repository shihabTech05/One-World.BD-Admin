import test from 'node:test';
import assert from 'node:assert/strict';
import {groupCompanyQueue} from '../features/bangladesh/companyQueueGrouping';
import type {BangladeshIntakeRow} from '../api/office/office-client.mjs';

const row=(caseId:string, submissionId:string|null, applicantName:string, status='DRAFT'):BangladeshIntakeRow=>({
 caseId,submissionId,applicantName,companyId:'company',companyName:'Example Ltd',reference:'REF-'+caseId,
 status,revision:1,recordedAt:'2026-12-29T00:00:00Z',paid:status==='PAID',
});
test('one row per submission, never per company or per applicant',()=>{
 const rows=[row('a','a','Sahiya'),row('b','a','Mahiya'),row('c','c','Nadia'),row('d',null,'Legacy')];
 const grouped=groupCompanyQueue(rows);
 assert.equal(grouped.length,3);
 assert.equal(grouped[0].caseId,'a');
 assert.deepEqual(grouped[0].applicants.map(x=>x.caseId),['a','b']);
 assert.equal(groupCompanyQueue(rows,'mahiya')[0].applicants.length,2);
 assert.equal(groupCompanyQueue(rows,'example').length,3);
});
test('mixed statuses do not falsely mark the whole company application paid',()=>{
 const [group]=groupCompanyQueue([row('b','a','B','DRAFT'),row('a','a','A','PAID')]);
 assert.equal(group.caseId,'a');
 assert.equal(group.status,'MIXED');
 assert.equal(group.paid,false);
});

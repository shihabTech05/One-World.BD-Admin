import test from 'node:test';
import assert from 'node:assert/strict';
import { readBangladeshIntakeQueue } from '../api/office/bangladesh-intake-queue';
import type { BangladeshIntakePage } from '../api/office/office-client.mjs';

const id = (n: number) => '550e8400-e29b-41d4-a716-' + String(n).padStart(12, '0');
const row = (n: number) => ({caseId:id(n),reference:'REF-'+n,companyId:null,companyName:null,
  applicantName:'Synthetic',status:'DRAFT',revision:n,recordedAt:'2026-12-20T00:00:00Z',paid:false});
const envelope = (data: BangladeshIntakePage) => ({data,meta:{contractVersion:'1.1' as const,requestId:id(9),serverTime:'2026-12-20T00:00:00Z'}});

test('Bangladesh queue collects authorized pages with the same role and search',async()=>{
  const calls:unknown[]=[];
  const client={bdIntakeQueue:async(role:import('../api/office/office-client.mjs').BangladeshIntakeRole,
    query?:{after?:string;search?:string})=>{
    calls.push([role,query]);return envelope(query?.after?{items:[row(2)],nextCursor:null}:{items:[row(1)],nextCursor:id(1)});
  }};
  assert.deepEqual((await readBangladeshIntakeQueue(client,'BD_INTAKE','Example')).map(r=>r.caseId),[id(1),id(2)]);
  assert.deepEqual(calls,[['BD_INTAKE',{search:'Example',after:undefined}],['BD_INTAKE',{search:'Example',after:id(1)}]]);
});

test('Bangladesh queue rejects repeated cursors and malformed rows',async()=>{
  const repeated={bdIntakeQueue:async()=>envelope({items:[row(1)],nextCursor:id(1)})};
  await assert.rejects(()=>readBangladeshIntakeQueue(repeated,'BD_LEAD',''),/INVALID_RESPONSE/);
  const invalid={bdIntakeQueue:async()=>envelope({items:[{...row(1),caseId:'bad'}],nextCursor:null})};
  await assert.rejects(()=>readBangladeshIntakeQueue(invalid,'BD_REVIEWER',''),/INVALID_RESPONSE/);
});

test('Bangladesh queue displays newly recorded paid cases first',async()=>{
  const client={bdIntakeQueue:async()=>envelope({items:[
    {...row(1),recordedAt:'2026-12-20T00:00:00Z'},
    {...row(2),recordedAt:'2026-12-23T00:00:00Z',paid:true,status:'IN_TRANSFER'},
  ],nextCursor:null})};
  const rows=await readBangladeshIntakeQueue(client,'BD_INTAKE','');
  assert.equal(rows[0].caseId,id(2));
  assert.equal(rows[0].paid,true);
  assert.equal(rows[0].status,'IN_TRANSFER');
});

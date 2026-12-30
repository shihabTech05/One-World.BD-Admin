import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfficeApiClient } from '../api/office/office-client.mjs';
import type { OfficePaymentView } from '../api/office/office-client.mjs';
import { officePaymentActions } from '../features/bangladesh/officePaymentActions';

const caseId='11111111-1111-4111-8111-111111111111';
const orderId='22222222-2222-4222-8222-222222222222';
const attemptId='33333333-3333-4333-8333-333333333333';
const requestKey='44444444-4444-4444-8444-444444444444';
const receiptId='55555555-5555-4555-8555-555555555555';
const initial:OfficePaymentView={orderId,revision:1,total:'2200',currency:'BDT',
  orderStatus:'OPEN',allowedActions:['A10']};
function transport() {
  const calls:{path:string;method:string;body:unknown}[]=[];
  let state:OfficePaymentView=initial;
  const client=createOfficeApiClient({url:'https://example.supabase.co',publicKey:'public-test-key',
    getAccessToken:async()=> 'test-token',
    fetchImpl:async(input,init)=>{
      const path=new URL(String(input)).pathname.replace('/functions/v1/owbd-api','');
      const method=init?.method??'GET';
      const body=typeof init?.body==='string'?JSON.parse(init.body):undefined;
      calls.push({path,method,body});
      if(path===`/orders/${orderId}/simulate` || (path===`/office/cases/${caseId}/intake-command`&&body.operation==='A10')) {
        state={...state,revision:2,orderStatus:'PENDING',attempt:{attemptId,status:'PENDING'},allowedActions:['A11','A12']};
      } else if(path===`/orders/${orderId}/status` || (path===`/office/cases/${caseId}/intake-command`&&body.operation==='A12')) {
        state={...state,revision:3,orderStatus:'PAID',receiptId,allowedActions:['A14']};
      } else if(path===`/attempts/${attemptId}/cancel` || (path===`/office/cases/${caseId}/intake-command`&&body.operation==='A11')) {
        state={...state,revision:3,orderStatus:'OPEN',attempt:undefined,allowedActions:['A10']};
      } else throw Error('Unexpected route '+path);
      return new Response(JSON.stringify({data:state,meta:{contractVersion:'1.1'}}),{status:200});
    }});
  return {client,calls};
}
const simulation={expectedVersion:1,requestKey,channel:'BRANCH' as const,method:'BANK_BRANCH'};
test('company simulation and refresh use the shared order and settle once',async()=>{
  const {client,calls}=transport();
  const actions=officePaymentActions(client,caseId,orderId);
  const pending=(await actions.simulate(initial,simulation)).data;
  assert.equal(pending.orderStatus,'PENDING');
  const paid=(await actions.status(pending)).data;
  assert.equal(paid.orderStatus,'PAID');
  assert.equal(paid.receiptId,receiptId);
  assert.deepEqual(calls.map(c=>[c.method,c.path]),[
    ['POST',`/orders/${orderId}/simulate`],['GET',`/orders/${orderId}/status`]]);
  assert.deepEqual(calls[0].body,simulation);
});
test('company pending cancellation uses the shared attempt and permits retry',async()=>{
  const {client,calls}=transport();
  const actions=officePaymentActions(client,caseId,orderId);
  const pending=(await actions.simulate(initial,simulation)).data;
  const reopened=(await actions.cancel(pending,{expectedVersion:2,requestKey})).data;
  assert.equal(reopened.orderStatus,'OPEN');
  assert.equal(calls[1].path,`/attempts/${attemptId}/cancel`);
});
test('individual intake retains case-scoped commands',async()=>{
  const {client,calls}=transport();
  const actions=officePaymentActions(client,caseId,null,true);
  const pending=(await actions.simulate(initial,simulation)).data;
  await actions.status(pending);
  assert.deepEqual(calls.map(c=>(c.body as {operation:string}).operation),['A10','A12']);
  assert.ok(calls.every(c=>c.path===`/office/cases/${caseId}/intake-command`));
});
test('a different order cannot be treated as the company order',async()=>{
  const {client,calls}=transport();
  const actions=officePaymentActions(client,caseId,attemptId,true);
  const pending=(await actions.simulate(initial,simulation)).data;
  await actions.cancel(pending,{expectedVersion:2,requestKey});
  assert.deepEqual(calls.map(c=>(c.body as {operation:string}).operation),['A10','A11']);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOfficeApiClient} from '../api/office/office-client.mjs';

const id=(n:number)=>'550e8400-e29b-41d4-a716-'+String(n).padStart(12,'0');
const meta={contractVersion:'1.1',requestId:id(9),serverTime:'2026-12-21T00:00:00Z'};

test('office evidence requests use the selected case, role and pagination cursor',async()=>{
 const calls:{url:string;init?:RequestInit}[]=[];
 const client=createOfficeApiClient({url:'https://example.invalid',publicKey:'public',getAccessToken:async()=> 'managed',
  fetchImpl:async(input,init)=>{calls.push({url:String(input),init});return Response.json({data:{items:[]},meta});}});
 await client.evidenceContext(id(1),'RS_INSPECTOR',id(2));
 assert.ok(calls[0].url.endsWith('/office/cases/'+id(1)+'/evidence-requests/RS_INSPECTOR?after='+id(2)));
 assert.equal((calls[0].init?.headers as Record<string,string>).Authorization,'Bearer managed');
 assert.throws(()=>client.evidenceContext(id(1),'BD_INTAKE' as never));
 assert.throws(()=>client.evidenceContext('bad','RS_LEAD'));
});

test('policy queue forwards React Query cancellation to the in-flight request',async()=>{
 const calls:{url:string;init?:RequestInit}[]=[];
 const controller=new AbortController();
 const client=createOfficeApiClient({url:'https://example.invalid',publicKey:'public',getAccessToken:async()=> 'managed',
  fetchImpl:async(input,init)=>{calls.push({url:String(input),init});return Response.json({data:{items:[],nextCursor:null},meta});}});
 await client.policyQueue('physical',{search:'',signal:controller.signal});
 assert.ok(calls[0].url.endsWith('/office/physical-queue?search='));
 assert.equal(calls[0].init?.signal,controller.signal);
});

test('clock notices forwards React Query cancellation to the in-flight request',async()=>{
 const calls:{url:string;init?:RequestInit}[]=[];
 const controller=new AbortController();
 const client=createOfficeApiClient({url:'https://example.invalid',publicKey:'public',getAccessToken:async()=> 'managed',
  fetchImpl:async(input,init)=>{calls.push({url:String(input),init});return Response.json({data:[],meta});}});
 await client.clockNotices({signal:controller.signal});
 assert.ok(calls[0].url.endsWith('/office/clock-notices'));
 assert.equal(calls[0].init?.signal,controller.signal);
});

test('office queue forwards React Query cancellation to the in-flight request',async()=>{
 const calls:{url:string;init?:RequestInit}[]=[];
 const controller=new AbortController();
 const client=createOfficeApiClient({url:'https://example.invalid',publicKey:'public',getAccessToken:async()=> 'managed',
  fetchImpl:async(input,init)=>{calls.push({url:String(input),init});return Response.json({data:{items:[]},meta});}});
 await client.queue('RS_LEGAL',{signal:controller.signal});
 assert.ok(calls[0].url.includes('/office/queue/RS_LEGAL?'));
 assert.equal(calls[0].init?.signal,controller.signal);
});

test('Bangladesh intake queue forwards React Query cancellation to the in-flight request',async()=>{
 const calls:{url:string;init?:RequestInit}[]=[];
 const controller=new AbortController();
 const client=createOfficeApiClient({url:'https://example.invalid',publicKey:'public',getAccessToken:async()=> 'managed',
  fetchImpl:async(input,init)=>{calls.push({url:String(input),init});return Response.json({data:{items:[],nextCursor:null},meta});}});
 await client.bdIntakeQueue('BD_LEAD',{signal:controller.signal});
 assert.ok(calls[0].url.includes('/office/intake-queue/BD_LEAD?'));
 assert.equal(calls[0].init?.signal,controller.signal);
});

test('issue and resolution carry exact revisions, request keys and structured fields',async()=>{
 const bodies:unknown[]=[];
 const client=createOfficeApiClient({url:'https://example.invalid',publicKey:'public',getAccessToken:async()=> 'managed',
  fetchImpl:async(_input,init)=>{bodies.push(JSON.parse(String(init?.body)));return Response.json({data:{},meta});}});
 const issue={action:'ISSUE' as const,expectedRevision:7,requestKey:id(3),
  fields:{'F-0464':'DOCUMENT' as const,'F-0465':'PASSPORT_SCAN','F-0466':{en:'Provide a scan',bn:'স্ক্যান দিন'}}};
 const resolve={action:'RESOLVE' as const,expectedRevision:2,requestKey:id(4),requestId:id(5),disposition:'REJECT' as const,reason:'Unreadable'};
 await client.evidenceCommand(id(1),'RS_DECIDER',issue);
 await client.evidenceCommand(id(1),'RS_DECIDER',resolve);
 assert.deepEqual(bodies,[issue,resolve]);
});

test('response files require a managed session and scoped file identifier',async()=>{
 let calls=0;
 const client=createOfficeApiClient({url:'https://example.invalid',publicKey:'public',getAccessToken:async()=>null,
  fetchImpl:async()=>{calls++;return new Response('file');}});
 await assert.rejects(()=>client.evidenceFile(id(1),'RS_LEAD',id(2)),/UNAUTHENTICATED/);
 assert.equal(calls,0);
});

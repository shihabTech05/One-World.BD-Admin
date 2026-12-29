import test from 'node:test';
import assert from 'node:assert/strict';
import { retryHostedFetch } from './hosted-acceptance-handoff.mjs';

test('hosted retries transient gateway reads and keyed commands only', async () => {
  const url='https://example.test/functions/v1/owbd-api/test';
  for (const [options, expected] of [
    [{method:'GET'},2],
    [{method:'POST',body:JSON.stringify({requestKey:'01234567-89ab-cdef-0123-456789abcdef'})},2],
    [{method:'POST',body:'{}'},1],
    [{method:'PUT',body:'bytes'},1],
  ]) {
    let calls=0;
    const fetch=retryHostedFetch(async()=>new Response('',{status:++calls===1?503:200}),async()=>{});
    await fetch(url,options);
    assert.equal(calls,expected);
  }
  let calls=0;
  await retryHostedFetch(async()=>{calls++;return new Response('',{status:403});},async()=>{})(url);
  assert.equal(calls,1);
});

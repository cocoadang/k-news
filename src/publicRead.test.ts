import assert from 'node:assert/strict';
import test from 'node:test';
import {publicRead} from './publicRead';
test('public reads coalesce, expire and accept deletions',async()=>{
  let time=0,calls=0;
  const read=publicRead(async()=>++calls===1?['one']:[],30_000,Array.isArray,()=>time);
  const [first,b]=await Promise.all([read(),read()]);
  assert.equal(first,b);
  time=29999;
  assert.equal(first,await read());
  assert.equal(calls,1);
  time++;
  assert.deepEqual(await read(),[]);
  assert.equal(calls,2);
});
test('invalid and failed public responses never block retries',async()=>{
  let calls=0;
  const read=publicRead(async()=>{calls++;if(calls===1)throw Error('offline');return calls===2?null:[];},30_000,x=>!!x);
  await assert.rejects(read(),/offline/);
  assert.equal(await read(),null);
  assert.deepEqual(await read(),[]);
  assert.equal(calls,3);
});

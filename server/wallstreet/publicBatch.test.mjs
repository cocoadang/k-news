import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { FirestoreWallstreetStore } from './firestoreStore.mjs';

test('public snapshot reads all chunks in order in a single read-only batch',async()=>{
  const state = {version:1,videos:{first:{title:'first'}},budgets:{}};
  const json=JSON.stringify(state);
  const encoded=Buffer.from(json).toString('base64');
  const head={schema:1,revision:7,count:2,hash:createHash('sha256').update(json).digest('hex')};
  let batches=0;
  const tx={
    get:async ref=>{assert.equal(ref,'head');return {exists:true,data:()=>head};},
    getAll:async (...refs)=>{
      batches++;
      assert.deepEqual(refs,['state-000','state-001']);
      return [encoded.slice(0,24),encoded.slice(24)].map((base64,index)=>({exists:true,data:()=>({revision:7,index,base64})}));
    }
  };
  const db={collection:()=>({doc:x=>x}),runTransaction:(fn,opts)=>{assert.equal(opts.readOnly,true);return fn(tx);}};
  const store=new FirestoreWallstreetStore(db);
  assert.deepEqual(await store.read(),state);
  assert.equal(batches,1);
  head.revision++;
  await assert.rejects(store.read(),/wallstreet_state_corrupt/);
});

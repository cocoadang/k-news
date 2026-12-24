import test from 'node:test';import assert from 'node:assert/strict';
import {candidateBatch,retainCandidates,projectReconciliation} from './reconciliationLedger.mjs';
import {PROGRAMMES} from './programmes.mjs';
const channel=PROGRAMMES[0].channelId,id='a1234567890',other='b1234567890';
test('unknown formats remain auditable without creating video or claiming complete',()=>{
 const batch=[];batch.coverageComplete=true;batch.candidates=[
  {id,channelId:channel,disposition:'format_review_short_duration'},
  {id:other,channelId:channel,disposition:'regular_candidate'},
 ];
 const result=candidateBatch(batch,channel,new Map([[other,'eligible']]));
 assert.equal(result.manifestComplete,false);assert.equal(result.unresolved,1);
 let s={text:{reconciliation:{at:1,channels:{[channel]:{at:1,ids:[other],manifestComplete:false}}}},videos:{}};
 retainCandidates(s,result.rows,1);retainCandidates(s,[],1000);
 assert.equal(Object.keys(s.text.reconciliationLedger.rows).length,2);
 let report=projectReconciliation(s,new Set([other]));assert.deepEqual(report.ledger,{candidates:2,published:1,eligiblePending:0,unresolved:1,scopeUnmatched:0,other:0,capacityReached:false});
 assert.equal(report.publishedComplete,false);assert.equal(s.videos[id],undefined);
 // Rolling-window absence isn't automatically resolved; provenance remains.
 assert.equal(s.text.reconciliationLedger.rows[id].firstSeenAt,1);
});
test('capacity limit fails closed without deleting older unresolved candidates',()=>{
 const s={text:{},videos:{}};retainCandidates(s,[{id,channelId:channel,status:'metadata_unresolved'}],1,{maxRows:1});
 retainCandidates(s,[{id:other,channelId:channel,status:'eligible'}],2,{maxRows:1});
 assert.equal(s.text.reconciliationLedger.capacityReached,true);assert.deepEqual(Object.keys(s.text.reconciliationLedger.rows),[id]);
 retainCandidates(s,[{id,channelId:channel,status:'eligible'}],3,{maxRows:1});
 assert.equal(s.text.reconciliationLedger.rows[id].firstSeenAt,1);assert.equal(s.text.reconciliationLedger.rows[id].lastSeenAt,3);
});
test('all channels must have fresh complete manifests and all eligible IDs truly published',()=>{
 const channels=Object.fromEntries([...new Set(PROGRAMMES.map(p=>p.channelId))].map(c=>[c,{at:5,manifestComplete:true,ids:c===channel?[id]:[]}]));
 const s={text:{reconciliation:{at:5,channels}},videos:{[id]:{stage:'sent'}}};
 retainCandidates(s,[{id,channelId:channel,status:'eligible'}],5);
 assert.equal(projectReconciliation(s,new Set()).publishedComplete,false);
 assert.equal(projectReconciliation(s,new Set([id])).publishedComplete,true);
 channels[channel].at=4;assert.equal(projectReconciliation(s,new Set([id])).complete,false);
});
test('representative saturated compact ledger stays within a bounded compressed size',async()=>{
 const {createHash}=await import('node:crypto'),{packWallstreetState}=await import('./firestoreStore.mjs');
 const start=Date.parse('2026-12-24T00:00:00Z'),s={text:{},videos:{}};
 const rows=Array.from({length:12000},(_,i)=>({id:createHash('sha256').update('synthetic'+i).digest('base64url').slice(0,11),channelId:PROGRAMMES[i%PROGRAMMES.length].channelId,status:i%2?'format_review_title':'eligible',publishedAt:start-i*359987}));
 assert.equal(new Set(rows.map(r=>r.id)).size,12000);
 retainCandidates(s,rows,start);
 const chars=packWallstreetState(Buffer.from(JSON.stringify(s))).storedChars;
 assert(chars<1500000,'compact ledger alone exceeded 1.5M encoded chars: '+chars);
 // Actual production overall compression/latency is not established by this fixture.
});

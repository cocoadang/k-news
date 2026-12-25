import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyScheduleSlot,youtubeScheduleMode,youtubeScheduleDecision} from './schedule.mjs';
import {registerWallstreetRoutes} from './runtime.mjs';
import {resolveEvidence,renderBrief,createTextRuntime} from './textRuntime.mjs';
import {wallstreetConfig} from './config.mjs';
import {emptyState} from './core.mjs';
test('two Seoul slots only, midnight and duplicate windows stable',()=>{
 const times=['09:00','15:00'];
 assert.equal(dailyScheduleSlot(Date.parse('2026-10-29T08:59:00+09:00'),times),null);
 assert.equal(dailyScheduleSlot(Date.parse('2026-10-29T09:00:00+09:00'),times),'2026-10-29T09:00+09:00');
 assert.equal(dailyScheduleSlot(Date.parse('2026-10-29T14:59:00+09:00'),times),'2026-10-29T09:00+09:00');
 assert.equal(dailyScheduleSlot(Date.parse('2026-10-29T15:00:00+09:00'),times),'2026-10-29T15:00+09:00');
 assert.equal(dailyScheduleSlot(Date.parse('2026-10-30T00:01:00+09:00'),times),null);
});
test('six-hour schedule covers four Seoul slots and resets across midnight',()=>{
 const times=['03:00','09:00','15:00','21:00'];
 for(const time of times){
   const slot=`2026-11-30T${time}+09:00`;
   assert.equal(dailyScheduleSlot(Date.parse(slot),times),slot);
 }
 assert.equal(dailyScheduleSlot(Date.parse('2026-12-01T02:59:00+09:00'),times),null);
 assert.throws(()=>dailyScheduleSlot(0,['03:00','09:00','15:00','12:00']),/invalid_daily_schedule/);
});
test('quote across segments resolves source start instead of invalid model timestamp',()=>{
 const t=[{start:12,text:'이것은 시장 전망의'},{start:14,text:'근거가 되는 문장입니다.'},{start:19,text:'그 다음 이야기'}];
 assert.equal(resolveEvidence(t,{segment:'12:99',quote:'시장 전망의 근거가 되는 문장입니다.'}).start,12);
 const r={items:Array.from({length:3},()=>({segment:'garbled',quote:'시장 전망의 근거가 되는 문장입니다.',kind:'outlook',speaker:'출연자',text:'시장 전망을 제시했습니다.'}))};
 r.items.forEach(x=>x.text=x.quote);
 assert.ok(renderBrief({id:'annR-E8m5WQ',title:'test'},t,r).includes('&t=12s'));
 assert.throws(()=>resolveEvidence(t,{segment:0,quote:'없는 인용문은 허용하지 않습니다.'}));
 assert.throws(()=>resolveEvidence([{start:0,text:'반복되는 인용문입니다.'},{start:1,text:'반복되는 인용문입니다.'}],{segment:'bad',quote:'반복되는 인용문입니다.'}));
});

test('a half-hour YouTube trigger runs four regular slots and 44 independent recovery slots per Seoul day',()=>{
  const times=['03:00','09:00','15:00','21:00'];
  const start=Date.parse('2026-12-22T00:00:00+09:00');
  for(let i=0;i<48;i++){
    const at=start+1800000*i;
    const expected=[6,18,30,42].includes(i)?'regular':'retry';
    assert.equal(youtubeScheduleMode(new Date(at).toISOString(),times,at+18000),expected);
  }
  assert.equal(youtubeScheduleMode('2026-12-22T03:00:00+09:00',times,start+3*3600000),'regular');
  assert.equal(youtubeScheduleMode(undefined,times,start),'retry');
  assert.equal(youtubeScheduleMode(undefined,times,start+3*3600000+45000),'regular');
  for (const invalid of ['','garbage','2026-12-22T00:00:01+09:00','2026-12-22T00:05:00+09:00',
      '2026-12-22T00:30:00+09:00','2026-12-21T23:30:00+09:00']) {
    assert.equal(youtubeScheduleMode(invalid,times,start),'skip');
  }
});
test('the authenticated scheduler is the only route to the retry-only trigger',async t=>{
  let now=Date.parse('2026-12-22T09:30:06+09:00');
  t.mock.method(Date,'now',()=>now);
  const paths=new Map(),args=[];
  let invalidations=0;
  const auth=()=>{};
  const app={post:(path,...handlers)=>paths.set(path,handlers),get(){}};
  registerWallstreetRoutes(app,{verifyJob:auth,verifyAdmin:()=>{},onRunFinished:()=>invalidations++,
    runtime:{async run(options){args.push(options);return {status:'ok',published:0};}}});
  const [guard,handler]=paths.get('/api/jobs/youtube-summaries');
  assert.equal(guard,auth);
  const res={setHeader(){},json:body=>body};
  const invoke=at=>handler({body:{retryOnly:true},get:key=>key==='X-CloudScheduler-ScheduleTime'?at:undefined},res);
  await invoke('2026-12-22T00:30:00Z');
  assert.equal(invalidations,0);
  assert.deepEqual(await invoke('2026-12-22T00:00:00Z'),{status:'ignored_schedule_time'});
  await invoke(undefined);
  now-=1800000;
  await invoke('2026-12-22T00:00:00Z');
  await invoke(undefined);
  assert.deepEqual(args,[{scheduledSlotAt:Date.parse('2026-12-22T00:30:00Z'),retryOnly:true},{scheduledSlotAt:Date.parse('2026-12-22T00:30:00Z'),retryOnly:true},{scheduledSlotAt:Date.parse('2026-12-22T00:00:00Z')},{scheduledSlotAt:Date.parse('2026-12-22T00:00:00Z')}]);
  assert.equal(invalidations,2);
});

test('bounded Scheduler second and fractional jitter retains the same slot and rejects malformed, future and stale requests',()=>{
  const times=['03:00','09:00','15:00','21:00'];
  const slotAt=Date.parse('2026-12-25T06:00:00Z');
  const now=slotAt+12000;
  for(const value of ['2026-12-25T06:00:00Z','2026-12-25T06:00:00.123456789Z','2026-12-25T06:00:02.860883Z',
      '2026-12-25T15:00:02.860883+09:00','2026-12-25T06:00:03.592885Z','2026-12-25T06:00:10Z']){
    const d=youtubeScheduleDecision(value,times,now);
    assert.equal(d.mode,'regular',value);assert.equal(d.slotAt,slotAt,value);
  }
  assert.equal(youtubeScheduleMode('2026-12-25T06:30:02.860883Z',times,slotAt+1805000),'retry');
  assert.equal(youtubeScheduleDecision('2026-12-25T06:00:02.860883Z',times,slotAt+1800000).slotAt,slotAt);
  assert.equal(youtubeScheduleMode('2026-12-22T00:00:03.632382Z',times,Date.parse('2026-12-22T00:00:04.601Z')),'regular');
  for(const [value,at,reason] of [
    ['2026-12-25T06:00:10.001Z',now,'outside_schedule_jitter'],
    ['2026-12-25T05:59:59.999Z',now,'outside_schedule_jitter'],
    ['2026-12-25T06:00:03Z',slotAt+2000,'future_schedule'],
    ['2026-12-25T06:00:02.860883Z',slotAt+1800000,'stale_schedule'],
    ['2026-12-25T06:00:02.860883Z',slotAt+6*3600000,'stale_schedule'],
    ['2026-02-30T06:00:00Z',now,'malformed_timestamp'],
    ['2026-12-25T06:00:60Z',now,'malformed_timestamp'],
    ['2026-12-25T06:00:00Z\n',now,'malformed_timestamp'],
    [null,now,'malformed_timestamp'],
  ]){
    const d=youtubeScheduleDecision(value,times,at);
    assert.equal(d.mode,'skip',String(value));assert.equal(d.reason,reason,String(value));
  }
});

test('scheduled route logs sanitized outcomes and passes the original nominal slot after authenticated validation',async t=>{
  const slotAt=Date.parse('2026-12-25T06:00:00Z');
  t.mock.method(Date,'now',()=>slotAt+12000);
  const receipts=[],calls=[];
  t.mock.method(console,'info',v=>receipts.push(JSON.parse(v)));
  const auth=()=>{},paths=new Map();
  const app={post:(path,...handlers)=>paths.set(path,handlers),get(){}};
  registerWallstreetRoutes(app,{verifyJob:auth,verifyAdmin:()=>{},runtime:{async run(options){
    calls.push(options);
    if(calls.length===1)return {status:'processed',collection:{ran:true,channels:11,completeChannels:10,discovered:4},
      reconciliation:{at:1,channels:{secretChannel:{at:1,manifestComplete:true,ids:['secretVideo']}},ledger:{candidates:2,eligiblePending:1}},
      stages:{secretVideo:'secretMetadata'}};
    if(calls.length===2)return {status:'scheduled_slot_already_processed_or_not_due'};
    throw Error('sensitive transport error');
  }}});
  const [guard,handler]=paths.get('/api/jobs/youtube-summaries');
  assert.equal(guard,auth);
  const invoke=at=>handler({get:key=>key==='X-CloudScheduler-ScheduleTime'?at:undefined,body:{scheduledSlotAt:123,secret:'secretPayload'}},
    {setHeader(){},json:body=>body,status(code){assert.equal(code,503);return this;}});
  await invoke('2026-12-25T06:00:02.860883Z');
  await invoke('2026-12-25T06:00:00.001Z');
  await invoke('2026-12-25T06:00:00Z');
  await invoke('sensitive malformed header');
  assert.deepEqual(calls,[{scheduledSlotAt:slotAt},{scheduledSlotAt:slotAt},{scheduledSlotAt:slotAt}]);
  assert.deepEqual(receipts.map(r=>r.outcome),['processed','duplicate_or_not_due','failed','ignored']);
  assert.equal(receipts[0].slotAt,new Date(slotAt).toISOString());
  assert.equal(receipts[0].jitterMs,2860);
  assert.deepEqual(receipts[0].collection,{ran:true,channels:11,completeChannels:10,discovered:4});
  assert.deepEqual(receipts[0].reconciliation,{channels:1,completeChannels:1,complete:false,inProgress:false,candidates:2,eligiblePending:1});
  assert.equal(receipts[3].reason,'malformed_timestamp');
  assert.doesNotMatch(JSON.stringify(receipts),/secret|sensitive/);
});

test('the worker claims the normalized slot once, rejects stale delivery after lock, and preserves newer checkpoint',async()=>{
  const slotAt=Date.parse('2026-12-25T06:00:00Z');
  let now=slotAt+4500,fetches=0;
  const state=emptyState();
  const c={...wallstreetConfig,enabled:true,activatedAt:slotAt-86400000,ceoVideo:{enabled:false},captionPipeline:true};
  const runtime=()=>createTextRuntime({config:c,clock:()=>now,store:{exclusive:async fn=>fn(state,async()=>{})},
    discovery:{list:async()=>{fetches++;return Object.assign([],{coverageComplete:true});}}});
  const first=await runtime().run({scheduledSlotAt:slotAt});
  assert.equal(first.status,'processed');assert.equal(first.collection.ran,true);assert.ok(fetches>0);
  assert.equal(state.text.lastScheduledSlot,'2026-12-25T15:00+09:00');
  const n=fetches;
  assert.equal((await runtime().run({scheduledSlotAt:slotAt})).status,'scheduled_slot_already_processed_or_not_due');
  now=slotAt+1800000;
  assert.equal((await runtime().run({scheduledSlotAt:slotAt})).status,'scheduled_slot_expired');
  now=slotAt+4500;state.text.lastScheduledSlot='2026-12-25T21:00+09:00';
  assert.equal((await runtime().run({scheduledSlotAt:slotAt})).status,'scheduled_slot_already_processed_or_not_due');
  assert.equal(state.text.lastScheduledSlot,'2026-12-25T21:00+09:00');assert.equal(fetches,n);
  now=slotAt+1805000;state.text.lastCaptionRetrySlot=Math.floor((slotAt+3600000)/1800000);
  assert.equal((await runtime().run({scheduledSlotAt:slotAt+1800000,retryOnly:true})).status,'caption_retry_duplicate');
  assert.equal(fetches,n);
});

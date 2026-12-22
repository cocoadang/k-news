import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyScheduleSlot,youtubeScheduleMode} from './schedule.mjs';
import {registerWallstreetRoutes} from './runtime.mjs';
import {resolveEvidence,renderBrief} from './textRuntime.mjs';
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
  assert.deepEqual(args,[{retryOnly:true},{retryOnly:true},undefined,undefined]);
  assert.equal(invalidations,2);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {captionDue, collectCaptions, effectiveCaptionNextAt, verifiedCaptionSource} from './captionPipeline.mjs';
import {INVESTING_CHANNELS} from './programmes.mjs';

const base=Date.parse('2026-12-22T00:00:00Z'),H=3600000;
const programme=INVESTING_CHANNELS[0];
const good={status:'ok',segments:Array.from({length:21},(_,i)=>({start:i*55,text:'경제 전망과 투자 위험을 설명합니다.'}))};
const unavailable={status:'unavailable'};
function setup(){
  const video={id:'testVideo01',channelId:programme.channelId,title:'경제 전망',description:'',
    visibility:'public',isShort:false,status:'completed',isRebroadcast:false,durationSeconds:1150,
    discoveryMethod:'youtube_uploads_api',publishedAt:base};
  const s={},r={video,firstSeen:base,programmes:[programme.id],stage:'text_waiting'};
  const c={activatedAt:base-1,paidFallback:false,supadataApproved:true,supadataOrganizationId:'org',
    supadataRollingBudget:true,supadataCycleLimit:90,supadataDailyLimit:6,vidiqApproved:true,speech:{enabled:true}};
  const log=[],snapshots=[];
  const record=(name,result)=>async()=>{log.push(name);return result;};
  const options={s,r,c,save:async()=>snapshots.push(structuredClone(r)),verifyDiscoveredVideo:async()=>video,
    publicCaptions:{script:record('script',unavailable),direct:record('direct',unavailable)},
    supadata:{balance:async()=>({organizationId:'org',maximum:100,remaining:80}),get:record('native',unavailable)},
    captions:{balance:async()=>({type:'limited',maxRenewableCredits:150,renewableCredits:100,renewableResetsAt:new Date(base+30*24*H).toISOString()}),get:record('vidiq',unavailable)},
    speech:{run:record('speech',good)}};
  const run=hours=>{const now=base+hours*H;return collectCaptions({...options,now,clock:()=>now,deadlineAt:now+150000});};
  return {r,s,options,log,record,run,snapshots};
}

test('free checks precede timed providers and the first complete script is durable',async()=>{
  const x=setup();
  for(const h of [0,.25,.5,1,2,3,6,12])await x.run(h);
  const free=['script','direct'];
  assert.deepEqual(x.log,[...free,...free,...free,'native',...free,'vidiq',...free,'speech']);
  assert.equal(x.s.supadata.used,1);assert.equal(x.s.vidiq.used,5);
  assert.equal(x.r.stage,'text_summary');assert.ok(verifiedCaptionSource(x.r));
  assert.ok(x.snapshots.some(r=>r.stage==='supadata_inflight'&&r.capture.nativeClosed));
  assert.ok(x.snapshots.some(r=>r.stage==='vidiq_inflight'&&r.capture.vidiqClosed));
  x.r.transcript[0].text='변경';assert.equal(verifiedCaptionSource(x.r),false);
  delete x.r.transcript;assert.ok(verifiedCaptionSource(x.r));
  x.r.video.id='testVideo02';assert.equal(verifiedCaptionSource(x.r),false);
});
test('a submitted job is polled, not purchased again',async()=>{
  const x=setup(),queued={status:'pending',jobId:'job1'};
  x.options.supadata.get=x.record('start',queued);
  x.options.supadata.poll=x.record('poll',queued);
  await x.run(1);await x.run(1.5);
  x.options.supadata.poll=async id=>{assert.equal(id,'job1');return good;};
  await x.run(2);
  assert.deepEqual(x.log,['script','direct','start','poll']);
  assert.equal(x.r.source.method,'supadata_native');assert.equal(x.s.supadata.used,1);
  assert.equal(x.r.capture.jobId,undefined);
});
test('failed or chargeable requests do not repeat even on later days',async()=>{
  const x=setup();
  x.options.speech=undefined;
  x.options.supadata.get=x.record('native',{...unavailable,billed:1,httpStatus:206});
  x.options.captions.get=async()=>{x.log.push('vidiq');throw Error('timeout');};
  for(const h of [0,.5,1,3,6,12,24,48,72,96,120,144,168])await x.run(h);
  for(const key of ['native','vidiq'])assert.equal(x.log.filter(l=>l===key).length,1);
  assert.equal(x.log.filter(l=>l==='script').length,13);
  assert.equal(captionDue(x.r,base+169*H),false);
});
test('late discovery moves a missed retry to one last slot without reopening provider claims',async()=>{
  const x=setup();
  x.r.video.publishedAt=base+5*60000;
  x.r.firstSeen=base+75*H;
  x.options.speech=undefined;
  await x.run(147); // firstSeen + 72 h; the normal next attempt would be at hour 171.
  const slot=base+156.5*H;
  assert.equal(x.r.capture.nextAt,slot);
  assert.equal(effectiveCaptionNextAt(x.r),slot);
  assert.equal(captionDue(x.r,slot-2*60000),false);
  await x.run(156.5);
  assert.equal(effectiveCaptionNextAt(x.r),null);
  for(const h of [156.5,157,163,168,171])await x.run(h);
  assert.deepEqual(x.log,['script','direct','native','vidiq','script','direct']);
  assert.equal(x.s.supadata.used,1);
  assert.equal(x.s.vidiq.used,5);
});
test('already persisted retries can recover before expiry, never after the seven-day cutoff',async()=>{
  const x=setup();
  x.r.firstSeen=base+75*H;
  x.r.capture={lastAt:base+147*H,nextAt:base+171*H};
  const before=structuredClone(x.r);
  assert.equal(effectiveCaptionNextAt(x.r),base+156*H);
  assert.equal(captionDue(x.r,base+156*H),true);
  assert.equal(captionDue(x.r,base+168*H+1),false);
  assert.deepEqual(x.r,before);
  x.options.publicCaptions.script=x.record('script',good);
  await x.run(158);
  assert.deepEqual(x.log,['script']);
  assert.equal(x.r.stage,'text_summary');
  assert.ok(verifiedCaptionSource(x.r));
});
test('a pending poll retains its own slot and cannot be pulled ahead of the provider',()=>{
  for(const provider of ['native','speech']){
    const {r}=setup();
    r.capture={lastAt:base+147*H,nextAt:base+160*H};
    if(provider==='native')r.capture.jobId='job1';
    else r.speech={status:'pending',jobId:'job2'};
    assert.equal(effectiveCaptionNextAt(r),base+160*H);
    assert.equal(captionDue(r,base+156*H),false);
    assert.equal(captionDue(r,base+160*H),true);
    r.capture.nextAt=base+169*H;
    assert.equal(captionDue(r,base+160*H),false);
  }
});
test('only confirmed free retries can release a native reservation, with a ceiling',async()=>{
  const x=setup();
  x.options.supadata.get=x.record('native',{...unavailable,billed:0});
  x.options.speech=undefined;
  for(const h of [1,3,6,12,24])await x.run(h);
  assert.equal(x.log.filter(l=>l==='native').length,3);
  assert.equal(x.s.supadata.used,0);assert.ok(x.r.capture.nativeClosed);
});
test('truncated transcripts and exhausted quotas preserve recovery through free sources',async()=>{
  const x=setup();
  x.options.publicCaptions.script=async()=>({...good,segments:good.segments.slice(0,5)});
  x.options.supadata.balance=async()=>({organizationId:'org',maximum:100,remaining:0});
  x.options.captions.balance=async()=>{throw Error('no quota');};
  await x.run(3);
  assert.equal(x.r.stage,'text_waiting');assert.equal(x.r.transcript,undefined);
  x.options.publicCaptions.direct=x.record('recovered',good);
  await x.run(6);assert.deepEqual(x.log,['direct','recovered']);
  assert.equal(x.r.source.method,'direct_caption');
});
test('failure to persist before a request prevents calling that provider',async()=>{
  const x=setup();x.options.save=async()=>{throw Error('lost lock');};
  await assert.rejects(x.run(1),/lost lock/);
  assert.deepEqual(x.log,['script','direct']);
});

test('exhausted daily limits still allow public recovery and retry on the first KST reset',async()=>{
  const x=setup();
  const day='2026-12-22';
  x.s.supadata={mode:'rolling',days:{[day]:6},used:6};
  x.s.vidiq={days:{[day]:5},cycle:new Date(base+30*24*H).toISOString(),used:5,shadowRemaining:90};
  x.options.speech=undefined;
  x.options.supadata.balance=x.options.captions.balance=x.record('unexpected_balance');
  x.options.publicCaptions.script=x.record('script',{...unavailable,reason:'secret_text'});
  x.options.publicCaptions.direct=x.record('direct',{...unavailable,reason:'track_unavailable'});
  await x.run(12);
  assert.deepEqual(x.log,['script','direct']);
  assert.equal(x.r.capture.nextAt,base+15*H);
  assert.equal(x.r.capture.scriptFailure,'public_unavailable');
  assert.equal(x.r.capture.directFailure,'track_unavailable');
  assert.doesNotMatch(JSON.stringify(x.snapshots),/secret_text/);
  await x.run(14.5);
  x.options.supadata.balance=async()=>({organizationId:'org',maximum:100,remaining:80});
  x.options.supadata.get=x.record('native',good);
  await x.run(15);
  assert.deepEqual(x.log,['script','direct','script','direct','native']);
  assert.equal(x.s.supadata.days['2026-12-23'],1);
  assert.equal(x.r.stage,'text_summary');
});
test('rate limiting allows only two extra free slots before existing providers',async()=>{
  const x=setup();
  x.options.publicCaptions.direct=x.record('direct',{status:'unavailable',reason:'public_rate_limited'});
  await x.run(1); await x.run(1.5);
  assert.equal(x.r.capture.nextAt,base+2*H);
  assert.equal(x.s.supadata,undefined);
  await x.run(2);
  assert.equal(x.s.supadata.used,1);
});

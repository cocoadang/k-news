import test from 'node:test';
import assert from 'node:assert/strict';
import {PROGRAMMES} from './programmes.mjs';
import {canStartFastPilot,FAST_PILOT_MAX_MS,FAST_WORKER_MS,parseFastPilotDeadline,wallstreetConfig} from './config.mjs';
import {emptyState} from './core.mjs';
import {lunaSummarizer} from './lunaSummary.mjs';
import {verifyDiscoveredVideo} from './uploadsDiscovery.mjs';
import {registerWallstreetRoutes} from './runtime.mjs';
import {createTextRuntime} from './textRuntime.mjs';

const now0=Date.parse('2026-12-20T05:10:00Z');
const p=PROGRAMMES.find(x=>x.id==='wisdomtooth');
const makeVideo=(id,publishedAt,extra={})=>({id,title:'검증 대상 일반 영상',description:'',publisher:p.name,
 channelId:p.channelId,publishedAt,durationSeconds:600,status:'completed',visibility:'public',isShort:false,isRebroadcast:false,...extra});

test('optional fast job uses a separate authentication gate and invalidates the public cache only after a public publication',async()=>{
 const app={get(){},post(path,...f){this[path]=f;}},job=()=>{},calls=[];
 registerWallstreetRoutes(app,{verifyAdmin:()=>{},verifyJob:()=>{},verifyFastJob:job,onRunFinished:()=>calls.push('cache'),
  runtime:{fastLaneClockMatches:v=>v==='approved-clock',run:async o=>{calls.push(o);return {published:calls.length===2?1:0};}}});
 const [seen,handler]=app['/api/jobs/youtube-fast'];assert.equal(seen,job);
 const response={locals:{fastJob:{probe:false,runId:'123'}},setHeader(){},json(){},status(){return this;}};
 await handler({},response);
 await handler({get:()=> 'approved-clock'},response);await handler({get:()=> 'approved-clock'},response);
 assert.deepEqual(calls,[{fastLane:true,fastRunId:'123'},{fastLane:true,fastRunId:'123'},'cache']);
});

test('fast lane preserves the normal slot, retains caption-pending rows, rejects nonregular or wrong-channel metadata, and summarizes only the newest ready UI caption',async()=>{
 let now=now0, state=emptyState(), fetches=0, confirms=0;const summaries=[];
 const c={...wallstreetConfig,enabled:true,fastLaneEnabled:true,fastPilotEndsAt:now0+FAST_PILOT_MAX_MS,activatedAt:now0-86400000,
  summaryProtocol:'legacy',deliveryApproved:true,summaryApproved:true,combinedTokenCapVerified:true};
 const ids={pending:'testPending',short:'testShort01',members:'testMember1',wrong:'testWrong01',
  newer:'testNewest1',older:'testOlder01',archive:'testArchive'};
 const transcript=[{start:5,text:'첫 번째 출연자 발언입니다.'},{start:40,text:'두 번째 출연자 발언입니다.'},{start:75,text:'세 번째 출연자 발언입니다.'}];
 const row=(id,publishedAt)=>({video:makeVideo(id,publishedAt),programmes:[p.id],stage:'text_summary',firstSeen:publishedAt,
  recipient:c.recipient,transcript,source:{method:'youtube_ui',videoId:id,sha256:'a'.repeat(64)}});
 state.text={coverage:{},lastScheduledSlot:'previous-slot'};
 state.videos[ids.older]=row(ids.older,now-120000);
 state.videos[ids.newer]=row(ids.newer,now-60000);
 state.videos[ids.archive]=row(ids.archive,now-4*86400000);
 const dependencies={clock:()=>now,config:c,
  store:{exclusive:async fn=>fn(state,async()=>{confirms++;})},
  verifyDiscoveredVideo:async (video,at,recovery,strict)=>{assert.equal(at,now);assert.equal(recovery,false);assert.equal(strict,true);return video.id==='testMetaBad'?null:video;},
  reconciliationDiscovery:{list:async()=>{throw Error('fast mode must not run reconciliation');}},
  telegram:{send:async()=>{throw Error('fast UI lane must not send Telegram');}},
  discovery:{list:async channel=>{fetches++;return channel===p.channelId?[makeVideo(ids.pending,now-1000),
      makeVideo(ids.short,now-1000,{isShort:true}),makeVideo(ids.members,now-1000,{visibility:'members'}),
      makeVideo(ids.wrong,now-1000,{channelId:PROGRAMMES[0].channelId})]:[];}},
  summarizer:{summarize:async ({video,deadlineAt})=>{assert.equal(deadlineAt,now+150_000);summaries.push(video.id);return {items:transcript.map(({text},segment)=>({text,quote:text,segment,kind:'outlook',speaker:'host'}))};}}};
 const runtime=()=>createTextRuntime(dependencies);
 const first=await runtime().run({fastLane:true,fastRunId:'1234'});
 assert.equal(first.discovered,1);assert.equal(first.transcriptPending,1);assert.equal(first.published,1);
 assert.equal(state.videos[ids.pending].stage,'text_waiting');
 assert.equal(state.videos[ids.newer].stage,'sent');
 assert.equal(state.videos[ids.older].stage,'text_summary');
 assert.equal(state.videos[ids.archive].stage,'text_summary');
 assert.equal(state.text.lastScheduledSlot,'previous-slot');
 assert.equal(state.text.reconciliation,undefined);assert.ok(confirms>=3);
 for(const id of [ids.short,ids.members,ids.wrong])assert.equal(state.videos[id],undefined);
 assert.equal(first.status,'fast_lane_processed');
 const before=fetches;assert.equal((await runtime().run({fastLane:true})).status,'fast_lane_throttled');assert.equal(fetches,before);
 state.videos.testMetaBad=row('testMetaBad',now-90000);
 now+=15*60_000;
 assert.equal((await runtime().run({fastLane:true,fastRunId:'1234'})).status,'fast_run_already_recorded');
 const second=await runtime().run({fastLane:true});assert.equal(second.discovered,0);assert.equal(second.metadataHeld,1);assert.equal(second.published,0);
 now+=15*60_000;
 const third=await runtime().run({fastLane:true});assert.equal(third.published,1);
 assert.equal(state.videos.testMetaBad.stage,'text_summary');assert.equal(state.videos.testMetaBad.fastMetadata.status,'held');
 assert.deepEqual(summaries,[ids.newer,ids.older]);assert.equal(state.videos[ids.pending].stage,'text_waiting');
 assert.equal((await createTextRuntime({...dependencies,config:{...c,fastLaneEnabled:false}}).run({fastLane:true})).status,'fast_lane_disabled');
});

test('expired fast worker deadline does not call the paid provider or reserve a stage',async()=>{
 let attempts=0;
 const adapter=lunaSummarizer({approved:true,client:{
   estimateInputTokens:()=>1000,generate:async()=>{attempts++;throw Error('unexpected');}
 }});
 const segments=Array.from({length:6},(_,i)=>({start:i*55,text:'검증 대상의 첫 번째 발표 내용과 전망입니다. '.repeat(3)}));
 const checkpoint={};
 await assert.rejects(adapter.summarize({segments,video:{title:'시험 영상'},maxCostMicros:30_000,checkpoint,deadlineAt:Date.now()-1}),/luna_fast_deadline/);
 assert.equal(attempts,0);assert.deepEqual(checkpoint.entries,{});
});

test('independent regular check rejects completed YouTube livestream archives',async()=>{
 const video=makeVideo('testLiveArc',now0-180000);
 const item={id:video.id,snippet:{channelId:video.channelId,title:video.title,publishedAt:new Date(video.publishedAt).toISOString(),liveBroadcastContent:'none'},
   contentDetails:{duration:'PT10M'},status:{privacyStatus:'public'},
   liveStreamingDetails:{actualStartTime:new Date(now0-1000000).toISOString(),actualEndTime:new Date(now0-300000).toISOString()}};
 const deps={now:now0,apiKey:'test-only',fetcher:async()=>Response.json({items:[item]})};
 assert.ok(await verifyDiscoveredVideo(video,deps));
 assert.equal(await verifyDiscoveredVideo(video,{...deps,strictRegular:true}),null);
 delete item.liveStreamingDetails;
 assert.equal((await verifyDiscoveredVideo(video,{...deps,strictRegular:true})).id,video.id);
});

test('48h pilot rejects missing, invalid, overlong and expiring allocations without a store or provider call',async()=>{
 const end=now0+FAST_PILOT_MAX_MS;
 assert.equal(parseFastPilotDeadline(String(end)),end);
 for(const value of [undefined,'',String(end)+'x','9999999999999999'])assert.equal(parseFastPilotDeadline(value),null);
 assert.equal(canStartFastPilot(end,now0),true);
 assert.equal(canStartFastPilot(end,now0-1),false);
 assert.equal(canStartFastPilot(end,end-FAST_WORKER_MS),true);
 assert.equal(canStartFastPilot(end,end-FAST_WORKER_MS+1),false);
 for(const deadline of [null,NaN,now0-1,now0+FAST_PILOT_MAX_MS+1]){
  const r=createTextRuntime({clock:()=>now0,config:{...wallstreetConfig,enabled:true,fastLaneEnabled:true,fastPilotEndsAt:deadline},
   store:{exclusive(){assert.fail('must not claim a lock');}},
   discovery:{list(){assert.fail('must not call YouTube');}}});
  assert.equal((await r.run({fastLane:true})).status,'fast_pilot_window_closed');
 }
});

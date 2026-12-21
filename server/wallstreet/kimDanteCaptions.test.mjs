import test from 'node:test';
import assert from 'node:assert/strict';
import {createTextRuntime,TEXT_PROJECT} from './textRuntime.mjs';
import {publicSummaryLibrary} from './library.mjs';
import {PUBLIC_CHANNEL_ID} from './publicChannel.mjs';
import {reviewedVideoIds} from './reviewedVideoLibrary.mjs';
import {INVESTING_CHANNELS} from './programmes.mjs';

const DAY=86400000, now=Date.parse('2026-12-22T09:00:00+09:00');
const channelId=INVESTING_CHANNELS.find(p=>p.id==='kimdante').channelId;
const video={id:'kimDante001',title:'미국 주식의 변화',description:'',channelId,
  publishedAt:now-3*DAY,durationSeconds:1140,isShort:false,isRebroadcast:false,
  visibility:'public',status:'completed',discoveryMethod:'youtube_uploads_api'};
const segments=Array.from({length:20},(_,i)=>({start:i*60,text:'수요 증가'}));
const success={status:'ok',segments};
const balance={organizationId:'org',maximum:100,remaining:80};
const result={items:[0,1,2].map(segment=>({text:'수요 증가',kind:'outlook',speaker:'출연자',segment,quote:'수요 증가'}))};

function setup(episodes=[video]){
  const state={version:1,videos:{},budgets:{}},calls={get:[],summary:[],telegram:0,verify:[]};
  let time=now;
  const deps={
    clock:()=>time,
    config:{enabled:true,projectId:TEXT_PROJECT,paidFallback:false,activatedAt:now-45*DAY,
      recipient:PUBLIC_CHANNEL_ID,deliveryApproved:true,deliveryMode:'immediate',
      dailyCheckTimes:['03:00','09:00','15:00','21:00'],summaryApproved:true,combinedTokenCapVerified:true,
      summaryReservationMicros:100,dailySummaryMicros:500,monthlySummaryMicros:5000,
      kimDanteNativeCaptions:true,supadataApproved:true,supadataOrganizationId:'org',
      supadataRollingBudget:true,supadataCycleLimit:90,supadataDailyLimit:6},
    store:{exclusive:async fn=>fn(state,async()=>{})},
    discovery:{list:async()=>[]},
    reconciliationDiscovery:{list:async channel=>episodes.filter(v=>v.channelId===channel)},
    verifyDiscoveredVideo:async(v,at,late,strict)=>{
      calls.verify.push([v.id,late,strict]);return episodes.find(e=>e.id===v.id);
    },
    supadata:{balance:async()=>balance,get:async (id,{lang})=>{
      calls.get.push([id,lang,state.videos[id].stage]);return success;
    }},
    summarizer:{summarize:async({video})=>{calls.summary.push(video.id);return result;}},
    telegram:{send:async()=>{calls.telegram++;return {status:'sent',messageId:'1'};}},
  };
  return {state,calls,deps,run:()=>createTextRuntime(deps).run(),next:()=>{time+=6*3600000;}};
}

test('seven-day reconciliation recovers a verified Dante upload once, web-only, without raw captions',async()=>{
  const x=setup();
  await x.run();await x.run();x.next();await x.run();
  assert.deepEqual(x.calls.verify,[[video.id,false,true]]);
  assert.deepEqual(x.calls.get,[[video.id,'ko','supadata_inflight']]);
  assert.deepEqual(x.calls.summary,[video.id]);assert.equal(x.calls.telegram,0);
  const r=x.state.videos[video.id];
  assert.equal(r.stage,'sent');assert.ok(r.parts.every(p=>p.webOnly));
  assert.equal(x.state.supadata.used,1);
  delete r.transcript;
  const output=publicSummaryLibrary(x.state).videos;
  assert.equal(output[0].id,video.id);assert.equal(output[0].source,'automatic');
  assert.ok(!('transcript' in output[0]));
  r.source.videoId='kimDante002';
  assert.equal(publicSummaryLibrary(x.state).videos.length,0);
});

test('native captions stay off for reviewed, excluded, unverified and non-regular uploads',async()=>{
  for(const metadata of [null,{...video,channelId:'wrong'},{...video,id:'kimDante002'},
    {...video,durationSeconds:180},{...video,isShort:true},{...video,status:'live'},
    {...video,title:'생방송'},{...video,visibility:'private'},{...video,publishedAt:now-8*DAY}]){
    const x=setup();x.deps.verifyDiscoveredVideo=async()=>metadata;
    await x.run();assert.equal(x.calls.get.length,0);assert.equal(x.calls.summary.length,0);
  }
  const x=setup([{...video,id:reviewedVideoIds[0]},video]);x.deps.config.excludedVideoIds=[video.id];
  await x.run();assert.equal(x.calls.verify.length,0);
});

test('ineligible metadata cannot starve the next regular upload, one transcript per run',async()=>{
  const videos=[video,{...video,id:'kimDante002',publishedAt:now-2000},{...video,id:'kimDante003',publishedAt:now-1000}];
  const x=setup(videos);x.deps.verifyDiscoveredVideo=async v=>v.id==='kimDante003'?null:v;
  await x.run();assert.deepEqual(x.calls.summary,['kimDante002']);
  x.next();await x.run();assert.deepEqual(x.calls.summary,['kimDante002',video.id]);
});

test('only a definite uncharged pending response retries, with an upper bound',async()=>{
  for(const succeed of [true,false]){
    const x=setup();let requests=0;
    x.deps.supadata.get=async()=>++requests===2&&succeed?success:{status:'pending'};
    await x.run();await x.run();assert.equal(x.state.supadata.used,0);assert.equal(requests,1);
    for(let n=0;n<4;n++){x.next();await x.run();}
    assert.equal(requests,succeed?2:3);assert.equal(x.calls.summary.length,succeed?1:0);
    assert.equal(x.state.supadata.used,succeed?1:0);
  }
});

test('ambiguous, charged and incomplete outcomes do not replay and leave UI import available',async()=>{
  for(const issue of ['timeout','charged','partial']){
    const x=setup();let requests=0;
    x.deps.supadata.balance=async()=>issue==='charged'&&requests?{...balance,remaining:79}:balance;
    x.deps.supadata.get=async()=>{
      requests++;
      if(issue==='timeout')throw Error('timeout');
      return issue==='charged'?{status:'unavailable'}:{status:'ok',segments:segments.slice(0,10)};
    };
    await x.run();x.next();await x.run();assert.equal(requests,1);assert.equal(x.state.supadata.used,1);
    assert.equal(x.calls.summary.length,0);assert.equal(publicSummaryLibrary(x.state).videos.length,0);
    const text=['YouTube transcript','Video ID: '+video.id,...segments.map((s,i)=>'['+i+':00] '+s.text)].join('\n');
    const input={videoId:video.id,text,provenance:{method:'youtube_ui',videoId:video.id}};
    assert.equal((await createTextRuntime(x.deps).importTranscript(input)).status,'imported');
    x.next();await x.run();assert.equal(requests,1);assert.equal(x.calls.summary.length,1);
  }
});

test('Dante leaves shared headroom and resumes after KST rollover without resetting other usage',async()=>{
  for(const [date,count] of [['2026-12-22',3],['2026-12-15',83]]){
    const x=setup();x.state.supadata={mode:'rolling',days:{[date]:count},used:count};
    await x.run();assert.equal(x.calls.get.length,0);assert.equal(x.state.supadata.used,count);
    for(let i=0;i<3;i++)x.next();
    await x.run();assert.equal(x.calls.get.length,count===3?1:0);
    assert.equal(x.state.supadata.days[date],count);
  }
  const x=setup();x.deps.supadata.balance=async()=>({...balance,remaining:7});
  await x.run();assert.equal(x.calls.get.length,0);
});

test('a newly discovered RSS upload is verified before recovery and never recharged after a lost worker',async()=>{
  const v={...video,publishedAt:now-3600000};
  const x=setup([v]);
  x.deps.reconciliationDiscovery=null;
  x.deps.discovery={list:async id=>id===channelId?[{...v,discoveryMethod:'official_rss',status:'awaiting_native_captions',isShort:null,durationSeconds:null}]:[]};
  await x.run();
  assert.deepEqual(x.calls.summary,[video.id]);
  assert.equal(x.state.videos[video.id].video.durationSeconds,v.durationSeconds);
  const y=setup([v]);
  y.state.videos[v.id]={video:v,programmes:['kimdante'],recipient:PUBLIC_CHANNEL_ID,stage:'supadata_inflight',firstSeen:now-1000,danteClosed:true,danteAttempts:1};
  await y.run();y.next();await y.run();
  assert.equal(y.state.videos[v.id].hold,'caption_outcome_unknown_no_retry');
  assert.equal(y.calls.get.length,0);
});

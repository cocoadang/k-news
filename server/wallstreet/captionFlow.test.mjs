import test from 'node:test';
import assert from 'node:assert/strict';
import {createTextRuntime,TEXT_PROJECT} from './textRuntime.mjs';
import {publicSummaryLibrary} from './library.mjs';
import {PUBLIC_CHANNEL_ID} from './publicChannel.mjs';
import {PROGRAMMES,usesYouTubeUiCaptions} from './programmes.mjs';

const HOUR=3600000;
const START=Date.parse('2026-12-22T09:00:00+09:00');
const segments=Array.from({length:20},(_,i)=>({start:i*60,text:'조사한 수요가 늘어났다 '+i}));
const captions={status:'ok',segments};
const unavailable={status:'unavailable'};
const result={items:[0,1,2].map(segment=>({
  text:segments[segment].text,kind:'outlook',speaker:'출연자',segment,quote:segments[segment].text,
}))};
function episode(programme='economyreader',index=0) {
  const title={wallstreet:'월가 뉴스레터',bullbear:'홍장원의 불앤베어',crypto:'크립토 PLUS'}[programme] || '시장 전망';
  return {id:'flowTest'+String(index).padStart(3,'0'),channelId:PROGRAMMES.find(p=>p.id===programme).channelId,
    title,description:'',publishedAt:START-300000,durationSeconds:1200,isShort:false,isRebroadcast:false,
    visibility:'public',status:'completed',discoveryMethod:'youtube_uploads_api'};
}

// Every run starts a fresh worker from the last durable save. A mutation of an
// in-memory row is insufficient to pass the restart and deduplication checks.
function harness(uploads=[episode()]) {
  let time=START,state={version:1,videos:{},budgets:{}};
  const calls={discovery:0,reconciliation:0,verify:[],script:[],direct:[],billable:[],summary:[],telegram:0,ceo:0};
  const saved=[];
  const paid=name=>async()=>{calls.billable.push(name);throw Error('unexpected_external_request');};
  const deps={
    clock:()=>time,
    config:{enabled:true,projectId:TEXT_PROJECT,paidFallback:false,activatedAt:START-45*24*HOUR,
      recipient:PUBLIC_CHANNEL_ID,deliveryApproved:true,deliveryMode:'immediate',
      dailyCheckTimes:['03:00','09:00','15:00','21:00'],summaryApproved:true,combinedTokenCapVerified:true,
      summaryReservationMicros:100,dailySummaryMicros:2000,monthlySummaryMicros:5000,
      captionPipeline:true,speech:{enabled:true},vidiqApproved:true,supadataApproved:true,
      supadataOrganizationId:'org',supadataRollingBudget:true,supadataCycleLimit:90,supadataDailyLimit:6},
    store:{exclusive:async fn=>{
      const working=structuredClone(state);
      return fn(working,async()=>{state=structuredClone(working);saved.push(state);});
    }},
    discovery:{list:async channel=>{calls.discovery++;return uploads.filter(v=>v.channelId===channel);}},
    reconciliationDiscovery:{list:async channel=>{calls.reconciliation++;return uploads.filter(v=>v.channelId===channel);}},
    verifyDiscoveredVideo:async v=>{calls.verify.push(v.id);return uploads.find(u=>u.id===v.id);},
    publicCaptions:{
      script:async v=>{calls.script.push(v.id);return captions;},
      direct:async v=>{calls.direct.push(v.id);return captions;},
    },
    captions:{balance:paid('vidiq.balance'),get:paid('vidiq.get')},
    supadata:{balance:paid('supadata.balance'),get:paid('supadata.get')},
    speech:{run:paid('speech')},
    summarizer:{summarize:async({video})=>{calls.summary.push(video.id);return result;}},
    telegram:{send:async()=>{calls.telegram++;return {status:'sent',messageId:'1'};}},
    ceoDiscovery:{list:async()=>{calls.ceo++;return [];}},
  };
  return {deps,calls,saved,get state(){return state;},at:hours=>{time=START+hours*HOUR;},
    regular:()=>createTextRuntime(deps).run(),retry:()=>createTextRuntime(deps).run({retryOnly:true})};
}

for (const {id} of PROGRAMMES) {
  test('shared caption flow publishes '+id+' exactly once using a free script',async()=>{
    const v=episode(id),x=harness([v]);
    await x.regular();
    await x.regular();
    x.at(0.5);await x.retry();
    x.at(6);await x.regular();
    assert.deepEqual(x.calls.script,[v.id]);
    assert.deepEqual(x.calls.direct,[]);
    assert.deepEqual(x.calls.billable,[]);
    assert.deepEqual(x.calls.summary,[v.id]);
    const row=x.state.videos[v.id];
    assert.deepEqual(row.transcript,segments);
    assert.equal(row.stage,'sent');
    assert.equal(x.calls.telegram,usesYouTubeUiCaptions(id)?0:1);
    if (usesYouTubeUiCaptions(id)) assert.ok(row.parts.every(p=>p.webOnly));
    const videos=publicSummaryLibrary(x.state).videos;
    assert.equal(videos.length,1);
    assert.deepEqual(videos[0].programmes,[id]);
    assert.equal(videos[0].id,v.id);
    assert.ok(!('transcript' in videos[0]));
  });
}

test('a half-hour retry fetches only due work, stores captions before summarizing and deduplicates the slot',async()=>{
  const v=episode(), x=harness([v]);
  const {calls}=x;
  x.deps.publicCaptions.script=async video=>{calls.script.push(video.id);return unavailable;};
  x.deps.publicCaptions.direct=async video=>{calls.direct.push(video.id);return calls.direct.length===1?unavailable:captions;};
  await x.regular();
  assert.equal(x.state.videos[v.id].stage,'text_waiting');
  assert.deepEqual(calls.summary,[]);
  const listCalls=[calls.discovery,calls.reconciliation];
  x.at(0.5);await x.retry();await x.retry();
  x.at(1);await x.retry();
  assert.deepEqual(calls.script,[v.id,v.id]);
  assert.deepEqual(calls.direct,[v.id,v.id]);
  assert.deepEqual([calls.discovery,calls.reconciliation],listCalls);
  assert.equal(calls.ceo,0);
  assert.deepEqual(calls.billable,[]);
  assert.equal(calls.telegram,0);
  assert.deepEqual(calls.summary,[v.id]);
  assert.ok(x.saved.some(s=>s.videos[v.id]?.transcript && !s.videos[v.id].parts));
  assert.deepEqual(x.state.videos[v.id].transcript,segments);
  assert.equal(publicSummaryLibrary(x.state).videos[0].id,v.id);
});

test('failed identity and regular-video checks never call a transcript, speech, summary or delivery provider',async()=>{
  const v=episode();
  for (const metadata of [null,{...v,channelId:'wrong'},{...v,id:'badVideo123'},{...v,isShort:true},
    {...v,status:'live'},{...v,visibility:'private'}]) {
    const x=harness([v]);
    x.deps.verifyDiscoveredVideo=async()=>metadata;
    await x.regular();
    x.at(0.5);await x.retry();
    assert.deepEqual(x.calls.script,[]);
    assert.deepEqual(x.calls.direct,[]);
    assert.deepEqual(x.calls.billable,[]);
    assert.deepEqual(x.calls.summary,[]);
    assert.equal(x.calls.telegram,0);
    assert.equal(publicSummaryLibrary(x.state).videos.length,0);
  }
});

test('restart with a stored transcript and exhausted summary budget never refetches the captions',async()=>{
  const v=episode(),x=harness([v]);
  x.deps.config.dailySummaryMicros=50;
  await x.regular();
  assert.deepEqual(x.calls.script,[v.id]);
  assert.deepEqual(x.state.videos[v.id].transcript,segments);
  assert.deepEqual(x.calls.summary,[]);
  x.deps.config.dailySummaryMicros=2000;
  x.at(6);await x.regular();
  x.at(12);await x.regular();
  assert.deepEqual(x.calls.summary,[v.id]);
  assert.deepEqual(x.calls.script,[v.id]);
  assert.deepEqual(x.calls.billable,[]);
  assert.equal(x.calls.telegram,0);
});

test('retry clock never sends Telegram for the newsletter, even with a queued digest ready',async()=>{
  const v=episode('wallstreet'),x=harness([v]);
  x.deps.publicCaptions.script=async video=>{x.calls.script.push(video.id);return x.calls.script.length===1?unavailable:captions;};
  x.deps.publicCaptions.direct=async()=>unavailable;
  await x.regular();
  x.at(0.5);await x.retry();await x.retry();
  x.at(1);await x.retry();
  assert.equal(x.calls.telegram,0);
  assert.deepEqual(x.calls.summary,[v.id]);
  x.at(6);await x.regular();
  x.at(12);await x.regular();
  assert.equal(x.calls.telegram,1);
  assert.deepEqual(x.calls.summary,[v.id]);
});

test('uncertain Supadata and vidIQ calls are never replayed after restart; free recovery remains eligible',async()=>{
  const v=episode(),x=harness([v]);
  const {calls}=x;
  x.deps.publicCaptions.script=async()=>unavailable;
  x.deps.publicCaptions.direct=async()=>unavailable;
  x.deps.supadata.balance=async()=>({organizationId:'org',maximum:100,remaining:85});
  x.deps.captions.balance=async()=>({type:'limited',maxRenewableCredits:150,renewableCredits:110,
    renewableResetsAt:new Date(START+7*24*HOUR).toISOString()});
  x.deps.speech.run=async({r,save})=>{
    calls.billable.push('speech');
    r.speech={status:'closed'};await save();return unavailable;
  };
  await x.regular();
  x.at(0.5);await x.retry();
  assert.deepEqual(calls.billable,[]);
  x.at(1);await x.retry();await x.retry();
  assert.deepEqual(calls.billable,['supadata.get']);
  x.at(3);await x.retry();
  assert.deepEqual(calls.billable,['supadata.get','vidiq.get']);
  x.at(6);await x.regular();await x.regular();
  assert.deepEqual(calls.billable,['supadata.get','vidiq.get','speech']);
  x.deps.publicCaptions.script=async()=>captions;
  x.at(12);await x.regular();
  x.at(24);await x.regular();
  assert.deepEqual(calls.billable,['supadata.get','vidiq.get','speech']);
  assert.deepEqual(calls.summary,[v.id]);
  assert.equal(calls.telegram,0);
  assert.equal(x.state.supadata.used,1);
  assert.equal(x.state.vidiq.used,5);
  assert.equal(publicSummaryLibrary(x.state).videos[0].id,v.id);
});

test('one retry slot caps due caption work at four and generation at three, even after restart',async()=>{
  const videos=Array.from({length:6},(_,i)=>episode('economyreader',i));
  const x=harness(videos);
  for (const v of videos) x.state.videos[v.id]={video:v,programmes:['economyreader'],stage:'text_waiting',
    firstSeen:START,recipient:PUBLIC_CHANNEL_ID,hold:'free_caption_wait'};
  x.at(0.5);await x.retry();await x.retry();
  assert.equal(x.calls.discovery,0);
  assert.equal(x.calls.reconciliation,0);
  assert.equal(x.calls.ceo,0);
  assert.equal(x.calls.telegram,0);
  assert.equal(x.calls.script.length,4);
  assert.equal(x.calls.summary.length,3);
  assert.equal(Object.values(x.state.videos).filter(r=>r.transcript).length,4);
  for(let k=2;k<=7;k++){x.at(k/2);await x.retry();}
  assert.equal(x.calls.script.length,6);
  assert.equal(x.calls.summary.length,6);
  assert.equal(new Set(x.calls.summary).size,6);
  assert.equal(publicSummaryLibrary(x.state).videos.length,6);
});

test('manual queue drains across signed dispatches without advancing the scheduler or spending twice',async()=>{
  const videos=Array.from({length:6},(_,i)=>episode('economyreader',i));
  const x=harness(videos);
  const ids=videos.slice(0,5).map(v=>v.id);
  x.deps.config.captionBackfill={until:START+12*HOUR,ids};
  for(const v of videos)x.state.videos[v.id]={video:v,programmes:['economyreader'],stage:'text_waiting',
    firstSeen:START,recipient:PUBLIC_CHANNEL_ID,capture:{nextAt:START+6*HOUR}};
  x.deps.publicCaptions={script:async()=>unavailable,direct:async()=>unavailable};
  const pulls=[];
  x.deps.transcriptApi={limit:91,get:async v=>{pulls.push(v.id);return captions;}};
  x.at(1);
  const run=dispatchId=>createTextRuntime(x.deps).run({retryOnly:true,dispatchId});
  assert.equal((await x.retry()).status,'caption_retry_idle');
  const first=await run(71);
  assert.equal(first.captures,4);
  assert.equal(first.published,3);
  assert.equal((await run(71)).status,'caption_retry_duplicate');
  assert.equal((await run(72)).published,2);
  assert.equal((await run(73)).status,'caption_retry_idle');
  assert.deepEqual(pulls,ids);
  assert.equal(x.state.text.lastCaptionRetrySlot,undefined);
  assert.equal(x.calls.telegram,0);
  assert.equal(x.calls.ceo,0);
  assert.equal(x.calls.discovery,0);
  assert.deepEqual(x.calls.billable,[]);
  assert.ok(ids.every(id=>x.state.videos[id].webOnly));
  assert.equal(x.state.videos[videos[5].id].stage,'text_waiting');
});

test('retry stops at the smaller remaining budget and does not begin a short-deadline call',async()=>{
  for(const guard of ['dailySummaryMicros','monthlySummaryMicros','deadline']){
    const videos=Array.from({length:3},(_,i)=>episode('economyreader',i)),x=harness(videos);
    for(const v of videos)x.state.videos[v.id]={video:v,programmes:['economyreader'],stage:'text_waiting',firstSeen:START,recipient:PUBLIC_CHANNEL_ID};
    if(guard==='deadline')x.deps.summarizer.summarize=async({video})=>{x.calls.summary.push(video.id);x.at(.52);return result;};
    else x.deps.config[guard]=150;
    x.at(.5);await x.retry();
    assert.equal(x.calls.summary.length,1,guard);
    assert.deepEqual(Object.values(x.state.budgets),[100,100]);
  }
});

test('six-hour normal run reconciles after first morning pass, holds ambiguous IDs and deduplicates published rows',async()=>{
 const v=episode('economyreader',41),later={...episode('economyreader',42),publishedAt:START+HOUR};
 const held='shortVid001',x=harness([v,later]);
 x.deps.discovery={list:async()=>[]};
 let current=START;
 x.deps.reconciliationDiscovery={list:async channel=>{
  const result=channel===v.channelId?[v,...(current>START?[later]:[])]:[];
  result.candidates=result.map(q=>({id:q.id,channelId:q.channelId,disposition:'regular_candidate',publishedAt:q.publishedAt}));
  if(channel===v.channelId)result.candidates.push({id:held,channelId:channel,disposition:'format_review_short_duration'});
  result.coverageComplete=channel!==v.channelId;
  return result;
 }};
 await x.regular();assert.equal(x.state.videos[held],undefined);assert.equal(publicSummaryLibrary(x.state).videos.length,1);
 x.at(6);current+=6*HOUR;await x.regular();
 assert.deepEqual(x.calls.summary,[v.id,later.id]);assert.equal(x.calls.telegram,0);assert.equal(x.state.text.reconciliationLedger.rows[held].status,'format_review_short_duration');
 assert.equal(x.state.text.reconciliation.publishedComplete,false);
 assert.equal(x.state.text.reconciliation.ledger.published,2);
 assert.equal(x.state.text.reconciliationLedger.rows[v.id].firstSeenAt,START);
});

test('failed metadata group does not starve never-attempted channels next existing slot',async()=>{
 const x=harness([]);x.deps.discovery={list:async()=>[]};let calls=[],limited=true,firstCalls=[];
 x.deps.reconciliationDiscovery={list:async channel=>{
  calls.push(channel);
  if(limited)throw Error('uploads_http_429');
  const r=[];r.candidates=[];r.coverageComplete=true;return r;
 }};
 await x.regular();firstCalls=[...calls];assert.equal(firstCalls.length,3);
 x.at(6);limited=false;calls=[];await x.regular();
 assert.equal(calls.length,new Set(PROGRAMMES.map(p=>p.channelId)).size);
 assert(calls.slice(0,3).every(channel=>!firstCalls.includes(channel)));
});
test('shared-channel unrelated programmes are review scope, not eligible missing summaries',async()=>{
 const v={...episode('wallstreet',57),title:'다른 뉴스 프로그램'};
 const x=harness([]);x.deps.discovery={list:async()=>[]};
 x.deps.reconciliationDiscovery={list:async channel=>{
  const r=channel===v.channelId?[v]:[];
  r.candidates=r.map(q=>({id:q.id,channelId:q.channelId,disposition:'regular_candidate',publishedAt:q.publishedAt}));r.coverageComplete=true;return r;
 }};
 await x.regular();assert.equal(x.state.videos[v.id],undefined);
 assert.equal(x.state.text.reconciliationLedger.rows[v.id].status,'programme_unmatched');
 assert.equal(x.state.text.reconciliation.ledger.eligiblePending,0);
 assert.equal(x.state.text.reconciliation.ledger.scopeUnmatched,1);
 assert.equal(x.calls.summary.length,0);
});
test('new candidate group is checkpointed with incomplete coverage before publication',async()=>{
 const v=episode('economyreader',71),x=harness([v]);x.deps.discovery={list:async()=>[]};
 x.deps.reconciliationDiscovery={list:async channel=>{
  const r=channel===v.channelId?[v]:[];
  r.candidates=r.map(q=>({id:q.id,channelId:q.channelId,disposition:'regular_candidate',publishedAt:q.publishedAt}));r.coverageComplete=true;return r;
 }};
 await x.regular();
 assert(x.saved.some(s=>s.text.reconciliation?.inProgress===true&&s.text.reconciliationLedger?.rows[v.id]?.status==='eligible'&&s.videos[v.id]?.stage==='text_waiting'));
 assert.equal(x.state.text.reconciliation.inProgress,undefined);
 assert.deepEqual(x.state.text.reconciliation.channels[v.channelId].candidates.map(v=>v.id),[v.id]);
 assert.equal(x.state.text.reconciliation.publishedComplete,true);
});

test('operator recovery accepts complete visible Korean timestamps for a waiting ID only and never sends',async()=>{
  const v=episode(),x=harness([v]);
  x.deps.publicCaptions.script=x.deps.publicCaptions.direct=async()=>({status:'unavailable',reason:'watch_restricted'});
  await x.regular();
  const runtime=createTextRuntime(x.deps);
  const request={kind:'youtube_ui_copy',videoId:v.id,provenance:{method:'youtube_ui',videoId:v.id},
    text:segments.map((s,i)=>i+':00'+(i%2?' ':'\n')+s.text).join('\n')};
  await assert.rejects(()=>runtime.importTranscript({...request,video:v}),/import_provenance/);
  await assert.rejects(()=>runtime.importTranscript({...request,text:request.text.slice(0,50)}));
  await assert.rejects(()=>runtime.importTranscript({...request,text:request.text+'\n20:00'}));
  assert.equal((await runtime.importTranscript(request)).status,'imported');
  assert.equal((await runtime.importTranscript(request)).status,'already_recorded');
  assert.deepEqual(x.state.videos[v.id].transcript,segments);
  assert.equal(x.state.videos[v.id].capture.directFailure,'watch_restricted');
  x.at(.5);await x.retry();
  assert.deepEqual(x.calls.summary,[v.id]);
  assert.equal(x.calls.telegram,0);
  assert.deepEqual(x.calls.billable,[]);
  assert.equal(x.state.videos[v.id].stage,'sent');
});

test('signed video-only recovery keeps the clock, prior trial charge and all other waiting IDs intact',async()=>{
  const v=episode('bullbear'),other=episode('bullbear',1),x=harness([v,other]);
  x.deps.config.captionBackfill={mode:'gemini_video',until:START+2*HOUR,ids:[v.id]};
  for(const video of [v,other])x.state.videos[video.id]={video,programmes:['bullbear'],stage:'text_waiting',
    firstSeen:START,recipient:PUBLIC_CHANNEL_ID,capture:{nextAt:START+3*HOUR,transcriptAt:START+HOUR/2,
      scriptFailure:'watch_restricted',directFailure:'watch_restricted'}};
  const ids=[];
  x.deps.geminiVideo={summarize:async()=>({status:'ok',message:'검증된 웹 요약'}),run:async({r,save,now})=>{ids.push(r.video.id);r.capture.geminiAt=now;await save();return captions;}};
  x.at(1);
  const run=dispatchId=>createTextRuntime(x.deps).run({retryOnly:true,dispatchId});
  assert.equal((await run(450)).published,1);
  assert.equal((await run(451)).status,'caption_retry_idle');
  assert.deepEqual(ids,[v.id]);
  assert.equal(x.state.videos[v.id].source.method,'gemini_video');
  assert.equal(x.state.videos[v.id].capture.transcriptAt,START+HOUR/2);
  assert.equal(x.state.videos[v.id].webOnly,true);
  assert.equal(x.state.videos[other.id].stage,'text_waiting');
  assert.equal(x.state.text.lastCaptionRetrySlot,undefined);
  assert.equal(x.calls.telegram,0);
  assert.deepEqual(x.calls.billable,[]);
});

test('resume Gemini next slot without summarizing partial results or taking extra credits',async()=>{
  for(const recovered of [false,true]){
    const v=episode(),x=harness([v]);
    x.deps.config.vidiqApproved=x.deps.config.supadataApproved=false;
    x.deps.publicCaptions={script:async()=>unavailable,direct:async()=>unavailable};
    let calls=0,freeSummaries=0;
    x.deps.geminiVideo={summarize:async()=>{freeSummaries++;return {status:'ok',message:'검증된 무료 요약'};},run:async({r})=>{
      if(++calls===1){r.capture.geminiProgress={parts:[segments.slice(0,10)]};return {status:'pending'};}
      assert.equal(r.capture.geminiProgress.parts.length,1);
      return captions;
    }};
    await x.regular();x.at(3);await x.retry();
    const r=x.state.videos[v.id];
    assert.equal(r.hold,'gemini_clip_pending');
    assert.equal(r.capture.nextAt,START+3.5*HOUR);
    assert.equal(r.transcript,undefined);assert.deepEqual(x.calls.summary,[]);
    if(recovered)x.deps.publicCaptions.script=async()=>captions;
    x.at(3.5);await x.retry();
    const done=x.state.videos[v.id];
    assert.equal(done.source.method,recovered?'public_script':'gemini_video');
    assert.equal(done.capture.geminiProgress,undefined);
    assert.deepEqual(x.calls.summary,recovered?[v.id]:[]);
    assert.equal(freeSummaries,recovered?0:1);
    assert.deepEqual(x.calls.billable,[]);
    assert.equal(calls,recovered?1:2);
  }
});

test('long recovery waits for free checks across restarts and never falls through to paid summary',async()=>{
  const v=episode(),x=harness([v]);
  x.deps.config.vidiqApproved=x.deps.config.supadataApproved=false;
  x.deps.publicCaptions={script:async()=>unavailable,direct:async()=>unavailable};
  x.deps.geminiVideo={run:async()=>captions,summarize:async({r})=>{
    if(!r.freeBrief){r.freeBrief={checked:false};return {status:'pending'};}
    return {status:'ok',message:'검증된 웹 요약'};
  }};
  await x.regular();x.at(3);await x.retry();
  assert.equal(x.state.videos[v.id].stage,'text_summary');
  const provider=x.deps.geminiVideo;
  delete x.deps.geminiVideo;x.at(3.5);await x.retry();
  assert.equal(x.state.videos[v.id].parts,undefined);
  x.deps.geminiVideo=provider;x.at(4);await x.retry();
  assert.equal(x.state.videos[v.id].stage,'sent');
  assert.equal(x.state.videos[v.id].freeBrief,undefined);
  assert.deepEqual(x.calls.summary,[]);
  assert.deepEqual(x.calls.billable,[]);
  assert.equal(x.calls.telegram,0);
});

import {createHash} from 'node:crypto';
import {managedFreeVideo} from './managedFreeVideo.mjs';
import {extraSlot,wakeAt} from './freeContinuation.mjs';

for(const [duration,minutes,expected] of [[1530,45,6],[5400,69,14]]){
  test('free only scheduled continuation completes '+duration+'s at minute '+minutes+' without duplicate or paid work',async()=>{
    const v={...episode(),durationSeconds:duration},x=harness([v]);
    x.deps.config.vidiqApproved=x.deps.config.supadataApproved=false;
    x.deps.publicCaptions={script:async()=>unavailable,direct:async()=>unavailable};
    x.deps.transcriptApi={limit:91,get:async()=>unavailable};
    x.deps.store.freeDue=async now=>!!wakeAt(x.state)&&wakeAt(x.state)<=now;
    let requests=0;
    const fake=async(url,opts)=>{
      if(url.includes('/token'))return Response.json({access_token:'fake'});
      if(url.endsWith('billingInfo'))return Response.json({projectId:'gen-lang-client-0434738950',billingEnabled:false});
      if(url.endsWith('keyString'))return Response.json({keyString:'fake'});
      requests++;
      const body=JSON.parse(opts.body), p=body.input[0].processing;
      let raw;
      if(p){
        const lines=[v.id];
        for(let i=parseInt(p.start_offset);i<parseInt(p.end_offset);i+=6)
          lines.push([Math.floor(i/60),i%60].map(n=>String(n).padStart(2,'0')).join(':')+' 국내외 시장의 동향을 설명하는 자료입니다 '+i);
        raw=lines.join('\n');
      }else{
        const t=body.input[0].text;
        if(t.includes('counter-evidence, corrections')){
          raw=JSON.stringify({findings:[0,1,2].map(index=>({index,status:'clear',sourceIds:[],reason:'확인'}))});
        }else if(t.includes('strict Korean evidence auditor')){
          raw=JSON.stringify({checks:[0,1,2].map(index=>({index,supported:true,classificationCorrect:true,recommendedKind:'reported',reason:'확인'}))});
        }else{
          const {blocks}=JSON.parse(t.split('\n').at(-1));
          raw=JSON.stringify({items:[0,0.5,0.95].map(f=>{
            const b=blocks[Math.floor(f*blocks.length)];
            return {title:'검증하지 않은 제목',text:b.text,kind:'reported',evidenceIds:[b.id]};
          })});
        }
      }
      return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:raw}]}]});
    };
    x.deps.geminiVideo=managedFreeVideo({K_SERVICE:'spacex-intelligence-news-monitor'},fake,createHash('sha256').update('fake').digest('hex'));
    await x.regular();
    for(let m=3;m<=minutes;m+=3){
      x.at(m/60);
      const at=START+m*60000;
      if(m%30===0){await x.retry();continue;}
      const slot=extraSlot(new Date(at).toISOString(),at);
      assert.equal(slot,at);
      await createTextRuntime(x.deps).run({freeSlot:slot});
      const count=requests;
      await createTextRuntime(x.deps).run({freeSlot:slot});
      assert.equal(requests,count);
    }
    const r=x.state.videos[v.id];
    assert.equal(r.stage,'sent',JSON.stringify([r.hold,r.capture.geminiFailure,requests]));
    assert.equal(requests,expected);
    assert.equal(x.state.freeVideoBudget.calls.reduce((n,c)=>n+c.seconds,0),duration);
    assert.equal(wakeAt(x.state),null);
    assert.doesNotMatch(r.parts[0].text,/검증하지 않은 제목/);
    assert.deepEqual(x.calls.billable,[]);assert.deepEqual(x.calls.summary,[]);assert.equal(x.calls.telegram,0);
  });
}

test('extra clock excludes normal half-hour slots, future, stale and malformed times',()=>{
  const t=START+3*60000,raw=new Date(t).toISOString();
  assert.equal(extraSlot(raw,t+1000),t);
  assert.equal(extraSlot(raw,t-1),undefined);
  assert.equal(extraSlot(raw,t+180000),undefined);
  assert.equal(extraSlot(new Date(START).toISOString(),START),undefined);
  assert.equal(extraSlot('invalid',t),undefined);
});

test('high rolling usage routes long episodes to free Gemini before any credit lookup',async()=>{
  for(const used of [72,83]){
    const v=episode(), x=harness([v]);
    x.deps.publicCaptions={script:async()=>unavailable,direct:async()=>unavailable};
    x.deps.transcriptApi={limit:91,get:async()=>{throw Error('unexpected trial charge');}};
    let calls=0;
    x.deps.geminiVideo={run:async({r})=>{
      calls++;r.capture.geminiProgress={parts:[]};return {status:'pending'};
    },summarize:async()=>{throw Error('partial');}};
    await x.regular();
    x.state.supadata={mode:'rolling',used,days:{'2026-12-20':used}};
    x.at(.5);await x.retry();
    assert.equal(calls,1);
    assert.equal(x.state.videos[v.id].hold,'gemini_clip_pending');
    assert.deepEqual(x.calls.billable,[]);
    assert.equal(x.state.supadata.used,used);
    assert.equal(x.state.transcriptApi?.ids?.length||0,0);
  }
});

test('protected credits skip balance requests and preserve the next provider',async()=>{
  const x=harness();
  x.deps.publicCaptions={script:async()=>unavailable,direct:async()=>unavailable};
  await x.regular();
  x.state.supadata={mode:'rolling',used:83,days:{'2026-12-20':83}};
  x.at(3);await x.retry();
  assert.deepEqual(x.calls.billable,['vidiq.balance']);
});

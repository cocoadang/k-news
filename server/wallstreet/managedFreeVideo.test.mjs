import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {managedFreeVideo,readTimedSpeech,videoClips,joinSpeech,quotaDelay} from './managedFreeVideo.mjs';
import {tryGemini} from './extraCaptions.mjs';

const env={K_SERVICE:'spacex-intelligence-news-monitor',GEMINI_API_KEY:'paid-never'};
const now=Date.now(), video={id:'videoTest01',durationSeconds:208,visibility:'public',status:'completed'};
const text=[video.id,...Array.from({length:35},(_,i)=>new Date(i*6000).toISOString().slice(14,19)+' 주식시장 동향을 설명하는 자료입니다 '+i)].join('\n');
const free={projectId:'gen-lang-client-0434738950',billingEnabled:false};
function setup(bill=free,key='trial',http=200,respond){
  const calls=[],s={},r={video,capture:{}};
  let saves=0;
  const fake=async(url,opts)=>{
    calls.push(new URL(url).hostname);
    assert.equal(opts.redirect,'error');
    assert.ok(!JSON.stringify(opts).includes('paid-never'));
    if(url.includes('/token'))return Response.json({access_token:'token'});
    if(url.endsWith('billingInfo'))return Response.json(bill);
    if(url.endsWith('keyString'))return Response.json({keyString:key});
    assert.equal(saves,respond?s.freeVideoBudget.calls.length:1);
    assert.equal(opts.headers['x-goog-api-key'],'trial');
    const data=JSON.parse(opts.body);
    assert.equal(data.model,'gemini-3.5-flash-lite');
    assert.equal(data.store,false);
    if(respond)return respond(data.input[0].processing,saves);
    assert.ok(data.input[1].text.includes('03:28'));
    return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text}]}]},{status:http});
  };
  const geminiVideo=managedFreeVideo(env,fake,createHash('sha256').update('trial').digest('hex'));
  const run=(args={})=>tryGemini({s,r,now,geminiVideo,save:async()=>{saves++},...args});
  return {run,calls,s,r,summarize:args=>geminiVideo.summarize({r,s,save:async()=>{saves++},...args})};
}
test('Cloud Run admission checks billing, project identity, key pin and checkpoint before video',async()=>{
  assert.equal(managedFreeVideo({GEMINI_API_KEY:'paid'}),undefined);
  for(const b of [{},{...free,billingEnabled:true},{...free,billingAccountName:'linked'},{...free,projectId:'other'}]){
    const x=setup(b);await x.run();assert.equal(x.calls.length,2);assert.equal(x.r.capture.geminiAt,undefined);
  }
  const mismatch=setup(free,'wrong');await mismatch.run();assert.equal(mismatch.calls.length,3);
  const lost=setup();await assert.rejects(lost.run({save:async()=>{throw Error('lost lock')}}));assert.equal(lost.calls.length,3);
  const x=setup();
  assert.equal((await x.run()).segments.length,35);
  assert.doesNotMatch(JSON.stringify(x.s),/trial|token/);
  await x.run();assert.equal(x.calls.length,4);
  assert.equal(x.s.freeVideoBudget.calls.length,1);
});
test('reject malformed times, repeated segments and output beyond the original end',()=>{
  for(const raw of [text.replace('03:24','05:29'),text.replace('00:06','00:00'),text.replace('00:00','00:99'),text.slice(0,90),text.replace(video.id,'wrong')]){
    assert.throws(()=>readTimedSpeech(raw,video));
  }
});
test('hold on excess video duration, rolling allowance or rejected free requests',async()=>{
  const x=setup();
  for(const v of [{durationSeconds:5401},{visibility:'private'},{isShort:true},{status:'live'}])await x.run({r:{video:{...video,...v},capture:{}}});
  x.s.freeVideoBudget={calls:Array(30).fill({at:now-120000,seconds:300})};
  await x.run();assert.equal(x.calls.length,0);
  const y=setup(free,'trial',429);await y.run();
  assert.equal(y.s.freeVideoBudget.pauseUntil,now+3600000);
  await y.run({now:now+120000,r:{video:{...video,id:'videoTest02'},capture:{}}});
  assert.equal(y.calls.length,4);
});

const longVideo={...video,channelId:'creator',durationSeconds:1530};
const clipText=(a,b)=>[video.id,...Array.from({length:Math.ceil((b-a)/6)},(_,i)=>{
  const t=a+i*6;
  return new Date(t*1000).toISOString().slice(14,19)+' 국내외 시장의 동향을 설명하는 자료입니다 '+t;
})].join('\n');
function longCase(change=(_,raw)=>raw){
  const ranges=[];
  const x=setup(free,'trial',200,(p,n)=>{
    assert.equal(p.type,'static');
    const a=parseInt(p.start_offset),b=parseInt(p.end_offset);
    ranges.push([a,b]);
    const raw=change(n,clipText(a,b));
    return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:raw}]}]});
  });
  x.r.video={...longVideo};
  return {...x,ranges};
}
test('cover every second without tiny tails or duplicated overlap',()=>{
  for(const n of [181,720,721,1021,1530,3600,5399,5400]){
    const clips=videoClips(n);
    assert.equal(clips.at(-1).end,n);
    clips.forEach(({start,end},i)=>{
      assert.equal(start,i?clips[i-1].end:0);
      assert.ok(end-start>=181&&end-start<=(n>720?510:720));
    });
  }
  assert.equal(videoClips(5401).length,0);
});
test('resume clips using original playback offsets, recheck billing, and charge each clip once',async()=>{
  const x=longCase();
  assert.equal((await x.run()).status,'pending');
  assert.equal((await x.run({now:now+89000})).status,'pending');
  assert.equal(x.r.capture.geminiNextAt,now+90000);
  x.r.capture=structuredClone(x.r.capture);
  assert.equal((await x.run({now:now+90000})).status,'pending');
  const done=await x.run({now:now+180000});
  assert.equal(done.status,'ok');
  assert.equal(done.segments.length,255);
  assert.equal(done.segments.at(-1).start,1524);
  assert.equal(x.r.capture.geminiProgress,undefined);
  assert.equal(await x.run({now:now+300000}),undefined);
  assert.deepEqual(x.ranges,[[0,510],[510,1020],[1020,1530]]);
  assert.equal(x.calls.filter(h=>h==='cloudbilling.googleapis.com').length,3);
  assert.equal(x.s.freeVideoBudget.calls.reduce((sum,r)=>sum+r.seconds,0),1530);
});
test('invalid middle clip gets only one reserved retry, never publish partial or repeated output',async()=>{
  const x=longCase((n,raw)=>n===1?raw:'bad');
  for(let i=0;i<3;i++)assert.equal((await x.run({now:now+i*120000})).status,i===2?'unavailable':'pending');
  assert.equal(x.r.capture.geminiFailure,'invalid_output');
  assert.equal(x.r.capture.geminiProgress,undefined);
  assert.equal(await x.run({now:now+480000}),undefined);
  assert.deepEqual(x.ranges,[[0,510],[510,1020],[510,1020]]);
  const y=longCase((n,raw)=>n===2?'bad':raw);
  for(let i=0;i<4;i++)assert.equal((await y.run({now:now+i*120000})).status,i===3?'ok':'pending');
  assert.equal(y.s.freeVideoBudget.calls.length,4);
});
test('reject unknown reservation, changed metadata, rolling duration excess and holes',async()=>{
  const x=longCase();let persisted;
  await x.run({save:async()=>{persisted=structuredClone(x.r);throw Error('lost')}}).then(()=>assert.fail(),err=>assert.match(err.message,/lost/));
  assert.equal((await x.run({r:persisted,now:now+120000})).reason,'transport');
  assert.deepEqual(x.ranges,[]);
  const y=longCase();await y.run();y.r.video.durationSeconds=1500;
  assert.equal((await y.run({now:now+120000})).reason,'invalid_output');
  assert.equal(y.ranges.length,1);
  const z=longCase();z.s.freeVideoBudget={calls:[{at:now-120000,seconds:24700}]};
  assert.equal(await z.run(),undefined);assert.equal(z.calls.length,0);
  const [first,second]=videoClips(1530),raw=clipText(0,510);
  const t=readTimedSpeech(raw,longVideo,first);
  assert.throws(()=>readTimedSpeech(raw,longVideo,second));
  assert.throws(()=>readTimedSpeech(raw.replace(/01:.. .+\n/g,''),longVideo,first));
  assert.throws(()=>joinSpeech([t],longVideo));
  assert.throws(()=>joinSpeech([t,t,t],longVideo));
  assert.equal(readTimedSpeech(raw.replace('00:06','00:00'),longVideo,first).length,t.length-1);
});

test('free draft, counter check and audit share the rate ledger and require grounded playback references',async()=>{
  const items=[0,30,65].map(i=>({title:'근거 없는 제목',text:'국내외 시장의 동향을 설명하는 자료입니다 '+i*18,kind:'reported',evidenceIds:['B'+String(i).padStart(4,'0')]}));
  const responses=[{items},{findings:items.map((_,index)=>({index,status:'clear',sourceIds:[],reason:'확인'}))},
    {checks:items.map((_,index)=>({index,supported:true,classificationCorrect:true,recommendedKind:'reported',reason:'확인'}))}];
  const x=setup(free,'trial',200,(processing,n)=>{
    assert.equal(processing,undefined);
    return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(responses[n-1])}]}]});
  });
  Object.assign(x.r,{stage:'text_summary',source:{method:'gemini_video',sha256:'test'},video:longVideo,
    transcript:videoClips(1530).flatMap(p=>readTimedSpeech(clipText(p.start,p.end),longVideo,p))});
  assert.equal((await x.summarize({now})).status,'pending');
  assert.equal((await x.summarize({now:now+89000})).status,'pending');
  assert.equal(x.calls.length,4);
  x.r.freeBrief=structuredClone(x.r.freeBrief);
  assert.equal((await x.summarize({now:now+90000})).status,'pending');
  const verified=await x.summarize({now:now+180000});
  assert.equal(verified.status,'ok');
  assert.doesNotMatch(verified.message,/근거 없는 제목/);
  assert.match(verified.message,/watch\?v=videoTest01&t=/);
  assert.deepEqual(x.s.freeVideoBudget.calls.map(x=>[x.step,x.seconds]),[['draft',0],['counter',0],['audit',0]]);
  assert.equal(x.calls.length,12);
});

test('header-only success followed by a broken stream is never replayed',async()=>{
  const x=setup(free,'trial',200,()=>new Response(new ReadableStream({start(c){c.error(Error('broken'));}})));
  x.r.video=longVideo;
  assert.equal((await x.run()).reason,'stream_truncated');
  assert.equal(await x.run({now:now+120000}),undefined);
  assert.equal(x.calls.length,4);
});
test('retry-after seconds, dates, invalid values and fallback preserve the quota window',async()=>{
  assert.equal(quotaDelay('300',now),300000);
  assert.equal(quotaDelay('1',now),90000);
  assert.equal(quotaDelay(new Date(600000).toUTCString(),0),600000);
  for(const v of [null,'oops','-1'])assert.equal(quotaDelay(v,now),3600000);
  const x=setup(free,'trial',200,()=>new Response(null,{status:429,headers:{'Retry-After':'600'}}));
  x.r.video=longVideo;
  assert.equal((await x.run()).status,'pending');
  assert.equal(x.s.freeVideoBudget.pauseUntil,now+600000);
  assert.equal((await x.run({now:now+300000})).status,'pending');
  assert.equal(x.calls.length,4);
});

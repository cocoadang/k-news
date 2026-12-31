import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {managedFreeVideo,readTimedSpeech} from './managedFreeVideo.mjs';
import {tryGemini} from './extraCaptions.mjs';

const env={K_SERVICE:'spacex-intelligence-news-monitor',GEMINI_API_KEY:'paid-never'};
const now=Date.now(), video={id:'videoTest01',durationSeconds:208,visibility:'public',status:'completed'};
const text=[video.id,...Array.from({length:35},(_,i)=>new Date(i*6000).toISOString().slice(14,19)+' 주식시장 동향을 설명하는 자료입니다 '+i)].join('\n');
const free={projectId:'gen-lang-client-0434738950',billingEnabled:false};
function setup(bill=free,key='trial',http=200){
  const calls=[],s={},r={video,capture:{}};
  let saves=0;
  const fake=async(url,opts)=>{
    calls.push(new URL(url).hostname);
    assert.equal(opts.redirect,'error');
    assert.ok(!JSON.stringify(opts).includes('paid-never'));
    if(url.includes('/token'))return Response.json({access_token:'token'});
    if(url.endsWith('billingInfo'))return Response.json(bill);
    if(url.endsWith('keyString'))return Response.json({keyString:key});
    assert.equal(saves,1);
    assert.equal(opts.headers['x-goog-api-key'],'trial');
    const data=JSON.parse(opts.body);
    assert.equal(data.model,'gemini-3.5-flash-lite');
    assert.equal(data.store,false);
    assert.ok(data.input[1].text.includes('03:28'));
    return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text}]}]},{status:http});
  };
  const geminiVideo=managedFreeVideo(env,fake,createHash('sha256').update('trial').digest('hex'));
  const run=(args={})=>tryGemini({s,r,now,geminiVideo,save:async()=>{saves++},...args});
  return {run,calls,s,r};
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
  for(const v of [{durationSeconds:721},{visibility:'private'},{isShort:true},{status:'live'}])await x.run({r:{video:{...video,...v},capture:{}}});
  x.s.freeVideoBudget={calls:Array(30).fill({at:now-120000,seconds:300})};
  await x.run();assert.equal(x.calls.length,0);
  const y=setup(free,'trial',429);await y.run();
  assert.equal(y.s.freeVideoBudget.pauseUntil,now+3600000);
  await y.run({now:now+120000,r:{video:{...video,id:'videoTest02'},capture:{}}});
  assert.equal(y.calls.length,4);
});

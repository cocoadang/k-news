import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpeechFallback} from './speechFallback.mjs';
import {reserveSupadata} from './supadata.mjs';
import {INVESTING_CHANNELS} from './programmes.mjs';

const now = Date.parse('2026-12-22T16:00:00Z');
const day = '2026-12-23';
const config = {supadataApproved:true,paidFallback:false,supadataOrganizationId:'test-org',supadataDailyLimit:6,
  supadataCycleLimit:90,supadataRollingBudget:true,speech:{enabled:true,rollingCredits:40,dailyJobs:1},activatedAt:now-86400000};
const v = {id:'SpeechTest1',channelId:INVESTING_CHANNELS.find(p=>p.id==='kimdante').channelId,
  title:'한국 경제 전망',description:'',publishedAt:now-60000,isShort:false,isRebroadcast:false,
  visibility:'public',status:'completed',durationSeconds:1043,discoveryMethod:'youtube_uploads_api'};
const free = {organizationId:'test-org',plan:'Free (100/mo)',maxCredits:100,usedCredits:30};
const transcript = {lang:'ko',content:[{offset:1000,duration:12000,text:'내용'},{offset:1030000,duration:6000,text:'정리'}]};
const row = () => ({programmes:['kimdante'],video:{...v},stage:'text_waiting'});
const reply = (status,body) => ({status,text:async()=>JSON.stringify(body)});

function fixture(...responses) {
  const requests=[], snapshots=[];
  const input={s:{},r:row(),c:structuredClone(config),now,save:async()=>snapshots.push(structuredClone([input.s,input.r]))};
  const create=()=>createSpeechFallback({apiKey:'FAKE-TEST-KEY',organizationId:'test-org',approved:true,
    sleep:async()=>{},clock:()=>now,fetcher:async(url,options)=>{
      requests.push({url:new URL(url),options});
      const response=responses.shift();
      if (response instanceof Error) throw response;
      return response;
    }});
  return {input,requests,snapshots,create,provider:create()};
}

test('free generation is bound to a verified video, reserved before submission and never repeated',async()=>{
  const {provider,input,snapshots,requests}=fixture(reply(200,free),reply(200,transcript));
  input.s.supadata={mode:'rolling',used:31,days:{'2026-11-22':10,'2026-12-20':20,[day]:1}};
  const result=await provider.run(input);
  assert.deepEqual(result,{status:'ok',segments:[{start:1,text:'내용'},{start:1030,text:'정리'}]});
  assert.equal(snapshots[0][1].speech.status,'inflight');
  assert.equal(snapshots[0][0].supadata.used,57);
  assert.equal(snapshots[0][0].supadata.days[day],37);
  assert.equal(snapshots[0][0].speechBudget.days[day],36);
  assert.equal(input.r.speech.status,'completed');
  assert.equal(requests[0].url.pathname,'/v1/me');
  assert.equal(requests[1].url.origin,'https://api.supadata.ai');
  assert.equal(requests[1].url.pathname,'/v1/transcript');
  assert.equal(requests[1].url.searchParams.get('url'),'https://www.youtube.com/watch?v='+v.id);
  assert.equal(requests[1].url.searchParams.get('mode'),'generate');
  assert.equal(requests[1].url.searchParams.get('text'),'false');
  assert.equal(requests[1].options.redirect,'error');
  assert.equal((await provider.run(input)).status,'unavailable');
  assert.equal(requests.length,2);
  assert.equal(reserveSupadata(input.s,{organizationId:'test-org',remaining:34,maximum:100},now,config),false);
});

test('async jobs survive restart, transient polling failures, and later completion without another charge',async()=>{
  const {provider,input,snapshots,requests,create}=fixture(reply(200,free),reply(202,{jobId:'job_123'}),
    reply(200,{status:'queued'}),reply(503),new Error('offline'),reply(200,{status:'completed',...transcript}));
  assert.equal((await provider.run(input)).status,'pending');
  [input.s,input.r]=snapshots[1];
  assert.equal(input.r.speech.jobId,'job_123');
  const fresh=create();
  input.deadlineAt=now+7000;
  assert.equal((await fresh.run(input)).status,'pending');
  assert.equal(requests.length,2);
  input.deadlineAt=now+9000;
  for(let i=0;i<3;i++) assert.equal((await fresh.run(input)).status,'pending');
  assert.equal((await fresh.run(input)).status,'ok');
  assert.equal(input.r.speech.jobId,undefined);
  assert.equal(input.s.supadata.used,36);
  assert.deepEqual(requests.slice(2).map(x=>x.url.pathname),Array(4).fill('/v1/transcript/job_123'));
});

test('a stale or mismatched job cannot be polled or charged twice',async()=>{
  const {provider,input,requests}=fixture(reply(200,free),reply(202,{jobId:'job_789'}),reply(404));
  await provider.run(input);
  input.r.video.id='SpeechTest2';
  assert.equal((await provider.run(input)).reason,'speech_job_identity');
  assert.equal(requests.length,2);
  input.r.video.id=v.id;
  assert.equal((await provider.run(input)).status,'unavailable');
  assert.equal((await provider.run(input)).status,'unavailable');
  assert.equal(requests.length,3);
});

test('no submission if native requests exhausted, speech sublimit reached, shared rolling reserve low, or runtime short',async()=>{
  for(const patch of [
    i=>{i.s.supadata={days:{[day]:6}}},
    i=>{i.s.supadata={days:{'2026-12-22':48}}},
    i=>{i.s.speechBudget={days:{'2026-11-23':6}}},
    i=>{i.s.speechBudget={days:{[day]:2}}},
    i=>{i.r.video.durationSeconds=1201},
    i=>{i.deadlineAt=now+114999},
    i=>{i.c.speech.enabled=false},
    i=>{i.c.paidFallback=true},
    i=>{i.r.video.discoveryMethod='official_rss'},
    i=>{i.r.video.visibility='private'},
    i=>{i.r.programmes=['hsacademy']},
    i=>{i.r.transcript=[{text:'existing caption'}]},
  ]){
    const {provider,input,requests}=fixture();
    patch(input);
    assert.notEqual((await provider.run(input)).status,'ok');
    assert.equal(requests.length,0);
    assert.equal(input.r.speech,undefined);
  }
});

test('reject paid, foreign or insufficient balances before reserving',async()=>{
  for (const change of [{plan:'Basic'},{organizationId:'foreign'},{maxCredits:300},{usedCredits:58}]){
    const {provider,input,requests}=fixture(reply(200,{...free,...change}));
    assert.equal((await provider.run(input)).status,'held');
    assert.equal(requests.length,1);
    assert.deepEqual(input.s,{});
  }
});

test('a rejected save prevents submission and an interrupted claim cannot replay',async()=>{
  const {provider,input,requests,create}=fixture(reply(200,free));
  input.save=async()=>{throw Error('lost lock')};
  await assert.rejects(provider.run(input),/lost lock/);
  assert.equal((await create().run(input)).status,'unavailable');
  assert.equal(requests.length,1);
});

test('uncertain, empty, foreign, out-of-bounds and invalid job responses keep the reservation',async()=>{
  for (const response of [new Error('unknown'),reply(200,{lang:'ko',content:[]}),reply(200,{...transcript,lang:'en'}),
    reply(200,{lang:'ko',content:[{offset:2040000,duration:5,text:'오류'}]}),reply(202,{jobId:'../me'}),reply(429)]){
    const {provider,input,requests}=fixture(reply(200,free),response);
    assert.equal((await provider.run(input)).status,'unavailable');
    assert.equal(input.s.supadata.used,36);
    assert.equal((await provider.run(input)).status,'unavailable');
    assert.equal(requests.length,2);
  }
});

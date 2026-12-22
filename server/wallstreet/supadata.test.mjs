import test from 'node:test';
import assert from 'node:assert/strict';
import {createSupadataProvider,reserveSupadata,refundSupadata} from './supadata.mjs';
import {createGeminiTextSdkClient} from './providers.mjs';
import {boundedSummarizer} from './summaryClient.mjs';
const config={supadataOrganizationId:'expected',supadataCycleStart:100,supadataCycleEnd:10000,supadataCycleLimit:2,supadataDailyLimit:2};
const balance={organizationId:'expected',maximum:100,remaining:98};
const response=(data,status=200)=>({status,text:async()=>JSON.stringify(data)});
test('Supadata exact native contract and observed free plan schema',async()=>{
 const calls=[];const provider=createSupadataProvider({apiKey:'SYNTHETIC_TEST_KEY_0',organizationId:'expected',approved:true,fetcher:async(url,options)=>{
  calls.push(url);assert.equal(options.redirect,'error');assert.equal(options.method,'GET');assert.equal(options.headers['x-api-key'],'SYNTHETIC_TEST_KEY_0');
  const u=new URL(url);if(u.pathname.endsWith('/me'))return response({organizationId:'expected',plan:'Free (100/mo)',maxCredits:100,usedCredits:2});
  assert.equal(u.searchParams.get('mode'),'native');assert.equal(u.searchParams.get('lang'),'ko');assert.equal(u.searchParams.get('text'),'false');
  return response({lang:'ko',content:[{offset:1230,duration:1000,text:'caption'}]});
 }});
 assert.equal((await provider.balance()).remaining,98);assert.deepEqual((await provider.get('annR-E8m5WQ')).segments,[{start:1.23,text:'caption'}]);assert.equal(calls.length,2);
});
test('paid plan and foreign organization refused',async()=>{
 for(const data of [{organizationId:'expected',plan:'Pro',maxCredits:100,usedCredits:0},{organizationId:'other',plan:'Free',maxCredits:100,usedCredits:0}]){
 const p=createSupadataProvider({apiKey:'x',organizationId:'expected',approved:true,fetcher:async()=>response(data)});await assert.rejects(()=>p.balance());}
});
test('206, 202 and timeout never retry or fall back',async()=>{
 for(const code of [202,206,429]){let calls=0;const p=createSupadataProvider({apiKey:'x',organizationId:'expected',approved:true,fetcher:async()=>{calls++;return response({},code);}});assert.notEqual((await p.get('IggP39LRnT8')).status,'ok');assert.equal(calls,1);}
 let calls=0;const p=createSupadataProvider({apiKey:'x',organizationId:'expected',approved:true,fetcher:async()=>{calls++;throw Error('timeout');}});await assert.rejects(()=>p.get('IggP39LRnT8'));assert.equal(calls,1);
});
test('wrong language and bad timestamp rejected',async()=>{
 for(const data of [{lang:'en',content:[]},{lang:'ko',content:[{offset:-1,duration:1,text:'x'}]}]){const p=createSupadataProvider({apiKey:'x',organizationId:'expected',approved:true,fetcher:async()=>response(data)});await assert.rejects(()=>p.get('IggP39LRnT8'));}
});
test('durable shadow budget refuses stale balance reuse and expires closed',()=>{
 const s={};assert.equal(reserveSupadata(s,{...balance,remaining:1},500,config),true);
 const restored=structuredClone(s);assert.equal(reserveSupadata(restored,balance,500,config),false);
 assert.throws(()=>reserveSupadata(s,balance,10000,config));assert.throws(()=>reserveSupadata(s,balance,500,{...config,supadataCycleStart:200}));
 const t={};assert.equal(reserveSupadata(t,balance,500,config),true);assert.equal(reserveSupadata(t,balance,500,config),true);assert.equal(reserveSupadata(t,balance,500,config),false);
});
test('caption text uses stateless bounded Interactions with retry disabled',async()=>{
 const calls=[];class SDK{constructor(){this.models={countTokens:async()=>({totalTokens:100})};this.interactions={create:async(body,options)=>{calls.push({body,options});return {status:'completed',output_text:'{}'};}};}}
 const client=createGeminiTextSdkClient({GoogleGenAI:SDK,apiKey:'SYNTHETIC_TEST_KEY_0'});
 const s=boundedSummarizer({client,model:'gemini-3.5-flash-lite',inputMicrosPerToken:0.3,outputMicrosPerToken:2.5,maxOutputTokens:2500,inputTokenMargin:1024,approved:true});
 await assert.rejects(()=>s.summarize({instruction:'SYNTHETIC_TEST_KEY_0',segments:[],maxCostMicros:6500}),/budget/);assert.equal(calls.length,0);
 await s.summarize({instruction:'SYNTHETIC_TEST_KEY_0',segments:[],maxCostMicros:7000});assert.equal(calls.length,1);
 assert.equal(calls[0].body.store,false);assert.equal(calls[0].body.generation_config.max_output_tokens,2500);assert.equal(calls[0].body.tools,undefined);assert.equal(calls[0].options.maxRetries,0);
});

test('rolling Supadata budget keeps legacy reservations and accepts renewed credits without a configured date',()=>{
 const start=Date.parse('2026-11-29T03:00:00Z'),day=86400000;
 const c={...config,supadataRollingBudget:true};
 const s={supadata:{cycle:'old',end:start-1,used:1,shadowRemaining:0,days:{'2026-11-29':1}}};
 assert.equal(reserveSupadata(s,{...balance,remaining:0},start,c),false);
 assert.equal(reserveSupadata(s,{...balance,remaining:1},start,c),false);
 assert.equal(reserveSupadata(s,balance,start,c),true);
 assert.equal(reserveSupadata(s,balance,start+day,c),false);
 refundSupadata(s,start);
 assert.equal(reserveSupadata(s,balance,start+day,c),true);
 assert.equal(reserveSupadata(s,balance,start+31*day,c),true);
 assert.equal(s.supadata.used,2);
 assert.throws(()=>reserveSupadata(s,{...balance,organizationId:'wrong'},start+31*day,c));
});

const billedResponse=(data,status,header)=>({...response(data,status),headers:{get:name=>name==='x-billable-requests'?header:null}});
const testProvider=(fetcher,extra={})=>createSupadataProvider({apiKey:'test',organizationId:'expected',approved:true,fetcher,...extra});
const transcript={lang:'ko-KR',content:[{offset:1250,duration:1000,text:'자막'}]};

test('native 202 persists a safe job identity and subsequent status GETs never resubmit a video',async()=>{
  const calls=[];
  const replies=[billedResponse({jobId:'job-123'},202,'1'),billedResponse({status:'queued'},200,'0'),
    billedResponse({status:'active'},200,'0'),billedResponse({status:'completed',...transcript},200,'0')];
  const p=testProvider(async(url,options)=>{calls.push([url,options]);return replies.shift();});
  const receipt=await p.get('IggP39LRnT8');
  assert.deepEqual(receipt,{status:'pending',jobId:'job-123',billed:1});
  for(let i=0;i<2;i++)assert.deepEqual(await p.poll(receipt.jobId),{status:'pending',jobId:'job-123',billed:0});
  assert.deepEqual(await p.poll(receipt.jobId),{status:'ok',segments:[{start:1.25,text:'자막'}],billed:0});
  assert.equal(calls.length,4);
  for (const [url,options] of calls.slice(1)){
    assert.equal(url,'https://api.supadata.ai/v1/transcript/job-123');
    assert.equal(options.redirect,'error');
    assert.equal(options.method,'GET');
  }
});

test('transient poll failures stay pending, terminal and malformed jobs do not become captions',async()=>{
  const replies=[new Error('offline'),response({},429),response({},503),response({status:'failed'},200),
    response({},404),response({status:'completed',...transcript,lang:'en'},200),
    response({status:'completed',...transcript,jobId:'wrong'},200),
    response({status:'completed',...transcript,content:[{offset:-1,text:'x',duration:1}]},200)];
  const p=testProvider(async()=>{const r=replies.shift();if(r instanceof Error)throw r;return r;});
  for(let i=0;i<3;i++)assert.equal((await p.poll('job_abc')).status,'pending');
  for(let i=0;i<5;i++)assert.equal((await p.poll('job_abc')).status,'unavailable');
  assert.equal(replies.length,0);
});

test('no path injection or unsafe job ID reuse, same transcript language checks for native and job',async()=>{
  let calls=0;
  const p=testProvider(async()=>{calls++;return response({jobId:'../me'},202);});
  for(const id of ['../me','x?key=1','q#extra','a'.repeat(121),false,''])await assert.rejects(p.poll(id),/supadata_job_id/);
  assert.equal(calls,0);
  assert.equal((await p.get('IggP39LRnT8')).status,'unavailable');
  const english=testProvider(async()=>response({status:'completed',...transcript,lang:'en-US'}));
  assert.equal((await english.poll('job',{lang:'en'})).status,'ok');
  assert.equal((await english.poll('job',{lang:'ko'})).status,'unavailable');
});

test('unknown billing is distinct from zero and an unavailable YouTube transcript still reserves one',async()=>{
  for(const [status,header,expected] of [[206,null,1],[206,'0',1],[206,'1',1],[429,'0',0],[500,'1',1],
    [500,null,undefined],[429,'',undefined],[429,' 0',undefined],[500,'0,1',undefined],[500,'1.5',undefined],
    [500,'+0',undefined],[500,'000',undefined],[500,'999999999999999999',undefined]]){
    const p=testProvider(async()=>billedResponse({},status,header));
    const r=await p.get('IggP39LRnT8');
    assert.equal(r.status,'unavailable');
    assert.equal(r.billed,expected);
  }
  const broken=testProvider(async()=>billedResponse({},200,'1'));
  await assert.rejects(broken.get('IggP39LRnT8'),e=>e.billed===1);
  const ok=testProvider(async()=>billedResponse(transcript,200,'1'));
  assert.equal((await ok.get('IggP39LRnT8')).billed,1);
});

test('one provider spaces concurrent balance, native and poll calls across a failed request',async()=>{
  const started=[];
  const p=testProvider(async url=>{
    started.push(Date.now());
    if(url.endsWith('/me'))return response({organizationId:'expected',plan:'free',maxCredits:100,usedCredits:10});
    if(url.endsWith('/job'))return response({status:'completed',...transcript});
    throw Error('timeout');
  },{minSpacingMs:30});
  const results=await Promise.allSettled([p.balance(),p.get('IggP39LRnT8'),p.poll('job')]);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected','fulfilled']);
  assert.equal(started.length,3);
  assert.ok(started[1]-started[0]>=25 && started[2]-started[1]>=25);
});

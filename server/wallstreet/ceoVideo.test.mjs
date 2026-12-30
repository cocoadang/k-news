import '../ceo/interviewTurns.test.mjs';
import test from 'node:test';
import {createTextRuntime,TEXT_PROJECT} from './textRuntime.mjs';
import {ceoScriptQueue,pollCeoCaptionJob,hasPendingCeoCaptionJob} from './ceoVideo.mjs';
import assert from 'node:assert/strict';
import {matchCeoVideo,verifyQuotes,transcriptBlocks,runCeoVideoStep,ceoVideoStatements,createCeoQuoteExtractor,CEO_PEOPLE,ceoVideoDiscovery} from './ceoVideo.mjs';

// Synthetic transcripts. One historical video ID guards a corrected attribution.
const v=(id,title,extra={})=>({id,title,channelId:'UCrp_UI8XtuYfpiqluWLD7Lw',channelTitle:'CNBC Television',publishedAt:Date.parse('2026-10-29T12:00:00Z'),durationSeconds:900,...extra});

test('only CEO-named, non-commentary, long-enough videos match; Musk split by company',()=>{
  assert.equal(matchCeoVideo(v('aaaaaaaaaaa','Nvidia CEO Jensen Huang on AI demand')).companyId,'nvda');
  assert.equal(matchCeoVideo(v('bbbbbbbbbbb','Elon Musk on Tesla robotaxi')).companyId,'tsla');
  assert.equal(matchCeoVideo(v('ccccccccccc','Elon Musk talks Starship')).companyId,'spacex');
  assert.equal(matchCeoVideo(v('ddddddddddd','Elon Musk on politics')),null);
  assert.equal(matchCeoVideo(v('eeeeeeeeeee','Jensen Huang reacts? Analysis of the keynote')),null);
  assert.equal(matchCeoVideo(v('fffffffffff','Satya Nadella clip',{durationSeconds:60})),null);
});

const segments=Array.from({length:12},(_,i)=>({start:i*10,text:i===0?'We welcome Jensen Huang to the program':i===3?'We are seeing demand for accelerated computing that is far greater than our supply right now, and that will continue next year':'filler words about the market today number '+i}));

test('quotes must exist in the transcript block; invented text is dropped',()=>{
  const blocks=transcriptBlocks(segments);
  const ok=verifyQuotes({items:[
    {speaker:'Jensen Huang',speakerConfidence:'high',speakerBlockId:'B0000',blockId:blocks[1].id,quote:'We are seeing demand for accelerated computing that is far greater than our supply right now.',topic:'demand',ko:'수요가 공급보다 훨씬 큽니다.'},
    {speaker:'Jensen Huang',speakerConfidence:'high',speakerBlockId:'B0000',blockId:blocks[1].id,quote:'We will triple revenue next year because demand is unlimited and supply is solved.',topic:'invented'},
  ]},blocks);
  assert.equal(ok.length,1);assert.equal(ok[0].topic,'demand');assert.equal(ok[0].start,blocks[1].start);
});

function memoryState(){return {videos:{},supadata:null};}
const cfg={ceoVideo:{enabled:true,dailyVideos:1,monthlyVideos:15,reservationMicros:20000,dailyMicros:40000,monthlyMicros:400000},
  supadataOrganizationId:'org',supadataCycleStart:Date.parse('2026-10-29T00:00:00Z'),supadataCycleEnd:Date.parse('2026-11-27T00:00:00Z'),supadataCycleLimit:90,supadataDailyLimit:4};
const now=Date.parse('2026-10-30T06:00:00Z');

test('one video per day, shares Supadata counters, stores only verified quotes',async()=>{
  const s=memoryState();let gets=0,gens=0;
  const discovery={list:async ch=>ch==='UCrp_UI8XtuYfpiqluWLD7Lw'?[v('aaaaaaaaaaa','Jensen Huang interview'),v('bbbbbbbbbbb','Satya Nadella interview')]:[]};
  const supadata={balance:async()=>({organizationId:'org',maximum:100,remaining:90}),get:async(id,opt)=>{gets++;assert.equal(opt.lang,'en');return {status:'ok',segments};}};
  const blocks=transcriptBlocks(segments);
  const extractor=createCeoQuoteExtractor({client:{countTokens:async()=>({totalTokens:1000}),generate:async args=>{gens++;assert.equal(args.name,'ceo_quotes');assert.ok(args.schema.properties.items.items.required.includes('speaker'));return {text:JSON.stringify({items:[{speaker:'Jensen Huang',speakerConfidence:'high',speakerBlockId:'B0000',blockId:blocks[1].id,quote:'We are seeing demand for accelerated computing that is far greater than our supply right now',topic:'demand',ko:'번역'}]})};}}});
  const save=async()=>{};
  const r1=await runCeoVideoStep({s,save,now,c:cfg,discovery,supadata,extractor});
  assert.match(r1.status,/ceo_video_done/);
  const r2=await runCeoVideoStep({s,save,now:now+3600000,c:cfg,discovery,supadata,extractor});
  assert.equal(r2.status,'ceo_video_cap');assert.equal(gets,1);assert.equal(gens,1);assert.equal(s.supadata.used,1);
  const out=ceoVideoStatements(s);assert.equal(out.length,1);assert.equal(out[0].kind,'video_quote');assert.match(out[0].evidence[0].url,/&t=30s$/);
});

test('definite no-caption with no charge is refunded and held for an independent transcript',async()=>{
  const s=memoryState();
  const discovery={list:async ch=>ch==='UCrp_UI8XtuYfpiqluWLD7Lw'?[v('aaaaaaaaaaa','Jensen Huang interview')]:[]};
  const supadata={balance:async()=>({organizationId:'org',maximum:100,remaining:90}),get:async()=>({status:'unavailable',httpStatus:404,billed:0})};
  await runCeoVideoStep({s,save:async()=>{},now,c:cfg,discovery,supadata,extractor:{extract:async()=>{throw Error('no')}}});
  assert.equal(s.supadata.used,0);assert.equal(s.ceoVideos.aaaaaaaaaaa.stage,'caption_failed');
});

test('CEO videos leave the last two daily caption credits for programme summaries',async()=>{
  const s=memoryState();s.supadata={cycle:String(cfg.supadataCycleStart),end:cfg.supadataCycleEnd,used:2,shadowRemaining:90,days:{[new Date(now+9*3600000).toISOString().slice(0,10)]:2}};
  let gets=0;
  const discovery={list:async ch=>ch==='UCrp_UI8XtuYfpiqluWLD7Lw'?[v('aaaaaaaaaaa','Jensen Huang interview')]:[]};
  const supadata={balance:async()=>({organizationId:'org',maximum:100,remaining:88}),get:async()=>{gets++;return {status:'unavailable'};}};
  const r=await runCeoVideoStep({s,save:async()=>{},now,c:cfg,discovery,supadata,extractor:{extract:async()=>({items:[]})}});
  assert.equal(r.status,'ceo_video_supadata_reserved_for_programmes');assert.equal(gets,0);
});

test('named CEO and founder videos map to the public speaker and server company IDs',()=>{
  const eligible=[
    ['Sam Altman interview','sam-altman','openai'],
    ['Dario and Daniela Amodei interview','dario-amodei','anthropic'],
    ['Ray Dalio interview','ray-dalio','bridgewater'],
    ['Bill Ackman interview','bill-ackman','pershing'],
    ['Leopold Aschenbrenner on AI','leopold-aschenbrenner','situational-awareness'],
    ['Jensen Huang interview','jensen-huang','nvda'],
    ['Satya Nadella interview','satya-nadella','msft'],
    ['Sundar Pichai interview','sundar-pichai','googl'],
    ['Elon Musk Tesla interview','elon-musk','tsla'],
    ['Apple CEO John Ternus on hardware','john-ternus','aapl'],
    ['Interview with Amazon CEO Andy Jassy','andy-jassy','amzn'],
    ['Broadcom CEO Hock E. Tan discusses chips','hock-tan','avgo'],
    ['Mark Zuckerberg: AI at Meta','mark-zuckerberg','meta'],
    ['Google co-founder Larry Page on search','larry-page','googl'],
    ['Fireside chat with Sergey Brin','sergey-brin','googl'],
    ['Jeff Bezos full interview','jeff-bezos','amzn'],
    ['Microsoft co-founder Bill Gates speaks','bill-gates','msft'],
  ];
  assert.deepEqual(CEO_PEOPLE.map(p=>p.personId).sort(),eligible.map(([,id])=>id).sort());
  for(const [title,id,company] of eligible){
    const m=matchCeoVideo(v('abcdefghijk',title));
    assert.equal(m?.personId,id,title);
    assert.equal(m.companyId,company,title);
  }
  assert.equal(matchCeoVideo(v('abcdefghijk','Dario Amodei long interview',{durationSeconds:19320})).personId,'dario-amodei');
});

test('ambiguous speakers, wrong roles, excluded founders and reported commentary do not qualify',()=>{
  for(const title of [
    'Daniela Amodei interview','Jack Clark on Anthropic','Steve Wozniak interview','JB Straubel keynote',
    'Apple CEO interview','Google founder on search','Tan on Broadcom','Page interview','Randi Zuckerberg interview',
    'Kimbal Musk on Tesla','Greg Ternus on Apple','Bill Gates Foundation on innovation','Record producer Larry Page interview',
    'Amazon CEO Jeff Bezos interview','Blue Origin founder Jeff Bezos on space','Microsoft CEO Bill Gates interview',
    'Jensen Huang interview from the archives','Jensen Huang interview • RE-UPLOAD','Larry Page and Sergey Brin interview','Andy Jassy discusses Jeff Bezos','Interview with an analyst about Hock Tan',
    'Analyst on John Ternus','Mark Zuckerberg interview analysis','Can Jeff Bezos save the company?',
  ])assert.equal(matchCeoVideo(v('abcdefghijk',title)),null,title);
  assert.equal(matchCeoVideo(v('abcdefghijk','John Ternus interview',{publishedAt:Date.parse('2026-01-01')})),null);
});

test('a corrected speaker is excluded on read and rediscovery without rewriting older records',()=>{
  const id='mW6cCpcIV_0';
  const misleading=v(id,'Elon Musk on Starlink');
  const retained=v('abcdefghijk','NVIDIA keynote with CEO Jensen Huang');
  const quotes=[{start:10,text:segments[3].text}];
  const state={ceoVideos:{
    [id]:{video:misleading,personId:'elon-musk',companyId:'spacex',stage:'done',quotes},
    [retained.id]:{video:retained,personId:'jensen-huang',companyId:'nvda',stage:'done',quotes},
  }};
  const before=structuredClone(state);
  assert.equal(matchCeoVideo(misleading),null);
  assert.equal(matchCeoVideo({...misleading,id:'bbbbbbbbbbb'}).personId,'elon-musk');
  assert.deepEqual(ceoVideoStatements(state).map(x=>x.personId),['jensen-huang']);
  assert.deepEqual(state,before);
});

test('matched founder videos retain the founder role when quotes are rendered',()=>{
  for(const name of ['Ray Dalio','Leopold Aschenbrenner','Larry Page','Sergey Brin','Jeff Bezos','Bill Gates']){
    const video=v('abcdefghijk',name+' interview');
    const speaker=matchCeoVideo(video);
    const [row]=ceoVideoStatements({ceoVideos:{[video.id]:{...speaker,video,stage:'done',quotes:[{start:30,text:segments[3].text}]}}});
    assert.equal(row.roleTitleAtTime,'창업자',name);
  }
});
test('handle channels resolve via the official API and retain canonical channel ID',async()=>{
  const requests=[];
  const fetcher=async u=>{requests.push(u);const path=u.pathname.split('/').pop();return {ok:true,json:async()=>({items:path==='channels'?[{id:'canonical',contentDetails:{relatedPlaylists:{uploads:'uploads'}}}]:path==='playlistItems'?[{contentDetails:{videoId:'abcdefghijk'}}]:[{id:'abcdefghijk',snippet:{title:'Sam Altman interview',publishedAt:new Date(now).toISOString(),channelTitle:'OpenAI',liveBroadcastContent:'none'},contentDetails:{duration:'PT15M'},status:{privacyStatus:'public'}}]})};};
  const out=await ceoVideoDiscovery({apiKey:'fictional',fetcher,clock:()=>now}).list('@OpenAI');
  assert.equal(requests[0].searchParams.get('forHandle'),'OpenAI');
  assert.equal(requests[0].searchParams.has('id'),false);
  assert.equal(out[0].channelId,'canonical');
});

function atLimit(){
  const video=v('abcdefghijk','Jensen Huang interview');
  const r={...matchCeoVideo(video),video,stage:'waiting'};
  const s={...memoryState(),ceoVideos:{[video.id]:r},ceoVideoBudget:{days:{'2026-10-30':1},months:{'2026-10':15},spend:{'2026-10':300000}}};
  const save=async()=>{};
  const runtime=createTextRuntime({store:{exclusive:func=>func(s,save)},clock:()=>now,config:{...cfg,activatedAt:0,projectId:TEXT_PROJECT,paidFallback:false}});
  const text='YouTube transcript\nVideo ID: '+video.id+'\nLanguage: en\n'+Array.from({length:30},(_,i)=>'['+Math.floor(i/2)+':'+(i%2?'30':'00')+'] Our sample interview segment number '+i).join('\n');
  const input={kind:'ceo',videoId:video.id,provenance:{method:'youtube_ui',videoId:video.id},text};
  return {s,r,runtime,input,opts:{s,save,c:cfg,now}};
}

test('authenticated route reuses a discovered video at both Supadata caps, reserves first, settles actual spend, never repeats',async()=>{
  const {s,r,runtime,input,opts}=atLimit();
  assert.equal(ceoScriptQueue(s,cfg).length,1);
  assert.equal((await runtime.importTranscript(input)).status,'ceo_script_queued');
  assert.equal(ceoScriptQueue(s,cfg).length,0);
  assert.equal((await runtime.importTranscript(input)).status,'already_recorded');
  let runs=0;
  const extractor={extract:async ({segments})=>{
    runs++;assert.equal(segments.length,30);assert.equal(r.stage,'extract_inflight');
    assert.equal(s.ceoVideoBudget.spend['2026-10'],320000);
    return {quotes:[],spentMicros:400,ceilingMicros:900};
  }};
  assert.equal((await runCeoVideoStep({...opts,extractor})).status,'ceo_video_no_quotes');
  assert.equal((await runCeoVideoStep({...opts,extractor})).status,'ceo_video_none');
  assert.equal((await runtime.importTranscript(input)).status,'already_recorded');
  assert.equal(runs,1);assert.equal(r.script,undefined);assert.equal(s.supadata,null);
  assert.equal(s.ceoVideoBudget.months['2026-10'],15);assert.equal(s.ceoVideoBudget.spend['2026-10'],300400);
  assert.deepEqual(s.videos,{});
});

test('CEO transcript import rejects unknown, mismatched, sparse, invalid or client-supplied identity, preserves uncertain attempts',async()=>{
  const {r,runtime,input}=atLimit();
  for(const extra of [{video:r.video},{text:input.text.replace('abcdefghijk','bbbbbbbbbbb')},{text:input.text.slice(0,450)},{text:input.text.replace('en\n','ko\n')},{text:input.text.replace('[2:00]','[3:65]')},{text:input.text+'\nVideo ID: abcdefghijk\n'},{videoId:'bbbbbbbbbbb',provenance:{method:'youtube_ui',videoId:'bbbbbbbbbbb'}}]){
    await assert.rejects(runtime.importTranscript({...input,...extra}));
  }
  r.stage='outcome_unknown';
  assert.equal((await runtime.importTranscript(input)).status,'already_recorded');
  assert.equal(r.script,undefined);
});

test('publisher can skip the caption limit, never the AI limit, and sends only guest turns',async()=>{
  const {s,r,opts}=atLimit();let reads=0,calls=0;
  const publisher={supports:()=>true,get:async()=>{reads++;return {segments:segments.map((x,i)=>({...x,speaker:i%2?'Jensen Huang':'Host'})),sourceUrl:'https://example.test/episode'};}};
  const extractor={extract:async ({segments})=>{calls++;assert.equal(segments.length,6);assert.ok(segments.every(t=>t.speaker==='Jensen Huang'));throw Error('luna_http_error');}};
  s.ceoVideoBudget.spend['2026-10']=390000;
  assert.equal((await runCeoVideoStep({...opts,publisher,extractor})).status,'ceo_video_budget');
  assert.equal(reads,0);s.ceoVideoBudget.spend['2026-10']=300000;
  assert.equal((await runCeoVideoStep({...opts,publisher,extractor})).status,'ceo_video_extract_failed');
  assert.equal(s.ceoVideoBudget.spend['2026-10'],320000);
  assert.equal(r.source.method,'publisher');assert.equal(r.failure,'luna_http_error');
  assert.equal((await runCeoVideoStep({...opts,publisher,extractor})).status,'ceo_video_none');
  assert.equal(calls,1);assert.equal(s.supadata,null);
});

test('speaker check rejects a host, ungrounded identities, mismatched blocks and quoted questions',()=>{
  const speaker='Jensen Huang',quote=segments[3].text;
  const blocks=transcriptBlocks([{start:0,speaker:'Host',text:quote},{start:2,speaker,text:quote}]);
  const x={blockId:'B0001',speakerBlockId:'B0001',speakerConfidence:'high',speaker,quote};
  assert.equal(verifyQuotes({items:[x]},blocks,speaker).length,1);
  for(const changes of [{speaker:'Host'},{speakerConfidence:'low'},{blockId:'B0000',speakerBlockId:'B0000'},{speakerBlockId:'B0000'},{quote:quote+'?'},{quote:quote.slice(1)}]){
    assert.equal(verifyQuotes({items:[{...x,...changes}]},blocks,speaker).length,0);
  }
  assert.equal(verifyQuotes({items:[x]},transcriptBlocks(segments),speaker).length,0);
});

function captionFixture(submission={status:'pending',jobId:'private_job-12',billed:0}){
  const ctx=atLimit(),{s,opts}=ctx,calls=[];
  s.ceoVideoBudget={days:{},months:{},spend:{}};
  opts.supadata={
    balance:async()=>{calls.push('balance');return {organizationId:'org',maximum:100,remaining:90};},
    get:async(id,{lang})=>{calls.push(['get',id,lang]);return submission;},
    poll:async(id,{lang})=>{calls.push(['poll',id,lang]);return {status:'pending',jobId:id,billed:0};}
  };
  opts.extractor={extract:async({segments})=>{calls.push(['extract',segments]);return {quotes:[]};}};
  return {...ctx,calls};
}

test('CEO retry slots only poll existing jobs in English and keep the original reservation',async()=>{
  const {s,r,opts,calls}=captionFixture();
  assert.deepEqual(await runCeoVideoStep(opts),{status:'ceo_video_caption_pending'});
  assert.ok(hasPendingCeoCaptionJob(s));
  assert.equal(JSON.stringify(ceoScriptQueue(s,cfg)).includes('private_job'),false);
  await runCeoVideoStep({...opts,now:now+1000});
  assert.deepEqual(calls,['balance',['get',r.video.id,'en']]);
  assert.deepEqual(await runCeoVideoStep({...opts,now:now+1800000}),{status:'ceo_video_caption_pending'});
  assert.deepEqual(calls.at(-1),['poll','private_job-12','en']);
  opts.supadata.poll=async(id,{lang})=>{calls.push(['poll',id,lang]);return {status:'ok',segments,billed:0};};
  assert.deepEqual(await pollCeoCaptionJob({...opts,now:now+3600000}),{status:'ceo_video_caption_ready'});
  assert.equal(hasPendingCeoCaptionJob(s),false);assert.equal(r.captionJob,undefined);
  assert.equal(r.script,segments);assert.deepEqual(s.ceoVideoBudget.spend,{});
  assert.equal((await runCeoVideoStep({...opts,now:now+6*3600000})).status,'ceo_video_no_quotes');
  assert.equal(r.script,undefined);assert.equal(r.source.method,'supadata');
  assert.deepEqual(calls,['balance',['get',r.video.id,'en'],['poll','private_job-12','en'],['poll','private_job-12','en'],['extract',segments]]);
  assert.equal(s.supadata.used,1);assert.equal(s.ceoVideoBudget.days['2026-10-30'],1);assert.equal(s.ceoVideoBudget.months['2026-10'],1);
});

test('unknown billing, partial responses and invalid accepted jobs are never refunded or resubmitted',async()=>{
  for(const submission of [{status:'unavailable'}, {status:'unavailable',httpStatus:206,billed:0},
    {status:'unavailable',httpStatus:202,billed:0},{status:'pending',billed:0},{status:'pending',jobId:'../',billed:0}]){
    const {s,r,opts,calls}=captionFixture(submission);
    await runCeoVideoStep(opts);await runCeoVideoStep({...opts,now:now+86400000});
    assert.equal(r.stage,'caption_failed');assert.equal(s.supadata.used,1);
    assert.equal(s.ceoVideoBudget.months['2026-10'],1);
    assert.deepEqual(calls,['balance',['get',r.video.id,'en']]);
  }
  const {r,opts,calls}=captionFixture();
  r.attempts=1;r.retryAfter=now-1;
  await runCeoVideoStep(opts);assert.deepEqual(calls,[]);
});

test('polls tolerate transient failure, close on invalid or expired results, and never credit a free poll',async()=>{
  for(const result of ['expire','mismatch',{status:'unavailable',httpStatus:404,billed:0},{status:'ok',segments:[]}]){
    const {s,r,opts,calls}=captionFixture();
    await runCeoVideoStep(opts);
    opts.supadata.poll=async()=>{throw Error('temporary');};
    await pollCeoCaptionJob({...opts,now:now+1800000});assert.ok(hasPendingCeoCaptionJob(s));
    if(result==='mismatch')r.captionJob.videoId='unrelated';
    let polls=0;opts.supadata.poll=async()=>{polls++;return result;};
    const time=now+(result==='expire'?8:1)*3600000;
    assert.deepEqual(await runCeoVideoStep({...opts,now:time}),{status:'ceo_video_caption_failed'});
    assert.equal(polls,typeof result==='string'?0:1);assert.equal(r.captionJob,undefined);assert.equal(r.stage,'caption_failed');
    assert.equal(s.supadata.used,1);assert.deepEqual(calls,['balance',['get',r.video.id,'en']]);
  }
});

test('independent transcripts supersede pending jobs, and unused provider scripts are pruned even at AI cap',async()=>{
  const {s,r,opts,runtime,input}=captionFixture();
  await runCeoVideoStep(opts);
  assert.equal((await runtime.importTranscript(input)).status,'ceo_script_queued');
  assert.equal(r.captionJob,undefined);assert.equal(s.supadata.used,1);
  assert.equal((await runCeoVideoStep({...opts,now:now+86400000})).status,'ceo_video_no_quotes');
  assert.equal(r.source.method,'youtube_ui');

  const other=captionFixture();await runCeoVideoStep(other.opts);
  other.opts.supadata.poll=async()=>({status:'ok',segments});
  other.s.ceoVideoBudget.spend['2026-10']=400000;
  assert.equal((await runCeoVideoStep({...other.opts,now:now+1800000})).status,'ceo_video_budget');
  assert.equal(other.r.script,segments);
  await runCeoVideoStep({...other.opts,now:now+4*86400000});
  assert.equal(other.r.script,undefined);assert.equal(other.r.stage,'caption_failed');
});

test('legacy HTTP failures require new evidence, preserve spend and are never retried via the caption provider',async()=>{
  const {s,r,runtime,input,opts}=atLimit();let charges=0;
  r.stage='extract_failed';r.failure='luna_http_error';r.processedAt=now-1000;
  const supadata={balance:async()=>{charges++;}};
  const extractor={extract:async()=>{throw Object.assign(Error('luna_http_error'),{httpStatus:400});}};
  assert.equal((await runCeoVideoStep({...opts,supadata,extractor})).status,'ceo_video_none');
  assert.equal(ceoScriptQueue(s,cfg).length,1);
  assert.equal((await runtime.importTranscript(input)).status,'ceo_script_queued');
  assert.equal(r.recovery.priorFailure,'luna_http_error');
  assert.equal((await runCeoVideoStep({...opts,supadata,extractor})).status,'ceo_video_extract_failed');
  assert.equal(r.extractHttpStatus,400);assert.equal(charges,0);assert.equal(s.ceoVideoBudget.spend['2026-10'],320000);
  assert.equal(ceoScriptQueue(s,cfg).length,0);
  assert.equal((await runtime.importTranscript(input)).status,'already_recorded');
});

test('historic publisher interviews use public metadata and exact identities, never paid caption fallback',async()=>{
  const channelId='UCSHZKyawb77ixDdsGog4iWA',publishedAt='2023-12-14T12:00:00Z';
  const item=(id,title,channel=channelId)=>({id,snippet:{channelId:channel,publishedAt,title,liveBroadcastContent:'none'},status:{privacyStatus:'public'},contentDetails:{duration:'PT1H'}});
  const fetcher=async url=>{
    assert.equal(url.pathname,'/youtube/v3/videos');
    assert.equal(url.searchParams.get('id').split(',').length,6);
    return {ok:true,json:async()=>({items:[
      item('jvqFAi7vkBc','Sam Altman: GPT and Elon Musk'),item('DcWqzZ3I2cY','Jeff Bezos: Amazon and Blue Origin'),
      item('PgGKhsWhUu8','Bill Ackman: Investing','other'),item('vif8NQcjVf0','Jensen Huang: NVIDIA'),
      item('aaaaaaaaaaa','Jensen Huang: NVIDIA'),
    ]})};
  };
  const rows=await ceoVideoDiscovery({apiKey:'mock',clock:()=>now,fetcher}).archive();
  assert.deepEqual(rows.map(v=>matchCeoVideo(v).personId),['sam-altman','jeff-bezos','jensen-huang']);
  assert.ok(!matchCeoVideo({...rows[0],title:'Sundar Pichai: AI'}));
  let reads=0,charges=0;
  const s=memoryState(),discovery={list:async()=>[],archive:async()=>{reads++;return [rows[1]];}};
  const base={s,save:async()=>{},c:cfg,now,discovery,supadata:{balance:async()=>{charges++;}},extractor:{extract:async()=>({quotes:[{text:'Blue Origin has a plan.'},{text:'Amazon has a plan.'}]})}};
  await runCeoVideoStep({...base,publisher:{supports:()=>true,get:async()=>null}});
  assert.equal(charges,0);assert.equal(ceoScriptQueue(s,cfg).length,0);
  await runCeoVideoStep({...base,now:now+86400000,publisher:{supports:()=>true,get:async()=>({segments:segments.map(x=>({...x,speaker:'Jeff Bezos'}))})}});
  assert.equal(charges,0);assert.equal(reads,1);
  assert.deepEqual(s.ceoVideos.DcWqzZ3I2cY.quotes,[{text:'Amazon has a plan.'}]);
});

test('production Luna request includes the named, strict JSON schema, never describing the host as the executive',async()=>{
  const {createLunaClient}=await import('./lunaClient.mjs');
  let sent;
  const api=createLunaClient({apiKey:'mock',fetcher:async (_url,o)=>{
    sent=JSON.parse(o.body);
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"items":[]}'}]}]});
  }});
  const extractor=createCeoQuoteExtractor({client:{generate:api.generate,countTokens:async a=>({totalTokens:api.estimateInputTokens(a)})}});
  await extractor.extract({video:v('abc12345678','Jensen Huang interview'),personName:'Jensen Huang',segments,maxCostMicros:20000});
  assert.equal(sent.text.format.name,'ceo_quotes');assert.equal(sent.text.format.strict,true);
  assert.equal(sent.text.format.schema.properties.items.items.additionalProperties,false);
  assert.ok(sent.text.format.schema.properties.items.items.required.includes('speakerConfidence'));
  assert.equal(sent.store,false);
});

import {checkedCeoClient,collectCeoPublic,ceoFreeDue,ceoExtractionAudit} from './ceoVideo.mjs';

test('pre-schema request is rejected before any network activity and HTTP errors are redacted',async()=>{
  const {createLunaClient,lunaUsageCost}=await import('./lunaClient.mjs');
  let calls=0;
  const client=checkedCeoClient(createLunaClient({apiKey:'mock',fetcher:async()=>{
    calls++;return Response.json({error:{param:'text.format.schema',message:'private text'}},{status:400});
  }}),lunaUsageCost);
  await assert.rejects(client.generate({contents:'missing format',maxOutputTokens:2500}),/ceo_invalid_request_format/);
  assert.equal(calls,0);
  const {s,r,opts}=atLimit();
  r.script=segments;r.source={method:'youtube_ui'};
  await runCeoVideoStep({...opts,extractor:createCeoQuoteExtractor({client})});
  assert.equal(calls,1);assert.equal(r.extractHttpStatus,400);assert.equal(r.responseClass,'response_format');
  assert.equal(JSON.stringify(s).includes('private text'),false);
  assert.equal(ceoExtractionAudit(s,cfg).responseClasses.response_format,1);
});

test('legacy errors require fresh public metadata and complete independent English evidence',async()=>{
  const {s,r,opts}=atLimit();
  Object.assign(r,{stage:'extract_failed',failure:'luna_http_error',processedAt:now-1000});
  const before=JSON.stringify(s.ceoVideoBudget);
  const t=Array.from({length:30},(_,i)=>({start:i*30,text:'English transcript '+i}));
  const calls=[];
  const discovery={recheck:async ids=>{assert.deepEqual(ids,[r.video.id]);return [r.video];}};
  const captions={script:async()=>{calls.push('script');return {status:'unavailable',reason:'script_rejected'};},
    direct:async()=>{calls.push('direct');return {status:'ok',segments:t};}};
  assert.equal(ceoFreeDue(s,cfg,now,discovery),true);
  await collectCeoPublic({...opts,discovery,captions});
  assert.deepEqual(calls,['script','direct']);
  assert.equal(r.stage,'waiting');assert.equal(r.source.method,'direct_caption');
  assert.equal(r.recovery.priorFailure,'luna_http_error');
  assert.equal(JSON.stringify(s.ceoVideoBudget),before);assert.equal(s.supadata,null);
  assert.equal(ceoFreeDue(s,cfg,now,discovery),false);
  let runs=0;
  const extractor={extract:async()=>{runs++;return {quotes:[]};}};
  await runCeoVideoStep({...opts,extractor});await runCeoVideoStep({...opts,extractor});
  assert.equal(runs,1);assert.equal(r.stage,'no_quotes');assert.equal(r.script,undefined);
});

test('no retries for a mismatched channel, unknown outcome or unconfirmed speaker',async()=>{
  const {s,r,opts}=atLimit();
  Object.assign(r,{stage:'extract_failed',failure:'luna_http_error',processedAt:now-1000});
  const discovery={recheck:async()=>[{...r.video,channelId:'other'}]};
  let calls=0;const captions={script:async()=>{calls++;}};
  await collectCeoPublic({...opts,discovery,captions});
  assert.equal(ceoExtractionAudit(s,cfg).metadataReview.mismatch,1);
  assert.equal(calls,0);assert.equal(r.stage,'extract_failed');
  r.stage='outcome_unknown';assert.equal(ceoFreeDue(s,cfg,now,discovery),false);
  r.stage='extract_failed';r.video.title='NVIDIA CEO news';
  assert.equal(ceoExtractionAudit(s,cfg).httpFailuresByReason.no_full_name,1);
});

test('CEO batch lookup accepts older public videos and uses the real channel',async()=>{
  const record=v('abcdefghijk','Jensen Huang interview');
  const api=ceoVideoDiscovery({apiKey:'mock',clock:()=>now+90*86400000,fetcher:async url=>{
    assert.equal(new URL(url).searchParams.get('id'),record.id);
    return Response.json({items:[{id:record.id,status:{privacyStatus:'public'},contentDetails:{duration:'PT15M'},
      snippet:{channelId:record.channelId,title:record.title,publishedAt:new Date(record.publishedAt).toISOString(),liveBroadcastContent:'none'}}]});
  }});
  const [updated]=await api.recheck([record.id]);
  assert.equal(updated.channelId,record.channelId);assert.equal(updated.durationSeconds,900);
});

test('regular interview acquisition uses English free sources before the shared native budget',async()=>{
  const {r,s,opts}=atLimit();
  const calls=[];
  const publicCaptions={script:async()=>{calls.push('script');return {reason:'public_rate_limited'};},
    direct:async()=>{calls.push('direct');return {status:'unavailable'};}};
  const transcriptApi={limit:1,get:async(video,lang)=>{
    calls.push(lang);
    return {status:'ok',segments:Array.from({length:30},(_,i)=>({start:i*30,text:'English sentence '+i}))};
  }};
  const result=await runCeoVideoStep({...opts,extractor:{},publicCaptions,transcriptApi});
  assert.equal(result.status,'ceo_video_caption_ready');
  assert.deepEqual(calls,['script','direct','en']);
  assert.equal(r.source.method,'transcript_api');
  assert.deepEqual(s.transcriptApi.ids,[r.video.id]);
  assert.equal(s.supadata,null);
});

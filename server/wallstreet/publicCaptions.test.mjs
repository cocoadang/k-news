import assert from 'node:assert/strict';
import test from 'node:test';
import {createPublicCaptions} from './publicCaptions.mjs';

const v = {id:'aB0-123456_',channelId:'UC3pfEoxaRDT6hvZZjpHu7Tg',durationSeconds:400};
const origin = 'https://www.youtube.com';
const panel = 'engagement-panel-searchable-transcript';
const watch = origin+'/watch?v='+v.id+'&hl=ko';
const endpoint = '/youtubei/v1/get_transcript';
const direct = origin+'/api/timedtext?v='+v.id+'&lang=ko';
const korean = {languageCode:'ko',baseUrl:direct};
const segments = Array.from({length:20},(_,i)=>({start:i*20,text:'주식 & 경제 '+i}));
const rows = (data=segments) => ({transcriptRenderer:{content:{transcriptSearchPanelRenderer:{body:{
  transcriptSegmentListRenderer:{initialSegments:data.map(s=>({transcriptSegmentRenderer:{
    startMs:String(1000*s.start),snippet:{runs:[{text:s.text}]},
  }}))},
}}}}});
const continuation = (path=endpoint) => ({continuationItemRenderer:{continuationEndpoint:{
  commandMetadata:{webCommandMetadata:{apiUrl:path,sendPost:true}},getTranscriptEndpoint:{params:'published-parameters'},
}}});
function html({details={},status='OK',content=continuation(),tracks=[korean]}={}) {
  const player = {playabilityStatus:{status},videoDetails:{
    videoId:v.id,channelId:v.channelId,lengthSeconds:'400',...details,
  },captions:{playerCaptionsTracklistRenderer:{captionTracks:tracks}}};
  const data = {engagementPanels:[{engagementPanelSectionListRenderer:{targetId:panel,content}}]};
  return '<script>var ytInitialPlayerResponse = '+JSON.stringify(player)+';</script>'+
    '<script>var ytInitialData = '+JSON.stringify(data)+'; ignored()</script>'+
    '<script>ytcfg.set({"INNERTUBE_CLIENT_VERSION":"2.20260101.01.00"});</script>';
}
const page = (s,type='text/html')=>new Response(s,{headers:{'content-type':type}});
function source(options,handler){
  const calls=[];
  const c=createPublicCaptions({fetcher:async(url,init)=>{
    calls.push({url,init});
    if(url===watch)return page(html(options));
    return handler?.(url,init);
  }});
  return {c,calls};
}
test('reads embedded time-coded transcript and never executes page JS',async()=>{
  const {c,calls}=source({content:rows()});
  assert.deepEqual(await c.script(v),{status:'ok',segments});
  assert.equal(calls.length,1);
});
test('uses the public page’s own transcript continuation without credentials',async()=>{
  const {c,calls}=source({},()=>Response.json({actions:[{updateEngagementPanelAction:{targetId:panel,content:rows()}}]}));
  assert.deepEqual(await c.script(v),{status:'ok',segments});
  assert.deepEqual(calls.map(r=>r.url),[watch,origin+endpoint]);
  for (const {init} of calls) {
    assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'omit');
    assert(init.signal instanceof AbortSignal);
    assert(!/cookie|authorization|api-key/i.test(JSON.stringify(init.headers)));
  }
  assert.equal(calls[1].init.method,'POST');
  assert.equal(JSON.parse(calls[1].init.body).params,'published-parameters');
});
test('failed panel reuses verified watch page for Korean XML, preferring original captions to ASR',async()=>{
  const tracks=[{languageCode:'en',baseUrl:direct.replace('ko','en')},
    {...korean,kind:'asr',baseUrl:direct+'&kind=asr'},korean];
  const {c,calls}=source({tracks},url=>url===direct?
    page('<transcript>'+segments.map(s=>'<text start="'+s.start+'" dur="15">'+s.text.replace('&','&amp;')+'</text>').join('')+'</transcript>','text/xml'):
    new Response(null,{status:400}));
  assert.equal((await c.script(v)).status,'unavailable');
  assert.deepEqual(await c.direct(v),{status:'ok',segments});
  assert.deepEqual(calls.map(r=>r.url),[watch,origin+endpoint,direct]);
});
test('direct-only path parses timed JSON with punctuation and ignores layout events',async()=>{
  const {c,calls}=source({},()=>Response.json({events:[{},...segments.map(s=>({tStartMs:s.start*1000,segs:[{utf8:s.text}]}))]}));
  assert.deepEqual(await c.direct(v),{status:'ok',segments});
  assert.deepEqual(calls.map(r=>r.url),[watch,direct]);
});
test('rejects restricted playback, mismatched identities, live broadcasts and malformed metadata',async()=>{
  for (const options of [{status:'LOGIN_REQUIRED'},...[
    {isLiveContent:true},{videoId:'abc12345678'},{channelId:'other'},{lengthSeconds:'1000'},{isPrivate:true},
  ].map(details=>({details}))]) {
    const {c,calls}=source(options);
    assert.equal((await c.script(v)).status,'unavailable');
    assert.equal((await c.direct(v)).status,'unavailable');
    assert.equal(calls.length,1);
  }
  const {c,calls}=source({});
  for (const input of [null,{...v,id:'../bad'},{...v,isShort:true},{...v,durationSeconds:179}])
    assert.equal((await c.script(input)).status,'unavailable');
  assert.equal(calls.length,0);
});
test('refuses foreign URLs, changed or repeated IDs and unapproved continuations',async()=>{
  for (const baseUrl of [direct.replace('www.youtube.com','example.com'),direct.replace('https:','http:'),
    direct.replace(v.id,'abc12345678'),direct+'&v=x',direct+'&tlang=ko',direct.replace('timedtext','other')]) {
    const {c,calls}=source({tracks:[{...korean,baseUrl}],content:continuation('https://example.com')});
    assert.equal((await c.script(v)).status,'unavailable');
    assert.equal((await c.direct(v)).status,'unavailable');
    assert.equal(calls.length,1);
  }
});
test('empty, oversized, incomplete and failed responses do not leak data',async()=>{
  for (const response of [()=>page('','text/xml'),()=>page('a'.repeat(3*1024*1024+1),'application/json'),
    ()=>Response.json({events:[{tStartMs:0,segs:[{utf8:'일부만'}]}]}),
    ()=>{throw Error('https://secret.example?signature=private');}]) {
    const {c}=source({},response);
    const result=await c.direct(v);
    assert.equal(result.status,'unavailable');
    assert.match(result.reason,/^[a-z_]+$/);
    assert.doesNotMatch(JSON.stringify(result),/signature|private|일부만/);
  }
});

test('a slow watch page cannot consume the transcript timeout, and empty tracks are observable',async()=>{
  const {c,calls}=source({},url=>url===direct?page('','text/xml'):new Response(null,{status:400}));
  assert.deepEqual(await c.script(v),{status:'unavailable',reason:'script_rejected'});
  assert.notEqual(calls[0].init.signal,calls[1].init.signal);
  assert.deepEqual(await c.direct(v),{status:'unavailable',reason:'empty_track'});
  assert.equal(calls.length,3);
});
test('a rate-limited public script does not trigger another request to the same site for its direct track',async()=>{
  const {c,calls}=source({},()=>new Response(null,{status:429}));
  assert.equal((await c.script(v)).reason,'public_rate_limited');
  assert.equal((await c.direct(v)).reason,'public_rate_limited');
  assert.equal(calls.length,2);
});

test('window assignment and Korean srv3 spans use the verified video and track', async()=>{
  const raw='<timedtext format="3"><body>'+segments.map(s=>
    '<p t="'+s.start*1000+'"><s>주식 &amp; </s><s t="50">경제 '+s.start/20+'</s></p>').join('')+'</body></timedtext>';
  const c=createPublicCaptions({fetcher:async url=>url===watch?
    page(html().replace('var ytInitialPlayerResponse','window["ytInitialPlayerResponse"]')):
    page(raw,'text/xml')});
  assert.deepEqual(await c.direct(v),{status:'ok',segments});
});
test('a restricted player cannot be used to request a track',async()=>{
  const {c,calls}=source({status:'LOGIN_REQUIRED'});
  assert.equal((await c.script(v)).reason,'watch_restricted');
  assert.equal((await c.direct(v)).reason,'watch_restricted');
  assert.equal(calls.length,1);
});

test('English capture requires a native English track and rejects a Korean-only track',async()=>{
  const data=segments.map((s,i)=>({...s,text:'English transcript '+i}));
  const track={languageCode:'en',baseUrl:direct.replace('lang=ko','lang=en')};
  const create=tracks=>createPublicCaptions({language:'en',fetcher:async(url,init)=>{
    assert.ok(url.endsWith('&hl=en'));assert.match(init.headers['Accept-Language'],/^en/);
    return page(html({tracks,content:rows(data)}));
  }});
  assert.deepEqual(await create([track]).script(v),{status:'ok',segments:data});
  assert.equal((await create([korean]).script(v)).reason,'track_unavailable');
  assert.equal((await create([{...track,baseUrl:track.baseUrl+'&tlang=en'}]).direct(v)).reason,'track_unavailable');
});

test('a panel-only 403 preserves the verified original and automatic tracks',async()=>{
  const asr=direct+'&kind=asr';
  const {c,calls}=source({tracks:[korean,{...korean,kind:'asr',baseUrl:asr}]},url=>{
    if(url===origin+endpoint)return new Response(null,{status:403});
    if(url===direct)return page('','text/xml');
    return Response.json({events:segments.map(s=>({tStartMs:s.start*1000,segs:[{utf8:s.text}]}))});
  });
  assert.equal((await c.script(v)).reason,'script_forbidden');
  assert.deepEqual(await c.direct(v),{status:'ok',segments});
  assert.deepEqual(calls.map(x=>x.url),[watch,origin+endpoint,direct,asr]);
});
test('supports a nested transcript command and a list of timed view models',async()=>{
  const original=continuation().continuationItemRenderer.continuationEndpoint;
  const content={continuationItemRenderer:{continuationEndpoint:{commandExecutorCommand:{commands:[original]}}}};
  const body={transcriptSegmentListRenderer:{contents:segments.map(s=>({
    transcriptSegmentViewModel:{startMs:s.start*1000,segment:{content:s.text}}
  }))}};
  const {c}=source({content},()=>Response.json({onResponseReceivedEndpoints:[
    {updateEngagementPanelAction:{targetId:panel,content:{transcriptRenderer:{body}}}}
  ]}));
  assert.deepEqual(await c.script(v),{status:'ok',segments});
});

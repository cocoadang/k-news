import test from 'node:test';import assert from 'node:assert/strict';
import {uploadsDiscovery,verifyDiscoveredVideo} from './uploadsDiscovery.mjs';
const channel='UChlv4GSd7OQl3js-jkLOnFA',now=Date.parse('2026-10-29T09:00:00Z'),id='npCgb7sMj_0';
const video=(patch={})=>({id,snippet:{channelId:channel,title:'크립토 PLUS',description:'광고',publishedAt:'2026-10-29T01:00:00Z',liveBroadcastContent:'none'},contentDetails:{duration:'PT45M'},status:{privacyStatus:'public'},...patch});
const config={approved:true,apiKey:'SYNTHETIC_TEST_KEY_1',activatedAt:now-86400000,clock:()=>now};
test('official upload pagination finds beyond RSS15, deduplicates and passes key only in header',async()=>{
 const calls=[];let pages=0;
 const d=uploadsDiscovery({...config,fetcher:async(url,opts)=>{calls.push(url.pathname);assert(!url.searchParams.has('key'));assert.equal(opts.headers['X-Goog-Api-Key'],'SYNTHETIC_TEST_KEY_1');let data;
 if(url.pathname.endsWith('/channels'))data={items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUhlv4GSd7OQl3js-jkLOnFA'}}}]};
 else if(url.pathname.endsWith('/playlistItems'))data=++pages===1?{items:[],nextPageToken:'SYNTHETIC_TEST_KEY_0'}:{items:[{contentDetails:{videoId:id}},{contentDetails:{videoId:id}}]};
 else{assert.equal(url.searchParams.get('id'),id);data={items:[video(),video()]};}return Response.json(data);}});
 const rows=await d.list(channel);assert.equal(rows.length,1);assert.equal(rows.coverageComplete,true);assert.equal(calls.length,4);
});
test('API errors stop without retry; wrong channel or missing credential never calls HTTP',async()=>{
 let calls=0;const fetcher=async()=>{calls++;return new Response('',{status:403});};
 await assert.rejects(uploadsDiscovery({...config,fetcher}).list(channel),/403/);assert.equal(calls,1);
 await assert.rejects(uploadsDiscovery({...config,fetcher}).list('wrong'),/configuration/);
 await assert.rejects(uploadsDiscovery({...config,apiKey:'',fetcher}).list(channel),/configuration/);assert.equal(calls,1);
});
test('metadata rejects active live, scheduled, short and foreign channel results',async()=>{
 const variants=[video({liveStreamingDetails:{actualStartTime:'2026-10-29T00:00:00Z'}}),video({liveStreamingDetails:{scheduledStartTime:'2026-10-30T00:00:00Z'}}),video({contentDetails:{duration:'PT60S'}}),video({snippet:{...video().snippet,channelId:'other'}})];
 const d=uploadsDiscovery({...config,fetcher:async url=>Response.json(url.pathname.endsWith('/channels')?{items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUhlv4GSd7OQl3js-jkLOnFA'}}}]}:url.pathname.endsWith('/playlistItems')?{items:[{contentDetails:{videoId:id}}]}:{items:variants})});assert.equal((await d.list(channel)).length,0);
});
test('manual archive verification requires the correct channel, public footage, real end and matching duration',async()=>{
 const live={actualStartTime:'2026-10-29T01:00:00Z',actualEndTime:'2026-10-29T01:45:00Z'};
 const ended=video({liveStreamingDetails:live});
 const verify=(item,allowEndedArchive=true)=>verifyDiscoveredVideo({id,channelId:channel},{
   ...config,now,strictRegular:true,allowEndedArchive,fetcher:async()=>Response.json({items:[item]})});
 assert.equal(await verify(ended,false),null);
 assert.equal((await verify(ended)).archiveEndedAt,Date.parse(live.actualEndTime));
 for(const item of [
  {...ended,status:{privacyStatus:'private'}},
  {...ended,snippet:{...ended.snippet,channelId:'wrong'}},
  {...ended,snippet:{...ended.snippet,liveBroadcastContent:'live'}},
  {...ended,contentDetails:{duration:'PT20M'}},
  ...[undefined,'bad','2026-10-29T00:50:00Z','2026-10-29T10:00:00Z'].map(actualEndTime=>({...ended,liveStreamingDetails:{...live,actualEndTime}}))
 ])assert.equal(await verify(item),null);
});

test('maximum three playlist pages leaves coverage incomplete rather than claiming no gaps',async()=>{
 let pages=0,calls=0;const d=uploadsDiscovery({...config,fetcher:async url=>{calls++;return Response.json(url.pathname.endsWith('/channels')?{items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUhlv4GSd7OQl3js-jkLOnFA'}}}]}:{items:[],nextPageToken:'page'+(++pages)});}});
 const rows=await d.list(channel);assert.equal(pages,3);assert.equal(calls,4);assert.equal(rows.coverageComplete,false);
});
test('regular reconciliation excludes completed live archives without changing legacy discovery and flags incomplete metadata',async()=>{
 const ended=video({liveStreamingDetails:{actualStartTime:'2026-10-29T01:00:00Z',actualEndTime:'2026-10-29T02:00:00Z'}});
 const fetcher=async url=>Response.json(url.pathname.endsWith('/channels')?{items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUhlv4GSd7OQl3js-jkLOnFA'}}}]}:url.pathname.endsWith('/playlistItems')?{items:[{contentDetails:{videoId:id}},{contentDetails:{videoId:'unresolved1'}}]}:{items:[ended]});
 const regular=await uploadsDiscovery({...config,fetcher,regularOnly:true}).list(channel);
 assert.equal(regular.length,0);assert.equal(regular.coverageComplete,false);assert.equal(regular.coverage.metadataMissing,1);
 const legacy=await uploadsDiscovery({...config,fetcher}).list(channel);
 assert.equal(legacy.length,1);
});
test('regular audit retains short-duration and title ambiguity, preactivation and missing metadata instead of declaring complete',async()=>{
 const ids=['shortVideo1','titleVideo1','earlyVideo1','validVideo1','liveVideo01','absentVid01'];
 const mk=(index,patch={})=>({...video(),id:ids[index],...patch});
 const data=[mk(0,{contentDetails:{duration:'PT2M59S'}}),
  mk(1,{snippet:{...video().snippet,title:'쇼츠 광고 매출의 구조'},contentDetails:{duration:'PT4M'}}),
  mk(2,{snippet:{...video().snippet,publishedAt:'2026-10-27T01:00:00Z'}}),
  mk(3),mk(4,{liveStreamingDetails:{actualStartTime:'2026-10-29T01:00:00Z',actualEndTime:'2026-10-29T02:00:00Z'}})];
 const d=uploadsDiscovery({...config,regularOnly:true,maxAgeMs:7*86400000,
  fetcher:async url=>Response.json(url.pathname.endsWith('/channels')?{items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUhlv4GSd7OQl3js-jkLOnFA'}}}]}:url.pathname.endsWith('/playlistItems')?{items:ids.map(videoId=>({contentDetails:{videoId}}))}:{items:data})});
 const batch=await d.list(channel);
 assert.deepEqual(batch.map(v=>v.id),[ids[3]]);
 assert.deepEqual(batch.candidates.map(x=>x.disposition),['format_review_short_duration','format_review_title','before_activation','regular_candidate','live_or_scheduled','metadata_unresolved']);
 assert.equal(batch.coverageComplete,false);assert.equal(batch.coverage.paginationComplete,true);assert.equal(batch.coverage.unresolved,3);
});
test('regular audit keeps exact playlist IDs if metadata fetch fails and can retry at next slot',async()=>{
 const a='abcdefg0001',b='abcdefg0002';let hits=0;
 const fetcher=async url=>{
  if(url.pathname.endsWith('/channels'))return Response.json({items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUhlv4GSd7OQl3js-jkLOnFA'}}}]});
  if(url.pathname.endsWith('/playlistItems'))return Response.json({items:[a,b].map(videoId=>({contentDetails:{videoId}}))});
  hits++;return new Response('',{status:429});
 };
 const batch=await uploadsDiscovery({...config,regularOnly:true,fetcher}).list(channel);
 assert.equal(hits,1);assert.equal(batch.coverageComplete,false);assert.equal(batch.coverage.failure.httpStatus,429);
 assert.deepEqual(batch.candidates.map(x=>[x.id,x.disposition]),[[a,'metadata_unresolved'],[b,'metadata_unresolved']]);
});
test('metadata deadline stops before spending an API request',async()=>{
 let calls=0;const d=uploadsDiscovery({...config,regularOnly:true,fetcher:async()=>{calls++;throw Error('unexpected');}});
 await assert.rejects(d.list(channel,{deadlineAt:now}),/uploads_deadline/);assert.equal(calls,0);
});
test('429 on a later playlist page preserves earlier IDs without issuing metadata calls',async()=>{
 let pages=0,metadata=0;
 const fetcher=async url=>{
  if(url.pathname.endsWith('/channels'))return Response.json({items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUhlv4GSd7OQl3js-jkLOnFA'}}}]});
  if(url.pathname.endsWith('/playlistItems'))return ++pages===1?Response.json({items:[{contentDetails:{videoId:id}}],nextPageToken:'next'}):new Response('',{status:429});
  metadata++;throw Error('unexpected');
 };
 const batch=await uploadsDiscovery({...config,regularOnly:true,fetcher}).list(channel);
 assert.equal(metadata,0);assert.equal(batch.coverage.failure.httpStatus,429);
 assert.equal(batch.coverageComplete,false);assert.equal(batch.candidates[0].id,id);assert.equal(batch.candidates[0].disposition,'metadata_unresolved');
});
test('zero and day-based durations hold format review rather than guessing live',async()=>{
 const a='dayVideo001',b='zeroVid0001';
 const fixture=[{...video(),id:a,contentDetails:{duration:'P1DT2H'}},{...video(),id:b,contentDetails:{duration:'PT0S'}}];
 const d=uploadsDiscovery({...config,regularOnly:true,fetcher:async url=>Response.json(url.pathname.endsWith('/channels')?{items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUhlv4GSd7OQl3js-jkLOnFA'}}}]}:url.pathname.endsWith('/playlistItems')?{items:[a,b].map(videoId=>({contentDetails:{videoId}}))}:{items:fixture})});
 const batch=await d.list(channel);assert.equal(batch.length,0);assert.equal(batch.coverageComplete,false);
 assert.deepEqual(batch.candidates.map(x=>x.disposition),['format_review_duration','format_review_duration']);
});

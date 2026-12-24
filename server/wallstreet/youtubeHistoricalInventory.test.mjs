import test from 'node:test';import assert from 'node:assert/strict';
import {emptyInventory,collectInventoryPage,retryInventoryMetadata,joinInventory} from '../../ops/youtube-uploads-inventory.mjs';
import {PROGRAMMES} from './programmes.mjs';
const channel=PROGRAMMES.find(p=>p.id==='wisdomtooth').channelId,now=Date.parse('2026-12-24T00:00:00Z');
const a='aaaaaaaaaaa',b='bbbbbbbbbbb',c='ccccccccccc';
const vid=(id,patch={})=>({id,snippet:{channelId:channel,title:'정상 영상',publishedAt:'2024-01-01T00:00:00Z',liveBroadcastContent:'none'},contentDetails:{duration:'PT14M'},status:{privacyStatus:'public'},...patch});
test('all candidate IDs persist across pages, old uploads and failed metadata; no fabricated denominator',async()=>{
 let pages=0,metadata=0;
 const fetcher=async(url,options)=>{
  assert.equal(options.headers['X-Goog-Api-Key'],'test-key');assert(!url.searchParams.has('key'));
  if(url.pathname.endsWith('/channels'))return Response.json({items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUxxxxxxxxxxxxxxxxxxxxxx'}}}]});
  if(url.pathname.endsWith('/playlistItems'))return Response.json(++pages===1?{items:[a,b].map(videoId=>({contentDetails:{videoId}})),nextPageToken:'next'}:{items:[{contentDetails:{videoId:c}}]});
  metadata++;if(metadata===1)return new Response('',{status:503});
  return Response.json({items:metadata===2?[vid(c,{contentDetails:{duration:'PT175S'}})]:[vid(a),vid(b)]});
 };
 let state=await collectInventoryPage(emptyInventory(channel,now),{apiKey:'test-key',fetcher,now});
 assert.equal(state.terminalObserved,false);assert.deepEqual(Object.keys(state.rows),[a,b]);assert.equal(state.rows[a].disposition,'metadata_unresolved');
 state=await collectInventoryPage(state,{apiKey:'test-key',fetcher,now:now+1});
 assert.equal(state.terminalObserved,true);assert.equal(state.rows[c].disposition,'format_review_short_duration');
 const before=joinInventory(state,[{id:a,status:'ready',source:'transcript_review'}]);assert.equal(before.eligibleDenominator,null);assert.equal(before.published,1);assert.equal(before.notPublished,2);
 state=await retryInventoryMetadata(state,{apiKey:'test-key',fetcher,now:now+2});
 assert.equal(state.rows[a].disposition,'regular_candidate');assert.equal(state.rows[a].firstObservedAt,now);assert.equal(state.rows[c].disposition,'format_review_short_duration');
 assert.equal(joinInventory(state,[]).eligibleDenominator,null);
});
test('repeated pagination token cannot certify historical traversal',async()=>{
 const fetcher=async url=>Response.json(url.pathname.endsWith('/channels')?{items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUxxxxxxxxxxxxxxxxxxxxxx'}}}]}:{items:[],nextPageToken:'again'});
 let s=await collectInventoryPage(emptyInventory(channel,now),{apiKey:'test',fetcher,now});
 s=await collectInventoryPage(s,{apiKey:'test',fetcher,now});
 assert.equal(s.paginationError,'repeated_or_invalid_token');assert.equal(s.terminalObserved,false);assert.equal(joinInventory(s,[]).paginationComplete,false);
});

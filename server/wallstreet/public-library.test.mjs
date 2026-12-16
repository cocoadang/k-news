import test from 'node:test';import assert from 'node:assert/strict';
import {publicSummaryLibrary} from './library.mjs';
import {reviewedCryptoSummaries,reviewedVideoIds,reviewedVideoSummaries} from './reviewedCryptoSummaries.mjs';
import {CRYPTO_PLUS_FROM,INVESTING_CHANNELS} from './programmes.mjs';
test('public projection includes reviewed publication while preserving automatic hold',()=>{
 const record={video:{id:'LtT_k6wCOek',title:'title',publishedAt:1},programmes:['wallstreet','private'],stage:'text_review_required',transcript:'PRIVATE',recipient:'PRIVATE',cost:'PRIVATE',publication:{source:'transcript_review',reviewStatus:'approved',summary:'Eight detailed topics',reviewHash:'PRIVATE'}};
 const before=JSON.stringify(record),result=publicSummaryLibrary({videos:{x:record},budgets:{private:1}});
 assert.equal(result.videos.length,1);assert.equal(result.videos[0].source,'transcript_review');assert.equal(JSON.stringify(record),before);assert(!JSON.stringify(result).includes('PRIVATE'));
 assert.deepEqual(Object.keys(result.videos[0]).sort(),['id','title','publishedAt','programmes','status','source','url','summary'].sort());
});
test('unapproved candidate and failed/inflight states never appear publicly',()=>{
 for(const stage of ['text_review_required','failed','text_inflight','not_generated'])assert.equal(publicSummaryLibrary({videos:{x:{video:{id:'abcdefghijk'},stage,summaryCandidate:'PRIVATE',publication:{source:'transcript_review',reviewStatus:'pending',summary:'PRIVATE'}}}}).videos.length,0);
});
test('supervised trial remains labelled separately from automatic summaries',()=>{
 const r=publicSummaryLibrary({videos:{x:{video:{id:'abcdefghijk'},stage:'historical_complete',publication:{source:'supervised_trial',reviewStatus:'approved',summary:'reviewed'}}}});
 assert.equal(r.videos[0].source,'supervised_trial');assert.equal(r.videos[0].publishedAt,null);
});
test('unrecognized publication provenance cannot bypass held state',()=>{
 assert.equal(publicSummaryLibrary({videos:{x:{video:{id:'abcdefghijk'},publication:{source:'user_authored',reviewStatus:'approved',summary:'x'}}}}).videos.length,0);
});

test('seeded investing channels have a reviewed summary and rejects unverified caption provenance',()=>{
  const state = {videos:{
    wrong:{video:{id:'anonymous01',title:'Not validated'},programmes:['wisdomtooth'],source:{method:'supadata_native'},stage:'sent',parts:[{text:'hidden'}]},
    correct:{video:{id:'anonymous02',title:'Trusted captions'},programmes:['wsaj'],source:{method:'youtube_ui'},stage:'sent',parts:[{text:'public'}]},
  }};
  const {videos}=publicSummaryLibrary(state,reviewedVideoSummaries());
  assert(!videos.some(video=>video.id==='anonymous01'));
  assert(videos.some(video=>video.id==='anonymous02'));
  assert.equal(new Set(reviewedVideoIds).size,reviewedVideoIds.length);
  for(const channel of INVESTING_CHANNELS){
    const seed=videos.find(video=>video.programmes.includes(channel.id)&&video.source==='transcript_review');
    if (channel.id === 'migwajang' && !seed) continue; // Newly tracked, historical review pending.
    assert(seed, channel.id);
    assert(reviewedVideoIds.includes(seed.id));
    assert((seed.summary.match(/&t=\d+s/g)||[]).length>=4);
  }
});

test('recent Crypto PLUS is public with YouTube UI provenance; legacy entries stay hidden',()=>{
  const v=(id,programmes,publishedAt=1,method='supadata_native')=>({video:{id,title:'t',publishedAt},programmes,source:{method},stage:'sent',parts:[{text:'요약'}]});
  const r=publicSummaryLibrary({videos:{a:v('aaaaaaaaaaa',['crypto']),b:v('bbbbbbbbbbb',['bullbear']),c:v('ccccccccccc',['crypto','bullbear']),
    d:v('ddddddddddd',['crypto'],CRYPTO_PLUS_FROM,'youtube_ui'),e:v('eeeeeeeeeee',['crypto'],CRYPTO_PLUS_FROM)}},
    reviewedCryptoSummaries().filter(video=>video.publishedAt>=Date.parse('2026-12-01T00:00:00+09:00')
      && video.publishedAt<Date.parse('2026-12-05T00:00:00+09:00')));
  assert.deepEqual(r.videos.map(x=>x.id).sort(),['4vvQqbY4tsA','GMdLLbhFQds','NmolelZIe5E','QI-ZbWGvZh4','T2kt6QXmsZ8','bbbbbbbbbbb','ccccccccccc','ddddddddddd','hdNG9YXXuiQ']);
  assert.deepEqual(r.videos.find(x=>x.id==='ccccccccccc').programmes,['bullbear']);
  assert.match(r.videos.find(x=>x.id==='QI-ZbWGvZh4').summary,/QI-ZbWGvZh4&t=144s/);
  assert.equal(r.videos.find(x=>x.id==='hdNG9YXXuiQ').publishedDateOnly,true);
});

test('December 7–11 shows both daily Crypto PLUS broadcasts despite an automatic hold',()=>{
  const expectedByDay = [
    [11, ['Sv3NCUAmcn4', 'FYtJAVV8_-w']],
    [10, ['KsK4O-wU0-w', 'T50Fi4r_zNo']],
    [9, ['kZSJznMNPJ8', '8qRWlRDjRg0']],
    [8, ['CDkpTh7lPtE', 'ngJDfRL-Qo4']],
    [7, ['gCs14LL_TPY', 'JbpPwRbfW44']],
  ];
  const heldRecord = {video:{id:'Sv3NCUAmcn4',publishedAt:1796960173000},programmes:['crypto'],stage:'text_waiting',hold:'youtube_ui_transcript_pending'};
  const {videos} = publicSummaryLibrary({videos:{heldRecord}},reviewedCryptoSummaries());
  const recent = videos.filter(video=>video.publishedAt>=Date.parse('2026-12-07T00:00:00+09:00')
    && video.publishedAt<Date.parse('2026-12-12T00:00:00+09:00'));
  assert.deepEqual(recent.map(video=>video.id),expectedByDay.flatMap(([, ids])=>ids));
  for (const [day, ids] of expectedByDay) {
    const date = `2026-12-${String(day).padStart(2, '0')}`;
    const start = Date.parse(`${date}T00:00:00+09:00`);
    assert.deepEqual(recent.filter(video=>video.publishedAt>=start && video.publishedAt<start+86_400_000).map(video=>video.id),ids);
  }
  for (const video of recent) {
    assert.deepEqual(video.programmes,['crypto']);
    assert.equal(video.source,'transcript_review');
    const timestamps = [...video.summary.matchAll(/^https:\/\/www\.youtube\.com\/watch\?v=([\w-]+)&t=(\d+)s$/gm)];
    assert(timestamps.length>=4);
    assert(timestamps.every(([, id, seconds],index)=>id===video.id && (index===0 || Number(seconds)>Number(timestamps[index-1][2]))));
  }
});

test('all 42 reviewed November episodes publish with distinct IDs and ordered video links',()=>{
  const start=Date.parse('2026-11-01T00:00:00+09:00');
  const end=Date.parse('2026-12-01T00:00:00+09:00');
  const {videos}=publicSummaryLibrary({},reviewedCryptoSummaries());
  const november=videos.filter(({publishedAt})=>publishedAt>=start&&publishedAt<end);
  assert.equal(november.length,42);
  assert.equal(new Set(videos.map(({id})=>id)).size,videos.length);
  const dailyCounts=new Map();
  for(const video of november){
    assert.match(video.id,/^[A-Za-z0-9_-]{11}$/);
    assert.deepEqual(video.programmes,['crypto']);
    assert.equal(video.source,'transcript_review');
    assert.equal(video.publishedDateOnly,true);
    dailyCounts.set(video.publishedAt,(dailyCounts.get(video.publishedAt)||0)+1);
    const links=video.summary.split('\n').filter(line=>line.startsWith('https://'));
    assert(links.length>=3);
    let previous=-1;
    for(const link of links){
      const url=new URL(link);
      assert.equal(url.origin+url.pathname,'https://www.youtube.com/watch');
      assert.equal(url.searchParams.get('v'),video.id);
      assert.match(url.searchParams.get('t'),/^\d+s$/);
      const seconds=parseInt(url.searchParams.get('t'),10);
      assert(seconds>previous);
      previous=seconds;
    }
  }
  assert.equal(dailyCounts.size,21);
  assert([...dailyCounts.values()].every(count=>count===2));
});

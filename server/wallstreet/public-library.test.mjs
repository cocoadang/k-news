import test from 'node:test';import assert from 'node:assert/strict';
import {publicSummaryLibrary} from './library.mjs';
import {reviewedCryptoSummaries} from './reviewedCryptoSummaries.mjs';
import {CRYPTO_PLUS_FROM} from './programmes.mjs';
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

test('recent Crypto PLUS is public with YouTube UI provenance; legacy entries stay hidden',()=>{
  const v=(id,programmes,publishedAt=1,method='supadata_native')=>({video:{id,title:'t',publishedAt},programmes,source:{method},stage:'sent',parts:[{text:'요약'}]});
  const r=publicSummaryLibrary({videos:{a:v('aaaaaaaaaaa',['crypto']),b:v('bbbbbbbbbbb',['bullbear']),c:v('ccccccccccc',['crypto','bullbear']),
    d:v('ddddddddddd',['crypto'],CRYPTO_PLUS_FROM,'youtube_ui'),e:v('eeeeeeeeeee',['crypto'],CRYPTO_PLUS_FROM)}},reviewedCryptoSummaries());
  assert.deepEqual(r.videos.map(x=>x.id).sort(),['4vvQqbY4tsA','GMdLLbhFQds','NmolelZIe5E','QI-ZbWGvZh4','T2kt6QXmsZ8','bbbbbbbbbbb','ccccccccccc','ddddddddddd','hdNG9YXXuiQ']);
  assert.deepEqual(r.videos.find(x=>x.id==='ccccccccccc').programmes,['bullbear']);
  assert.match(r.videos.find(x=>x.id==='QI-ZbWGvZh4').summary,/QI-ZbWGvZh4&t=144s/);
  assert.equal(r.videos.find(x=>x.id==='hdNG9YXXuiQ').publishedDateOnly,true);
});

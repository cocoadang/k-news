import test from 'node:test';
import assert from 'node:assert/strict';
import {CRYPTO_PLUS_FROM, matchProgrammes} from './programmes.mjs';
import {rssDiscovery} from './rssDiscovery.mjs';

const episode={
  id:'7qvbNvC8yHE', channelId:'UChlv4GSd7OQl3js-jkLOnFA',
  title:'2027년 크립토는 ‘증명의 시간’…비트코인 유망 섹터는? | 서동주, 김동환, 윤승식 타이거리서치 센터장',
  description:'', publishedAt:Date.parse('2026-12-21T12:32:00+09:00'), durationSeconds:29*60+19,
  isShort:false, isRebroadcast:false, visibility:'public', status:'completed',
};
const options={activatedAt:CRYPTO_PLUS_FROM,now:episode.publishedAt+3600000,cryptoEpisodeOnly:true};

test('3PRO unlabelled Crypto PLUS needs both hosts and a crypto topic in the title, with explicit programme labels taking precedence',()=>{
  assert.deepEqual(matchProgrammes(episode,options),['crypto']);
  for(const title of ['가상자산 전망 | 김동환·서동주','비트코인 전망 | 서동주, 김동환','시장 전망 [크립토 플러스]']){
    assert.deepEqual(matchProgrammes({...episode,title},options),['crypto'],title);
  }
  for(const title of ['크립토 | 서동주','비트코인 | 김동환','시장 전망 | 서동주, 김동환','비트코인 전망']){
    assert.deepEqual(matchProgrammes({...episode,title,description:episode.title},options),[],title);
  }
  assert.deepEqual(matchProgrammes({...episode,channelId:'foreign'},options),[]);
  assert.deepEqual(matchProgrammes({...episode,title:'[월가 뉴스레터] '+episode.title},options),['wallstreet']);
});

test('unlabelled candidates always require individual episode metadata, including legacy callers',()=>{
  for(const cryptoEpisodeOnly of [true,false]){
    const match=patch=>matchProgrammes({...episode,...patch},{...options,cryptoEpisodeOnly});
    for(const durationSeconds of [15*60,50*60])assert.deepEqual(match({durationSeconds}),['crypto']);
    for(const patch of [{durationSeconds:899},{durationSeconds:3001},{status:'live'},{visibility:'private'},{isRebroadcast:true},{isShort:true}]){
      assert.deepEqual(match(patch),[]);
    }
    for(const suffix of ['라이브','LIVE','전체 방송','풀버전','재방송','하이라이트','쇼츠','공개 예정','회원 전용']){
      assert.deepEqual(match({title:episode.title+' '+suffix}),[],suffix);
    }
    assert.deepEqual(matchProgrammes({...episode,publishedAt:CRYPTO_PLUS_FROM-1},{activatedAt:0,now:CRYPTO_PLUS_FROM,cryptoEpisodeOnly}),[]);
  }
});

test('RSS admits the unlabelled episode only as a candidate pending duration verification',async()=>{
  const item={'yt:videoId':episode.id,'yt:channelId':episode.channelId,title:episode.title,isoDate:new Date(episode.publishedAt).toISOString()};
  const feed=rssDiscovery({approved:true,fetcher:async()=>({ok:true,text:async()=>''}),
    parseFeed:async()=>({items:[item,{...item,'yt:videoId':'otherShow01',title:'비트코인 | 김동환'}]})});
  const rows=await feed.list(episode.channelId);
  assert.deepEqual(rows.map(v=>v.id),[episode.id]);
  assert.deepEqual(matchProgrammes(rows[0],options),[]);
  assert.deepEqual(matchProgrammes(rows[0],{...options,allowProviderVerification:true}),['crypto']);
  const verified={...rows[0],status:'completed',isShort:false,durationSeconds:episode.durationSeconds};
  assert.deepEqual(matchProgrammes(verified,options),['crypto']);
  assert.deepEqual(matchProgrammes({...verified,durationSeconds:3600},options),[]);
});

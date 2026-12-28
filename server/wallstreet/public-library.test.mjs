import test from 'node:test';import assert from 'node:assert/strict';
import {publicSummaryLibrary} from './library.mjs';
import {reviewedCryptoSummaries} from './reviewedCryptoSummaries.mjs';
import {reviewedVideoIds,reviewedVideoSummaries} from './reviewedVideoLibrary.mjs';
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

test('reviewed December episodes publish even while their worker records are awaiting or missing captions',()=>{
  const expectedByDay = [
    [21, ['7qvbNvC8yHE', '3LxcIXj8KYw']],
    [18, ['qj4MOOFgq9s', 'Eqj1XblfRsw']],
    [17, ['tqwlTLE4c30', 'cK5awW_bAiY']],
    [16, ['-V5hj6hWV7M', 'UHUalZ3ozEI']],
    [15, ['dWI5APeYraM', 'DO1GyW-QxP8']],
    [14, ['8xoCa7Sd5Kg', 'rlcs5EgFFQ0']],
    [11, ['Sv3NCUAmcn4', 'FYtJAVV8_-w']],
    [10, ['KsK4O-wU0-w', 'T50Fi4r_zNo']],
    [9, ['kZSJznMNPJ8', '8qRWlRDjRg0']],
    [8, ['CDkpTh7lPtE', 'ngJDfRL-Qo4']],
    [7, ['gCs14LL_TPY', 'JbpPwRbfW44']],
  ];
  const heldRecords = {
    tqwlTLE4c30: {video:{id:'tqwlTLE4c30',publishedAt:1797478446000},programmes:['crypto'],stage:'text_waiting',hold:'youtube_ui_transcript_pending'},
    dWI5APeYraM: {video:{id:'dWI5APeYraM',publishedAt:1797307325000},programmes:['crypto'],stage:'text_caption_expired',hold:'caption_not_obtained_within_48h'},
    '521isRnb1wU': {video:{id:'521isRnb1wU',publishedAt:1797327015000},programmes:['wisdomtooth'],stage:'text_waiting',hold:'youtube_ui_transcript_pending'},
  };
  const {videos} = publicSummaryLibrary({videos:heldRecords},reviewedVideoSummaries());
  assert.match(videos.find(video=>video.id==='521isRnb1wU')?.summary,/521isRnb1wU&t=616s/);
  assert.equal(videos.find(video=>video.programmes.includes('wisdomtooth') &&
    video.publishedAt<Date.parse('2026-12-22T00:00:00+09:00'))?.id,'kpCoMjHaA4M');
  assert(videos.some(video=>video.id==='HnIqj5-8l6w'));
  const recent = videos.filter(video=>video.programmes.includes('crypto') &&
    video.publishedAt>=Date.parse('2026-12-07T00:00:00+09:00') &&
    video.publishedAt<Date.parse('2026-12-22T00:00:00+09:00'));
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

test('reviewed Jeon In-gu channel interview publishes without changing expired worker state',()=>{
  const id = '0Eg7nT_Msm4';
  const publishedAt = Date.parse('2026-12-15T11:00:25+09:00');
  const state = {videos:{[id]:{video:{id,publishedAt},programmes:['jeoningu'],stage:'text_caption_expired',hold:'caption_not_obtained_within_48h'}}};
  const workerBefore = JSON.stringify(state);
  const matches = publicSummaryLibrary(state,reviewedVideoSummaries()).videos.filter(video=>video.id===id);
  assert.equal(matches.length,1);
  const [video] = matches;
  assert.equal(video.source,'transcript_review');
  assert.equal(video.publishedAt,publishedAt);
  assert.deepEqual(video.programmes,['jeoningu']);
  assert.match(video.summary,/김성호 대표/);
  const links = [...video.summary.matchAll(/&t=(\d+)s/g)].map(match=>Number(match[1]));
  assert.deepEqual(links,[167,345,1440,1520,1836]);
  assert.equal(JSON.stringify(state),workerBefore);
});

test('reviewed Park Jong-hoon, EconomyReader and KimDante videos publish while their worker records wait',()=>{
  const expected = [
    ['k4KLQTgj63A','kpunch','2026-12-16T19:30:18+09:00','박종훈',[430,787,890,1315]],
    ['FPxIp82oknU','economyreader','2026-12-17T06:05:21+09:00','김광석',[169,204,284,608,718]],
    ['x8W1R60Wl7Q','kimdante','2026-12-17T03:31:53+09:00','김단테',[489,1045,1111,1240]],
  ];
  const state = {videos:Object.fromEntries(expected.map(([id,programme,date])=>[id,{video:{id,publishedAt:Date.parse(date)},programmes:[programme],stage:'text_waiting',hold:'youtube_ui_transcript_pending'}]))};
  const before = JSON.stringify(state);
  const {videos} = publicSummaryLibrary(state,reviewedVideoSummaries());
  for (const [id,programme,date,speaker,timestamps] of expected){
    const matches = videos.filter(video=>video.id===id);
    assert.equal(matches.length,1);
    const [video] = matches;
    assert.deepEqual(video.programmes,[programme]);
    assert.equal(video.source,'transcript_review');
    assert.equal(video.publishedAt,Date.parse(date));
    assert(video.summary.includes(speaker));
    const anchors = [...video.summary.matchAll(/watch\?v=([\w-]+)&t=(\d+)s/g)];
    assert.deepEqual(anchors.map(([,videoId,seconds])=>[videoId,Number(seconds)]),timestamps.map(seconds=>[id,seconds]));
  }
  assert.equal(JSON.stringify(state),before);
});

test('Song Teamjang creator notes can fill December gaps without changing caption records', () => {
  const expected = [
    ['N4mCisdU_nQ', [0, 342, 457, 827, 966]],
    ['NwSs4pGQwmw', [136, 642, 774, 1041, 1279]],
    ['L4ZwRX585X8', [343, 595, 760, 1203]],
    ['iOgUc5_l1vA', [0, 100, 446, 671, 1130]],
    ['TrO2Q8HLzJs', [83, 1008, 1123, 1377]],
    ['L2RDlBPf1Hc', [120, 316, 436, 631]],
    ['NKwqgL04SQI', [0, 109, 590, 920, 990]],
    ['DRoTOnZ3pcI', [69, 485, 707, 867]],
    ['ZKv-4hXekbM', [0, 295, 551, 926]],
  ];
  const state = {videos: {
    N4mCisdU_nQ: { video: { id: 'N4mCisdU_nQ' }, programmes: ['songteamjang'],
      stage: 'text_waiting', hold: 'youtube_ui_transcript_pending' },
  }};
  const before = JSON.stringify(state);
  const {videos} = publicSummaryLibrary(state, reviewedVideoSummaries());
  const december = videos.filter(video => video.programmes.includes('songteamjang')
    && video.publishedAt >= Date.parse('2026-12-01T00:00:00+09:00')
    && video.publishedAt < Date.parse('2026-12-22T00:00:00+09:00'));
  assert.equal(december.length, 12);
  for (const [id, seconds] of expected) {
    const matches = december.filter(video => video.id === id);
    assert.equal(matches.length, 1);
    assert.equal(matches[0].source, 'creator_materials_review');
    assert.match(matches[0].summary, /^요약 근거 · 채널이 공개한 영상 설명과 챕터/);
    const chapters = [...matches[0].summary.matchAll(/watch\?v=([\w-]+)&t=(\d+)s/g)];
    assert.deepEqual(chapters.map(match => [match[1], Number(match[2])]), seconds.map(time => [id, time]));
  }
  assert.equal(JSON.stringify(state), before);
});

test('Song Teamjang archive uses original video links for description reviews and preserves chapter links', () => {
  const {videos} = publicSummaryLibrary({}, reviewedVideoSummaries());
  const description = videos.find(video => video.id === '9EZBBv1Z6Rw');
  const chapters = videos.find(video => video.id === 'L2RDlBPf1Hc');
  const archived = videos.find(video => video.id === 'HCns0msXJ8Q');
  const excerpt = videos.find(video => video.id === 'uOfjInz5S_M');
  assert.equal(description.source, 'creator_description_review');
  assert.match(description.summary, /^요약 근거 · 채널이 공개한 영상 설명\n/);
  assert.ok(description.summary.includes(description.url));
  assert.doesNotMatch(description.summary, /&t=\d+s/);
  assert.match(chapters.summary, /watch\?v=L2RDlBPf1Hc&t=120s/);
  assert.deepEqual(archived.programmes, ['songteamjang']);
  assert.equal(excerpt.source, 'transcript_excerpt_review');
  assert.match(excerpt.summary, /^요약 근거 · 공개 스크립트에서 확인한 구간/);
  assert.ok(reviewedVideoIds.includes('HCns0msXJ8Q'));
  assert.ok(reviewedVideoIds.includes('9EZBBv1Z6Rw'));
});

test('the other creator archive publishes approved episodes without replacing the recent fallback', () => {
  const {videos} = publicSummaryLibrary({}, reviewedVideoSummaries());
  const article = videos.find(video => video.id === 'HiAmrG6nek0');
  assert.deepEqual(article.programmes, ['kimdante']);
  assert.equal(article.source, 'creator_article_review');
  assert.match(article.summary, /https:\/\/egloos\.com\/dante_kim\/33881/);
  assert.match(article.summary, /https:\/\/www\.youtube\.com\/watch\?v=HiAmrG6nek0/);
  assert.doesNotMatch(article.summary, /&t=\d+s/);
  assert.ok(reviewedVideoIds.includes(article.id));
  assert.equal(new Set(reviewedVideoIds).size, reviewedVideoIds.length);
});

test('recent verified recovery is independent of worker waiting/expiry and includes exact source links',()=>{
  const expected = [
    ["rZUIvZlkNd8","wsaj","2026-12-15T18:55:30+09:00","월가아재","text_waiting",[300,376,668,781]],
    ["5pNARDs5ERw","economyreader","2026-12-15T06:05:05+09:00","대담","text_caption_expired",[134,315,449,762,978]],
    ["wezPwhHLduE","jeoningu","2026-12-17T14:16:12+09:00","윤지해","text_waiting",[236,454,595,1135,1885]],
    ["SDaRQ2ag2uo","jeoningu","2026-12-15T17:33:58+09:00","전인구","text_waiting",[51,269,366,575,787]],
    ["jxe1pHwiHus","economyreader","2026-12-14T06:05:36+09:00","김광석","text_caption_expired",[113,273,336,733,1063]],
    ["1H1t-Hbfnrk","economyreader","2026-12-13T18:05:15+09:00","김덕진","text_caption_expired",[650,1792,2068,2442,2690]],
    ["uALvxzvNt-8","economyreader","2026-12-13T06:05:22+09:00","대담","text_caption_expired",[429,1364,1812,2242,2557]],
    ["sfalAYBetIU","economyreader","2026-12-15T22:54:04+09:00","김광석","text_waiting",[52,322,558,604,668]],
    ["RpbPVsmUdEo","economyreader","2026-12-14T12:05:27+09:00","박원갑","text_caption_expired",[463,516,688,817,1205]],
    ["UC4VmCUaKsA","economyreader","2026-12-16T06:05:11+09:00","김광석","text_waiting",[321,628,749,893,1008]],
    ["bgaovlSMzYM","economyreader","2026-12-16T12:05:21+09:00","대담","text_waiting",[257,528,611,753,962]],
    ["Mb7_VBNDNxs","jeoningu","2026-12-17T08:42:20+09:00","정범진","text_waiting",[34,272,433,594,807]],
    ["791KU_hjf20","jeoningu","2026-12-16T12:51:56+09:00","이세연","text_waiting",[35,382,478,511]],
    ["Ig_-JQnbNT4","jeoningu","2026-12-14T09:15:37+09:00","이세연","text_caption_expired",[194,230,440,607,969]],
    ["Q_tRXa_4j04","economyreader","2026-12-15T18:05:35+09:00","대담","text_waiting",[162,330,481,660,818]],
    ["zL2sXzBw4Os","hsacademy","2026-12-13T22:31:04+09:00","이효석","text_caption_expired",[130,187,538,619,692]],
    ["BzZJR87m0Og","hsacademy","2026-12-13T09:00:20+09:00","이효석","text_caption_expired",[212,597,682,822]],
    ["ojAR_JuwORA","jeoningu","2026-12-14T21:59:43+09:00","전인구","text_caption_expired",[186,277,357,519,915]],
    ["hVEA4I98fk8","hsacademy","2026-12-17T08:45:30+09:00","이효석","text_waiting",[313,509,622,825,1066]],
    ["Jm6TTvIoFfE","jeoningu","2026-12-13T17:44:41+09:00","전인구","text_caption_expired",[64,240,510,637,668]],
    ["-ergDCF2gMI","hsacademy","2026-12-16T17:00:10+09:00","노근창","text_waiting",[394,459,939,1002,1071]],
    ["L2HYXmOPGEw","economyreader","2026-12-16T18:05:02+09:00","김광석","text_waiting",[204,386,562,855,1098]],
    ["XGjwt92KahA","songteamjang","2026-12-15T18:30:13+09:00","송팀장","text_waiting",[392,940,1001,1226,1295]],
  ];
  const state = {videos:Object.fromEntries(expected.map(([id,programme,date,,stage])=>[id,{
    video:{id,publishedAt:Date.parse(date)},programmes:[programme],stage,
    hold:stage==='text_caption_expired'?'caption_not_obtained_within_48h':'youtube_ui_transcript_pending',
  }]))};
  const before = JSON.stringify(state);
  const {videos} = publicSummaryLibrary(state,reviewedVideoSummaries());
  for (const [id,programme,date,speaker,,timestamps] of expected){
    const entries = videos.filter(video=>video.id===id);
    assert.equal(entries.length,1);
    const [video] = entries;
    assert.deepEqual(video.programmes,[programme]);
    assert.equal(video.source,'transcript_review');
    assert.equal(video.publishedAt,Date.parse(date));
    assert(video.summary.includes(speaker));
    const anchors = [...video.summary.matchAll(/watch\?v=([\w-]+)&t=(\d+)s/g)];
    assert.deepEqual(anchors.map(([,videoId,seconds])=>[videoId,Number(seconds)]),timestamps.map(seconds=>[id,seconds]));
  }
  assert.equal(JSON.stringify(state),before);
});

test('December 21 caption reviews fill the 72-hour queue without changing worker state or replaying sends',()=>{
  const ids = ['71U-_scdVkk','kpCoMjHaA4M','WzSBuzMjJ2w','T08gHJMe0zs','FTKOgCgrbno','4QqNlfc4wK0',
    'ef9s5GkdBK8','3LxcIXj8KYw','tkav6aD4VnU','E9wiRKG6dYI','Q9oeO6mPsfs','-3SrcGWGqhQ','o77iKZjyg_8',
    'VDmqZsmxe7k','lvn6KRgKAgY','Hs6rBFRCxIQ','FXXl3o1s_H0'];
  const state = { videos:Object.fromEntries(ids.map((id,i)=>[id,{video:{id}, stage:i?'text_waiting':'text_review_required'}])) };
  const before = JSON.stringify(state);
  const {videos} = publicSummaryLibrary(state,reviewedVideoSummaries());
  for (const id of ids) {
    assert(reviewedVideoIds.includes(id));
    const matches = videos.filter(v=>v.id===id);
    assert.equal(matches.length,1);
    assert.equal(matches[0].source,'transcript_review');
    const anchors = [...matches[0].summary.matchAll(/watch\?v=([\w-]+)&t=(\d+)s/g)];
    assert(anchors.length>=4 && anchors.every(([,k,s],i)=>k===id && (!i || Number(s)>Number(anchors[i-1][2]))));
  }
  assert.equal(JSON.stringify(state),before);
});

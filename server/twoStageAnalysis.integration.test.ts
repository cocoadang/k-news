import test from 'node:test';
import { createHash } from 'node:crypto';
import { publicNewsEvent, screeningPrompt } from './screeningAnalysis';
import { estimateDetailReservation } from './articleAnalysis';
import archive from './reviewedNews20261221.json';
import targets from './reviewedNewsTargets20261221.json';
import assert from 'node:assert';
import { db } from './db';
import { createUnanalyzedEvent, runTwoStageAnalysis, parseScreeningBatch, fairAnalysisOrder, screeningEvidenceKey, needsDetailedAnalysis } from './geminiAnalyzer';
import { isEventQualifiedForTelegramAutoDispatch } from './telegram';
import { NewsEvent, RawArticle } from './types';
import { firestoreRepo, _setIsFirestoreAvailableForTesting } from './firestore';

async function runTwoStageRegressionTests() {
  console.log('--- TEST 22: two-stage coverage, validation, quota, fairness, optimistic persistence ---');
  _setIsFirestoreAvailableForTesting(false);
  // 현재 시각 기준(고정 날짜는 '오래된 기사' 자동 제외 규칙에 걸려 시간이 지나면 깨짐)
  const now = new Date();
  const fixture = (id: string, title = 'Google community overview') => createUnanalyzedEvent({
    id, title: `${title} ${id}`, link: `https://example.com/${id}`, source: 'Reuters',
    publishedAt: now.toISOString(), firstSeenAt: now.toISOString(),
    snippet: 'Confirmed product context and company facts provided by the news source. '.repeat(2),
  });
  const event = (id: string, title?: string) => ({...fixture(id,title), id, updatedAt:now.toISOString()});
  const original = db.getEvents();
  const commit = async (expected: NewsEvent, patch: Partial<NewsEvent>) => {
    const current = db.getEventById(expected.id);
    if (!current || current.updatedAt !== expected.updatedAt || current.analysisStatus === 'completed') return current || null;
    const saved = {...current,...patch,updatedAt: now.toISOString()};
    db.syncEventFromCloud(saved); return saved;
  };
  const generate = async (prompt: string) => {
    const items = JSON.parse(prompt.slice(prompt.lastIndexOf('\n')+1));
    return { text: JSON.stringify({items:items.map((e:any) => ({id:e.id,score:e.id==='high' ? 5 : 2,impact:'positive',reason:'회사 영향에 대한 잠정 평가',uncertain:false}))}), usageMetadata:{totalTokenCount:100} };
  };
  const analyze = async (raw: RawArticle, usage: (n:number)=>void) => {
    usage(200);
    return {...createUnanalyzedEvent(raw), analysisStatus:'completed' as const, importance:5, analyzedByGemini:true};
  };
  try {
    const events = Array.from({length:20},(_,i)=>event(i===19?'high':`low-${i}`));
    db._setEventsForTesting(events);
    const result = await runTwoStageAnalysis({now,generate,analyze,commit});
    assert.equal(result.screeningCalls,2,'20 events all receive batch screening (16 per call), not first batch only');
    assert.equal(result.screened,20);
    assert.equal(result.detailed,1);
    assert.equal(result.unassessed,0);
    assert.equal(result.awaitingDetail,0);
    assert.equal(result.actualTokens,400);
    assert.equal(result.screeningStopReason,'completed');
    assert.equal(result.detailStopReason,'completed');
    assert.equal(db.getEventById('low-0')!.analysisStatus,'screened');
    assert.equal(db.getEventById('low-0')!.importance,0,'preliminary score never presented as final');
    assert.equal(db.getEventById('high')!.analysisStatus,'completed');
    assert.equal(db.getEventById('high')!.primarySource.url,'https://example.com/high');
    const low = db.getEventById('low-0')!;
    assert.equal(isEventQualifiedForTelegramAutoDispatch({...low,screening:{...low.screening!,score:5}},db.getSettings()).qualified,false);

    for (const items of [[],[{id:'unknown',score:5,reason:'x',uncertain:false}],
      [{id:'high',score:9,reason:'x',uncertain:false}], [{id:'high',score:5,reason:'x',uncertain:'false'}]]) {
      assert.throws(()=>parseScreeningBatch(JSON.stringify({items}),[event('high')],now));
    }
    const short = event('short'); short.primarySource.snippet='';
    const uncertain = parseScreeningBatch(JSON.stringify({items:[{id:'short',score:1,impact:'neutral',reason:'정보 부족',uncertain:false}]}),[short],now).get('short')!;
    assert(uncertain.uncertain,'missing evidence forces uncertainty, not a low-score dismissal');
    assert(!needsDetailedAnalysis({...short,screening:uncertain}),'only score>=4 gets detailed analysis');
    const critical=event('critical','Google earnings guidance');
    critical.screening={...uncertain,score:2,uncertain:false,evidenceKey:screeningEvidenceKey(critical)};
    assert(!needsDetailedAnalysis(critical),'keyword alone no longer triggers detailed analysis');
    critical.screening={...critical.screening,score:4};
    assert(needsDetailedAnalysis(critical),'score 4 gets detailed analysis');

    db._setEventsForTesting([event('high')]);
    const limited = await runTwoStageAnalysis({now,generate,analyze,commit,maxDetailedCalls:0});
    assert.equal(limited.awaitingDetail,1);
    assert.equal(db.getEventById('high')!.analysisStatus,'pending');
    assert(db.getEventById('high')!.analysisDeferredReason!.includes('이월'));
    const cached = await runTwoStageAnalysis({now,generate:async()=>{throw new Error('cached result must not be screened twice');},analyze,commit});
    assert.equal(cached.screeningCalls,0); assert.equal(cached.detailed,1);

    db._setEventsForTesting([event('budget')]);
    const noBudget = await runTwoStageAnalysis({now,generate,analyze,commit,estimatedTokenBudget:0});
    assert.equal(noBudget.screeningCalls,0); assert.equal(noBudget.unassessed,1);
    assert.equal(db.getEventById('budget')!.importance,0);
    assert.equal(db.getEventById('budget')!.analysisStatus,'pending');
    assert.equal(noBudget.screeningStopReason,'token_limit');
    assert.match(db.getEventById('budget')!.analysisDeferredReason!,/토큰/);
    const unchanged = await runTwoStageAnalysis({now,generate,analyze,deadlineAt:Date.now()-1,commit:async()=>null});
    assert.equal(unchanged.screeningStopReason,'time_limit');
    assert.equal(unchanged.storageFailures,0,'a new stop reason must not rewrite a deferred row');

    // The :25 slot may use the final minute for screening, but must never
    // take over notifications or detail calls, even with a high score.
    db._setEventsForTesting([event('high')]);
    const shortWindow = {now,generate,analyze,commit,deadlineAt:Date.now()+45_000};
    const timed = await runTwoStageAnalysis(shortWindow);
    assert.equal(timed.screeningStopReason,'time_limit');
    assert.equal(timed.screeningCalls,0);
    const extra = await runTwoStageAnalysis({...shortWindow,screeningOnly:true});
    assert.equal(extra.screeningOnly,true);
    assert.equal(extra.screened,1);
    assert.equal(extra.detailedCalls,0);
    assert.equal(extra.detailStopReason,'disabled');
    assert.equal(extra.awaitingDetail,1);
    assert.equal(db.getEventById('high')?.analysisStatus,'pending');
    const idle = await runTwoStageAnalysis({...shortWindow,screeningOnly:true});
    assert.equal(idle.screeningStopReason,'no_pending');
    assert.equal(idle.screeningCalls+idle.detailedCalls,0);
    assert.equal(idle.accountedTokens,0);
    const next = await runTwoStageAnalysis({now,generate,analyze,commit});
    assert.equal(next.screeningCalls,0);
    assert.equal(next.detailed,1);

    const failedHigh = {...event('high'),analysisStatus:'failed' as const,analysisFailureCode:'AI_HTTP_429'};
    db._setEventsForTesting([failedHigh,event('new')]);
    const clipped = await runTwoStageAnalysis({now,commit,screeningOnly:true,deadlineAt:Date.now()+30_000,
      generate:async()=>{throw Error('AI_TIMEOUT');}});
    assert.equal(clipped.screeningStopReason,'time_limit');
    assert.ok(clipped.accountedTokens>0);
    assert.equal(db.getEventById('new')!.analysisStatus,'pending');
    assert.equal(db.getEventById('high')!.analysisAutoRetry,undefined);
    const recovery = await runTwoStageAnalysis({now,generate,analyze,commit,screeningOnly:true});
    assert.equal(recovery.screened,2);
    assert.equal(db.getEventById('high')!.analysisAutoRetry?.status,'ready');
    const continued = await runTwoStageAnalysis({now,generate,analyze,commit});
    assert.equal(continued.screeningCalls,0);
    assert.equal(continued.detailed,1);
    assert.equal(db.getEventById('high')!.analysisAutoRetry?.status,'recovered');

    // One of the first sixteen unique inputs must be from the oldest end
    // of the queue. Cache hits do not take a paid slot.
    const oldWait = {...event('old-wait'),firstSeenAt:new Date(now.getTime()-4*86400000).toISOString()};
    const previous = {...event('cached'),analysisStatus:'completed' as const};
    previous.screening = parseScreeningBatch((await generate(JSON.stringify([{id:'cached'}]))).text,[previous],now).get('cached');
    const copy = {...event('cached'),id:'cached-copy'};
    const fresh = Array.from({length:40},(_,i)=>event('fresh-'+i));
    db._setEventsForTesting([previous,copy,oldWait,...fresh]);
    const mixed = await runTwoStageAnalysis({now,generate,analyze,commit,screeningOnly:true,maxScreeningCalls:1,includeBacklog:true});
    assert.equal(mixed.screeningStopReason,'call_limit');
    assert.equal(mixed.reused,1);
    assert.equal(mixed.screened,17);
    assert.equal(mixed.unassessed,25);
    assert.equal(db.getEventById('cached-copy')?.analysisStatus,'screened');
    assert.equal(db.getEventById('old-wait')?.analysisStatus,'screened');
    assert.equal(db.getEventById('fresh-0')?.analysisStatus,'screened');

    // Same-company backlog must keep four places per full request, even
    // with enough newly active companies to fill the entire first call.
    const delayed = Array.from({length:7}, (_,i) => ({
      ...event('delayed-'+i), firstSeenAt: new Date(now.getTime()-15*3600_000+i).toISOString(),
      companyImpacts: [], relatedCompanies: ['Anthropic'],
    }));
    const recent = Array.from({length:40}, (_,i)=>({
      ...event('arrival-'+i), companyImpacts: [], relatedCompanies: ['Other-'+i],
    }));
    db._setEventsForTesting([...recent,...delayed]);
    const firstPage:string[][]=[];
    const catchup = await runTwoStageAnalysis({now,commit,screeningOnly:true,maxScreeningCalls:2,
      scheduled: { kind:'extra', windowKey:'2026-12-22-13' },
      generate:async prompt=>{
        firstPage.push(JSON.parse(prompt.slice(prompt.lastIndexOf('\n')+1)).map((row:any)=>row.id));
        return generate(prompt);
      }});
    assert.equal(catchup.screened,32);
    assert.equal(catchup.slot,'extra');
    assert.equal(catchup.windowKey,'2026-12-22-13');
    assert.deepEqual(firstPage[0].filter(id=>id.startsWith('delayed-')), delayed.slice(0,4).map(e=>e.id));
    assert.ok(delayed.every(e=>db.getEventById(e.id)?.screening?.companyImpacts));

    // A full 16-item request exceeds the remaining budget. The first
    // three still fit and the next request must resume at the unused tail.
    const partialRows=Array.from({length:7},(_,i)=>event('fit-'+i));
    db._setEventsForTesting(partialRows);
    const fitBudget=Buffer.byteLength(screeningPrompt(partialRows.slice(0,3)), 'utf8') + 4096;
    const fitIds: string[] = [];
    const fit = await runTwoStageAnalysis({now,commit,estimatedTokenBudget:fitBudget,screeningOnly:true,
      generate:async prompt=>{
        fitIds.push(...JSON.parse(prompt.slice(prompt.lastIndexOf('\n')+1)).map((row:any)=>row.id));
        return generate(prompt);
      }});
    assert.ok(fit.screeningCalls>=3);
    assert.equal(fit.screened,partialRows.length);
    assert.equal(new Set(fitIds).size,partialRows.length);
    assert.ok(fit.accountedTokens<=fitBudget);

    const longBody = {...event('high')};
    longBody.primarySource.snippet = 'x'.repeat(50000);
    db._setEventsForTesting([longBody]);
    await runTwoStageAnalysis({now,generate,commit,screeningOnly:true});
    const detailFit=await runTwoStageAnalysis({now,generate,commit,estimatedTokenBudget:15659,analyze:async (raw,usage)=>{
      assert.equal(estimateDetailReservation(raw),estimateDetailReservation({...raw,snippet:'x'.repeat(500)}));
      return analyze(raw,usage);
    }});
    assert.equal(detailFit.detailed,1);
    assert.equal(detailFit.screeningCalls,0);
    assert.equal(detailFit.accountedTokens,200);

    db._setEventsForTesting(Array.from({length:12},(_,i)=>event(`quota-${i}`)));
    const quota = await runTwoStageAnalysis({now,generate:async()=>{throw new Error('AI_HTTP_429');},analyze,commit});
    assert.equal(quota.screeningCalls,1); assert.equal(quota.detailedCalls,0); assert.equal(quota.unassessed,12); assert(quota.isRateLimited);
    assert.equal(db.getEventById('quota-0')!.analysisStatus,'failed');
    assert.equal(quota.screeningStopReason,'api_rate_limit');
    assert.equal(quota.apiErrors,1);

    db._setEventsForTesting([event('high')]);
    let expectedDetail = 0;
    const badDetail = await runTwoStageAnalysis({now,generate,analyze:async raw=>{
      expectedDetail = estimateDetailReservation(raw);
      throw new Error('AI_HTTP_429');
    },commit});
    assert.equal(badDetail.detailedCalls,1);
    assert.ok(expectedDetail > 2048 && expectedDetail < 15659);
    assert.equal(badDetail.accountedTokens,100 + expectedDetail);
    assert.equal(badDetail.estimatedCalls,1);
    assert(badDetail.isRateLimited);
    assert.equal(db.getEventById('high')!.analysisStatus,'failed');
    assert.equal(badDetail.detailStopReason,'api_rate_limit');
    const a1=event('a1'),a2=event('a2'),b1=event('b1');
    a1.companyImpacts=[];a2.companyImpacts=[];b1.companyImpacts=[];
    a1.relatedCompanies=['A'];a2.relatedCompanies=['A'];b1.relatedCompanies=['B'];
    assert.deepEqual(fairAnalysisOrder([a1,a2,b1]).map(e=>e.id),['a1','b1','a2']);

    const completed={...event('done'),analysisStatus:'completed' as const,importance:4};
    const stale=event('stale');stale.primarySource.publishedAt=new Date(now.getTime()-30*86400000).toISOString();
    db._setEventsForTesting([completed,stale]);
    const excluded=await runTwoStageAnalysis({now,generate,analyze,commit});
    assert.equal(excluded.screeningCalls,0);assert.equal(excluded.excluded,1);
    assert.equal(db.getEventById('done')!.importance,4);

    const valid = event('valid'), invalid = event('invalid');
    db._setEventsForTesting([valid, invalid]);
    const verdict = {score:2,impact:'positive',reason:'신규 수요 증가가 예상됩니다.',uncertain:false};
    const partial = await runTwoStageAnalysis({now,commit,generate:async () => ({
      text:JSON.stringify({items:{valid:verdict,invalid:{...verdict,reason:'untranslated'}}}),
    })});
    assert.equal(partial.screened,1);
    assert.equal(partial.failed,1);
    assert.equal(partial.invalidResponses,1);
    assert.equal(partial.screeningStopReason,'invalid_response');
    assert.equal(db.getEventById('valid')?.analysisStatus,'screened');
    assert.equal(db.getEventById('invalid')?.analysisFailureCode,'screening_invalid_results');
    assert.throws(()=>parseScreeningBatch(JSON.stringify({items:[{id:'valid',...verdict},{id:'valid',...verdict}]}),[valid,invalid],now,true));
    const missing = JSON.stringify({items:{valid:verdict}});
    assert.throws(()=>parseScreeningBatch(missing,[valid,invalid],now));
    assert.throws(()=>parseScreeningBatch(JSON.stringify({items:{unknown:verdict}}),[valid,invalid],now,true));
    db._setEventsForTesting([valid,invalid]);
    const omitted = await runTwoStageAnalysis({now,commit,generate:async()=>({text:missing})});
    assert.equal(omitted.screened,1); assert.equal(omitted.failed,1);
    db._setEventsForTesting([valid,invalid]);
    const writeFailure = await runTwoStageAnalysis({now,generate,commit:async (e,p) => {
      if (p.screening && e.id==='invalid') throw Error('write failed');
      return commit(e,p);
    }});
    assert.equal(writeFailure.screened,1); assert.equal(writeFailure.storageFailures,1);
    assert.equal(writeFailure.screeningStopReason,'storage_error');
    assert.equal(writeFailure.failed,0); assert.equal(db.getEventById('valid')?.analysisStatus,'screened');

    const row = {...event('review','Apple news'),analysisStatus:'failed' as const,analysisFailureCode:'screening_invalid_results'};
    const key = screeningEvidenceKey(row);
    const reviews: Record<string,(string|number)[]> = archive.reviews;
    reviews[key]=[2,'aapl','-','출하 지연으로 공급 일정에 차질이 생겼습니다.'];
    try {
      const projected = publicNewsEvent(row);
      assert.equal(projected.screening?.companyImpacts?.[0].impact,'negative');
      assert.equal(row.screening,undefined,'public read never modifies the stored event');
      assert.equal(publicNewsEvent({...row,originalTitle:'New Apple news'}).screening,undefined);
      assert.equal(publicNewsEvent({...row,analysisStatus:'completed',importance:4}).importance,4);
      assert.equal(publicNewsEvent({...row,analysisStatus:'skipped',skipReason:'noise'}).analysisStatus,'skipped');
      assert.equal(publicNewsEvent({...row,telegramDispatchStatus:'sent'}).screening,undefined);
      db._setEventsForTesting([row]);
      const deferred = await runTwoStageAnalysis({now,commit:async()=>null,generate,estimatedTokenBudget:0,includeBacklog:true});
      assert.equal(deferred.reviewPendingPersistence,1); assert.equal(deferred.storageFailures,1);
      assert.equal(deferred.unassessed,0); assert.equal(deferred.screeningCalls,0);
      const applied = await runTwoStageAnalysis({now,commit,generate,estimatedTokenBudget:0,includeBacklog:true});
      assert.equal(applied.reused,1);
      assert.equal(applied.screeningCalls,0);
      assert.equal(applied.actualTokens,0);
      assert.equal(db.getEventById('review')?.analysisStatus,'screened');
      assert.equal(db.getEventById('review')?.analysisAutoRetry,undefined);
    } finally { delete reviews[key]; }

    const base = event('company','Apple gains users');
    const legacy = { ...base, analysisStatus:'screened' as const,
      relatedCompanies:['SpaceX'], companyImpacts:[{companyName:'SpaceX',companyId:'spacex',impact:'neutral' as const,rationale:'분석 대기'}],
      screening:{score:3,reason:'과거 중요도 평가',uncertain:true,evaluatedAt:now.toISOString(),
        evidenceKey:createHash('sha256').update(JSON.stringify([base.originalTitle,base.primarySource,[]])).digest('hex').slice(0,24)} };
    assert.deepEqual(publicNewsEvent(legacy).relatedCompanies,['Apple']);
    const duplicate = {...base,id:'duplicate'};
    const expired = {...legacy,id:'old',analysisStatus:'skipped' as const, skipReason:'오래된 기사 (9일 경과)로 자동 분석 제외',
      primarySource:{...base.primarySource,publishedAt:new Date(now.getTime()-9*86400000).toISOString()}};
    const noise = {...expired,id:'job',originalTitle:'Apple job posting'};
    db._setEventsForTesting([legacy,duplicate,expired,noise,completed]);
    const migrated = await runTwoStageAnalysis({now,generate,analyze,commit,includeBacklog:true});
    assert.equal(migrated.screened,3);
    assert.equal(migrated.reused,1);
    assert.equal(migrated.detailed,0);
    const upgraded = db.getEventById('company')!;
    assert.equal(upgraded.screening?.score,3,'keep verified prior score');
    assert.equal(upgraded.screening?.companyImpacts?.[0].impact,'positive');
    assert.equal(upgraded.screening?.companyImpacts?.[0].companyId,'aapl');
    assert.equal(upgraded.importance,0);
    assert.equal(db.getEventById('old')?.analysisStatus,'screened');
    assert.equal(db.getEventById('job')?.analysisStatus,'skipped');
    assert.equal(db.getEventById('done')?.importance,4);
    assert.equal(publicNewsEvent({...upgraded,originalTitle:'Tesla and Google'}).screening,undefined);
    const late = {...base,id:'late-copy'};
    db._setEventsForTesting([...db.getEvents(),late]);
    const reuse = await runTwoStageAnalysis({now,generate,analyze,commit,includeBacklog:true});
    assert.equal(reuse.screeningCalls,0,'stable results reused on later runs');
    assert.equal(reuse.reused,1);
    const changed = {...upgraded,primarySource:{...base.primarySource,snippet:'A material change'}};
    db._setEventsForTesting([changed]);
    const waitingAgain=await runTwoStageAnalysis({now,generate,analyze,commit,screeningOnly:true,estimatedTokenBudget:0});
    assert.equal(waitingAgain.unassessed,1);
    assert.equal(db.getEventById(changed.id)?.analysisStatus,'pending');
    assert.equal(publicNewsEvent(db.getEventById(changed.id)!).screening,undefined);
    assert.equal((await runTwoStageAnalysis({now,generate,analyze,commit})).screeningCalls,1);
    assert.equal(db.getEventById(changed.id)?.analysisStatus,'screened');
    const oldHigh = {...expired, id:'high'};
    db._setEventsForTesting([oldHigh]);
    const historical = await runTwoStageAnalysis({now,generate,analyze,commit,includeBacklog:true});
    assert.equal(historical.screened,1);
    assert.equal(historical.detailed,0,'old stories cannot cause alerts');
    assert.equal(db.getEventById('high')?.screening?.score,5);

    // Exercise real repository transaction with an in-memory Firestore transport.
    let cloud=event('atomic');let writes=0;
    const mockFs:any={collection:()=>({doc:()=>({})}),runTransaction:async(fn:any)=>fn({
      get:async()=>({exists:true,data:()=>({...cloud})}),
      set:(_ref:any,patch:any,opts:any)=>{assert.equal(opts.merge,true);cloud={...cloud,...patch};writes++;},
    })};
    _setIsFirestoreAvailableForTesting(true,mockFs);
    const expected={...cloud};
    await firestoreRepo.commitScreeningAnalysis(expected,{analysisStatus:'screened',screening:{score:2,reason:'test',uncertain:false,evidenceKey:'key',evaluatedAt:now.toISOString()}});
    assert.equal(writes,1);assert.equal(cloud.primarySource.url,expected.primarySource.url);
    cloud={...cloud,analysisStatus:'completed',importance:5};
    const refused=await firestoreRepo.commitScreeningAnalysis(expected,{analysisStatus:'screened',importance:0});
    assert.equal(writes,1);assert.equal(refused!.importance,5);
    console.log('✅ TEST 22 Passed: complete screening coverage, uncertainty, cached screening, quota/budget deferral, company fairness, completed preservation and transaction conflict protection');
  } finally {
    _setIsFirestoreAvailableForTesting(false);db._setEventsForTesting(original);
  }
}

test('Two-stage analysis budgets and persistence', runTwoStageRegressionTests);

test('the one-time archive survives a rolling window, an aborted write and worker restarts', async () => {
  const original=db.getEvents();
  const now=new Date('2026-12-21T15:15:00Z');
  const oldTitle="Apple's iPhone revenue rose 17% to a September-...";
  const old = {id:targets[0][0], title:oldTitle, originalTitle:oldTitle, firstSeenAt:'2026-12-20T16:05:10.479Z',
    sourceTier:'tier3', analysisStatus:'failed',analysisFailureCode:'screening_invalid_results',
    primarySource:{name:'Pluang',url:'https://example.com/a', snippet:oldTitle+' Pluang', publishedAt:'2026-12-18T23:24:14.000Z'},
  } as NewsEvent;
  assert.equal(screeningEvidenceKey(old),targets[0][1]);
  assert.equal(targets.length,1288);
  assert.equal(new Set(targets.map(([id])=>id)).size,targets.length);
  assert.deepEqual(targets.map(([,key])=>key).sort(),Object.keys(archive.reviews).sort());
  const store = new Map<string,any>([[old.id,old],[targets[1][0],{...old,id:targets[1][0]}]]);
  store.set(targets[2][0],{titleKo:'An incomplete source document'});
  const fs:any = {collection:()=>({doc:(id:string)=>({id,set:async()=>{},get:async()=>snapshot(id)}),
    where:()=>({limit:()=>({get:async()=>({docs:[],size:0})})})})};
  const snapshot=(id:string)=>({id,ref:{id},exists:store.has(id),data:()=>store.get(id)});
  let abort=true, reads=0, writes=0;
  fs.runTransaction=async(fn:any)=>{
    const staged=new Map<string,any>();
    const result=await fn({
      get:async(ref:any)=>snapshot(ref.id),
      getAll:async(...refs:any[])=>{reads+=refs.length;return refs.map(r=>snapshot(r.id)).reverse();},
      update:(ref:any,fields:any)=>staged.set(ref.id,{...store.get(ref.id),...fields}),
      set:(ref:any,fields:any)=>staged.set(ref.id,fields),
    });
    if(abort){abort=false;throw Error('transaction aborted');}
    for(const [id,data] of staged){store.set(id,data);writes++;}
    return result;
  };
  _setIsFirestoreAvailableForTesting(true,fs);
  const newRows=Array.from({length:400},(_,i)=>({...old,id:'new-'+i,analysisStatus:'completed' as const}));
  const cycle=()=>runTwoStageAnalysis({now,includeBacklog:true,generate:async()=>{throw Error('unexpected call');}});
  try {
    db._setEventsForTesting([old]);
    const failed=await cycle();
    assert.equal(failed.storageFailures,1); assert.equal(failed.screeningCalls,0);
    assert.equal((await firestoreRepo.getReviewProgress())?.remaining,1288);
    assert.equal(writes,0);
    db._setEventsForTesting(newRows);
    const first=await cycle();
    assert.equal(first.reviewPendingPersistence,1160); assert.equal(first.screened,1);
    assert.equal(store.get(old.id).analysisStatus,'screened');
    assert.equal(store.get(targets[1][0]).analysisStatus,'failed','wrong evidence preserved');
    assert.equal(db.getEvents().length,400); assert.equal(db.getEventById(old.id),undefined);
    for(let i=0;i<10;i++) {
      db._setEventsForTesting(newRows);
      assert.equal((await cycle()).screeningCalls,0);
    }
    const progress=await firestoreRepo.getReviewProgress();
    assert.equal(progress?.remaining,0); assert.equal(progress?.saved,1);
    assert.equal(progress?.changed,2); assert.equal(progress?.missing,1285);
    const before=[reads,writes];
    await cycle();
    assert.deepEqual([reads,writes],before,'completed job performs no event reads or writes');
  } finally {
    _setIsFirestoreAvailableForTesting(false);
    db._setEventsForTesting(original);
  }
});

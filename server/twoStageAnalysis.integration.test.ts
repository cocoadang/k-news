import test from 'node:test';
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
    return { text: JSON.stringify({items:items.map((e:any) => ({id:e.id,score:e.id==='high' ? 5 : 2,reason:'회사 영향에 대한 잠정 평가',uncertain:false}))}), usageMetadata:{totalTokenCount:100} };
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
    const uncertain = parseScreeningBatch(JSON.stringify({items:[{id:'short',score:1,reason:'정보 부족',uncertain:false}]}),[short],now).get('short')!;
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

    db._setEventsForTesting(Array.from({length:12},(_,i)=>event(`quota-${i}`)));
    const quota = await runTwoStageAnalysis({now,generate:async()=>{throw new Error('AI_HTTP_429');},analyze,commit});
    assert.equal(quota.screeningCalls,1); assert.equal(quota.detailedCalls,0); assert.equal(quota.unassessed,12); assert(quota.isRateLimited);
    assert.equal(db.getEventById('quota-0')!.analysisStatus,'failed');

    db._setEventsForTesting([event('high')]);
    const badDetail = await runTwoStageAnalysis({now,generate,analyze:async()=>{throw new Error('AI_HTTP_429');},commit});
    assert.equal(badDetail.detailedCalls,1); assert(badDetail.accountedTokens>=16000); assert(badDetail.isRateLimited);
    assert.equal(db.getEventById('high')!.analysisStatus,'failed');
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

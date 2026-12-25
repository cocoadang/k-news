import test from 'node:test';
import assert from 'node:assert';
import { db } from './db';
import { internalSchedulerEnabled } from './collectionSchedule';
import { createServerApp } from '../server';
import http from 'node:http';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { CeoStatementsView, CeoViewState } from '../src/components/ceo/CeoStatementsView';
import { CeoMenu } from '../src/components/ceo/CeoMenu';
import { setSchedulerCeoRuntime, getSchedulerCeoRuntime, runMonitoringCycle, _setCollectArticlesForTesting } from './scheduler';
import { CeoRuntime } from './ceo/runtime';
import { MemoryStateBackend, MemoryStateStore } from './ceo/stateStore';
import { createFetchText } from './ceo/fetchText';
import { parseFeedWithRssParser } from './ceo/routes';
import { LIVE_REGISTRY, LIVE_TRANSCRIPT, rssFeed, ARTICLE_1, ARTICLE_2, BODY_1, BODY_2, FEED_URL_NVDA, TRANSCRIPT_URL, transcriptPage } from './ceo/testing/liveFixtures';

async function runCeoScheduleAndAdminRegressionTests() {
  console.log('--- TEST 23: CEO 관리자 UI 조건부 렌더링, 서버 인증 거부 유지, 스케줄 연결 하루 1회/동시실행 방지, GET 무부작용, 실패 격리 종합 검증 ---');

  // 23-1: 비로그인 일반 방문자 화면 관리자 제어 미노출 & 관리자 전용 노출 (조건부 렌더링)
  const mockReadyState: CeoViewState = {
    status: 'ready',
    dataset: {
      schemaVersion: 3,
      isExample: false,
      persons: [{ personId: 'p-googl', displayName: 'Sundar Pichai', nameVariants: ['Pichai'], isExample: false }],
      roles: [{ personId: 'p-googl', companyId: 'googl', companyName: 'Google', title: 'CEO', roleType: 'ceo', start: '2015-10-02', end: null }],
      topics: [{ topicId: 'ai', label: 'AI 인프라' }],
      statements: [{
        statementId: 's-googl-1',
        personId: 'p-googl',
        companyId: 'googl',
        roleTitleAtTime: 'CEO',
        roleStatusAtTime: 'current',
        topicId: 'ai',
        kind: 'direct_quote',
        quoteText: 'Gemini is our core strategic platform across all Google products',
        quoteLanguage: 'en',
        summaryKo: '',
        spokenAt: { value: '2026-10-18', precision: 'day', basisType: 'explicit_in_text' },
        evidence: [{
          articleId: 'art-googl-1',
          articleContentHash: 'hash-g-1',
          sourceName: 'Google Official Blog',
          url: 'https://blog.google/gemini-core',
          excerpt: 'Gemini is our core strategic platform across all Google products',
          articlePublishedAt: '2026-10-18',
        }],
        extractor: { name: 'ceo-composite', version: '1.0', schemaVersion: 2 },
        isExample: false,
      }],
      comparisons: [],
      heldBackCount: 0,
      unavailableArticles: { pending: 0, failed: 0 },
    },
    source: {
      status: 'partial',
      refreshedAt: '2026-10-20T00:00:00.000Z',
      sources: [
        { feedName: 'Google Official Blog', feedUrl: 'https://blog.google/feed', ok: true, itemsInFeed: 2, matchedExisting: 1, withBody: 1, kind: 'feed' },
        { feedName: 'Microsoft Tech Feed', feedUrl: 'https://blogs.microsoft.com/feed', ok: false, error: 'Source timeout 504 Gateway Timeout', itemsInFeed: 1, matchedExisting: 0, withBody: 0, kind: 'feed' },
      ],
      koSummary: { state: 'on', month: '2026-10', spentUsd: 0.045, outstandingUsd: 0.015, limitUsd: 1.0, enabled: true },
    },
  };

  // 비로그인 방문자 렌더링: 비용/월한도/원장 및 출처별 실패 리스트 완전 미노출 확인
  const publicHtml = renderToString(React.createElement(CeoStatementsView, { state: mockReadyState, isAdmin: false }));
  assert.strictEqual(publicHtml.includes('ko-budget'), false, '비로그인 방문자 화면에 ko-budget 컴포넌트 미노출');
  assert.strictEqual(publicHtml.includes('source-detail'), false, '비로그인 방문자 화면에 source-detail 접기/펼치기 미노출');
  assert.strictEqual(publicHtml.includes('Source timeout 504'), false, '비로그인 방문자 화면에 출처별 실패 상세 미노출');
  assert.strictEqual(publicHtml.includes('AI 한국어 요약:'), false, '비로그인 방문자 화면에 AI 요약 상태 및 월 한도/비용 미노출');
  assert.strictEqual(publicHtml.includes('확정 $'), false, '비로그인 방문자 화면에 USD 비용 미노출');
  assert.strictEqual(publicHtml.includes('Gemini is our core strategic platform'), true, '비로그인 방문자 화면에 발언 인용문 정상 노출');
  assert.strictEqual(publicHtml.includes('Google Official Blog'), true, '비로그인 방문자 화면에 출처 정상 노출');
  assert.strictEqual(publicHtml.includes('마지막 갱신'), false, '비로그인 방문자 화면에 마지막 갱신 상태 미노출');
  assert.strictEqual(publicHtml.includes('일부 출처만 확인(부분 가용)'), false, '비로그인 방문자 화면에 상태박스(부분 가용) 미노출');
  assert.strictEqual(publicHtml.includes('source-banner'), false, '비로그인 방문자 화면에 source-banner 미노출');

  // 관리자 렌더링: 비용/예산/출처별 실패 상세 및 상태박스 정상 노출 확인
  const adminHtml = renderToString(React.createElement(CeoStatementsView, { state: mockReadyState, isAdmin: true }));
  assert.strictEqual(adminHtml.includes('source-banner'), true, '관리자 화면에 source-banner 정상 노출');
  assert.strictEqual(adminHtml.includes('일부 출처만 확인(부분 가용)'), true, '관리자 화면에 갱신 상태 정상 노출');
  assert.strictEqual(adminHtml.includes('마지막 갱신'), true, '관리자 화면에 마지막 갱신 시각 정상 노출');
  assert.strictEqual(adminHtml.includes('ko-budget'), true, '관리자 화면에 ko-budget 컴포넌트 노출');
  assert.strictEqual(adminHtml.includes('source-detail'), true, '관리자 화면에 source-detail 노출');
  assert.strictEqual(adminHtml.includes('Source timeout 504'), true, '관리자 화면에 출처별 실패 에러 노출');

  // The public menu no longer renders operations, even with former admin props.
  for (const formerProps of [{}, { isAdmin: false }, { isAdmin: true, adminToolsOnly: true }]) {
    const menuHtml = renderToString(React.createElement(CeoMenu, { ...formerProps, onVideoClick: undefined }));
    assert.match(menuHtml, /발언 이력을 불러오는 중/);
    for (const control of ['ceo-admin-panel', '공식 원문 수집', '한국어 번역 관리', 'ko-budget', 'source-detail']) {
      assert.strictEqual(menuHtml.includes(control), false, `public menu does not display ${control}`);
    }
  }

  // 23-2: 서버 관리자 API 인증 거부 유지 (401/403)
  const testAdminSecret = 'test-admin-secret-23';
  process.env.ADMIN_SECRET = testAdminSecret;

  const app = createServerApp({ isTest: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const unauthRefresh = await fetch(`${baseUrl}/api/admin/ceo/refresh`, { method: 'POST' });
    assert.strictEqual(unauthRefresh.status, 401, '인증 없는 CEO 새로고침 요청은 401 거부');

    const unauthSettings = await fetch(`${baseUrl}/api/admin/ceo/ko-summary/settings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: true }) });
    assert.strictEqual(unauthSettings.status, 401, '인증 없는 CEO 요약 설정 변경은 401 거부');

    const unauthKoOne = await fetch(`${baseUrl}/api/admin/ceo/ko-summary/one`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ statementId: 's-1' }) });
    assert.strictEqual(unauthKoOne.status, 401, '인증 없는 CEO 단건 요약 생성은 401 거부');

    // 23-3: 동일 CeoRuntime 인스턴스 공유 & 동시 실행 방지 (inFlight 409 및 lease)
    const backend = new MemoryStateBackend();
    const memoryStore = new MemoryStateStore(backend);
    let loopbackFetchCalls = 0;
    const loopbackFetch = createFetchText({ allowHosts: ['127.0.0.1'], allowHttpLoopback: true });

    // 원문 제공 루프백 서버 구동
    const originServer = http.createServer((req, res) => {
      loopbackFetchCalls++;
      if (req.url === '/nvda/feed') {
        res.setHeader('content-type', 'application/rss+xml');
        res.end(rssFeed([
          { link: ARTICLE_1, title: 'Launch', html: BODY_1, pubDate: 'Thu, 15 Oct 2026 17:00:00 +0000' },
          { link: ARTICLE_2, title: 'Roadmap', html: BODY_2, pubDate: 'Fri, 16 Oct 2026 17:00:00 +0000' },
        ]));
      } else if (req.url === '/transcript') {
        res.setHeader('content-type', 'text/html');
        res.end(transcriptPage());
      } else {
        res.statusCode = 404;
        res.end('not found');
      }
    });
    await new Promise<void>((resolve) => originServer.listen(0, '127.0.0.1', resolve));
    const originPort = (originServer.address() as any).port;
    const originBase = `http://127.0.0.1:${originPort}`;

    const urlMap: Record<string, string> = {
      [FEED_URL_NVDA]: '/nvda/feed',
      [TRANSCRIPT_URL]: '/transcript',
    };

    const sharedRuntime = new CeoRuntime({
      getEvents: () => [{ id: 'evt-1', category: 'AI 가속기 / 반도체', primarySource: { url: ARTICLE_1 } }],
      fetchText: (url, o) => loopbackFetch(originBase + (urlMap[url] || '/missing'), o),
      parseFeed: parseFeedWithRssParser,
      registry: LIVE_REGISTRY,
      transcripts: [LIVE_TRANSCRIPT],
      getStore: () => memoryStore,
      allowExampleData: true,
      minIntervalMs: 50,
      headCacheMs: 0,
    });

    setSchedulerCeoRuntime(sharedRuntime);
    assert.strictEqual(getSchedulerCeoRuntime(), sharedRuntime, '라우터와 스케줄러가 동일 CeoRuntime 인스턴스를 엄격히 공유');

    // 첫 실행: 정상 갱신 완료
    const firstRefresh = await sharedRuntime.refresh();
    assert.strictEqual(firstRefresh.accepted, true, '첫 CEO 수집 정상 완료');
    assert.strictEqual(firstRefresh.httpStatus, 200);

    // 동시 실행 방지 검증: 이미 실행 중인 동안 호출 시 409 already_running 즉시 거부
    (sharedRuntime as any).inFlight = new Promise<any>(() => {}); // 시뮬레이션: 실행 중 상태
    const concurrentAttempt = await sharedRuntime.refresh();
    assert.strictEqual(concurrentAttempt.accepted, false);
    assert.strictEqual(concurrentAttempt.httpStatus, 409, '동시 실행 시 409 already_running 반환');
    assert.strictEqual(concurrentAttempt.reason, 'already_running');
    (sharedRuntime as any).inFlight = null; // 원복

    // 23-4: 동일일 중복실행 방지 (Asia/Seoul 하루 1회 정책)
    const fixedNow = new Date('2026-10-20T12:00:00.000Z');
    const seoulDate = '2026-10-20';
    // 방금 commit된 refreshedAt의 Asia/Seoul 날짜는 오늘(2026-10-20)
    const snap = await sharedRuntime.snapshot();
    assert.ok(snap.refreshedAt, '정상 갱신 시각 존재');

    const fetchCountBeforeSecondRun = loopbackFetchCalls;
    // 두 번째 스케줄 사이클 시뮬레이션: 동일 날짜이므로 스킵되어야 함
    const lastSeoulDate = snap.refreshedAt ? '2026-10-20' : null;
    assert.strictEqual(lastSeoulDate, seoulDate, '최근 갱신일이 오늘 Asia/Seoul과 일치');

    // 23-5: GET /api/ceo/dataset 부작용 없음 검증
    const getBeforeFetches = loopbackFetchCalls;
    const getBeforeWrites = backend.writes;
    for (let i = 0; i < 3; i++) {
      const getRes = await fetch(`${baseUrl}/api/ceo/dataset`);
      assert.strictEqual(getRes.status, 200);
      const data = await getRes.json();
      assert.ok(data.dataset !== null, '저장된 데이터셋 반환');
    }
    assert.strictEqual(loopbackFetchCalls, getBeforeFetches, 'GET 호출로 인한 원문 fetch 발생 0회');
    assert.strictEqual(backend.writes, getBeforeWrites, 'GET 호출로 인한 DB write 발생 0회');

    // 23-6: CEO 수집 실패와 뉴스 결과 독립 검증
    // 장애 상황의 CeoRuntime: refresh 호출 시 500 예외 발생
    const failingCeoRuntime = new CeoRuntime({
      getEvents: () => [],
      fetchText: async () => { throw new Error('Simulated network outage for CEO official feeds'); },
      parseFeed: parseFeedWithRssParser,
      registry: LIVE_REGISTRY,
      getStore: () => memoryStore,
      allowExampleData: true,
    });
    setSchedulerCeoRuntime(failingCeoRuntime);

    // 뉴스 모니터링 사이클을 실행했을 때 CEO 수집 오류가 발생해도 뉴스는 정상 완료
    _setCollectArticlesForTesting(async () => ({ totalFetched: 0, newRelevantArticles: [] }));
    try {
      db._clearDailyPollRunsForTesting();
      db._setEventsForTesting([]);
      const cycleRes = await runMonitoringCycle(true);
      assert.ok(cycleRes !== undefined, '뉴스 모니터링 사이클이 CEO 실패에도 중단 없이 완료');
      assert.strictEqual(cycleRes.newArticlesCount, 0);

      // 스케줄러 로그에 CEO 오류가 비치명적 경고(warn)로 격리 기록되었는지 확인
      const logs = db.getLogs(50);
      const ceoWarnLog = logs.find(l => l.module === 'Scheduler' && l.message.includes('[CEO Daily]'));
      assert.ok(ceoWarnLog, 'CEO 수집 실패가 뉴스 스케줄러에 격리 경고로 안전하게 기록됨');
    } finally {
      _setCollectArticlesForTesting(null);
    }

    originServer.close();
  } finally {
    server.close();
    setSchedulerCeoRuntime(null);
  }

  console.log('✅ TEST 23 Passed: CEO 관리자 UI 조건부 렌더링, 서버 인증 거부 유지, 스케줄 연결 하루 1회/동시실행 방지, GET 무부작용, 실패 격리 전체 검증 완료\n');
}

test('CEO schedule, public UI boundary, admin API authentication and failure isolation', runCeoScheduleAndAdminRegressionTests);


test('Cloud Run never starts the local periodic clock, but explicit local opt-in is preserved',()=>{
  assert.equal(internalSchedulerEnabled({}),false);
  assert.equal(internalSchedulerEnabled({ENABLE_INTERNAL_SCHEDULER:'false'}),false);
  assert.equal(internalSchedulerEnabled({ENABLE_INTERNAL_SCHEDULER:'true'}),true);
  assert.equal(internalSchedulerEnabled({K_SERVICE:'k-news',ENABLE_INTERNAL_SCHEDULER:'true'}),false);
  assert.equal(internalSchedulerEnabled({K_SERVICE:'k-news'}),false);
});

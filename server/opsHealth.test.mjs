import test from 'node:test'; import assert from 'node:assert/strict';
import { buildOpsHealth, readAnalysisWindows } from './opsHealth.mjs';
import { reviewedVideoIds } from './wallstreet/reviewedVideoLibrary.mjs';
import { PROGRAMMES } from './wallstreet/programmes.mjs';
const now = Date.parse('2026-11-01T00:20:00Z'); // 09:20 KST
const at = h => new Date(now - h * 3600_000).toISOString();
const config = { disabledProgrammes: ['crypto'], dailySummaryMicros: 260000, monthlySummaryMicros: 2000000, supadataCycleLimit: 90, supadataDailyLimit: 6, ceoVideo: { monthlyVideos: 15 } };

test('published reviews clear stale waiting and failure counts without changing the worker records', () => {
  const [waiting, expired, failed, sent] = reviewedVideoIds;
  const row = (id, stage, hold) => ({ video: { id }, firstSeen: now - 8 * 3600_000, stage, hold });
  const youtube = { videos: {
    [waiting]: row(waiting, 'text_waiting', 'youtube_ui_transcript_pending'),
    [expired]: row(expired, 'text_caption_expired', 'caption_not_obtained_within_48h'),
    [failed]: { ...row(failed, 'text_review_required', 'summary_failed_or_uncertain'), summaryAutoRetry: { status: 'review_required' } },
    [sent]: row(sent, 'sent', null),
  } };
  const before = structuredClone(youtube);
  const h = buildOpsHealth({ now, lastPollTime: at(1), youtube });
  assert.deepEqual(h.youtube.counts, { done: 4, active: 0, failed: 0, uiTranscriptPending: 0, uiTranscriptPendingOver6h: 0 });
  assert.equal(h.youtube.recent.length, 4);
  assert.equal(h.youtube.automaticRetry.reviewRequired, 0);
  const published = h.youtube.recent.find(r => r.id === waiting);
  assert.equal(published.reviewedPublished, true);
  assert.equal(published.stage, 'historical_complete');
  assert.equal(published.hold, null);
  assert.equal(published.rawStage, 'text_waiting');
  assert.equal(published.rawHold, 'youtube_ui_transcript_pending');
  assert.equal(h.youtube.recent.find(r => r.id === sent).stage, 'sent');
  assert.deepEqual(h.issues, []);
  assert.deepEqual(youtube, before);
});

test('UI transcript counts cover only outstanding requests in the active 72h window, strictly over six hours since discovery', () => {
  const H = 3600_000;
  const pending = (id, age) => ({ video: { id, publishedAt: now - 80 * H }, firstSeen: now - age,
    programmes: ['wisdomtooth'], stage: 'text_waiting', hold: 'youtube_ui_transcript_pending' });
  const youtube = { videos: {
    [reviewedVideoIds[0]]: pending(reviewedVideoIds[0], 9 * H),
    fresh: pending('fresh', H), exact: pending('exact', 6 * H), older: pending('older', 6 * H + 1),
    oldest: pending('oldest', 72 * H), stale: pending('stale', 72 * H + 1),
    disabled: { ...pending('disabled', 24 * H), programmes: ['crypto'] },
    other: { ...pending('other', H), hold: 'supadata_pending' },
    summary: { ...pending('summary', 10 * H), stage: 'text_summary' },
  } };
  const h = buildOpsHealth({ now, lastPollTime: at(1), youtube, config });
  assert.deepEqual(h.youtube.counts, { done: 1, active: 6, failed: 0, uiTranscriptPending: 4, uiTranscriptPendingOver6h: 2 });
  assert.deepEqual(h.issues, []);
});

test('automatic analysis retry reports aggregate waiting and review states without journal/token contents',()=>{
 const analysisRecovery={enabled:true,limit:1,pending:2,reviewRequired:1,recovered:3};
 const r=buildOpsHealth({now,lastPollTime:at(1),analysisRecovery});
 assert.deepEqual(r.news.automaticRetry,analysisRecovery);
 assert.ok(r.issues.some(x=>x.includes('재처리 대기 2건')));assert.ok(r.issues.some(x=>x.includes('확인 필요 1건')));
});

test('news analysis reports per-stage limits, measured usage and estimate fallbacks without exposing log details', () => {
  const counts = { screened: 48, detailed: 0, failed: 1, unassessed: 97, awaitingDetail: 1,
    isRateLimited: false, screeningOnly: true, timeBudgetExceeded: true,
    actualTokens: 7900, accountedTokens: 9400, estimatedCalls: 1, screeningCalls: 3, detailedCalls: 0,
    reused: 2, storageFailures: 1, apiErrors: 0, invalidResponses: 1,
    screeningStopReason: 'time_limit', detailStopReason: 'disabled' };
  const run = (h, summary) => ({ timestamp: at(h), message: '[TwoStage] ' + JSON.stringify(summary) + '; estimatedTokenBudget=60000. private_suffix' });
  const logs = [
    run(25, { screened: 10, detailed: 2 }),
    run(1, { ...counts, completedEventIds: ['private_id'], prompt: 'private_text' }),
    run(2, { ...counts, screeningStopReason: 'token_limit', detailStopReason: 'api_rate_limit' }),
    run(3, { ...counts, screeningStopReason: 'private_error', detailStopReason: ['private_detail'], actualTokens: -1 }),
    { timestamp: at(0), message: '[TwoStage] {broken}; estimatedTokenBudget=1.' },
    run(73, counts),
  ];
  const h = buildOpsHealth({ now, lastPollTime: at(1), logs });
  const runs = h.news.analysisRuns;
  assert.equal(runs.length, 4);
  assert.deepEqual(runs[0], { at: at(1), kind: 'two_stage', ...counts, estimatedTokenBudget: 60000 });
  assert.equal(runs[1].screeningStopReason, 'token_limit');
  assert.equal(runs[1].detailStopReason, 'api_rate_limit');
  assert.equal(runs[2].screeningStopReason, null);
  assert.equal(runs[2].detailStopReason, null);
  assert.equal(runs[2].actualTokens, null);
  assert.equal(runs[3].actualTokens, null);
  assert.equal(runs[3].timeBudgetExceeded, null);
  assert.equal(runs[3].screened, 10);
  assert.doesNotMatch(JSON.stringify(h), /private_|completedEventIds/);
});

test('news budget history exposes only bounded counters and scheduler codes in chronological snapshots, newest first', () => {
  const base = { windowKey: '2026-11-01-07', slot: 'news', used: 20000, remaining: 100000,
    reserved: 0, limit: 120000, status: 'completed' };
  const budget = (h, fields = {}) => ({ timestamp: at(h), message: '[NewsBudget] ' + JSON.stringify({ ...base, ...fields }) });
  const extra = { ...base, slot: 'extra', used: 38000, remaining: 82000 };
  const logs = [budget(2), budget(1.7, { ...extra, lease: 'private_token' }),
    budget(1.5, { slot: 'analysis', status: 'busy', reserved: 60000, used: ['private_secret'] }),
    budget(0, { status: 'private_status' }), budget(0, { slot: 'private_slot' }),
    budget(0, { windowKey: ['2026-11-01-07'] }), budget(0, { windowKey: 'private_date' }),
    budget(80), { timestamp: at(0), message: '[NewsBudget] {broken}' }];
  const h = buildOpsHealth({ now, lastPollTime: at(1), logs });
  assert.deepEqual(h.news.budgetRuns, [
    { at: at(1.5), ...base, slot: 'analysis', status: 'busy', reserved: 60000, used: null },
    { at: at(1.7), ...extra }, { at: at(2), ...base },
  ]);
  assert.equal(h.news.analysisRuns.length, 0);
  assert.equal(buildOpsHealth({ now, logs: Array.from({ length: 50 }, (_, i) => budget(i)) }).news.budgetRuns.length, 36);
  assert.doesNotMatch(JSON.stringify(h), /private_/);
});

test('healthy morning: no issues, counts parsed, no raw messages leaked', () => {
  const logs = [
    { timestamp: at(2.3), level: 'info', module: 'Scheduler', message: '[StatusReport] 📊 아침 점검 | 뉴스 새 기사 160 | ✅ 이상 없음' },
    { timestamp: at(2.4), level: 'success', module: 'Scheduler', message: 'Monitoring cycle finished in 180.6s. New articles: 160, Events: 148, Telegram alerts: 0.' },
    { timestamp: at(2.5), level: 'info', module: 'Gemini', message: '[TwoStage] {"screened":40,"detailed":4,"failed":0,"unassessed":10,"awaitingDetail":20,"isRateLimited":false,"completedEventIds":["a"]}; estimatedTokenBudget=1. x' },
    { timestamp: at(26), level: 'info', module: 'Gemini', message: '[TwoStage] {"screened":30,"detailed":5,"failed":0}; estimatedTokenBudget=1. x' },
    { timestamp: at(1), level: 'warn', module: 'System', message: 'Unauthorized Admin API access attempt from 1.2.3.4' },
  ];
  const youtube = { videos: { a: { video: { id: 'aSXBm4bNsas', publishedAt: 1 }, programmes: ['bullbear'], stage: 'sent', firstSeen: now - 12 * 3600_000 }, c: { video: { id: 'x' }, programmes: ['crypto'], stage: 'text_review_required', firstSeen: now } },
    budgets: { 'text:2026-11-01': 20000, 'text:2026-11': 20000 }, supadata: { used: 12, days: { '2026-11-01': 1 } }, ceoVideoBudget: { months: { '2026-11': 1 } } };
  const r = buildOpsHealth({ now, lastPollTime: at(2.3), logs, youtube, ko: { state: 'on', spentUsd: 0, limitUsd: 1 }, config });
  assert.equal(r.ok, true, r.issues.join());
  assert.equal(r.news.lastCycle.articles, 160);
  assert.equal(r.news.detailedByDay['2026-11-01'], 4);
  assert.equal(r.youtube.recent.length, 1);
  assert.equal(r.youtube.supadata.usedPct, 13.3);
  assert.ok(!JSON.stringify(r).includes('1.2.3.4'));
  assert.ok(!JSON.stringify(r).includes('completedEventIds'));
});

test('flags stale poll, warn report, two days without detailed analysis, YouTube hold and budgets ≥80%', () => {
  const logs = [
    { timestamp: at(30), level: 'warn', module: 'Scheduler', message: '[StatusReport] 뉴스 | ⚠️ 상세 분석 0건' },
    { timestamp: at(2), level: 'info', module: 'Gemini', message: '[TwoStage] {"screened":40,"detailed":0,"failed":0}; estimatedTokenBudget=1.' },
    { timestamp: at(26), level: 'info', module: 'Gemini', message: '[TwoStage] {"screened":40,"detailed":0,"failed":0}; estimatedTokenBudget=1.' },
    { timestamp: at(3), level: 'error', module: 'Scheduler', message: 'Cloud Scheduler /api/jobs/poll execution failed: boom' },
  ];
  const youtube = { videos: { b: { video: { id: 'b' }, programmes: ['wallstreet'], stage: 'text_review_required', hold: 'summary_outcome_unknown', firstSeen: now - 3600_000 } },
    budgets: { 'text:2026-11': 1700000 }, supadata: { used: 75 } };
  const r = buildOpsHealth({ now, lastPollTime: at(30), logs, youtube, ko: { spentUsd: 0.9, limitUsd: 1 }, config });
  assert.equal(r.ok, false);
  for (const re of [/6시간 30분/, /상세 분석 0건이 이틀/, /정기 실행 오류 1건/, /유튜브 요약 실패\/보류 1건/, /요약 예산 85%/, /Supadata 사용량 83.3%/, /CEO 번역 원장 90%/]) assert.ok(r.issues.some(i => re.test(i)), re.source);
  assert.ok(!r.issues.some(i => /아침 상태 보고/.test(i)), 'report older than 26h is not re-flagged');
});

test('cold start: missing lastPollTime falls back to the last cycle log', () => {
  const now = Date.parse('2026-11-02T00:18:00Z');
  const h = buildOpsHealth({ now, lastPollTime: null, logs: [{ timestamp: '2026-11-01T22:03:13Z', level: 'success', module: 'Scheduler', message: 'Monitoring cycle finished in 183.9s. New articles: 171, Events: 160, Telegram alerts: 0.' }] });
  assert.deepEqual(h.issues, []);
  assert.equal(h.news.lastPollTime, '2026-11-01T22:03:13Z');
});

test('news freshness allows a half-hour margin and prefers newer successful cycle evidence', () => {
  const logs = [{timestamp: at(1), message: 'Monitoring cycle finished in 80s. New articles: 12, Events: 11, Telegram alerts: 0.'}];
  assert.deepEqual(buildOpsHealth({now, lastPollTime:at(6.5)}).issues, []);
  assert.match(buildOpsHealth({now, lastPollTime:at(6.51)}).issues.join(), /6시간 30분/);
  assert.match(buildOpsHealth({now, lastPollTime:'invalid'}).issues.join(), /확인할 수 없음/);
  assert.equal(buildOpsHealth({now, lastPollTime: at(12), logs}).news.lastPollTime, at(1));
  assert.equal(buildOpsHealth({now, lastPollTime: at(0.5), logs}).news.lastPollTime, at(0.5));
});

test('RSS health identifies whole-feed and Google outages, and clears them on a later read', () => {
  const rss = (hours, failed, google) => ({timestamp:at(hours), details:{failedFeeds:['private_url']},
    message:`[RSS] 피드 실패 ${failed}/12곳 · 잘못된 기사 형식 3건 · Google 뉴스 실패 ${google}/8곳 · 재시도 2곳`});
  const logs = [rss(3,12,8)];
  const health = () => buildOpsHealth({now, lastPollTime:at(3), logs});
  assert.deepEqual(health().issues, ['뉴스 RSS 피드 12곳 전체 수집 실패']);
  logs.push(rss(2,9,8));
  assert.deepEqual(health().issues, ['Google 뉴스 RSS 피드 8곳 전체 수집 실패']);
  logs.push(rss(1,1,0));
  assert.deepEqual(health().issues, []);
  assert.deepEqual(health().news.lastRss, {at: at(1), failed:1, total:12, malformed:3, googleFailed:0, googleTotal:8, retries:2});
  logs.at(-1).details.googleErrors = {http_429:1,paused_429:6,private_url:1};
  logs.at(-1).details.backup = {read:12,accepted:4,errors:{invalid_xml:1,other:'private_url'}};
  assert.deepEqual(health().news.lastRss.googleErrors,{http_429:1,paused_429:6});
  assert.equal(health().news.lastRss.googleAttempted,2);
  assert.equal(health().news.lastRss.googleSkipped,6);
  assert.deepEqual(health().news.lastRss.backup,{read:12,accepted:4,errors:{invalid_xml:1}});
  assert.doesNotMatch(JSON.stringify(health()), /private_url/);
});

test('confirmed same-window recovery retires only the live analysis warning, preserving the report', () => {
  const warn = '분석 실패 16건';
  const report = {timestamp:at(2.2), level:'warn', message:'[StatusReport] 뉴스 | ⚠️ ' + warn};
  const analysisRecovery = {pending:0, reviewRequired:0};
  const extra = {windowKey:'2026-11-01-07', slot:'extra', failed:0, unassessed:0, screened:16, awaitingDetail:0, storageFailures:0};
  const health = (changes = {}) => buildOpsHealth({now, lastPollTime:at(2.2), analysisRecovery, logs:[report,
    {timestamp:at(1.9), message:'[TwoStage] ' + JSON.stringify({...extra,...changes}) + '; estimatedTokenBudget=60000.'}]});
  assert.deepEqual(health().issues, []);
  assert.equal(health().news.lastStatusReport.warning, warn);
  for (const stale of [{windowKey:'2026-11-01-01'}, {slot:'news'}, {failed:1}, {unassessed:1}, {screened:15}, {storageFailures:1}]) {
    assert.match(health(stale).issues.join(), /분석 실패 16건/);
  }
  analysisRecovery.reviewRequired = 1;
  assert.match(health().issues.join(), /분석 실패 16건/);
  analysisRecovery.reviewRequired = 0;
  report.message += ' · 유튜브 요약 실패/보류 2건';
  assert.deepEqual(health().issues, ['아침 상태 보고 경고: 유튜브 요약 실패/보류 2건']);
  assert.equal(health().news.lastStatusReport.warning, warn + ' · 유튜브 요약 실패/보류 2건');
});

test('held summary exposes count-only diagnostics', () => {
  const now = Date.parse('2026-11-02T00:18:00Z');
  const youtube = { videos: { a: { video: { id: 'a' }, programmes: ['wallstreet'], firstSeen: now - 3600000, stage: 'text_review_required', hold: 'summary_failed_or_uncertain', summaryFailure: 'insufficient_context_reviewed_items', transcript: [{ start: 0, text: 'secret words' }], summaryRetried: true,
    summaryCandidate: { calls: [{}, {}, {}], candidate: { items: [1, 2, 3, 4, 5] }, sourceScreen: { items: [1, 2, 3, 4] }, counterEvidenceHeld: [{ review: { status: 'uncertain', reason: 'x' } }, { review: { status: 'qualifies' } }], qualifyAdded: 0 } } }, budgets: {} };
  const h = buildOpsHealth({ now, youtube });
  const d = h.youtube.recent[0].summaryDiag;
  assert.deepEqual(d.held, { uncertain: 1, qualifies: 1 });
  assert.equal(d.candidate, 5); assert.equal(d.sourceScreen, 4); assert.equal(d.segments, 1);
  assert.equal(JSON.stringify(h).includes('secret words'), false);
});

test('flags expired Supadata window, long Supadata hold and reports state size without contents', () => {
  const now = Date.parse('2026-11-28T14:00:00Z');
  const youtube = { videos: { b: { video: { id: 'b' }, programmes: ['bullbear'], firstSeen: now - 30 * 3600000, stage: 'text_waiting', hold: 'supadata_free_account_or_cycle_unverified', transcript: [{ start: 0, text: 'secret words' }] } }, budgets: {}, supadata: { used: 56, days: {}, end: Date.parse('2026-11-27T00:00:00Z') } };
  const h = buildOpsHealth({ now, youtube, config: { ...config, supadataCycleEnd: Date.parse('2026-11-27T00:00:00Z') } });
  assert.ok(h.issues.some(i => /Supadata 결제 주기 설정 만료\(2026-11-27\)/.test(i)), h.issues.join());
  assert.ok(h.issues.some(i => /Supadata 자막 대기 6시간 이상 1건/.test(i)));
  assert.ok(h.youtube.state.jsonBytes > 0 && h.youtube.state.usedPct < 1);
  assert.equal(h.youtube.state.largestVideos[0].id, 'b');
  assert.equal(JSON.stringify(h).includes('secret words'), false);
});

test('CEO caption usage is separate from extraction and only aggregate diagnostics are published',()=>{
  const youtube={videos:{},ceoVideoBudget:{months:{'2026-11':15},spend:{'2026-11':310000}},
    ceoVideos:{a:{stage:'waiting',script:[{text:'private sample'}]},b:{stage:'done',processedAt:now,source:{method:'publisher'}},
      c:{stage:'extract_failed',processedAt:now,failure:'luna_http_error'}}};
  const r=buildOpsHealth({now,logs:[],youtube,config});
  const x=r.youtube.ceoVideo;
  assert.equal(x.captionLimitReached,true);assert.equal(x.scriptReady,1);assert.equal(x.aiMonthMicros,310000);
  assert.equal(x.scriptPublishedThisMonth,1);assert.equal(x.httpFailedThisMonth,1);
  assert.equal(JSON.stringify(r).includes('private sample'),false);
});

test('Kim Dante overdue alert spans retries and clears on publication, including transcript reviews', () => {
  const row = (id, hours, stage = 'text_waiting') => ({
    video: { id }, programmes: ['kimdante'], firstSeen: now - hours * 3600_000, stage,
  });
  const youtube = { videos: {
    checked: row('3yGgf4cMaJM', 10), fresh: row('12345678900', 5),
    old: row('12345678901', 90), due: row('12345678902', 6, 'text_summary'),
    gone: row('12345678903', 170), done: row('12345678904', 7, 'sent'),
  }};
  const health = () => buildOpsHealth({ now, lastPollTime: at(1), youtube });
  assert.deepEqual(health().youtube.overdueKimDante, ['12345678901','12345678902']);
  assert.deepEqual(health().issues, ['김단테 요약 6시간 이상 미게시 2건']);
  youtube.videos.old.stage = youtube.videos.due.stage = 'sent';
  assert.deepEqual(health().issues, []);
});

test('the unified queue tracks all programmes for seven days by firstSeen, with the same Kim Dante subset', () => {
  const H = 3600_000;
  const row = (programme, id, age) => ({video:{id,publishedAt:now - H}, programmes:[programme],
    stage:'text_waiting', firstSeen:now-age, hold:'youtube_ui_transcript_pending'});
  const videos = Object.fromEntries(PROGRAMMES.map(({id},i) => [id, row(id,String(10000000000+i),168*H)]));
  const kimId = videos.kimdante.video.id;
  videos.fresh = row('jeoningu','20000000001',6*H);
  videos.expired = row('kimdante','20000000002',168*H+1);
  videos.future = row('economyreader','20000000003',-1);
  videos.reviewed = row('kimdante', reviewedVideoIds[0],15*H);
  videos.excluded = row('crypto','20000000004',72*H);
  const cfg = {captionPipeline:true, excludedVideoIds:['20000000004']};
  const health = () => buildOpsHealth({now, lastPollTime:at(1), youtube:{videos}, config:cfg});
  const h = health(), p = h.youtube.captionPipeline;
  assert.equal(p.overdue,12);
  assert.equal(p.automaticPending,13);
  assert.equal(h.youtube.counts.done,1);
  assert.equal(h.youtube.counts.uiTranscriptPending,0);
  assert.deepEqual(h.youtube.overdueKimDante,[kimId]);
  assert.deepEqual(p.overdueByProgramme,Object.fromEntries(PROGRAMMES.map(({id}) => [id,1])));
  assert.equal(h.issues.length,1);
  assert.match(h.issues[0], /6시간 초과 미게시 12건/);
  cfg.disabledProgrammes = ['kimdante'];
  assert.deepEqual(health().youtube.overdueKimDante,[]);
  assert.equal(health().youtube.captionPipeline.overdue,11);
});

test('unified diagnostics count attempts, pending jobs and imports without exposing worker payloads', () => {
  const row = (stage, fields) => ({video:{id:'12345678900',title:'private_title'}, firstSeen:now-1000,
    programmes:['hsacademy'], stage,...fields});
  const methods = ['public_script','direct_caption','transcript_api','supadata_native','vidiq','gemini_video','speech'];
  const youtube = {text:{lastCaptionRetryAt:now-5}, videos:{
    ...Object.fromEntries(methods.map(method=>[method,row('sent',{source:{method,pipeline:1,sha256:'private_hash'}})])),
    ui:row('text_summary',{source:{method:'youtube_ui'},capture:{nextAt:now-4}}),
    a:row('text_waiting',{capture:{jobId:'private_native',nativeCount:2,lastAt:now-10,nextAt:now+45}}),
    b:row('text_waiting',{capture:{vidiqCount:1,nextAt:now+15},speech:{status:'pending',jobId:'private_speech'}}),
    c:row('text_review_required',{hold:'private_hold',summaryFailure:'private_reason',captionFailure:'private_token',
      transcript:[{text:'private_caption'}],summaryCandidate:{qualifyError:'private_key'}}),
    d:row('text_caption_expired',{capture:{nextAt:now-120}}),
  }};
  const before = structuredClone(youtube);
  const h = buildOpsHealth({now,lastPollTime:at(1),youtube,config:{captionPipeline:true}});
  const p = h.youtube.captionPipeline;
  assert.equal(p.automaticPending,2);
  assert.equal(p.uiImported,1);
  assert.equal(p.nativePending,1);
  assert.equal(p.speechPending,1);
  assert.equal(p.nativeCount,2);
  assert.equal(p.vidiqCount,1);
  assert.deepEqual(p.methods,Object.fromEntries(methods.map(method=>[method,1])));
  assert.equal(p.lastCaptionRetryAt,now-5);
  assert.equal(p.nextAt,now+15);
  assert.equal(h.youtube.counts.failed,2);
  assert.deepEqual(p.failedByProgramme,{hsacademy:2});
  assert.deepEqual(h.issues,['유튜브 요약 실패/보류 2건 (이효석아카데미 2)']);
  assert.doesNotMatch(JSON.stringify(h), /private_/);
  assert.deepEqual(youtube,before);
});

test('72h receipts survive 200 newer logs, merge older unkeyed records and expose one budget per window', async () => {
  const windowKey = '2026-11-01-07', limit = 120000;
  const finished = (hours, tokens) => ({
    status: 'completed', startedAt: Date.parse(at(hours)) - 10_000, finishedAt: Date.parse(at(hours)), reserved: 60000,
    usage: { screened: 16, detailed: 0, actualTokens: tokens, accountedTokens: tokens, estimatedCalls: 0,
      eligible: 18, excluded: 0, screeningStopReason: 'private_raw', completedEventIds: ['private_id'] },
  });
  const windows = [
    { windowKey, limit, runs: { news: finished(2, 40000), extra: finished(1.7, 10000) } },
    { windowKey: '2026-10-29-07', limit, runs: { news: finished(73, 12000), analysis: finished(71, 13000) } },
  ];
  const db = {
    collection(name) { assert.equal(name, 'newsAnalysisWindows'); return this; },
    orderBy(field, direction) { assert.equal(field, 'windowKey'); assert.equal(direction, 'desc'); return this; },
    limit(n) { assert.equal(n, 14); return this; },
    async get() { return { docs: windows.map(row => ({ data: () => row })) }; },
  };
  const analysisHistory = await readAnalysisWindows(db);
  assert.equal(analysisHistory.state, 'available');
  const stage = (hours, summary) => ({ timestamp: at(hours), message: '[TwoStage] ' + JSON.stringify(summary) + '; estimatedTokenBudget=60000.' });
  const logs = [
    stage(2.001, { ...windows[0].runs.news.usage, screeningCalls: 1 }),
    stage(1.7, { ...windows[0].runs.extra.usage, windowKey, slot: 'extra' }),
    { timestamp: at(2), message: '[NewsBudget] ' + JSON.stringify({ windowKey, slot: 'news', status:'completed', limit, used:40000, remaining:80000, reserved:60000 }) },
    ...Array.from({ length: 197 }, () => ({ timestamp: at(1), message: 'private_noise' })),
  ];
  const { news } = buildOpsHealth({ now, logs, analysisHistory });
  assert.equal(news.analysisRuns.length, 3);
  assert.equal(news.analysisRuns[0].screeningOnly, true);
  assert.equal(news.analysisRuns[1].screeningCalls, 1);
  assert.equal(news.analysisRuns[2].screeningCalls, null);
  assert.equal(news.analysisRuns[2].actualTokens, 13000);
  assert.equal(news.analysisRuns[2].isRateLimited, null);
  assert.deepEqual(news.budgetRuns.map(b => b.used), [50000, 40000, 25000]);
  assert.deepEqual(news.budgetWindows.map(b => b.used), [50000, 25000]);
  assert.equal(news.historyCoverage.receipts, 3);
  assert.equal(news.historyCoverage.logLimitReached, true);
  assert.equal(news.historyCoverage.oldestTwoStageAt, at(71));
  assert.doesNotMatch(JSON.stringify(news), /private_|completedEventIds/);
});

test('unavailable history, invalid records and interrupted work do not become zero-usage evaluations', async () => {
  const failed = await readAnalysisWindows({ collection() { throw new Error('private_outage'); } });
  const logs = [{ timestamp: at(2), message: '[TwoStage] {"screened":10}; estimatedTokenBudget=60000.' }];
  const { news } = buildOpsHealth({ now, logs, analysisHistory: failed });
  assert.equal(news.historyCoverage.receiptRead, 'failed');
  assert.equal(news.analysisRuns.length, 1);
  assert.equal(news.analysisRuns[0].actualTokens, null);
  assert.equal((await readAnalysisWindows(null)).state, 'unavailable');
  const analysisHistory = { state: 'available', windows: [
    { windowKey: 'private_key', runs: {} },
    { windowKey: '2026-11-01-07', limit: 120000, runs: {
      news: { status: 'failed', finishedAt: now-100000, reserved: 60000, error: 'private_error' },
      extra: { status: 'running', startedAt: now-10000, reserved: 40000 },
    } },
  ] };
  const info = buildOpsHealth({ now, analysisHistory }).news;
  assert.equal(info.historyCoverage.invalidReceipts, 1);
  assert.equal(info.analysisRuns.length, 0);
  assert.equal(info.budgetWindows[0].used, 100000);
  assert.equal(info.budgetWindows[0].remaining, 20000);
  assert.doesNotMatch(JSON.stringify([news,info]), /private_/);
});

test('live caption status supersedes old warnings and reports actual retry time, source failures and current coverage',()=>{
  const H=3600000, cfg={captionPipeline:true,dailyCredits:5,monthlyCredits:110};
  const id=PROGRAMMES[0].channelId, stale=PROGRAMMES[1].channelId;
  const logs=[{level:'warn',timestamp:at(1),message:'[StatusReport] ⚠️ 유튜브 요약 실패/보류 2건 (경읽남 2) · 유튜브 요약 6시간 초과 미게시 33건'}];
  const youtube={videos:{x:{stage:'text_waiting',firstSeen:now-150*H,programmes:['hsacademy'],
    video:{id:'pending0001',publishedAt:now-155*H},capture:{lastAt:now-6*H,nextAt:now+18*H,
      scriptFailure:'private_token',directFailure:'track_unavailable'}}},
    text:{lastCollectionAt:now-7*H,coverage:{[id]:{at:now-7*H},[stale]:{at:now-13*H}},
      reconciliation:{at:now-7*H,channels:{[id]:{at:now-7*H,manifestComplete:true},[stale]:{at:now-13*H,manifestComplete:true}}}},
    vidiq:{days:{'2026-11-01':5},used:15,cycle:'private_token'}};
  const health=()=>buildOpsHealth({now,lastPollTime:at(1),youtube,config:cfg,logs});
  const h=health(), p=h.youtube.captionPipeline;
  assert.deepEqual(h.issues,['유튜브 요약 6시간 초과 미게시 1건 (이효석아카데미 1)','마지막 유튜브 영상 수집 후 6시간 30분 초과']);
  assert.match(h.news.lastStatusReport.warning,/33건/);
  assert.equal(h.youtube.discovery.fetched,1);
  assert.equal(h.youtube.discovery.reconciled,1);
  assert.equal(h.youtube.discovery.complete,1);
  assert.equal(h.youtube.vidiq.todayCredits,5);
  assert.deepEqual(p.publicFailures,{script:{public_unavailable:1},direct:{track_unavailable:1}});
  assert.doesNotMatch(JSON.stringify(h),/private_token/);
  assert.equal(p.nextAt,Math.ceil((now+H)/(H/2))*(H/2));
  youtube.videos.x.stage='sent';
  assert.deepEqual(health().youtube.captionPipeline.publicFailures,{script:{},direct:{}});
  cfg.transcriptTrialLimit=91;
  youtube.transcriptApi={ids:Array(71).fill('private_token')};
  const after=health().youtube.captionPipeline;
  assert.deepEqual(after.lastPublicFailures,p.publicFailures);
  assert.deepEqual(after.trialBudget,{limit:91,reserved:71,remaining:20,mode:'low'});
  assert.doesNotMatch(JSON.stringify(after),/private_token/);
  assert.equal(health().youtube.captionPipeline.overdue,0);
});

test('missing enabled video state or unreadable news history cannot return healthy',()=>{
  for(const state of ['unavailable','failed']){
    const h=buildOpsHealth({now,lastPollTime:at(1),analysisHistory:{state,windows:[]},config:{captionPipeline:true},youtube:null});
    assert.equal(h.ok,false);assert.equal(h.youtube,null);
    assert.ok(h.issues.some(x=>x.includes('뉴스 분석 이력')));
    assert.ok(h.issues.some(x=>x.includes('유튜브 수집 상태')));
  }
});

test('KST rolling allowance ages out even with no new paid reservations',()=>{
  const youtube={videos:{},budgets:{},supadata:{mode:'rolling',used:85,days:{'2026-10-01':2,'2026-10-02':3,'2026-10-03':80}}};
  const read=at=>buildOpsHealth({now:at,youtube,config}).youtube.supadata;
  const today=read(now);
  assert.deepEqual([today.used,today.remaining,today.programmeAvailable,today.reserved],[83,7,0,7]);
  assert.equal(today.nextProgrammeAt,'2026-11-01T15:00:00.000Z');
  assert.equal(read(Date.parse(today.nextProgrammeAt)).programmeAvailable,3);
  assert.equal(youtube.supadata.used,85);
  youtube.supadata.used=80;
  assert.equal(read(now).programmeAvailable,null);
});

test('bounded RSS history retains separate runs and omits raw data',()=>{
 const sample={timestamp:at(7),message:'[RSS] 피드 실패 1/27곳 · 잘못된 기사 형식 0건 · Google 뉴스 실패 0/21곳 · 재시도 0곳',
   details:{googleErrors:{empty_feed:1},outcomes:[{company:'nvda',kind:'investment',status:'empty_feed',items:0,url:'secret'},
     {company:'secret',kind:'company',status:'ok',items:2},{company:'nvda',kind:'backup',status:'ok',items:10}]}};
 const current={...sample,timestamp:at(1)};
 const result=buildOpsHealth({now,logs:[current],rssLogs:[sample,current,{timestamp:'bad'}]});
 assert.equal(result.news.rssRuns.length,2);
 assert.equal(result.news.lastRss.at,at(1));
 assert.equal(result.news.rssRuns[1].outcomes.length,2);
 assert.ok(!JSON.stringify(result.news.rssRuns).includes('secret'));
 assert.deepEqual(buildOpsHealth({now}).news.rssRuns,[]);
});

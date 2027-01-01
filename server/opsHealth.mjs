// 운영 점검용 공개 요약(/api/ops/health). 비밀값·IP·로그 원문 없이 숫자/상태만 내보낸다. 순수 함수(테스트 가능).
import { programmeCapacity } from './wallstreet/supadata.mjs';
import { packWallstreetState, STATE_STORAGE_LIMIT } from './wallstreet/firestoreStore.mjs';
import { ceoScriptQueue, ceoExtractionAudit } from './wallstreet/ceoVideo.mjs';
import { reviewedVideoIds } from './wallstreet/reviewedVideoLibrary.mjs';
import { monitorCaptionQueue } from './statusReport.mjs';
import { PROGRAMMES } from './wallstreet/programmes.mjs';
const H = 3600_000;
const kstDay = t => new Date(t + 9 * H).toISOString().slice(0, 10);
const num = v => (Number.isFinite(+v) ? +v : null);
const pct = (used, limit) => (limit > 0 && Number.isFinite(used) ? Math.round((used / limit) * 1000) / 10 : null);
const ACTIVE = ['text_waiting', 'text_summary', 'supadata_inflight', 'vidiq_inflight', 'text_summary_inflight', 'caption_inflight'];
const DONE = ['sent', 'text_delivery', 'historical_complete'];
const REVIEWED_IDS = new Set(reviewedVideoIds);

// Public diagnostics never pass through raw log fields, article IDs or provider errors.
const STOP_REASONS = new Set(['no_pending', 'completed', 'disabled', 'time_limit', 'token_limit',
  'call_limit', 'api_rate_limit', 'api_error', 'storage_error', 'invalid_response']);
const BUDGET_STATUSES = new Set(['completed', 'duplicate', 'budget_exhausted', 'busy', 'failed']);
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const PHASES = ['news', 'extra', 'analysis'];
const validWindow = key => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}-(01|07|13|19)$/.test(key);
const flag = value => typeof value === 'boolean' ? value : null;
const desc = (a, b) => Date.parse(b.at) - Date.parse(a.at);
const iso = ms => new Date(ms).toISOString();

function discoveryHealth(text) {
  const lastCollectionAt = count(text?.lastCollectionAt);
  const scan = text?.reconciliation;
  const reconciledAt = count(scan?.at);
  const channels = [...new Set(PROGRAMMES.map(p => p.channelId))];
  // RSS is limited to recent uploads. A successful request is not proof of
  // complete coverage. Do not count a carried-over reconciliation as current.
  const fetched = channels.filter(id => lastCollectionAt &&
    text.coverage?.[id]?.at === lastCollectionAt && !text.coverage[id].failure);
  const current = channels.map(id => scan?.channels?.[id])
    .filter(c => reconciledAt && c?.at === reconciledAt && !c.failure);
  return {
    lastCollectionAt, channels: channels.length, fetched: fetched.length, reconciledAt,
    reconciled: current.length, complete: current.filter(c => c.manifestComplete === true).length,
    inProgress: scan?.inProgress === true, ledgerFull: text?.reconciliationLedger?.capacityReached === true,
  };
}

function publicStage(s, budget) {
  return {
    ...(validWindow(s.windowKey) && PHASES.includes(s.slot) ? { windowKey: s.windowKey, slot: s.slot } : {}),
    ...(count(s.eligible) !== null ? { eligible: s.eligible } : {}),
    ...(count(s.excluded) !== null ? { excluded: s.excluded } : {}),
    screened: count(s.screened), detailed: count(s.detailed), failed: count(s.failed), unassessed: count(s.unassessed),
    awaitingDetail: count(s.awaitingDetail), isRateLimited: flag(s.isRateLimited),
    estimatedTokenBudget: count(budget), actualTokens: count(s.actualTokens),
    accountedTokens: count(s.accountedTokens), estimatedCalls: count(s.estimatedCalls),
    screeningCalls: count(s.screeningCalls), detailedCalls: count(s.detailedCalls), reused: count(s.reused),
    storageFailures: count(s.storageFailures), apiErrors: count(s.apiErrors), invalidResponses: count(s.invalidResponses),
    screeningOnly: flag(s.screeningOnly), timeBudgetExceeded: flag(s.timeBudgetExceeded),
    screeningStopReason: STOP_REASONS.has(s.screeningStopReason) ? s.screeningStopReason : null,
    detailStopReason: STOP_REASONS.has(s.detailStopReason) ? s.detailStopReason : null,
  };
}
function parseTwoStage(msg) {
  const m = /^\[TwoStage\] (\{.*\}); estimatedTokenBudget=(\d+)\b/.exec(msg);
  if (!m) return null;
  try { return publicStage(JSON.parse(m[1]), Number(m[2])); }
  catch { return null; }
}
function parseNewsBudget(msg) {
  const prefix = '[NewsBudget] ';
  if (!msg.startsWith(prefix)) return null;
  try {
    const s = JSON.parse(msg.slice(prefix.length));
    if (!validWindow(s?.windowKey) || !PHASES.includes(s.slot) || !BUDGET_STATUSES.has(s.status)) return null;
    return {
      windowKey: s.windowKey, slot: s.slot, status: s.status, used: count(s.used),
      remaining: count(s.remaining), limit: count(s.limit), reserved: count(s.reserved),
    };
  } catch { return null; }
}
// Twelve 6-hour windows plus the two edges of a rolling 72-hour interval.
// One bounded query per cache refresh. A failed read never means zero usage.
export async function readAnalysisWindows(fs) {
  if (!fs) return { state: 'unavailable', windows: [] };
  try {
    const snap = await fs.collection('newsAnalysisWindows').orderBy('windowKey', 'desc').limit(14).get();
    const windows = snap.docs.map(doc => doc.data());
    return { state: 'available', windows };
  } catch {
    return { state: 'failed', windows: [] };
  }
}

function mergeHistory(now, logs, history, runs, budgetRuns) {
  const cutoff = now - 72 * H;
  let receipts = 0, invalid = 0;
  const kept = new Set();
  for (const doc of history?.windows || []) {
    const key = doc?.windowKey, limit = count(doc?.limit);
    if (!validWindow(key) || !doc?.runs || !limit || kept.has(key)) { invalid++; continue; }
    kept.add(key);
    const phases = PHASES.filter(slot => doc.runs[slot]).map(slot => {
      const r = doc.runs[slot];
      const ms = count(r.status === 'running' ? r.startedAt : r.finishedAt);
      const debit = count(r.status === 'completed' ? r.usage?.accountedTokens : r.reserved);
      return { slot, r, ms, debit };
    }).sort((a,b) => a.ms - b.ms);
    let used = 0;
    for (const { slot, r, ms, debit } of phases) {
      const valid = ['running', 'completed', 'failed'].includes(r.status) && ms && ms <= now && debit !== null;
      if (!valid) { invalid++; used = null; continue; }
      // Earlier phases can be outside the time filter but still contribute to this window.
      if (used !== null) used += debit;
      if (ms < cutoff) continue;
      receipts++;
      const sameSlot = x => x.windowKey === key && x.slot === slot;
      const at = iso(ms);
      if (!budgetRuns.some(b => sameSlot(b) && b.status === r.status)) {
        budgetRuns.push({ at, windowKey: key, slot, status: r.status, limit, reserved: count(r.reserved),
          used, remaining: used === null ? null : Math.max(0, limit - used) });
      }
      if (r.status !== 'completed') continue;
      // Pre-upgrade logs lack slot metadata. Require both time and counters to
      // match, and consume at most one unkeyed log per historical receipt.
      let logged = runs.find(x => x.kind === 'two_stage' && sameSlot(x));
      if (!logged) logged = runs.find(x => x.kind === 'two_stage' && !x.windowKey &&
        Math.abs(ms - Date.parse(x.at)) <= 30_000 && x.accountedTokens === debit &&
        x.screened === r.usage.screened && x.detailed === r.usage.detailed);
      const stage = publicStage({ ...logged, ...r.usage, windowKey: key, slot,
        screeningOnly: slot === 'extra' }, r.reserved);
      if (logged) Object.assign(logged, stage);
      else runs.push({ at, kind: 'two_stage', ...stage });
    }
  }
  runs.sort(desc);
  budgetRuns.sort(desc);
  const stages = runs.filter(r => r.kind === 'two_stage');
  // A budget entry is cumulative, so only its latest snapshot counts per window.
  const budgetWindows = [...new Map([...budgetRuns].reverse().map(b => [b.windowKey, b])).values()].sort(desc);
  const historyCoverage = {
    from: iso(cutoff), to: iso(now), logCount: logs.length, logLimitReached: logs.length >= 200,
    oldestLogAt: logs.length ? iso(Date.parse(logs.at(-1).timestamp)) : null,
    receiptRead: history?.state === 'available' ? 'available' : history?.state === 'failed' ? 'failed' : 'unavailable',
    receipts, invalidReceipts: invalid, windowCount: budgetWindows.length,
    observedTwoStage: stages.length, oldestTwoStageAt: stages.at(-1)?.at ?? null,
    newestTwoStageAt: stages[0]?.at ?? null,
  };
  return { historyCoverage, budgetWindows };
}

function parseAnalysisOnly(msg) {
  const m = /^\[AnalysisOnly\] finished in ([\d.]+)s\. screened=(\d+), detailed=(\d+), failed=(\d+), telegram=(\d+)/.exec(msg);
  return m ? { seconds: +m[1], screened: +m[2], detailed: +m[3], failed: +m[4], telegram: +m[5] } : null;
}
function parseCycle(msg) {
  const m = /^Monitoring cycle finished in ([\d.]+)s\. New articles: (\d+), Events: (\d+), Telegram alerts: (\d+)/.exec(msg);
  return m ? { seconds: +m[1], articles: +m[2], events: +m[3], telegram: +m[4] } : null;
}

function rssCounts(values) {
  const safe = {};
  for (const [k,v] of Object.entries(values || {})) {
    if (/^(http_[345]\d\d|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|ABORT_ERR|EPIPE|CERT_HAS_EXPIRED|timeout|redirects|invalid_xml|other|item_processing|paused_429|empty_feed|deadline)$/.test(k)
        && Number.isSafeInteger(v) && v>=0) safe[k]=v;
  }
  return safe;
}

function googleBreakdown(total,details){
  const googleErrors=rssCounts(details);
  const googleSkipped=(googleErrors.paused_429||0)+(googleErrors.deadline||0);
  return {googleErrors,...(googleSkipped<=total?{googleAttempted:total-googleSkipped,googleSkipped}:{})};
}

function feedResults(details) {
  if(!Array.isArray(details?.outcomes))return {};
  const outcomes=[];
  for(const row of details.outcomes.slice(0,64)){
    if(!row||!['aapl','amzn','googl','ant','msft','avgo','spacex','nvda','tsla','meta','all'].includes(row.company)||
      !['investment','company','macro','backup'].includes(row.kind)||count(row.items)===null||
      (row.status!=='ok'&&!(typeof row.status==='string'&&Object.hasOwn(rssCounts({[row.status]:1}),row.status))))continue;
    outcomes.push({company:row.company,kind:row.kind,status:row.status,items:row.items});
  }
  return {outcomes};
}
function parseRss(log) {
  const m = /^\[RSS\] 피드 실패 (\d+)\/(\d+)곳 · 잘못된 기사 형식 (\d+)건 · Google 뉴스 실패 (\d+)\/(\d+)곳 · 재시도 (\d+)곳$/.exec(log?.message);
  return m ? { at: log.timestamp, failed: +m[1], total: +m[2], malformed: +m[3],
    ...feedResults(log.details),
    googleFailed: +m[4], googleTotal: +m[5], retries: +m[6],
    ...(log.details?.googleErrors ? googleBreakdown(+m[5],log.details.googleErrors) : {}),
    ...(log.details?.backup ? {backup:{...Object.fromEntries(['total','failed','read','accepted']
      .filter(k=>Number.isSafeInteger(log.details.backup[k])).map(k=>[k,log.details.backup[k]])),
      errors:rssCounts(log.details.backup.errors)}} : {}) } : null;
}

// The morning report predates the :25 recovery. Keep its original text in
// lastStatusReport, but clear a failure from current issues only on evidence
// of a successful follow-up in the same window and an empty retry queue.
function activeMorningWarning(warning, timestamp, runs, recovery) {
  if (!warning) return '내용 확인 필요';
  if (recovery?.pending !== 0 || recovery?.reviewRequired !== 0) return warning;
  const at = Date.parse(timestamp), key = kstDay(at) + '-07';
  const followUp = runs.filter(r => r.kind === 'two_stage' && r.windowKey === key &&
    ['extra', 'analysis'].includes(r.slot) && Date.parse(r.at) > at);
  const latest = followUp[0];
  if (!latest || latest.failed !== 0 || latest.unassessed !== 0 || latest.awaitingDetail !== 0 ||
      latest.storageFailures !== 0) return warning;
  const processed = followUp.reduce((n, r) => n + (r.screened ?? 0) + (r.detailed ?? 0), 0);
  return warning.split(' · ').filter(part => {
    const failed = /^분석 실패 (\d+)건$/.exec(part);
    return !failed || +failed[1] > processed;
  }).join(' · ');
}

// 요약 실패 진단: 개수·상태 코드만(자막·요약 문장·모델 원문 없음).
function summaryDiag(r) {
  const j = r.summaryCandidate && typeof r.summaryCandidate === 'object' ? r.summaryCandidate : null;
  if (!j) return null;
  const n = v => (Array.isArray(v?.items) ? v.items.length : null);
  const codes = v => (Array.isArray(v) ? v.slice(0, 8).map(x => (/^[a-z_]{1,40}$/.test(x?.reason || '') ? x.reason : 'other')) : null);
  const held = {};
  for (const h of Array.isArray(j.counterEvidenceHeld) ? j.counterEvidenceHeld : []) {
    const k = h?.review?.reason === 'counter_evidence_malformed' ? 'malformed' : String(h?.review?.status || 'unknown').slice(0, 20);
    held[k] = (held[k] || 0) + 1;
  }
  return { segments: Array.isArray(r.transcript) ? r.transcript.length : null, calls: Array.isArray(j.calls) ? j.calls.length : null,
    candidate: n(j.candidate), sourceScreen: n(j.sourceScreen), repaired: n(j.repairedSourceScreen), held,
    rejected: codes(j.sourceScreen?.rejected), repairItems: n(j.sourceRepair), repairRejected: codes(j.repairedSourceScreen?.rejected),
    qualifyAdded: Number.isInteger(j.qualifyAdded) ? j.qualifyAdded : null, qualifyError: typeof j.qualifyError === 'string' ? j.qualifyError.slice(0, 60) : null,
    retried: !!r.summaryRetried, laterRunRetried: !!r.summaryLaterRunRetried };
}

export function buildOpsHealth({ now = Date.now(), lastPollTime = null, logs = [], rssLogs = [], recentLimit=200, youtube = null, ko = null, config = {}, analysisRecovery = null, analysisHistory = null } = {}) {
  const issues = [];
  if(config.captionPipeline===true && !youtube?.videos)issues.push('유튜브 수집 상태 조회 불가');
  if(analysisHistory && analysisHistory.state!=='available')issues.push('뉴스 분석 이력 조회 불가');
  if(analysisRecovery?.pending)issues.push(`뉴스 분석 자동 재처리 대기 ${analysisRecovery.pending}건`);
  if(analysisRecovery?.reviewRequired)issues.push(`뉴스 분석 확인 필요 ${analysisRecovery.reviewRequired}건`);
  const sorted = [...logs].filter(l => l && Number.isFinite(Date.parse(l.timestamp)) && typeof l.message === 'string').sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const since = t => sorted.filter(l => Date.parse(l.timestamp) >= now - t);

  // 뉴스 수집
  const cycleLog = sorted.find(l => l.message.startsWith('Monitoring cycle finished'));
  // 콜드 스타트 직후에는 메모리 설정(lastPollTime)이 아직 비어 있을 수 있어, 마지막 사이클 종료 로그 시각으로 보완합니다.
  if (!Number.isFinite(Date.parse(lastPollTime))) lastPollTime = null;
  if (cycleLog && (!lastPollTime || Date.parse(cycleLog.timestamp) > Date.parse(lastPollTime))) lastPollTime = cycleLog.timestamp;
  const pollAgeH = lastPollTime ? (now - Date.parse(lastPollTime)) / H : null;
  if (pollAgeH == null) issues.push('마지막 뉴스 수집 완료 시각을 확인할 수 없음');
  else if (pollAgeH > 6.5) issues.push('마지막 뉴스 수집 완료 후 6시간 30분 초과');
  const rssRuns=[...new Map([...sorted,...rssLogs].filter(l=>typeof l?.message==='string'&&
    Number.isFinite(Date.parse(l.timestamp)) && Date.parse(l.timestamp)<=now && l.message.startsWith('[RSS]'))
    .map(parseRss).filter(Boolean).map(row=>[row.at,row])).values()].sort(desc).slice(0,12);
  const lastRss = rssRuns[0]??null;
  if (lastRss?.total && lastRss.failed === lastRss.total) issues.push(`뉴스 RSS 피드 ${lastRss.total}곳 전체 수집 실패`);
  else if (lastRss?.googleTotal && lastRss.googleFailed === lastRss.googleTotal) {
    issues.push(`Google 뉴스 RSS 피드 ${lastRss.googleTotal}곳 전체 수집 실패`);
  }
  if(lastRss?.googleErrors?.empty_feed && lastRss.backup?.total &&
      (lastRss.backup.errors?.empty_feed||0)+lastRss.backup.failed>=lastRss.backup.total)
    issues.push('Google 뉴스 빈 응답 및 대체 피드 수집 결과 없음');
  const reportLog = sorted.find(l => l.message.startsWith('[StatusReport]'));
  const reportText = reportLog ? reportLog.message.replace(/^\[StatusReport\]\s*/, '') : null;
  const reportWarn = reportText && reportText.includes('⚠️') ? reportText.slice(reportText.indexOf('⚠️') + 2).trim() : null;

  const runs = [], budgetRuns = [];
  for (const l of since(72 * H)) {
    const budget = parseNewsBudget(l.message);
    if (budget) {
      budgetRuns.push({ at: new Date(l.timestamp).toISOString(), ...budget });
      continue;
    }
    const t = parseTwoStage(l.message), a = !t && parseAnalysisOnly(l.message);
    if (t) {
      if (!t.windowKey || !runs.some(r => r.windowKey === t.windowKey && r.slot === t.slot))
        runs.push({ at: iso(Date.parse(l.timestamp)), kind: 'two_stage', ...t });
    }
    else if (a) runs.push({ at: l.timestamp, kind: 'analysis_only', ...a });
  }
  const { historyCoverage, budgetWindows } = mergeHistory(now, sorted, analysisHistory, runs, budgetRuns);
  historyCoverage.logLimitReached=sorted.length>=recentLimit;
  if (reportLog?.level === 'warn' && now - Date.parse(reportLog.timestamp) < 26 * H) {
    // The live queue below already reports both video counts. Replaying a
    // previous tally here would leave recovered episodes in the active alerts.
    const warning = activeMorningWarning(reportWarn, reportLog.timestamp, runs, analysisRecovery)
      .split(' · ').filter(part => !(youtube?.videos && config.captionPipeline === true &&
        /^유튜브 요약 (?:실패\/보류|6시간 초과 미게시) \d+건(?: \(.*\))?$/.test(part))).join(' · ');
    if (warning) issues.push(`아침 상태 보고 경고: ${warning}`);
  }
  const detailedByDay = {};
  for (const r of runs.filter(r => r.kind === 'two_stage' && r.detailed !== null)) {
    const d = kstDay(Date.parse(r.at));
    detailedByDay[d] = (detailedByDay[d] || 0) + r.detailed;
  }
  const today = kstDay(now), yesterday = kstDay(now - 24 * H);
  if (detailedByDay[today] === 0 && detailedByDay[yesterday] === 0) issues.push('상세 분석 0건이 이틀 연속');
  if (runs.some(r => r.isRateLimited && now - Date.parse(r.at) < 24 * H)) issues.push('Gemini 할당량 초과(최근 24시간)');

  const errors24h = {};
  for (const l of since(24 * H)) if (l.level === 'error') errors24h[l.module || 'unknown'] = (errors24h[l.module || 'unknown'] || 0) + 1;
  const schedulerErrors = errors24h.Scheduler || 0;
  if (schedulerErrors) issues.push(`정기 실행 오류 ${schedulerErrors}건(최근 24시간)`);

  // 유튜브
  let yt = null;
  if (youtube) {
    const pipeline = config.captionPipeline === true ? monitorCaptionQueue(youtube, config, now) : null;
    if (pipeline) issues.push(...pipeline.issues);
    const recent = pipeline?.recent ?? Object.values(youtube.videos || {})
      .filter(r => (r.firstSeen || 0) >= now - 72 * H && !(r.programmes || []).some(p => (config.disabledProgrammes || []).includes(p)))
      .sort((a, b) => (b.firstSeen || 0) - (a.firstSeen || 0))
      .map(r => {
        const id = r.video?.id || null, rawStage = r.stage || null, rawHold = r.hold || null;
        // 검토 후 공개한 영상은 작업 대기 기록이 남아 있어도 한 번만 완료로 집계한다.
        const reviewedPublished = REVIEWED_IDS.has(id);
        return {
          id, programmes: r.programmes || [], publishedAt: r.video?.publishedAt || null, firstSeen: r.firstSeen || null,
          stage: reviewedPublished && !DONE.includes(rawStage) ? 'historical_complete' : rawStage,
          hold: reviewedPublished ? null : rawHold,
          ...(reviewedPublished ? { reviewedPublished, rawStage, rawHold } : {}),
          summaryFailure: r.summaryFailure || null, ...(r.captionFailure ? { captionFailure: r.captionFailure } : {}),
          ...(rawStage === 'text_review_required' ? { summaryDiag: summaryDiag(r) } : {}),
        };
      });
    const uiPending = recent.filter(r => r.stage === 'text_waiting' && r.hold === 'youtube_ui_transcript_pending');
    // Keep unprocessed Kim Dante uploads visible for the whole catch-up window,
    // including records outside the dashboard's general 72-hour activity sample.
    const overdue = pipeline ? [] : Object.values(youtube.videos || {}).filter(r =>
      !config.disabledProgrammes?.includes('kimdante') && r.programmes?.includes('kimdante') &&
      !REVIEWED_IDS.has(r.video?.id) && !DONE.includes(r.stage) &&
      Number.isFinite(r.firstSeen) && now - r.firstSeen >= 6 * H && now - r.firstSeen <= 7 * 24 * H);
    if (overdue.length) issues.push(`김단테 요약 6시간 이상 미게시 ${overdue.length}건`);
    const failed = recent.filter(r => r.stage === 'text_review_required' || /expired|failed/.test(r.stage || ''));
    if (!pipeline && failed.length) issues.push(`유튜브 요약 실패/보류 ${failed.length}건`);
    const iso = new Date(now).toISOString();
    const b = youtube.budgets || {};
    const textDay = b['text:' + iso.slice(0, 10)] || 0, textMonth = b['text:' + iso.slice(0, 7)] || 0;
    const sd = youtube.supadata || null;
    const capacity=sd?.mode==='rolling'?programmeCapacity(sd,config,now):null;
    const month=today.slice(0,7), cfg=config.ceoVideo, budget=youtube.ceoVideoBudget;
    const ceoMonth = budget?.months?.[month] || 0;
    const clips=Object.values(youtube.ceoVideos||{});
    const stageCount=stage=>clips.filter(r=>r.stage===stage).length;
    const monthClips=clips.filter(r=>Number.isFinite(r.processedAt)&&kstDay(r.processedAt).startsWith(month));
    const manual=ceoScriptQueue(youtube,config);
    const httpStatusCounts={};
    for(const r of monthClips)if(Number.isInteger(r.extractHttpStatus)&&r.extractHttpStatus>=400&&r.extractHttpStatus<600){
      httpStatusCounts[r.extractHttpStatus]=(httpStatusCounts[r.extractHttpStatus]||0)+1;
    }
    const scripts=monthClips.filter(r=>['youtube_ui','publisher'].includes(r.source?.method));
    const aiReserved=budget?.spend?.[month]||0;
    yt = {
      automaticRetry: {enabled:config.automaticSummaryRetryOnce===true,limit:1,
        recovered:recent.filter(r=>youtube.videos[r.id]?.summaryAutoRetry?.status==='recovered').length,
        reviewRequired:recent.filter(r=>!r.reviewedPublished && ['review_required','inflight'].includes(youtube.videos[r.id]?.summaryAutoRetry?.status)).length},
      ...(pipeline ? {captionPipeline: pipeline.captionPipeline,
        discovery: discoveryHealth(youtube.text),
        vidiq: { todayCredits: count(youtube.vidiq?.days?.[today]) ?? 0,
          dailyLimit: count(config.dailyCredits), cycleCredits: count(youtube.vidiq?.used),
          cycleLimit: count(config.monthlyCredits) },
      } : {}),
      overdueKimDante: pipeline?.overdueKimDante ?? overdue.map(r => r.video?.id).filter(id => /^[\w-]{11}$/.test(id || '')),
      recent, counts: pipeline?.counts ?? {
        done: recent.filter(r => DONE.includes(r.stage)).length, active: recent.filter(r => ACTIVE.includes(r.stage)).length, failed: failed.length,
        uiTranscriptPending: uiPending.length,
        uiTranscriptPendingOver6h: uiPending.filter(r => now - r.firstSeen > 6 * H).length,
      },
      summaryBudget: { todayMicros: textDay, dailyLimitMicros: config.dailySummaryMicros ?? null, monthMicros: textMonth, monthlyLimitMicros: config.monthlySummaryMicros ?? null, monthPct: pct(textMonth, config.monthlySummaryMicros) },
      supadata: sd ? { used: capacity?.used ?? sd.used ?? 0, cycleLimit: config.supadataCycleLimit ?? null, usedPct: pct(capacity?.used ?? sd.used ?? 0, config.supadataCycleLimit), today: sd.days?.[today] ?? 0, dailyLimit: config.supadataDailyLimit ?? null, cycleEnd: sd.end ?? null, ...(sd.mode==='rolling' ? {budgetMode:'rolling',windowDays:31,...(capacity??{programmeAvailable:null})} : {}) } : null,
      ceoVideo: {
        extractionAudit:ceoExtractionAudit(youtube,config),
        month:ceoMonth,monthlyLimit:cfg?.monthlyVideos??null,captionLimitReached:ceoMonth>=cfg?.monthlyVideos,
        today:budget?.days?.[today]||0,dailyLimit:cfg?.dailyVideos??null,
        lastDiscovery:youtube.ceoVideoLastDiscovery??null,discoveryFailures:youtube.ceoVideoDiscoveryFailures??null,
        waiting:stageCount('waiting'),scriptReady:clips.filter(r=>r.stage==='waiting'&&r.script).length,
        captionFailed:stageCount('caption_failed'),unknown:stageCount('outcome_unknown'),
        processedThisMonth:monthClips.length,publishedThisMonth:monthClips.filter(r=>r.stage==='done').length,
        noQuotesThisMonth:monthClips.filter(r=>r.stage==='no_quotes').length,
        extractFailedThisMonth:monthClips.filter(r=>r.stage==='extract_failed').length,
        eligibleForScript:manual.length,legacyScriptRecovery:manual.filter(r=>r.stage==='extract_failed').length,
        recoveredFromScript:clips.filter(r=>r.recovery&&r.stage==='done').length,
        httpStatusCounts,httpFailedThisMonth:monthClips.filter(r=>r.failure==='luna_http_error').length,
        scriptProcessedThisMonth:scripts.length,scriptPublishedThisMonth:scripts.filter(r=>r.stage==='done').length,
        aiMonthMicros:aiReserved,aiMonthlyLimitMicros:cfg?.monthlyMicros??null,
        aiTodayMicros:budget?.spend?.[today]||0,aiDailyLimitMicros:cfg?.dailyMicros??null,
      },
    };
    if (yt.discovery?.lastCollectionAt && now - yt.discovery.lastCollectionAt > 6.5 * H)
      issues.push('마지막 유튜브 영상 수집 후 6시간 30분 초과');
    if (yt.summaryBudget.monthPct >= 80) issues.push(`유튜브 요약 예산 ${yt.summaryBudget.monthPct}% 사용`);
    if(sd?.mode==='rolling'&&!capacity)issues.push('Supadata 사용 원장 확인 필요');
    if (yt.supadata?.usedPct >= 80) issues.push(`Supadata 사용량 ${yt.supadata.usedPct}%`);
    const windowEnd = config.supadataRollingBudget!==true && Number.isFinite(config.supadataCycleEnd) ? config.supadataCycleEnd : null;
    if (windowEnd !== null) { yt.supadataWindowEnd = windowEnd; if (now >= windowEnd) issues.push(`Supadata 결제 주기 설정 만료(${kstDay(windowEnd)}) — KNEWS_SUPADATA_WINDOW_START/END 갱신 필요`); }
    const supadataHeld = recent.filter(r => r.stage === 'text_waiting' && /^supadata_/.test(r.hold || '') && now - (r.firstSeen || now) >= 6 * H);
    if (!pipeline && supadataHeld.length) issues.push(`Supadata 자막 대기 6시간 이상 ${supadataHeld.length}건(${supadataHeld[0].hold})`);
    // 상태 문서 용량(압축 후 base64 기준, 한도 24×300000자). 넘으면 저장이 wallstreet_state_capacity로 실패한다.
    try {
      const json = Buffer.from(JSON.stringify(youtube));
      const { storedChars: stored } = packWallstreetState(json);
      const top = Object.entries(youtube.videos || {}).filter(([id]) => !pipeline || /^[\w-]{11}$/.test(id))
        .map(([id, r]) => [id, Buffer.byteLength(JSON.stringify(r))]).sort((a, b) => b[1] - a[1]).slice(0, 3);
      yt.state = { jsonBytes: json.length, storedChars: stored, limitChars: STATE_STORAGE_LIMIT, usedPct: pct(stored, STATE_STORAGE_LIMIT), largestVideos: top.map(([id, bytes]) => ({ id, bytes })) };
      if (yt.state.usedPct >= 80) issues.push(`유튜브 상태 저장 용량 ${yt.state.usedPct}%`);
    } catch { /* 진단용 — 실패해도 무시 */ }
  }

  // CEO 번역·요약 원장
  const ceo = ko ? { state: ko.state ?? null, spentUsd: num(ko.spentUsd), limitUsd: num(ko.limitUsd), usedPct: pct(num(ko.spentUsd) + (num(ko.outstandingUsd) || 0), num(ko.limitUsd)) } : null;
  if (ceo?.usedPct >= 80) issues.push(`CEO 번역 원장 ${ceo.usedPct}% 사용`);

  return {
    generatedAt: new Date(now).toISOString(), ok: issues.length === 0, issues,
    news: {
      automaticRetry: analysisRecovery,
      lastPollTime, pollAgeHours: pollAgeH == null ? null : Math.round(pollAgeH * 10) / 10,
      lastCycle: cycleLog ? { at: cycleLog.timestamp, ...parseCycle(cycleLog.message) } : null, lastRss, rssRuns,
      lastStatusReport: reportLog ? { at: reportLog.timestamp, level: reportLog.level, warning: reportWarn, text: reportText.slice(0, 600) } : null,
      // Both data sources are bounded. Preserve older scheduled receipts even with many newer log entries.
      analysisRuns: historyCoverage.receipts ? runs : runs.slice(0, 48),
      budgetRuns: historyCoverage.receipts ? budgetRuns : budgetRuns.slice(0, 36),
      budgetWindows, historyCoverage, detailedByDay, errors24h,
    },
    youtube: yt, ceo,
  };
}

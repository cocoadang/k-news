import {PROGRAMMES, usesYouTubeUiCaptions} from './wallstreet/programmes.mjs';
import {reviewedVideoIds} from './wallstreet/reviewedVideoLibrary.mjs';
import {effectiveCaptionNextAt, safeCaptionReason} from './wallstreet/captionPipeline.mjs';
import {trialBudget, captionMethods as methods} from './wallstreet/extraCaptions.mjs';
// 매일 아침 수집 뒤 관리자(TELEGRAM_CHAT_ID)에게만 보내는 상태 보고. 이상이 있을 때만 발송(statusHasIssue). 순수 함수(테스트 가능).
const reviewedIds = new Set(reviewedVideoIds);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const usd = n => Number.isFinite(n) ? `$${n.toFixed(3)}` : '?';

const H = 3600_000;
const programmeNames = new Map(PROGRAMMES.map(p => [p.id, p.name]));
const published = ['sent', 'text_delivery', 'historical_complete'];
const collecting = ['text_waiting', 'supadata_inflight', 'vidiq_inflight', 'caption_inflight'];
const summarising = ['text_summary', 'text_summary_inflight'];
const holds = new Set([
  'caption_pending', 'metadata_not_verified', 'free_caption_wait', 'caption_retry_scheduled',
  'caption_worker_deadline', 'native_job_pending', 'supadata_quota_or_account', 'native_caption_unavailable',
  'vidiq_quota_or_account', 'vidiq_caption_processing', 'vidiq_caption_unavailable', 'speech_job_pending',
  'gemini_summary_pending', 'gemini_summary_review', 'gemini_summary_expired', 'gemini_clip_pending', 'gemini_video_unavailable', 'speech_budget_or_limit', 'speech_unavailable', 'caption_window_elapsed', 'text_budget',
  'summary_failed_or_uncertain', 'summary_outcome_unknown', 'caption_not_obtained_within_48h',
]);
const epoch = t => Number.isSafeInteger(t) && t > 0 && t < 8.64e15 - 9 * H ? t : null;
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;

// Both the public dashboard and the morning report use the same seven-day
// window. Only explicitly recognised states leave the worker, never job IDs,
// provider responses, captions, titles, or arbitrary failure messages.
export function monitorCaptionQueue(youtube, config, now) {
  const recent = [], overdueKimDante = [], issues = [];
  const counts = {done: 0, active: 0, failed: 0, uiTranscriptPending: 0, uiTranscriptPendingOver6h: 0};
  const captionPipeline = {
    enabled: true, windowHours: 168, lastCaptionRetryAt: epoch(youtube.text?.lastCaptionRetryAt), nextAt: null,
    automaticPending: 0, uiImported: 0, nativePending: 0, speechPending: 0, nativeCount: 0, vidiqCount: 0, transcriptApiCount: 0, geminiVideoCount: 0, geminiPending: 0, geminiSummaryPending: 0, geminiCompletedClips: 0, geminiFailures:{},
    trialBudget: trialBudget(youtube.transcriptApi,config.transcriptTrialLimit),
    lastPublicFailures: {script:{},direct:{}}, freeChecks:0, manualReviewIds:[], uiRecoveryIds:[],
    reviewedCount: 0, publicFailures: {script:{},direct:{}},
    methods: Object.fromEntries(methods.map(k => [k, 0])), overdue: 0, overdueByProgramme: {}, failedByProgramme: {},
  };
  const add = (map, ids) => { for (const id of ids) map[id] = (map[id] || 0) + 1; };
  for (const r of Object.values(youtube.videos || {})) {
    // Retain unresolved expired IDs for a bounded manual review window.
    if (r?.stage==='text_caption_expired' && Number.isFinite(r.firstSeen) &&
        r.firstSeen>=now-30*24*H && r.firstSeen<=now && /^[\w-]{11}$/.test(r.video?.id||'') &&
        !reviewedIds.has(r.video.id) && !config.excludedVideoIds?.includes(r.video.id) &&
        Array.isArray(r.programmes) && r.programmes.some(p=>programmeNames.has(p)) &&
        !r.programmes.some(p=>config.disabledProgrammes?.includes(p)) &&
        captionPipeline.manualReviewIds.length<50) captionPipeline.manualReviewIds.push(r.video.id);
    if (!Number.isFinite(r?.firstSeen) || r.firstSeen > now || r.firstSeen < now - 168 * H) continue;
    const programmes = [...new Set(Array.isArray(r.programmes) ? r.programmes.filter(p => programmeNames.has(p)) : [])];
    if (!programmes.length || programmes.some(p => config.disabledProgrammes?.includes(p)) ||
        config.excludedVideoIds?.includes(r.video?.id)) continue;
    const id = typeof r.video?.id === 'string' && /^[\w-]{11}$/.test(r.video.id) ? r.video.id : null;
    const reviewedPublished = reviewedIds.has(id);
    const done = reviewedPublished || published.includes(r.stage);
    const failed = !done && typeof r.stage === 'string' && /review_required|expired|failed/.test(r.stage);
    const active = !done && (collecting.includes(r.stage) || summarising.includes(r.stage));
    const stage = done ? (published.includes(r.stage) ? r.stage : 'historical_complete')
      : active || ['text_review_required', 'text_caption_expired'].includes(r.stage) ? r.stage
      : failed ? 'failed' : 'unknown';
    if (done) counts.done++;
    if (active) counts.active++;
    if (failed) { counts.failed++; add(captionPipeline.failedByProgramme, programmes); }
    if (!done && now - r.firstSeen > 6 * H) {
      captionPipeline.overdue++;
      add(captionPipeline.overdueByProgramme, programmes);
      if (programmes.includes('kimdante') && id) overdueKimDante.push(id);
    }
    const method = r.source?.method === 'youtube_ui' ? 'youtube_ui'
      : r.source?.pipeline === 1 && methods.includes(r.source.method) ? r.source.method : null;
    if (method === 'youtube_ui') captionPipeline.uiImported++;
    else if (method) captionPipeline.methods[method]++;
    const automated = active && collecting.includes(stage) && !method;
    if (reviewedPublished && !published.includes(r.stage)) captionPipeline.reviewedCount++;
    const nextAt = automated && stage === 'text_waiting' ? epoch(effectiveCaptionNextAt(r)) : null;
    captionPipeline.freeChecks += count(r.capture?.freeChecks);
    for (const key of ['script','direct']) {
      const code = r.capture?.[key + 'Failure'];
      if (!code) continue;
      add(captionPipeline.lastPublicFailures[key], [safeCaptionReason(code)]);
      if (automated) add(captionPipeline.publicFailures[key], [safeCaptionReason(code)]);
    }
    if (automated) {
      captionPipeline.automaticPending++;
      if (id && stage==='text_waiting' && !r.capture?.jobId && r.speech?.status!=='pending' &&
          programmes.some(usesYouTubeUiCaptions) && (now-r.firstSeen>=6*H ||
            (r.capture?.scriptFailure==='watch_restricted' && r.capture?.directFailure==='watch_restricted')) &&
          captionPipeline.uiRecoveryIds.length<50) captionPipeline.uiRecoveryIds.push(id);
      if (r.capture?.jobId) captionPipeline.nativePending++;
      if (r.speech?.status === 'pending') captionPipeline.speechPending++;
      if (nextAt && (!captionPipeline.nextAt || nextAt < captionPipeline.nextAt)) captionPipeline.nextAt = nextAt;
    }
    captionPipeline.nativeCount += count(r.capture?.nativeCount);
    if (r.capture?.transcriptAt) captionPipeline.transcriptApiCount++;
    if (r.capture?.geminiAt || r.capture?.geminiProgress) captionPipeline.geminiVideoCount++;
    if (stage==='text_summary' && r.freeBrief) captionPipeline.geminiSummaryPending++;
    if (stage==='text_waiting' && r.capture?.geminiProgress) {
      captionPipeline.geminiPending++;
      captionPipeline.geminiCompletedClips+=count(r.capture.geminiProgress.parts?.length);
    }
    const cause=r.capture?.geminiFailure;
    if (['identity','billing_check','billing_not_free','key_access','key_mismatch','quota','busy','transport','stream_truncated','rejected','invalid_output'].includes(cause)) add(captionPipeline.geminiFailures,[cause]);
    captionPipeline.vidiqCount += count(r.capture?.vidiqCount);
    const hold = done ? null : holds.has(r.hold) ? r.hold : automated ? 'caption_pending' : null;
    recent.push({id, programmes, publishedAt: epoch(r.video?.publishedAt), firstSeen: r.firstSeen,
      stage, hold, method, lastAt: epoch(r.capture?.lastAt), nextAt, ...(reviewedPublished ? {reviewedPublished} : {})});
  }
  recent.sort((a,b) => b.firstSeen - a.firstSeen);
  const breakdown = map => Object.entries(map).map(([id,n]) => `${programmeNames.get(id)} ${n}`).join(', ');
  if (counts.failed) issues.push(`유튜브 요약 실패/보류 ${counts.failed}건 (${breakdown(captionPipeline.failedByProgramme)})`);
  if (captionPipeline.overdue) issues.push(`유튜브 요약 6시간 초과 미게시 ${captionPipeline.overdue}건 (${breakdown(captionPipeline.overdueByProgramme)})`);
  return {recent, counts, captionPipeline, overdueKimDante, issues};
}

export function statusHasIssue(text){return /⚠️/.test(String(text));}
export function buildStatusReport({ date, now = Date.now(), poll = {}, analysis = null, ceoStatus = '', headline = null, ko = null, youtube = null, config = {} }) {
  const warn = [];
  const a = analysis || {};
  if (poll.error) warn.push(`뉴스 수집 실패: ${poll.error}`);
  if (analysis && a.detailed === 0 && (a.awaitingDetail || 0) > 0) warn.push('상세 분석 0건');
  if (analysis && a.failed > 0) warn.push(`분석 실패 ${a.failed}건`);
  if (analysis?.isRateLimited) warn.push('Gemini 할당량 초과');
  const lines = [`📊 <b>미국주식 모니터링 · ${esc(date)} 아침 점검</b>`, ''];
  lines.push(`<b>뉴스</b> 새 기사 ${poll.articles ?? 0} · 새 사건 ${poll.events ?? 0} · ${poll.elapsed ?? '?'}초`);
  if (analysis) lines.push(`   분석: 간단 ${a.screened ?? 0} · 상세 ${a.detailed ?? 0} · 알림 ${poll.telegram ?? 0} · 남은 미평가 ${a.unassessed ?? 0} · 상세 대기 ${a.awaitingDetail ?? 0}`);
  // 유튜브: 통합 수집은 최근 7일, 기존 방식은 최근 36시간
  if (youtube) {
    if (config.captionPipeline === true) {
      const {counts, captionPipeline: p, issues} = monitorCaptionQueue(youtube, config, now);
      lines.push(`<b>유튜브 7일</b> 요약 완료 ${counts.done} · 대기 ${counts.active} · 실패/보류 ${counts.failed}`);
      const next = p.nextAt ? new Date(p.nextAt + 9 * H).toISOString().slice(5, 16).replace('T', ' ') : null;
      lines.push(`   자동 자막 대기 ${p.automaticPending} · 수동 자막 등록 ${p.uiImported}` +
        (next ? ` · 재시도 예정 ${next} KST` : ''));
      warn.push(...issues);
    } else {
      let done = 0, waiting = 0, uiHeld = 0;
      const failed = [];
      for (const r of Object.values(youtube.videos || {})) {
        if (!(r.firstSeen >= now - 36 * 3600_000 && r.firstSeen <= now)) continue;
        // 공개된 검수본은 작업 기록에 남은 대기·실패보다 우선한다.
        if (reviewedIds.has(r.video?.id) || ['sent', 'text_delivery', 'historical_complete'].includes(r.stage)) {
          done++;
        } else if (['text_waiting', 'text_summary', 'supadata_inflight', 'vidiq_inflight', 'text_summary_inflight', 'caption_inflight'].includes(r.stage)) {
          waiting++;
        } else if (r.stage === 'text_review_required' || /expired|failed/.test(r.stage || '')) {
          // 수동 자막 채널의 보류는 집계하되 자동 요약 실패 알림을 보내지 않는다.
          if ((r.programmes || []).some(usesYouTubeUiCaptions)) uiHeld++;
          else failed.push(r);
        }
      }
      lines.push(`<b>유튜브</b> 요약 완료 ${done} · 대기 ${waiting} · 실패/보류 ${failed.length}` + (uiHeld ? ` · 수동 자막 보류 ${uiHeld}` : ''));
      for (const r of failed.slice(0, 3)) lines.push(`   · ${esc(String(r.video?.title || r.video?.id).slice(0, 40))} — ${esc(r.summaryFailure || r.captionFailure || r.hold || r.stage)}`);
      if (failed.length) warn.push(`유튜브 요약 실패/보류 ${failed.length}건`);
    }
    const day = new Date(now).toISOString().slice(0, 10);
    const cv = youtube.ceoVideoBudget?.days?.[new Date(now + 9 * 3600_000).toISOString().slice(0, 10)] ?? 0;
    lines.push(`   요약 예약 오늘 ${usd((youtube.budgets?.['text:' + day] || 0) / 1e6)} · 자막(Supadata) 이번 주기 ${youtube.supadata?.used ?? 0}건 · CEO 영상 오늘 ${cv}건`);
  }
  lines.push(`<b>CEO</b> 공식 원문 ${esc(ceoStatus || '미실행')}` + (headline ? ` · 헤드라인 번역 +${headline.translated ?? 0}${headline.pending ? ` (대기 ${Math.max(0, headline.pending - (headline.translated || 0))})` : ''}` : ''));
  if (headline?.stoppedReason && !/^꺼짐$/.test(headline.stoppedReason) && headline.pending) warn.push(`헤드라인 번역 중단: ${headline.stoppedReason}`);
  if (ko) lines.push(`<b>비용</b> CEO 번역·요약 이번 달 ${usd(ko.spentUsd)} / ${usd(ko.limitUsd)}`);
  lines.push('', warn.length ? `⚠️ ${warn.map(esc).join(' · ')}` : '✅ 이상 없음');
  return lines.join('\n');
}

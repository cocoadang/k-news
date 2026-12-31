// Explicit server deployment switch. Credentials remain environment/Secret Manager bindings.
import {PUBLIC_CHANNEL_ID} from './publicChannel.mjs';
const enabled=process.env.KNEWS_YOUTUBE_ENABLED==='true';
// The deployment activation time (10/29 11:21 KST) is later than that morning's episodes, which were then never collected.
// Collection may look back to 10/29 00:00 KST; the 48-hour discovery window still bounds how old a video can be.
export const DISCOVERY_BACKFILL_FROM=Date.parse('2026-10-28T15:00:00Z');
export function activationFloor(value){const t=value?Date.parse(value):NaN;return Number.isFinite(t)?Math.min(t,DISCOVERY_BACKFILL_FROM):null;}
export const FAST_PILOT_MAX_MS=48*60*60*1000;
export const FAST_WORKER_MS=150_000;
export function parseFastPilotDeadline(value){const t=/^\d{13}$/.test(value??'')?Number(value):NaN;return Number.isSafeInteger(t)?t:null;}
export function canStartFastPilot(endsAt,now){return Number.isSafeInteger(endsAt)&&Number.isFinite(now)&&endsAt-now>=FAST_WORKER_MS&&endsAt-now<=FAST_PILOT_MAX_MS;}
export const wallstreetConfig=Object.freeze({enabled,intervalMs:null,activatedAt:activationFloor(process.env.KNEWS_YOUTUBE_ACTIVATED_AT),
  summaryProtocol:'evidence_ids_v1',
  telegramDigestApproved:true,
  minimumSummaryItems:5,
  acceptMinimumItems:3,
  allowSourceRepair:true,
  counterEvidenceRequired:true,
    // Legacy immediate/version-bump retries remain disabled. One known validation
    // failure may correct at the next schedule, inside the original video/day/month caps.
  automaticSummaryRetries:false,
  automaticSummaryRetryOnce:true,
  captionPipeline:enabled,
  transcriptTrialLimit:process.env.TRANSCRIPT_API_KEY?.trim()?Number(process.env.TRANSCRIPT_API_FREE_LIMIT):null,
  // One bounded recovery of the Dec 31 queue, only from a signed manual dispatch.
  captionBackfill:Object.freeze({until:Date.parse('2026-12-31T23:59:59+09:00'),
    ids:Object.freeze(["zvZqO9eoW4c","NunwdnC4ZPw","UbAxHFhMPIU","FNt9AcBoOw4","oBm9hqyO7Ck","bVQFczmpVOU","BIQteRNG-NY","uAZCZwilt1o","CpeLKIy3dPA","6H6DnoRbNEA"])}),
  speech:Object.freeze({enabled,rollingCredits:40,dailyJobs:1}),
  fastLaneEnabled:process.env.KNEWS_YOUTUBE_FAST_LANE_ENABLED==='true',
  fastPilotEndsAt:parseFastPilotDeadline(process.env.KNEWS_YOUTUBE_FAST_PILOT_ENDS_AT_MS),
  dailyCheckTimes:Object.freeze(['03:00','09:00','15:00','21:00']),scheduleTimeZone:'Asia/Seoul',
  // Supplement these already-sent summaries once per version bump, web only (no Telegram), reusing the stored result.
  resummarize:Object.freeze({version:2,ids:Object.freeze([])}),
  // 사용자 요청(2026-11-10): 긴 영상 주제 수 확대 → 자막이 아직 남아 있는 최근 영상만 웹 전용 전체 재요약(텔레그램 없음, 주제가 늘 때만 교체)
  fullResummarize:Object.freeze({version:3,ids:Object.freeze(['eScBBegrUtM','Sa7ZwiJc2jY'])}), // Luna migration: existing targets once, web only, only if more points survive.
  // CEO 발언 영상(Supadata 무료 한도 공유): 외부 자막만 하루 1편·월 15편, 모든 경로 발언 추출 영상당 2센트·하루 4센트·월 40센트 상한
  ceoVideo:Object.freeze({enabled,dailyVideos:1,monthlyVideos:15,reservationMicros:20000,dailyMicros:40000,monthlyMicros:400000}),
  excludedVideoIds:Object.freeze(['Idn_d5ArZvA','annR-E8m5WQ','IggP39LRnT8','LtT_k6wCOek']),
  mode:'caption_text',vidiqApproved:enabled,paidFallback:false,freeEvidence:null,projectId:'gen-lang-client-0064554427',
  supadataApproved:enabled,supadataRollingBudget:true,supadataOrganizationId:'febfd73e-8c82-4621-8c32-fbae9b021859',supadataCycleStart:process.env.KNEWS_SUPADATA_WINDOW_START?Date.parse(process.env.KNEWS_SUPADATA_WINDOW_START):null,supadataCycleEnd:process.env.KNEWS_SUPADATA_WINDOW_END?Date.parse(process.env.KNEWS_SUPADATA_WINDOW_END):null,supadataCycleLimit:90,supadataDailyLimit:6,
  discoverySource:process.env.KNEWS_YOUTUBE_DISCOVERY_SOURCE||'official_rss',
  discoveryApproved:enabled,summaryApproved:enabled,deliveryApproved:enabled,combinedTokenCapVerified:true,deliveryMode:'immediate',deliveryTime:null,recipient:PUBLIC_CHANNEL_ID,
  dailyCredits:5,monthlyCredits:110,dailySummaryMicros:260000,monthlySummaryMicros:2000000,
  summaryReservationMicros:30000,longSummaryReservationMicros:50000,longSummaryMinutes:30,model:'gpt-6-luna',inputMicrosPerToken:.1,outputMicrosPerToken:.5,maxOutputTokens:4200});



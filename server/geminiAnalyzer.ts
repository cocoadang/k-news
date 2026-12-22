import type { RawArticle, NewsEvent, ArticleSource } from './types';
import { db } from './db';
import { 
  areArticlesSameEventRuleBased, 
  verifySameEventWithGemini, 
  isCandidateForGeminiClustering,
  computeEventFingerprint,
  getStoredEventFingerprint,
  areFingerprintsMatching,
  computeNormalizedUrl,
  calculateWordOverlap
} from './dedup';
import { computeNormalizedTitle } from './firestore';
import { evaluateSourceTier, SourceTier } from './sourceTiers';
import { sendPublicEventToTelegram as sendEventToTelegram, isEventQualifiedForTelegramAutoDispatch } from './telegram';
import { firestoreRepo, getIsFirestoreAvailable } from './firestore';
import { checkArticleAnalysisEligibility, getEffectiveEventTime } from './newsNoiseFilter';

import { analyzeArticleWithGemini, createUnanalyzedEvent } from './articleAnalysis';
import { getGeminiClient } from './newsAnalysisClient';
import { sourceMergePatch } from './screeningAnalysis';

export { analyzeArticleWithGemini, createUnanalyzedEvent, fallbackAnalyzeArticle } from './articleAnalysis';
export { suggestCompanyKeywords, type CompanyKeywordSuggestions } from './keywordSuggestions';
export {
  screeningEvidenceKey, needsDetailedAnalysis, DETAIL_MAX_AGE_MS, withinDetailWindow,
  fairAnalysisOrder, priorityAnalysisOrder, parseScreeningBatch, screeningResponseSchema,
} from './screeningAnalysis';
export { runTwoStageAnalysis, type TwoStageOptions } from './twoStageAnalysis';

export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Retries Gemini analysis for pending events in the background.
 * Maximum retry count is 3 per event.
 */
export interface CycleBudgetTracker {
  semanticDedupCalls: number;
  semanticDedupSkips: number;
  newAnalysesCalls: number;
  newAnalysesSkips: number;
  retryAnalysesCalls: number;
  retryAnalysesSkips: number;
  attemptedEventIds: Set<string>;
  isRateLimited: boolean;
}

export function createCycleBudgetTracker(): CycleBudgetTracker {
  return {
    semanticDedupCalls: 0,
    semanticDedupSkips: 0,
    newAnalysesCalls: 0,
    newAnalysesSkips: 0,
    retryAnalysesCalls: 0,
    retryAnalysesSkips: 0,
    attemptedEventIds: new Set<string>(),
    isRateLimited: false,
  };
}

export interface ClusterProcessOptions {
  maxSemanticDedupCalls?: number; // default 4
  attemptedEventIds?: Set<string>;
  isRateLimited?: boolean;
  tracker?: CycleBudgetTracker;
}

export interface RetryProcessOptions {
  attemptedEventIds?: Set<string>;
  isRateLimited?: boolean;
  tracker?: CycleBudgetTracker;
}

/**
 * Retries Gemini analysis for pending events in the background.
 * Maximum retry count is 3 per event, batch size capped at 3 per cycle.
 */
export async function retryPendingAnalyses(
  maxBatchSize: number = 3,
  options?: RetryProcessOptions
): Promise<{
  retriedCount: number;
  succeededCount: number;
  failedCount: number;
  skippedCount: number;
  isRateLimited: boolean;
}> {
  const tracker = options?.tracker;
  const isRateLimited = tracker ? tracker.isRateLimited : (options?.isRateLimited || false);
  const attemptedIds = tracker ? tracker.attemptedEventIds : (options?.attemptedEventIds || new Set<string>());

  let retriedCount = 0;
  let succeededCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let rateLimitedNow = isRateLimited;

  const now = new Date();
  const allEvents = db.getEvents();

  // Phase 1: Pending normalization (0 Gemini calls, operates even if no API key or 429)
  // Preserves completed events, never deletes events/articles/logs.
  for (const event of allEvents) {
    // Preserve completed events strictly (including legacy completed events where importance > 0)
    if (event.analysisStatus === 'completed' || (!event.analysisStatus && event.importance > 0)) {
      continue;
    }

    const isPendingLike = event.analysisStatus === 'pending' || (!event.analysisStatus && (event.importance === 0 || !event.importance));
    if (!isPendingLike) {
      continue;
    }

    let patchToApply: {
      analysisStatus: 'pending' | 'completed' | 'failed' | 'skipped';
      skipReason?: string;
      analysisError?: string;
      expectedRetryCount?: number;
      expectedUpdatedAt?: string;
    } | null = null;

    // 1-1. Legacy retry exhausted check: retryCount >= 3 normalize to failed
    if ((event.analysisRetryCount || 0) >= 3) {
      patchToApply = {
        analysisStatus: 'failed',
        analysisError: event.analysisError || '최대 자동 재시도 횟수(3회) 초과',
        expectedRetryCount: event.analysisRetryCount || 0,
        expectedUpdatedAt: event.updatedAt,
      };
    } else {
      // 1-2. Eligibility check: stale (> 7 days) or noise content
      const eligibility = checkArticleAnalysisEligibility(event, now);
      if (!eligibility.eligible) {
        patchToApply = {
          analysisStatus: 'skipped',
          skipReason: eligibility.details || eligibility.reason,
          analysisError: eligibility.details || eligibility.reason,
          expectedRetryCount: event.analysisRetryCount || 0,
          expectedUpdatedAt: event.updatedAt,
        };
      } else if (!event.analysisStatus && (event.importance === 0 || !event.importance)) {
        // 1-3. Eligible legacy undefined status + importance 0 -> explicitly normalize to pending!
        patchToApply = {
          analysisStatus: 'pending',
          expectedRetryCount: event.analysisRetryCount || 0,
          expectedUpdatedAt: event.updatedAt,
        };
      }
    }

    if (!patchToApply) {
      continue;
    }

    if (getIsFirestoreAvailable()) {
      try {
        const normRes = await firestoreRepo.normalizePendingEvent(event.id, patchToApply, {
          expectedRetryCount: event.analysisRetryCount || 0,
          expectedUpdatedAt: event.updatedAt,
        });

        if (normRes.conflict && normRes.cloudEvent) {
          // Cloud status changed or already completed/sent/resolved by another instance: sync and do not overwrite!
          db.syncEventFromCloud(normRes.cloudEvent);
          db.addLog(
            'Gemini',
            'info',
            `[Normalize Skipped] Event "${(normRes.cloudEvent.title || event.title).slice(0, 30)}..." was already updated in Firestore (${normRes.reason}). Synced authoritative state.`
          );
          continue;
        } else if (!normRes.success) {
          db.addLog(
            'Gemini',
            'warn',
            `[Normalize Failed] Failed to normalize event "${event.title.slice(0, 30)}..." in Firestore: ${normRes.reason}. Write aborted.`
          );
          continue;
        } else {
          // Success: update in-memory cache
          event.analysisStatus = patchToApply.analysisStatus;
          if (patchToApply.skipReason !== undefined) event.skipReason = patchToApply.skipReason;
          if (patchToApply.analysisError !== undefined) event.analysisError = patchToApply.analysisError;
          if (normRes.cloudEvent?.updatedAt) event.updatedAt = normRes.cloudEvent.updatedAt;
          db.syncEventFromCloud(normRes.cloudEvent || event);
          if (patchToApply.analysisStatus === 'skipped') {
            skippedCount++;
          }
        }
      } catch (normErr: any) {
        db.addLog('Gemini', 'warn', `[Normalize Error] ${event.id}: ${normErr.message}`);
        continue;
      }
    } else {
      // Local processing only (FS unavailable)
      event.analysisStatus = patchToApply.analysisStatus;
      if (patchToApply.skipReason !== undefined) event.skipReason = patchToApply.skipReason;
      if (patchToApply.analysisError !== undefined) event.analysisError = patchToApply.analysisError;
      event.updatedAt = new Date().toISOString();
      await db.saveEvent(event);
      if (patchToApply.analysisStatus === 'skipped') {
        skippedCount++;
      }
    }
  }

  // Phase 2: If rate limited or missing Gemini key, terminate cleanly with 0 model calls
  if (isRateLimited) {
    db.addLog('Gemini', 'info', '[Gemini Retry] 이전 단계에서 429/Quota 감지되어 이번 사이클 재시도를 전체 건너뜁니다.');
    return { retriedCount: 0, succeededCount: 0, failedCount: 0, skippedCount, isRateLimited: true };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return { retriedCount: 0, succeededCount: 0, failedCount: 0, skippedCount, isRateLimited: false };
  }

  // Phase 3: Select candidates for Gemini re-analysis
  // Newest-first sort by effective original publish time, tie-breaker: id
  const eligiblePending = allEvents.filter(
    e => (e.analysisStatus === 'pending' || (!e.analysisStatus && (e.importance === 0 || !e.importance))) &&
         (e.analysisRetryCount || 0) < 3 &&
         !attemptedIds.has(e.id)
  );

  eligiblePending.sort((a, b) => {
    const timeA = getEffectiveEventTime(a).timestamp;
    const timeB = getEffectiveEventTime(b).timestamp;
    if (timeB !== timeA) {
      return timeB - timeA; // Newest first
    }
    return b.id.localeCompare(a.id); // Deterministic tie-breaker
  });

  const pendingEvents = eligiblePending.slice(0, Math.min(maxBatchSize, 3));
  const settings = db.getSettings();

  for (const event of pendingEvents) {
    if (rateLimitedNow || (tracker && tracker.isRateLimited)) {
      break; // 429후더호출금지
    }

    attemptedIds.add(event.id);
    if (tracker) {
      tracker.retryAnalysesCalls++;
    }

    // Defense against multi-instance race: Check Firestore to see if another Cloud Run instance
    // has already completed analysis or dispatched this event to Telegram.
    if (getIsFirestoreAvailable()) {
      try {
        const cloudEvent = await firestoreRepo.getEvent(event.id);
        if (cloudEvent) {
          const isCompleted = cloudEvent.analysisStatus === 'completed';
          const isSent = cloudEvent.isSentToTelegram || cloudEvent.telegramDispatchStatus === 'sent';
          if (isCompleted || isSent) {
            db.syncEventFromCloud(cloudEvent);
            db.addLog(
              'Gemini',
              'info',
              `[Gemini Retry] Skipped pending event "${(cloudEvent.title || event.title).slice(0, 30)}..." (Already completed by another instance in Firestore, Status: ${cloudEvent.analysisStatus}, TelegramSent: ${cloudEvent.isSentToTelegram}).`
            );
            succeededCount++;
            continue; // Skip redundant Gemini re-analysis and skip Telegram dispatch
          }
        }
      } catch (checkErr: any) {
        console.warn(`[Gemini Retry] Firestore check failed for event ${event.id}:`, checkErr.message);
      }
    }

    retriedCount++;
    const currentAttempt = (event.analysisRetryCount || 0) + 1;

    try {
      const dummyRaw: RawArticle = {
        id: `raw-${event.id}`,
        title: event.originalTitle || event.title,
        link: event.primarySource.url,
        source: event.primarySource.name,
        publishedAt: event.primarySource.publishedAt || event.firstSeenAt,
        snippet: (event.factualPoints || event.summaryBulletPoints || []).join(' ') || event.whyItMatters,
        firstSeenAt: event.firstSeenAt,
        sourceType: event.primarySource.sourceType,
      };

      const analyzed = await analyzeArticleWithGemini(dummyRaw);

      if (analyzed.analysisStatus === 'completed') {
        // Success: update event fields while preserving metadata
        event.title = analyzed.title;
        event.category = analyzed.category;
        event.contentType = analyzed.contentType;
        event.importance = analyzed.importance;
        event.isImportant = analyzed.isImportant;
        event.impact = analyzed.impact;
        event.impactRationale = analyzed.impactRationale;
        event.relatedCompanies = analyzed.relatedCompanies;
        event.companyImpacts = analyzed.companyImpacts;
        event.factualPoints = analyzed.factualPoints;
        event.summaryBulletPoints = analyzed.summaryBulletPoints;
        event.investmentImplications = analyzed.investmentImplications;
        event.whyItMatters = analyzed.whyItMatters;
        event.keyCheckpointsToWatch = analyzed.keyCheckpointsToWatch;
        event.investmentImpactExplanation = analyzed.investmentImpactExplanation;
        event.relatedBusinesses = analyzed.relatedBusinesses;
        event.analyzedByGemini = true;
        event.analysisStatus = 'completed';
        event.analysisRetryCount = currentAttempt;
        event.lastAnalysisAttemptAt = new Date().toISOString();
        event.analysisError = undefined;
        event.updatedAt = new Date().toISOString();

        await db.saveEvent(event);
        succeededCount++;

        db.addLog(
          'Gemini',
          'success',
          `[Retry Success] Re-analyzed pending event "${event.title.slice(0, 30)}..." -> ${event.importance}★`
        );

        // Check if this newly completed event now qualifies for Telegram (strictly 5★ and common qualification)
        if (settings.autoSendTelegram) {
          const qualification = isEventQualifiedForTelegramAutoDispatch(event, settings);
          if (qualification.qualified) {
            await sendEventToTelegram(event);
          }
        }
      } else {
        // Failed attempt
        event.analysisRetryCount = currentAttempt;
        event.lastAnalysisAttemptAt = new Date().toISOString();
        if (analyzed.analysisError) {
          event.analysisError = analyzed.analysisError;
        }
        if (currentAttempt >= 3) {
          event.analysisStatus = 'failed';
          event.analysisError = event.analysisError || '최대 자동 재시도 횟수(3회) 초과';
        }
        await db.saveEvent(event);
        failedCount++;
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      event.analysisRetryCount = currentAttempt;
      event.lastAnalysisAttemptAt = new Date().toISOString();
      if (currentAttempt >= 3) {
        event.analysisStatus = 'failed';
        event.analysisError = '최대 자동 재시도 횟수(3회) 초과';
      } else {
        event.analysisError = errorMsg;
      }
      await db.saveEvent(event);
      failedCount++;
      db.addLog('Gemini', 'warn', `[Retry Failed] Attempt ${currentAttempt}/3 for "${event.title.slice(0, 30)}...": ${errorMsg.slice(0, 60)}`);

      if (errorMsg.includes('429') || errorMsg.includes('quota') || errorMsg.includes('RESOURCE_EXHAUSTED') || errorMsg.includes('rate limit')) {
        rateLimitedNow = true;
        if (tracker) tracker.isRateLimited = true;
        db.addLog('Gemini', 'warn', '[Gemini Retry] Rate limit (429/Quota) 감지로 잔여 재시도를 즉시 중단하고 다음 주기로 연기합니다.');
        break; // 429후더호출금지
      }
    }

    if (rateLimitedNow || (tracker && tracker.isRateLimited)) {
      break;
    }

    // Rate limit defense: 1.2s delay between sequential Gemini calls
    await sleep(1200);

    // If rate limit (429 / Quota) was encountered, break early to avoid worsening rate limit
    if (event.analysisError && (event.analysisError.includes('429') || event.analysisError.includes('quota') || event.analysisError.includes('RESOURCE_EXHAUSTED') || event.analysisError.includes('rate limit'))) {
      rateLimitedNow = true;
      if (tracker) tracker.isRateLimited = true;
      db.addLog('Gemini', 'warn', '[Gemini Retry] Rate limit (429/Quota) 감지로 잔여 재시도를 즉시 중단하고 다음 주기로 연기합니다.');
      break;
    }
  }

  return {
    retriedCount,
    succeededCount,
    failedCount,
    skippedCount,
    isRateLimited: rateLimitedNow,
  };
}

// 4-tier Cluster and process incoming articles into unified events
export async function clusterAndProcessArticles(
  articles: RawArticle[],
  autoAnalyzeWithGemini: boolean = true,
  maxGeminiAnalyses: number = 8,
  options?: ClusterProcessOptions
): Promise<NewsEvent[]> {
  const tracker = options?.tracker;
  const attemptedEventIds = tracker ? tracker.attemptedEventIds : (options?.attemptedEventIds || new Set<string>());
  const MAX_SEMANTIC_DEDUP_CALLS = options?.maxSemanticDedupCalls ?? 4;
  let isRateLimited = tracker ? tracker.isRateLimited : (options?.isRateLimited || false);

  let geminiAnalysesCount = 0;
  let semanticDedupCallsCount = 0;
  let semanticDedupSkipsCount = 0;
  let newAnalysesSkipsCount = 0;

  const existingEvents = db.getEvents();
  const newlyCreatedEvents: NewsEvent[] = [];
  const ai = autoAnalyzeWithGemini ? getGeminiClient() : null;
  const settings = db.getSettings();

  // Pre-sort incoming batch so Tier 1 / official announcements are evaluated first
  // This ensures the highest-credibility source is analyzed by Gemini as the primary source,
  // and subsequent lower-tier articles simply merge into it without redundant Gemini calls.
  const sortedArticles = [...articles].sort((a, b) => {
    const tierScore = (source: string) => {
      const s = source.toLowerCase();
      if (s.includes('reuters') || s.includes('bloomberg') || s.includes('wsj') || s.includes('sec') || s.includes('official') || s.includes('press release')) return 30;
      if (s.includes('cnbc') || s.includes('marketwatch') || s.includes('financial times')) return 20;
      return 10;
    };
    return tierScore(b.source) - tierScore(a.source);
  });

  // Pre-filter: Deduplicate exact duplicate URLs and duplicate normalized titles within the incoming batch
  const uniqueArticles: RawArticle[] = [];
  const seenBatchUrls = new Set<string>();
  const seenBatchTitles = new Set<string>();

  for (const art of sortedArticles) {
    const normUrl = computeNormalizedUrl(art.link);
    const normTitle = computeNormalizedTitle(art.title);
    if (seenBatchUrls.has(normUrl)) {
      continue;
    }
    if (normTitle.length > 5 && seenBatchTitles.has(normTitle)) {
      continue;
    }
    seenBatchUrls.add(normUrl);
    if (normTitle.length > 5) seenBatchTitles.add(normTitle);
    uniqueArticles.push(art);
  }

  for (const article of uniqueArticles) {
    let matchedEvent: NewsEvent | null = null;
    const artFingerprint = computeEventFingerprint(article.title, article.snippet, article.matchedCompanyIds);

    // Step 1 ~ 4: Sequential deterministic checks across existing events
    for (const evt of existingEvents) {
      const hoursDiff = Math.abs(
        new Date(evt.firstSeenAt || evt.updatedAt).getTime() -
        new Date(article.publishedAt || article.firstSeenAt).getTime()
      ) / (1000 * 60 * 60);

      // 1. normalized URL exact match
      const normArtUrl = computeNormalizedUrl(article.link);
      const isUrlMatch = computeNormalizedUrl(evt.primarySource.url) === normArtUrl ||
        (evt.relatedSources || []).some(s => computeNormalizedUrl(s.url) === normArtUrl);
      if (isUrlMatch) {
        matchedEvent = evt;
        db.addLog('Dedup', 'info', `[Dedup Step 1: URL Match] Matched article to event "${evt.title.slice(0, 30)}..."`);
        break;
      }

      // 2. normalized title exact / high similarity (>= 60% overlap or exact normalized title within 72h)
      if (hoursDiff <= 72) {
        const normArtTitle = computeNormalizedTitle(article.title);
        const normEvtTitle = computeNormalizedTitle(evt.originalTitle || evt.title);
        const titleOverlap = Math.max(
          calculateWordOverlap(article.title, evt.originalTitle || ''),
          calculateWordOverlap(article.title, evt.title)
        );
        if (normArtTitle === normEvtTitle || titleOverlap >= 0.60) {
          matchedEvent = evt;
          db.addLog('Dedup', 'info', `[Dedup Step 2: Title Similarity ${(titleOverlap * 100).toFixed(0)}%] Matched to event "${evt.title.slice(0, 30)}..."`);
          break;
        }
      }

      // 3. event fingerprint match (within 72h)
      const evtFingerprint = getStoredEventFingerprint(evt);
      if (hoursDiff <= 72 && areFingerprintsMatching(artFingerprint, evtFingerprint, hoursDiff)) {
        matchedEvent = evt;
        db.addLog('Dedup', 'info', `[Dedup Step 3: Fingerprint Match (${artFingerprint} <=> ${evtFingerprint})] Matched to event "${evt.title.slice(0, 30)}..."`);
        break;
      }

      // 4. 기존 rule-based semantic comparison (within 72h)
      if (hoursDiff <= 72) {
        const matchResult = areArticlesSameEventRuleBased(article, evt);
        if (matchResult.isSame) {
          matchedEvent = evt;
          db.addLog('Dedup', 'info', `[Dedup Step 4: Rule-Based] Matched to event "${evt.title.slice(0, 30)}...": ${matchResult.reason}`);
          break;
        }
      }
    }

    // Step 5: Semantic Verification with Gemini for candidates (only when steps 1~4 did not match)
    // Capped strictly at MAX_SEMANTIC_DEDUP_CALLS (4 per cycle) and top 2 candidates per article
    if (!matchedEvent && ai && !isRateLimited) {
      if (semanticDedupCallsCount >= MAX_SEMANTIC_DEDUP_CALLS) {
        semanticDedupSkipsCount++;
        db.addLog('Dedup', 'info', `[Dedup Budget Exceeded] 사이클당 의미 검증 상한(${MAX_SEMANTIC_DEDUP_CALLS}회) 도달로 규칙 기반 판정만 적용합니다.`);
      } else {
        const candidates = existingEvents
          .map(evt => ({
            evt,
            check: isCandidateForGeminiClustering(article, evt),
          }))
          .filter(c => c.check.isCandidate)
          .sort((a, b) => b.check.priorityScore - a.check.priorityScore)
          .slice(0, 2); // Max top 2 candidates strictly to bound Gemini API usage

        for (const { evt, check } of candidates) {
          if (semanticDedupCallsCount >= MAX_SEMANTIC_DEDUP_CALLS) {
            semanticDedupSkipsCount++;
            break;
          }
          semanticDedupCallsCount++;
          if (tracker) tracker.semanticDedupCalls++;

          db.addLog(
            'Dedup',
            'info',
            `[Semantic Check ${semanticDedupCallsCount}/${MAX_SEMANTIC_DEDUP_CALLS}] Verifying candidate "${evt.title.slice(0, 30)}..." with Gemini: ${check.reason}`
          );

          try {
            const isSame = await verifySameEventWithGemini(
              ai,
              article.title,
              article.snippet,
              evt.title,
              evt.factualPoints?.join(' ') || evt.summaryBulletPoints?.join(' ') || '',
              {
                existingOriginalTitle: evt.originalTitle,
                existingInvestmentImplications: evt.investmentImplications,
              }
            );

            // Sleep 1.2s to respect RPM
            await sleep(1200);

            if (isSame) {
              matchedEvent = evt;
              db.addLog(
                'Dedup',
                'success',
                `[Dedup Step 5: Gemini Confirmed] SAME EVENT (Core Investment Fact): "${article.title.slice(0, 35)}..." -> "${evt.title.slice(0, 35)}..."`
              );
              break;
            }
          } catch (vErr: any) {
            const vMsg = vErr?.message || String(vErr);
            if (vMsg.includes('429') || vMsg.includes('quota') || vMsg.includes('RESOURCE_EXHAUSTED')) {
              isRateLimited = true;
              if (tracker) tracker.isRateLimited = true;
              db.addLog('Gemini', 'warn', '[Rate Limit 429] verifySameEventWithGemini 도중 Rate Limit 감지됨. 의미적 중복 검증 중단.');
              break;
            }
          }
        }
      }
    }

    if (matchedEvent) {
      // Evaluate incoming article's tier and reliability
      const newEval = evaluateSourceTier(
        article.source,
        article.link,
        `${article.title} ${article.snippet} ${article.content || ''}`,
        article.matchedCompanyIds
      );

      const newSource: ArticleSource = {
        name: article.source,
        url: article.link,
        title: article.title,
        publishedAt: article.publishedAt,
        snippet: article.snippet,
        credibilityScore: newEval.reliabilityScore,
        sourceTier: newEval.tier,
        sourceReliability: newEval.reliabilityScore,
        detectedOriginalSource: newEval.detectedOriginalSource,
        sourceType: article.sourceType,
      };

      // Keep the primary article stable once screened. Persist the source and
      // any return to the pending queue in one transaction, then use its version
      // for subsequent merges. Do not write stale analysis fields on conflict.
      if (matchedEvent.screening || matchedEvent.analysisStatus === 'screened') {
        const cloud = getIsFirestoreAvailable();
        const merged = cloud
          ? await firestoreRepo.mergeScreenedSource(matchedEvent.id, newSource, newEval.domain)
          : { ...matchedEvent, ...sourceMergePatch(matchedEvent, newSource, newEval.domain), updatedAt: new Date().toISOString() };
        if (!merged) {
          db.addLog('Dedup', 'warn', '[Dedup] 평가 기사 출처 병합을 저장하지 못했습니다.');
          continue;
        }
        if (cloud) db.syncEventFromCloud(merged);
        else await db.saveEvent(merged);
        existingEvents[existingEvents.indexOf(matchedEvent)] = merged;
        continue;
      }

      // Calculate score for primary source selection
      const getSourceScore = (tier?: SourceTier, isOff?: boolean, relScore?: number) => {
        const tierBase = tier === 'tier1' ? 30 : tier === 'tier2' ? 20 : 10;
        const offBonus = isOff ? 15 : 0;
        return tierBase + offBonus + (relScore || 7);
      };

      const newSourceScore = getSourceScore(newEval.tier, newEval.isOfficial, newEval.reliabilityScore);
      const currentSourceScore = getSourceScore(
        matchedEvent.primarySource.sourceTier || matchedEvent.sourceTier,
        matchedEvent.primarySource.sourceType === 'official_announcement' || matchedEvent.primarySource.sourceType === 'agency_regulatory' || matchedEvent.primarySource.sourceType === 'investor_relations',
        matchedEvent.primarySource.credibilityScore
      );

      // 대표 출처 승격은 아직 분석·간단 평가 전인 이벤트에만 허용합니다.
      // 분석이 끝난 뒤 대표 기사를 바꾸면 화면의 원문·분석 입력과 기존 분석 내용이 서로 다른 기사가 됩니다.
      const canPromotePrimary =
        matchedEvent.analysisStatus !== 'completed' &&
        !matchedEvent.analyzedByGemini &&
        !matchedEvent.screening;

      // If new source has higher reliability tier/score, promote it to primary source
      if (canPromotePrimary && newSourceScore > currentSourceScore && matchedEvent.primarySource.name !== article.source) {
        matchedEvent.relatedSources.push(matchedEvent.primarySource);
        matchedEvent.primarySource = newSource;
        // 대표 출처와 원문 제목을 함께 바꿔 분석 입력(제목+본문)이 같은 기사에서 나오도록 유지
        matchedEvent.originalTitle = article.title;
        db.addLog(
          'Dedup',
          'info',
          `[SourceFilter] 대표 출처 승격: "${matchedEvent.title.slice(0, 30)}..." → ${article.source} [${newEval.tier.toUpperCase()}]`
        );
      }
      Object.assign(matchedEvent, sourceMergePatch(matchedEvent, newSource, newEval.domain));

      // If previously unanalyzed / pending, attempt Gemini analysis now with the upgraded source information
      // Defense against redundant analysis: only attempt once per event in this cycle
      if (matchedEvent.analysisStatus !== 'completed' && matchedEvent.analysisStatus !== 'skipped' && autoAnalyzeWithGemini && !isRateLimited && geminiAnalysesCount < maxGeminiAnalyses) {
        if (attemptedEventIds.has(matchedEvent.id)) {
          db.addLog(
            'Gemini',
            'info',
            `[Cycle Dedup] 이벤트 "${matchedEvent.title.slice(0, 30)}..."는 이번 사이클에서 이미 분석 시도되었으므로 중복 호출 방지.`
          );
        } else {
          try {
            attemptedEventIds.add(matchedEvent.id);
            geminiAnalysesCount++;
            if (tracker) tracker.newAnalysesCalls++;

            const reResult = await analyzeArticleWithGemini({
              id: `raw-${matchedEvent.id}`,
              title: matchedEvent.primarySource.title || matchedEvent.title,
              link: matchedEvent.primarySource.url,
              source: matchedEvent.primarySource.name,
              publishedAt: matchedEvent.primarySource.publishedAt,
              snippet: `${matchedEvent.primarySource.snippet} ${article.snippet}`.slice(0, 1000),
              firstSeenAt: matchedEvent.firstSeenAt,
              sourceType: matchedEvent.primarySource.sourceType,
            });

            await sleep(1200);

            if (reResult.analysisStatus === 'completed') {
              matchedEvent.title = reResult.title;
              matchedEvent.category = reResult.category;
              matchedEvent.contentType = reResult.contentType;
              matchedEvent.importance = reResult.importance;
              matchedEvent.isImportant = reResult.isImportant;
              matchedEvent.impact = reResult.impact;
              matchedEvent.impactRationale = reResult.impactRationale;
              matchedEvent.relatedCompanies = reResult.relatedCompanies;
              matchedEvent.companyImpacts = reResult.companyImpacts;
              matchedEvent.factualPoints = reResult.factualPoints;
              matchedEvent.summaryBulletPoints = reResult.summaryBulletPoints;
              matchedEvent.investmentImplications = reResult.investmentImplications;
              matchedEvent.whyItMatters = reResult.whyItMatters;
              matchedEvent.keyCheckpointsToWatch = reResult.keyCheckpointsToWatch;
              matchedEvent.investmentImpactExplanation = reResult.investmentImpactExplanation;
              matchedEvent.relatedBusinesses = reResult.relatedBusinesses;
              matchedEvent.geminiModelUsed = reResult.geminiModelUsed;
              matchedEvent.analyzedByGemini = true;
              matchedEvent.analysisStatus = 'completed';
              matchedEvent.analysisError = undefined;
              matchedEvent.analysisDeferredReason = '';
            } else if (reResult.analysisError && (reResult.analysisError.includes('429') || reResult.analysisError.includes('quota') || reResult.analysisError.includes('RESOURCE_EXHAUSTED') || reResult.analysisError.includes('rate limit'))) {
              isRateLimited = true;
              if (tracker) tracker.isRateLimited = true;
              db.addLog('Gemini', 'warn', '[Rate Limit 429] 기사 병합 재분석 중 429 감지됨. 추가 API 호출 중단.');
            }
          } catch (e) {
            // Keep current status
          }
        }
      }

      matchedEvent.updatedAt = new Date().toISOString();
      await db.saveEvent(matchedEvent);

      db.addLog(
        'Dedup',
        'info',
        `[Dedup] Consolidated article "${article.title.slice(0, 35)}..." into unified event "${matchedEvent.title.slice(0, 35)}..." (${matchedEvent.articleCount} sources, Tier: ${matchedEvent.sourceTier?.toUpperCase() || 'TIER3'}) - Telegram 재발송 금지`
      );
    } else {
      // Step 6: Create new event using Gemini if enabled and within cycle limit / rate-limit, otherwise unanalyzed pending event
      let newEvent: NewsEvent;
      // 분석 대상이 아닌 기사(오래된 기사, 잡음 문서)는 Gemini 호출 없이 '분석 제외'로 생성해 예산을 아낌
      const newArticleEligibility = checkArticleAnalysisEligibility({
        title: article.title,
        originalTitle: article.title,
        primarySource: { name: article.source, url: article.link, snippet: article.snippet, publishedAt: article.publishedAt },
        firstSeenAt: article.firstSeenAt,
      });
      const canAnalyzeWithGemini = newArticleEligibility.eligible && autoAnalyzeWithGemini && !isRateLimited && geminiAnalysesCount < maxGeminiAnalyses;

      if (canAnalyzeWithGemini) {
        geminiAnalysesCount++;
        if (tracker) tracker.newAnalysesCalls++;
        newEvent = await analyzeArticleWithGemini(article);
        attemptedEventIds.add(newEvent.id);

        // Sleep 1.2s between sequential calls
        await sleep(1200);

        if (newEvent.analysisError && (newEvent.analysisError.includes('429') || newEvent.analysisError.includes('quota') || newEvent.analysisError.includes('RESOURCE_EXHAUSTED') || newEvent.analysisError.includes('rate limit'))) {
          isRateLimited = true;
          if (tracker) tracker.isRateLimited = true;
          db.addLog(
            'Gemini',
            'warn',
            `[Rate Limit 429 감지] 분당 호출 제한 방어를 위해 이번 사이클의 남은 기사를 대기(Pending) 상태로 전환합니다.`
          );
        }
      } else {
        if (autoAnalyzeWithGemini && !isRateLimited && geminiAnalysesCount >= maxGeminiAnalyses) {
          newAnalysesSkipsCount++;
          if (tracker) tracker.newAnalysesSkips++;
        }
        const reason = isRateLimited
          ? 'Gemini Rate Limit(429/Quota) 방어로 다음 사이클 분석 대기'
          : geminiAnalysesCount >= maxGeminiAnalyses
          ? `Cycle당 Gemini 분석 한도(${maxGeminiAnalyses}건) 초과로 다음 사이클 대기`
          : 'autoAnalyzeWithGemini 설정 비활성화로 분석 대기';

        newEvent = createUnanalyzedEvent(article, reason);
        db.addLog('Gemini', 'info', `Created unanalyzed pending event (${reason}): "${article.title.slice(0, 35)}..."`);
      }
      newEvent.eventFingerprint = newEvent.eventFingerprint || artFingerprint;
      await db.saveEvent(newEvent);
      existingEvents.unshift(newEvent);
      newlyCreatedEvents.push(newEvent);
    }
  }

  if (tracker) {
    tracker.semanticDedupSkips += semanticDedupSkipsCount;
  }

  db.addLog(
    'Gemini',
    'info',
    `[Cycle Gemini 요약] 신규분석: ${geminiAnalysesCount}/${maxGeminiAnalyses} (예산초과 스킵: ${newAnalysesSkipsCount}), 의미중복검증: ${semanticDedupCallsCount}/${MAX_SEMANTIC_DEDUP_CALLS} (예산초과 스킵: ${semanticDedupSkipsCount}), 429중단여부: ${isRateLimited} (실제 토큰 절감률은 실측 전 추정치입니다)`
  );

  return newlyCreatedEvents;
}

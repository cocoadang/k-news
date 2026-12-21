import crypto from 'node:crypto';
import { getIsFirestoreAvailable, handleFirestoreError, initFirestore } from './firestoreConnection';
import { computeUrlHash, computeNormalizedTitle, sanitizeForFirestore, stripTelegramLifecycleFields } from './firestoreValues';
import { TELEGRAM_LIFECYCLE_KEYS, type NewsEvent, type RawArticle } from './types';
import { screeningEvidenceKey, currentScreen, hasLegacyScore, matchesReviewTarget, reviewedScreen, screenPatch } from './screeningAnalysis';
import { retryResult } from './analysisAutoRetry';
import reviewArchive from './reviewedNews20261221.json';
import targets from './reviewedNewsTargets20261221.json';

// The ordered manifest is immutable for a checkpoint. A changed manifest
// starts a fresh pass and skips matches already stored in the previous pass.
const reviewJob = 'news-20261221-' + crypto.createHash('sha256').update(JSON.stringify(targets)).digest('hex').slice(0,16);
const reviewCounters = ['saved','current','protected','changed','missing'] as const;
function readReviewProgress(raw: Record<string,unknown> | undefined) {
  const state = { saved:0, current:0, protected:0, changed:0, missing:0 };
  if (raw) for (const key of reviewCounters) {
    const value = raw[key];
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw Error('invalid_review_checkpoint');
    state[key] = value;
  }
  const cursor = Object.values(state).reduce((sum, count) => sum + count, 0);
  if (cursor > targets.length) throw Error('invalid_review_checkpoint');
  return { ...state, cursor, total:targets.length, remaining:targets.length-cursor };
}


// A second human review of the seven rows whose corroborating sources changed.
// Keep the original manifest/checkpoint immutable. Bind each correction to both
// the news ID and the entire updated screening input, not just a title.
const corrections = new Map<string, { key:string; row:(string|number)[] }>([
  ['evt-1797825925916-gdcvy', { key:'4d8471522d5bc6a6e1b4a654', row:[1,"aapl","0","에어팟 맥스 2의 399달러 할인 판매만으로 애플의 출고가나 이익 변화를 판단하기 어렵습니다."] }],
  ['evt-1797825919326-5dkth', { key:'f37ff7d466a6cdf88c9490e1', row:[3,"spacex","-","발사대 문제와 악천후로 스타십 16차 시험 비행이 미뤄져 성능 검증 일정에 차질이 생겼습니다."] }],
  ['evt-1797825923515-uonjt', { key:'1ad8c839cf00adc3d91f2167', row:[2,"meta","-","메타가 영국 온라인 안전법 과징금 관련 소송에서 패소해 규제 부담을 덜지 못했습니다."] }],
  ['evt-1797782763139-nrjvk', { key:'aec54af56012a0cf61f79455', row:[3,"meta","0","뮤즈 대화를 맞춤 광고에 활용하면 타기팅이 개선될 수 있지만 매출 효과와 개인정보 보호 부담은 불분명합니다."] }],
  ['evt-1797782746335-7e2g1', { key:'12515db7338ed3dd6d9afaa3', row:[1,"msft","0","코파일럿 목록에 앱헥스 플러그인이 올라왔지만 실제 도입 규모나 매출 기여도는 확인되지 않았습니다."] }],
  ['evt-1797804324199-349g4', { key:'c3ce91dee83d4cd1471beaa4', row:[3,"tsla","+","보도된 판매 조건대로라면 테슬라는 사이버캡을 판매한 뒤에도 월 299달러의 구독 매출을 얻을 수 있습니다."] }],
  ['evt-1797631231466-huziz', { key:'f3787c3ecaa4587c1a2b75f5', row:[1,"spacex,tsla","00","슈퍼헤비 부스터 24가 케네디 우주센터 발사 전 시험을 위해 이동했으며 시험 결과는 아직 확인되지 않았습니다.","부스터의 발사대 이동이 테슬라 사업에 직접 영향을 준다는 근거는 없습니다."] }],
]);

export async function finishDec21Review() {
  const service = 'spacex-intelligence-news-monitor';
  const end = Date.parse('2026-12-23T15:00:00Z');
  if (process.env.NODE_ENV !== 'production' || process.env.K_SERVICE !== service ||
      !process.env.K_REVISION?.startsWith(service + '-gh-') || Date.now() >= end ||
      reviewJob !== 'news-20261221-716cc34204100902' || targets.length !== 1288) return;
  const fs = initFirestore();
  if (!fs) throw Error('firestore_unavailable');
  const checkpoint = fs.collection('maintenance').doc(reviewJob);
  const deadline = Math.min(Date.now() + 60_000, end);
  const auditNeeded = await fs.runTransaction(async tx => {
    const raw = (await tx.get(checkpoint)).data();
    if (!raw || raw.audit?.total !== targets.length || raw.audit?.verified !== 1281) return false;
    const state = readReviewProgress(raw);
    if (state.remaining) return false;
    if (raw.corrected === corrections.size && state.saved === targets.length) return true;
    if (state.changed !== corrections.size || state.saved !== targets.length - corrections.size) return false;
    const docs = await tx.getAll(...Array.from(corrections.keys(), id => fs.collection('events').doc(id)));
    const byId = new Map(docs.map(doc => [doc.id,doc]));
    const now = new Date();
    for (const [id,review] of corrections) {
      const doc = byId.get(id);
      if (!doc?.exists || !targets.some(([target]) => id === target)) throw Error('missing_review_target');
      const event = { ...doc.data(), id } as NewsEvent;
      if (event.analysisStatus !== 'screened' || !event.screening || event.screening.companyImpacts ||
          event.telegramDispatchStatus === 'sending' || event.analysisAutoRetry ||
          screeningEvidenceKey(event) !== review.key) throw Error('changed_review_source');
      const screen = reviewedScreen(event, review);
      if (!screen) throw Error('protected_review_source');
      tx.update(doc.ref, sanitizeForFirestore({ ...screenPatch(event,screen,now), updatedAt:now.toISOString() }));
    }
    // Commit checkpoint and all seven corrections atomically. A crash before
    // the independent readback can resume the audit without replaying writes.
    tx.update(checkpoint, { saved:state.saved+corrections.size, changed:0, corrected:corrections.size });
    return true;
  });
  if (!auditNeeded) return;

  // Verify actual stored fields against the archive, independently of the
  // read-time fallback. Keep only aggregate counts on the job document.
  const archive: Record<string,(number|string)[]> = reviewArchive.reviews;
  const signs: Record<string,string> = { '+':'positive', '-':'negative', '0':'neutral' };
  let verified = 0;
  for (let start = 0; start < targets.length; start += 64) {
    if (Date.now() >= deadline) return;
    const page = targets.slice(start, start + 64);
    const docs = await fs.getAll(...page.map(([id]) => fs.collection('events').doc(id)),
      { fieldMask:['screening','originalTitle','title','primarySource','sourceTier','relatedSources','companyImpacts','matchedCompanyIds'] });
    const byId = new Map(docs.map(doc => [doc.id,doc]));
    for (const [id,key] of page) {
      const doc = byId.get(id);
      const correction = corrections.get(id);
      const expected = correction?.row ?? archive[key];
      if (!doc?.exists || !expected) continue;
      const event = { ...doc.data(), id } as NewsEvent;
      const screen = event.screening;
      if (!screen || screen.evidenceKey !== (correction?.key ?? key) || !currentScreen(event) ||
          (correction && screen.score !== expected[0]) ||
          !Number.isInteger(screen.score) || screen.score < 1 || screen.score > 5) continue;
      const [,ids,codes,...reasons] = expected;
      const impacts = screen.companyImpacts!;
      if (typeof codes !== 'string' || screen.reason !== reasons.join(' ')) continue;
      if (ids === '_article'
          ? impacts.length === 0 && screen.impact === signs[codes]
          : impacts.map(c=>c.companyId).join(',') === ids && impacts.length === codes.length &&
            impacts.every((c,i)=>c.impact === signs[codes[i]] && c.rationale === reasons[i])) verified++;
    }
  }
  await checkpoint.update({ audit:{ total:targets.length, verified, unmatched:targets.length-verified, at:new Date().toISOString() } });
}

export const firestoreNewsRepo = {
  // Read-only. No scans of the events collection and no writes on GET.
  async getReviewProgress() {
    const fs = getIsFirestoreAvailable() && initFirestore();
    if (!fs) return null;
    const data = (await fs.collection('maintenance').doc(reviewJob).get()).data();
    const state = readReviewProgress(data);
    const audit = data?.audit;
    if (!state.remaining && audit?.total === state.total && Number.isInteger(audit.verified) &&
        audit.verified >= 0 && audit.verified <= state.total) {
      return { ...state, verified:audit.verified, unmatched:state.total-audit.verified,
        ...(data?.corrected === corrections.size ? {corrected:corrections.size} : {}) };
    }
    return state;
  },

  // Transaction retries re-read both checkpoint and sources. A crash cannot
  // advance the cursor past uncommitted rows, or repeat a committed page.
  async persistReviewPage(now: Date) {
    const fs = getIsFirestoreAvailable() && initFirestore();
    if (!fs) throw Error('firestore_unavailable');
    const checkpoint = fs.collection('maintenance').doc(reviewJob);
    return fs.runTransaction(async tx => {
      const state = readReviewProgress((await tx.get(checkpoint)).data());
      const updated: NewsEvent[] = [];
      if (!state.remaining) return { progress:state, updated };
      const page = targets.slice(state.cursor, state.cursor + 32);
      const docs = await tx.getAll(...page.map(([id]) => fs.collection('events').doc(id)));
      const byId = new Map(docs.map(doc => [doc.id, doc]));
      for (const [id] of page) {
        const doc = byId.get(id);
        if (!doc) throw Error('incomplete_review_page');
        if (!doc.exists) { state.missing++; continue; }
        const event = { ...doc.data(), id } as NewsEvent;
        if (!matchesReviewTarget(event)) { state.changed++; continue; }
        if (currentScreen(event)) { state.current++; continue; }
        const screen = reviewedScreen(event);
        if (!screen) { state.protected++; continue; }
        if (hasLegacyScore(event)) screen.score = event.screening!.score;
        const patch = screenPatch(event,screen,now);
        const fields = { ...patch, ...retryResult(event,patch.analysisStatus === 'pending' ? 'ready' : 'recovered'),
          updatedAt: new Date().toISOString() };
        tx.update(doc.ref, sanitizeForFirestore(fields));
        updated.push({ ...event, ...fields });
        state.saved++;
      }
      const progress = readReviewProgress(state);
      tx.set(checkpoint,progress);
      return { progress, updated };
    });
  },

  // 3. Articles (Permanent URL deduplication index)
  async isArticleProcessed(link: string, title?: string): Promise<boolean> {
    if (!getIsFirestoreAvailable()) return false;
    const db = initFirestore();
    if (!db) return false;
    try {
      const urlHash = computeUrlHash(link);
      const snap = await db.collection('articles').doc(urlHash).get();
      if (snap.exists) return true;
    } catch (e: any) {
      handleFirestoreError('isArticleProcessed', e);
    }
    return false;
  },

  async saveArticle(article: RawArticle, eventId?: string): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const urlHash = computeUrlHash(article.link);
      await db.collection('articles').doc(urlHash).set(
        sanitizeForFirestore({
          id: article.id,
          urlHash,
          title: article.title,
          normalizedTitle: computeNormalizedTitle(article.title),
          link: article.link,
          source: article.source,
          publishedAt: article.publishedAt,
          snippet: article.snippet,
          matchedCompanyIds: article.matchedCompanyIds || [],
          eventId: eventId || null,
          processedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
    } catch (e: any) {
      handleFirestoreError('saveArticle', e);
    }
  },

  async saveArticlesBatch(articles: RawArticle[]): Promise<void> {
    if (!getIsFirestoreAvailable() || articles.length === 0) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const batch = db.batch();
      for (const article of articles) {
        const urlHash = computeUrlHash(article.link);
        const docRef = db.collection('articles').doc(urlHash);
        batch.set(
          docRef,
          sanitizeForFirestore({
            id: article.id,
            urlHash,
            title: article.title,
            normalizedTitle: computeNormalizedTitle(article.title),
            link: article.link,
            source: article.source,
            publishedAt: article.publishedAt,
            snippet: article.snippet,
            matchedCompanyIds: article.matchedCompanyIds || [],
            processedAt: new Date().toISOString(),
          }),
          { merge: true }
        );
      }
      await batch.commit();
    } catch (e: any) {
      handleFirestoreError('saveArticlesBatch', e);
    }
  },
  // 4. Events (Investment News Events)
  /** CEO 보조 자료용: 헤드라인·출처·등급만 가볍게 읽기 (본문·분석 필드 제외) */
  async getEventHeadlines(limitCount = 4000): Promise<Array<Pick<NewsEvent, 'id' | 'sourceTier' | 'primarySource'>>> {
    if (!getIsFirestoreAvailable()) return [];
    const db = initFirestore();
    if (!db) return [];
    const snap = await db.collection('events').orderBy('firstSeenAt', 'desc').limit(limitCount).select('id', 'sourceTier', 'primarySource').get();
    return snap.docs.map(d => d.data() as any);
  },

  async getEvents(limitCount = 100): Promise<NewsEvent[]> {
    if (!getIsFirestoreAvailable()) return [];
    const db = initFirestore();
    if (!db) return [];
    try {
      // 최신 이벤트부터 불러오기: 정렬 없이 limit만 쓰면 문서 ID(evt-<시각>) 오름차순, 즉 가장 오래된 이벤트만
      // 불러와 새로 수집된 이벤트가 재시작 후 화면에서 사라집니다.
      let snap;
      try {
        snap = await db.collection('events').orderBy('firstSeenAt', 'desc').limit(limitCount * 2).get();
      } catch (orderErr: any) {
        console.warn('[Firestore] getEvents ordered query failed, falling back to unordered query:', orderErr?.message || orderErr);
        snap = await db.collection('events').limit(limitCount * 2).get();
      }
      const events = snap.docs.map(d => d.data() as NewsEvent);
      return events
        .sort((a, b) => {
          const timeA = new Date(a.primarySource?.publishedAt || a.firstSeenAt).getTime();
          const timeB = new Date(b.primarySource?.publishedAt || b.firstSeenAt).getTime();
          const safeA = isNaN(timeA) || timeA <= 0 ? new Date(a.updatedAt || 0).getTime() || 0 : timeA;
          const safeB = isNaN(timeB) || timeB <= 0 ? new Date(b.updatedAt || 0).getTime() || 0 : timeB;
          return safeB - safeA;
        })
        .slice(0, limitCount);
    } catch (e: any) {
      handleFirestoreError('getEvents', e);
    }
    return [];
  },

  async getEvent(eventId: string): Promise<NewsEvent | null> {
    if (!getIsFirestoreAvailable()) return null;
    const db = initFirestore();
    if (!db) return null;
    try {
      const snap = await db.collection('events').doc(eventId).get();
      if (!snap.exists) return null;
      return snap.data() as NewsEvent;
    } catch (e: any) {
      handleFirestoreError(`getEvent (${eventId})`, e);
      return null;
    }
  },

  async saveEvent(event: NewsEvent): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const docRef = db.collection('events').doc(event.id);
      const snap = await docRef.get();

      if (!snap.exists) {
        // New Event: Initialize with safe Telegram initial state
        const initialData = {
          ...event,
          isSentToTelegram: event.isSentToTelegram ?? false,
          telegramDispatchStatus: event.telegramDispatchStatus || 'pending',
          updatedAt: new Date().toISOString(),
        };
        await docRef.set(sanitizeForFirestore(initialData));
      } else {
        // Existing Event: Strip ALL Telegram lifecycle fields completely from the write payload!
        // This guarantees that stale in-memory false/pending states from other Cloud Run instances
        // can NEVER overwrite or revert Firestore's authoritative true/sent records.
        const nonTelegramPayload = stripTelegramLifecycleFields(event);
        await docRef.set(
          sanitizeForFirestore({
            ...nonTelegramPayload,
            updatedAt: new Date().toISOString(),
          }),
          { merge: true }
        );
      }
    } catch (e: any) {
      handleFirestoreError('saveEvent', e);
    }
  },

  /**
   * Atomically patches pending event status, reason, and updatedAt in Firestore using a transaction.
   * If the cloud document was already updated by another Cloud Run instance
   * (status is completed, failed, skipped, sent to telegram, or retryCount/updatedAt changed),
   * the write is aborted, and the authoritative cloud event is returned to sync local cache.
   * Never overwrites the entire event.
   */
  async normalizePendingEvent(
    eventId: string,
    patch: {
      analysisStatus: 'pending' | 'completed' | 'failed' | 'skipped';
      skipReason?: string;
      analysisError?: string;
      analysisRetryCount?: number;
      expectedRetryCount?: number;
      expectedUpdatedAt?: string;
    },
    options?: {
      expectedRetryCount?: number;
      expectedUpdatedAt?: string;
    }
  ): Promise<{
    success: boolean;
    conflict?: boolean;
    cloudEvent?: NewsEvent;
    reason?: string;
  }> {
    if (!getIsFirestoreAvailable()) {
      return { success: false, reason: 'firestore_unavailable' };
    }
    const db = initFirestore();
    if (!db) return { success: false, reason: 'firestore_unavailable' };

    try {
      const docRef = db.collection('events').doc(eventId);
      return await db.runTransaction(async (transaction) => {
        const snap = await transaction.get(docRef);
        if (!snap.exists) {
          return { success: false, reason: 'not_found' };
        }

        const cloudEvent = snap.data() as NewsEvent;

        // 1. Conflict Check: already completed or dispatched to Telegram
        const isCompleted = cloudEvent.analysisStatus === 'completed';
        const isSent = cloudEvent.isSentToTelegram || cloudEvent.telegramDispatchStatus === 'sent';
        if (isCompleted || isSent) {
          return {
            success: false,
            conflict: true,
            cloudEvent,
            reason: `cloud_already_completed_or_sent (Status: ${cloudEvent.analysisStatus}, TelegramSent: ${cloudEvent.isSentToTelegram})`,
          };
        }

        // 2. Conflict Check: already resolved to failed or skipped by another instance
        if (cloudEvent.analysisStatus === 'failed' || cloudEvent.analysisStatus === 'skipped') {
          return {
            success: false,
            conflict: true,
            cloudEvent,
            reason: `cloud_already_resolved (Status: ${cloudEvent.analysisStatus})`,
          };
        }

        // 3. Conflict Check: retryCount or updatedAt changed in cloud since local read
        const expectedRetry = options?.expectedRetryCount ?? patch.expectedRetryCount;
        if (expectedRetry !== undefined && (cloudEvent.analysisRetryCount || 0) !== expectedRetry) {
          return {
            success: false,
            conflict: true,
            cloudEvent,
            reason: `retry_count_changed (Expected: ${expectedRetry}, Cloud: ${cloudEvent.analysisRetryCount})`,
          };
        }

        const expectedUpd = options?.expectedUpdatedAt ?? patch.expectedUpdatedAt;
        if (expectedUpd !== undefined && cloudEvent.updatedAt && cloudEvent.updatedAt !== expectedUpd) {
          return {
            success: false,
            conflict: true,
            cloudEvent,
            reason: `updated_at_changed (Expected: ${expectedUpd}, Cloud: ${cloudEvent.updatedAt})`,
          };
        }

        // 4. Atomic conditional patch: only status, skipReason, analysisError, analysisRetryCount, updatedAt
        const updateData: Record<string, any> = {
          analysisStatus: patch.analysisStatus,
          updatedAt: new Date().toISOString(),
        };

        if (patch.skipReason !== undefined) {
          updateData.skipReason = patch.skipReason;
        }
        if (patch.analysisError !== undefined) {
          updateData.analysisError = patch.analysisError;
        }
        if (patch.analysisRetryCount !== undefined) {
          updateData.analysisRetryCount = patch.analysisRetryCount;
        }

        transaction.set(docRef, sanitizeForFirestore(updateData), { merge: true });

        const updatedEvent: NewsEvent = {
          ...cloudEvent,
          ...updateData,
        };

        return {
          success: true,
          cloudEvent: updatedEvent,
        };
      });
    } catch (e: any) {
      handleFirestoreError(`normalizePendingEvent (${eventId})`, e);
      return { success: false, reason: e?.message || String(e) };
    }
  },

  // Pending work must survive scrolling out of the latest-100 dashboard window.
  async getOutstandingAnalysisEvents(): Promise<NewsEvent[]> {
    const fs = initFirestore();
    if (!fs || !getIsFirestoreAvailable()) throw new Error('firestore_unavailable');
    const all: NewsEvent[] = [];
    let cursor: any;
    for (;;) {
      let query = fs.collection('events').where('analysisStatus', 'in', ['pending','failed']).limit(200);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      for (const doc of page.docs) all.push({ ...doc.data(), id: doc.id } as NewsEvent);
      if (page.size < 200) return all;
      cursor = page.docs[page.docs.length - 1];
    }
  },

  // Optimistic, field-limited update: preserve completed analysis and concurrent source/Telegram changes.
  /** 표시용 한국어 제목만 저장(updatedAt·분석 상태는 건드리지 않아 분석 조건부 저장과 충돌하지 않음) */
  async setTitleKo(id: string, titleKo: string): Promise<boolean> {
    if (!getIsFirestoreAvailable()) return false;
    const fs = initFirestore();
    if (!fs) return false;
    try { await fs.collection('events').doc(id).set({ titleKo }, { merge: true }); return true; }
    catch (error) { handleFirestoreError('setTitleKo', error); return false; }
  },

  async commitScreeningAnalysis(expected: NewsEvent, patch: Partial<NewsEvent>): Promise<NewsEvent | null> {
    if (!getIsFirestoreAvailable()) return null;
    const fs = initFirestore();
    if (!fs) return null;
    const allowed = ['analysisStatus','screening','analysisDeferredReason','analysisError','analysisFailureCode','analysisAutoRetry',
      'analysisRetryCount','lastAnalysisAttemptAt','title','category','contentType','importance',
      'isImportant','impact','impactRationale','relatedCompanies','companyImpacts','factualPoints',
      'summaryBulletPoints','investmentImplications','whyItMatters','keyCheckpointsToWatch',
      'investmentImpactExplanation','relatedBusinesses','rawKeywordsMatched','analyzedByGemini','geminiModelUsed','skipReason'];
    try {
      return await fs.runTransaction(async tx => {
        const ref = fs.collection('events').doc(expected.id);
        const snap = await tx.get(ref);
        if (!snap.exists) return null;
        const current = snap.data() as NewsEvent;
        if (current.analysisStatus === 'completed' || (!current.analysisStatus && current.importance > 0) ||
            current.isSentToTelegram || current.telegramDispatchStatus === 'sent' ||
            current.updatedAt !== expected.updatedAt || current.analysisStatus !== expected.analysisStatus ||
            current.analysisAutoRetry?.token !== expected.analysisAutoRetry?.token ||
            current.analysisAutoRetry?.status !== expected.analysisAutoRetry?.status ||
            (current.analysisRetryCount || 0) !== (expected.analysisRetryCount || 0)) return current;
        const fields: Record<string, unknown> = { updatedAt: new Date().toISOString() };
        for (const key of allowed) if (patch[key] !== undefined) fields[key] = patch[key];
        tx.set(ref, sanitizeForFirestore(fields), { merge: true });
        return { ...current, ...fields } as NewsEvent;
      });
    } catch (error) {
      handleFirestoreError('commitScreeningAnalysis', error);
      return null; // Never fall back to an unconditional cloud write.
    }
  },

  async deleteEvent(eventId: string): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      await db.collection('events').doc(eventId).delete();
    } catch (e: any) {
      handleFirestoreError(`deleteEvent (${eventId})`, e);
    }
  },

  // Atomic reservation for Telegram dispatch to prevent dual-instance double alerts
  // and prevent duplicate alerts for the same event fingerprint even across different event IDs
  async claimEventForTelegramDispatch(eventId: string, fingerprint?: string): Promise<boolean> {
    if (!getIsFirestoreAvailable()) return true;
    const db = initFirestore();
    if (!db) return true; // Fallback to local DB lock if Firestore is offline

    try {
      const eventRef = db.collection('events').doc(eventId);
      const fpHash = fingerprint
        ? crypto.createHash('sha256').update(fingerprint).digest('hex').slice(0, 32)
        : null;
      const fpRef = fpHash ? db.collection('telegram_fingerprints').doc(fpHash) : null;

      const claimed = await db.runTransaction(async (transaction) => {
        // 1. Check fingerprint document first (if provided)
        if (fpRef) {
          const fpSnap = await transaction.get(fpRef);
          if (fpSnap.exists) {
            const fpData = fpSnap.data() as {
              status?: 'sending' | 'sent' | 'failed';
              eventId?: string;
              claimedAt?: string;
            };
            if (fpData.status === 'sent') {
              console.log(`[Firestore Claim] Blocked: fingerprint "${fingerprint}" already dispatched in Firestore (Event: ${fpData.eventId}).`);
              return false; // Already sent for this exact fingerprint!
            }
            if (fpData.status === 'sending') {
              const leaseTime = fpData.claimedAt ? new Date(fpData.claimedAt).getTime() : 0;
              if (Date.now() - leaseTime < 5 * 60 * 1000) {
                console.log(`[Firestore Claim] Blocked: fingerprint "${fingerprint}" actively being sent by another instance.`);
                return false; // Another instance is actively sending
              }
            }
          }
        }

        // 2. Check event document
        const snap = await transaction.get(eventRef);
        if (snap.exists) {
          const data = snap.data() as Partial<NewsEvent>;
          if (data.isSentToTelegram || data.telegramDispatchStatus === 'sent') {
            return false; // Already sent
          }

          if (data.telegramDispatchStatus === 'sending') {
            const leaseTime = data.dispatchClaimedAt ? new Date(data.dispatchClaimedAt).getTime() : 0;
            if (Date.now() - leaseTime < 5 * 60 * 1000) {
              return false; // Another instance is actively sending
            }
          }
        }

        const now = new Date().toISOString();

        // 3. Atomically reserve fingerprint in Firestore
        if (fpRef) {
          transaction.set(
            fpRef,
            sanitizeForFirestore({
              fingerprint,
              status: 'sending',
              eventId,
              claimedAt: now,
              updatedAt: now,
            }),
            { merge: true }
          );
        }

        // 4. Atomically reserve event in Firestore
        transaction.set(
          eventRef,
          sanitizeForFirestore({
            id: eventId,
            telegramDispatchStatus: 'sending',
            dispatchClaimedAt: now,
            isSentToTelegram: false,
            eventFingerprint: fingerprint || null,
            updatedAt: now,
          }),
          { merge: true }
        );

        return true;
      });

      return claimed;
    } catch (e: any) {
      handleFirestoreError('claimEventForTelegramDispatch', e);
      return false; // Fail-safe: do not duplicate send on transaction conflict
    }
  },

  async markEventTelegramSent(eventId: string, messageId?: string, fingerprint?: string): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const now = new Date().toISOString();
      const batch = db.batch();

      const eventRef = db.collection('events').doc(eventId);
      batch.set(
        eventRef,
        sanitizeForFirestore({
          isSentToTelegram: true,
          telegramDispatchStatus: 'sent',
          telegramMessageId: messageId || null,
          telegramSentAt: now,
          sentAt: now,
          eventFingerprint: fingerprint || null,
          updatedAt: now,
        }),
        { merge: true }
      );

      if (fingerprint) {
        const fpHash = crypto.createHash('sha256').update(fingerprint).digest('hex').slice(0, 32);
        const fpRef = db.collection('telegram_fingerprints').doc(fpHash);
        batch.set(
          fpRef,
          sanitizeForFirestore({
            fingerprint,
            status: 'sent',
            eventId,
            messageId: messageId || null,
            sentAt: now,
            updatedAt: now,
          }),
          { merge: true }
        );
      }

      await batch.commit();
    } catch (e: any) {
      handleFirestoreError('markEventTelegramSent', e);
    }
  },

  async markEventTelegramFailed(eventId: string, errorMessage?: string, fingerprint?: string): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const eventRef = db.collection('events').doc(eventId);
      const fpHash = fingerprint
        ? crypto.createHash('sha256').update(fingerprint).digest('hex').slice(0, 32)
        : null;
      const fpRef = fpHash ? db.collection('telegram_fingerprints').doc(fpHash) : null;

      await db.runTransaction(async (transaction) => {
        const snap = await transaction.get(eventRef);
        if (snap.exists) {
          const data = snap.data() as Partial<NewsEvent>;
          // CRITICAL: Never revert an already sent event to failed!
          if (data.isSentToTelegram || data.telegramDispatchStatus === 'sent') {
            return;
          }
        }

        transaction.set(
          eventRef,
          sanitizeForFirestore({
            isSentToTelegram: false,
            telegramDispatchStatus: 'failed',
            lastTelegramError: errorMessage || 'Dispatch failed',
            updatedAt: new Date().toISOString(),
          }),
          { merge: true }
        );

        if (fpRef) {
          const fpSnap = await transaction.get(fpRef);
          if (fpSnap.exists) {
            const fpData = fpSnap.data() as { status?: string };
            if (fpData.status === 'sending') {
              transaction.set(
                fpRef,
                sanitizeForFirestore({
                  status: 'failed',
                  lastError: errorMessage || 'Dispatch failed',
                  updatedAt: new Date().toISOString(),
                }),
                { merge: true }
              );
            }
          }
        }
      });
    } catch (e: any) {
      handleFirestoreError('markEventTelegramFailed', e);
    }
  },
};

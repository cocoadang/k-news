import { createHash } from 'node:crypto';
import { Type } from '@google/genai';
import type { ArticleSource, InvestmentImpact, NewsEvent } from './types';
import { screeningCompanies } from './screeningCompanies';
import { checkArticleAnalysisEligibility, getEffectiveEventTime, projectEventAnalysisStatus } from './newsNoiseFilter';
import reviewArchive from './reviewedNews20261221.json';
import reviewTargets from './reviewedNewsTargets20261221.json';
import { mayResumeAnalysis } from './analysisAutoRetry';

// The cache key covers exactly what the model sees, excluding the row ID.
// Stable property order matters when Firestore returns a reordered source map.
function screeningInput(e: NewsEvent) {
  return {
    title: (e.originalTitle || e.title).slice(0,260), snippet: (e.primarySource.snippet || '').slice(0,600),
    source: e.primarySource.name?.slice(0,80), tier: e.sourceTier, publishedAt: e.primarySource.publishedAt,
    companies: Object.fromEntries(screeningCompanies(e).map(c => [c.companyId, c.companyName])),
    corroboration: (e.relatedSources || []).slice(0,2).map(s => ({ title:s.title?.slice(0,180), snippet:s.snippet?.slice(0,220) })),
  };
}

export function screeningEvidenceKey(event: NewsEvent): string {
  return createHash('sha256').update(JSON.stringify(screeningInput(event))).digest('hex').slice(0,24);
}

export function currentScreen(e: NewsEvent): boolean {
  return Boolean(e.screening?.companyImpacts && e.screening.evidenceKey === screeningEvidenceKey(e));
}

// A public read must never expose a superseded verdict as a finished screen.
// Keep the original row intact for optimistic updates and preserve retry guards.
function invalidatedScreenPatch(event: NewsEvent): Partial<NewsEvent> {
  if (event.analysisStatus !== 'screened' || event.isSentToTelegram ||
      event.telegramDispatchStatus === 'sent' || event.telegramDispatchStatus === 'sending' ||
      !mayResumeAnalysis(event) || (event.analysisRetryCount || 0) >= 3 || currentScreen(event)) return {};
  return { analysisStatus: 'pending', analysisDeferredReason: '기사 근거 변경 또는 평가 누락으로 재평가 대기' };
}

// Recompute the evidence key after changing sources or tier. A third corroborating
// source, for instance, does not invalidate a verdict if its input stays identical.
export function sourceMergePatch(event: NewsEvent, source: ArticleSource, domain?: string): Partial<NewsEvent> {
  const previous = event.relatedSources || [];
  const known = source.url === event.primarySource.url ||
    previous.some(item => item.name === source.name || item.url === source.url);
  const relatedSources = known ? previous : [...previous, source];
  const articleCount = 1 + relatedSources.length;
  const fields: Partial<NewsEvent> = { relatedSources, articleCount, corroboratedSourceCount: articleCount };
  if (source.sourceTier === 'tier1' || event.sourceTier === 'tier1') {
    fields.sourceTier = 'tier1';
    fields.hasTrustedSource = true;
  } else if (source.sourceTier === 'tier2' || event.sourceTier === 'tier2') {
    fields.sourceTier = 'tier2';
    fields.hasTrustedSource = true;
  }
  if (domain) fields.sourceDomains = Array.from(new Set([...(event.sourceDomains || []), domain]));
  return { ...fields, ...invalidatedScreenPatch({ ...event, ...fields }) };
}

type Screen = NonNullable<NewsEvent['screening']>;
// One-time review of the Dec 21 backlog from the available headlines and
// snippets. Each row stores [score, ordered company IDs, signs, ...reasons].
// The key binds the entire source input. Never transfer verdicts by title.
const reviews: Record<string, (string | number)[]> = reviewArchive.reviews;
// Fixed manifest, independent of the rolling public page. Failed and still
// pending rows first, then the oldest score-only articles.
const targetKeys = new Map(reviewTargets.map(([id, key]) => [id, key]));
export function matchesReviewTarget(event: NewsEvent): boolean {
  if (!targetKeys.has(event.id) || !event.primarySource || !(event.originalTitle || event.title)) return false;
  // An incomplete source document cannot be matched safely. Keep it intact
  // and let the other records on this page advance their checkpoint.
  try { return targetKeys.get(event.id) === screeningEvidenceKey(event); }
  catch { return false; }
}
const signs = new Map<string,InvestmentImpact>([['+','positive'],['-','negative'],['0','neutral']]);
export function reviewedScreen(event: NewsEvent): Screen | undefined {
  const key = screeningEvidenceKey(event);
  const row = reviews[key];
  if (!row || event.analysisStatus === 'completed' || (!event.analysisStatus && event.importance > 0) ||
      event.isSentToTelegram || event.telegramDispatchStatus === 'sent' || !mayResumeAnalysis(event) ||
      (event.analysisRetryCount || 0) >= 3 ||
      !checkArticleAnalysisEligibility(event, new Date(), {allowStaleScreen:true}).eligible ||
      (event.analysisStatus === 'skipped' && !event.skipReason?.startsWith('오래된 기사'))) return;
  const [score, ids, codes, ...reasons] = row;
  const targets = screeningCompanies(event);
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 1 || score > 5 ||
      ids !== (targets.map(c => c.companyId).join(',') || '_article') || typeof codes !== 'string' ||
      codes.length !== (targets.length || 1) || [...codes].some(c => !signs.has(c)) ||
      reasons.length !== codes.length || !reasons.every(validReason)) return;
  const companyImpacts = targets.map((company,i) => ({...company, impact:signs.get(codes[i])!, rationale:reasons[i]}));
  return {
    score, evidenceKey:key, evaluatedAt:reviewArchive.evaluatedAt, uncertain:true,
    reason:reasons.join(' '), companyImpacts,
    ...(!targets.length ? { impact:signs.get(codes[0])! } : {}),
  };
}

export function screenPatch(event: NewsEvent, screening: Screen, now: Date): Partial<NewsEvent> {
  const needsDetail = needsDetailedAnalysis({ ...event, screening }) && withinDetailWindow(event, now);
  const companies = screening.companyImpacts!.map(c => c.companyName);
  return {
    screening, importance: 0, isImportant: false, relatedCompanies: companies,
    relatedBusinesses: companies, rawKeywordsMatched: companies,
    // Top-level impact fields are reserved for completed detailed analysis.
    companyImpacts: screening.companyImpacts!.map(c => ({ ...c, impact:'neutral', rationale:'상세 분석 대기' })),
    analysisStatus: needsDetail ? 'pending' : 'screened', skipReason: '', analysisError: '', analysisFailureCode:'',
    analysisDeferredReason: needsDetail ? '상세 분석 대기' : '',
  };
}

// Keep public reads free of inference and writes. While an old row awaits
// migration, use the same company identities as the next scheduled screening.
export function publicNewsEvent(raw: NewsEvent): NewsEvent {
  const event = projectEventAnalysisStatus(raw);
  if (event.analysisStatus === 'completed' || currentScreen(event)) return event;
  const reviewed = reviewedScreen(event);
  if (reviewed) return { ...event, ...screenPatch(event, reviewed, new Date()) };
  if (event.analysisStatus === 'skipped') return event;
  const targets = screeningCompanies(event);
  const names = targets.map(c => c.companyName);
  return {
    ...event, ...invalidatedScreenPatch(event), relatedCompanies: names, relatedBusinesses: names, rawKeywordsMatched: names,
    companyImpacts: targets.map(c => ({ ...c, impact:'neutral', rationale:'분석 대기' })),
    // A changed source or set of companies invalidates the previous verdict.
    screening: event.screening?.companyImpacts ? undefined : event.screening,
  };
}

// Reuse a legacy score only for the same evidence. Previously the whole
// source object was hashed, and the score alone said nothing about direction.
export function hasLegacyScore(e: NewsEvent): boolean {
  if (!e.screening || e.screening.companyImpacts) return false;
  return e.screening.evidenceKey === createHash('sha256').update(JSON.stringify([
    e.originalTitle || e.title, e.primarySource,
    (e.relatedSources || []).map(s => [s.url, s.title, s.snippet]),
  ])).digest('hex').slice(0,24);
}

export function screeningPrompt(events: NewsEvent[]) {
  return `Evaluate every input independently, keyed by exact article id. Score importance, not sentiment: 1 routine/minor, 2 commentary or unverified rumor, 3 meaningful incremental fact, 4 material business/financial change, 5 confirmed structural enterprise-value change. Source prestige alone is not importance.
For a single company give impact and reason for that company. For multiple companies give each company's impact and rationale in impacts keyed by its exact company ID, plus an overall reason for the score. With no companies, assess only the reported event, never assign a company.
positive = concrete benefit, negative = concrete disadvantage to business or valuation, neutral = no clear net effect, balanced or insufficient evidence. Consider opposing effects separately. Do not infer impact from score, wording, stock moves or mere mentions. Mark uncertain=true if context is missing. Write every reason and rationale as one specific Korean sentence (max 70 characters), explaining the effect using only supplied facts. No trading advice.
` +
    JSON.stringify(events.map(e => ({id:e.id, ...screeningInput(e)})));
}

export function needsDetailedAnalysis(event: NewsEvent): boolean {
  // 사용자 결정(2026-11-01): 간단 평가 4점 이상만 상세 분석(애매·키워드 기사는 간단 평가 결과만 표시)
  return !!event.screening && event.screening.score >= 4;
}

/** 상세 분석은 최근 7일 기사만 (오래된 기사는 간단 평가 결과만 표시) */
export const DETAIL_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
export function withinDetailWindow(event: NewsEvent, now: Date): boolean {
  return now.getTime() - (Date.parse(event.firstSeenAt) || 0) <= DETAIL_MAX_AGE_MS &&
    now.getTime() - getEffectiveEventTime(event).timestamp <= DETAIL_MAX_AGE_MS;
}

// Oldest waiting work gets a turn in each company; multi-company events are queued once.
export function fairAnalysisOrder(events: NewsEvent[], order: 'oldest' | 'newest' = 'oldest'): NewsEvent[] {
  const groups = new Map<string, NewsEvent[]>();
  const dir = order === 'newest' ? -1 : 1;
  for (const e of [...events].sort((a,b) =>
    dir * ((Date.parse(a.firstSeenAt) || 0) - (Date.parse(b.firstSeenAt) || 0)) ||
    (b.screening?.score || 0) - (a.screening?.score || 0) || a.id.localeCompare(b.id))) {
    const company = e.companyImpacts?.[0]?.companyId || e.relatedCompanies?.[0] || 'other';
    const queue = groups.get(company) || [];
    queue.push(e); groups.set(company, queue);
  }
  const result: NewsEvent[] = [];
  while ([...groups.values()].some(q => q.length)) {
    for (const queue of groups.values()) if (queue.length) result.push(queue.shift()!);
  }
  return result;
}

// 상세 분석 대기열: 간단 평가 점수가 높은 기사부터, 같은 점수 안에서는 기업별로 공평하게(오래된 순) 처리
export function priorityAnalysisOrder(events: NewsEvent[]): NewsEvent[] {
  const byScore = new Map<number, NewsEvent[]>();
  for (const e of events) {
    const score = e.screening?.score || 0;
    const list = byScore.get(score) || [];
    list.push(e);
    byScore.set(score, list);
  }
  return [...byScore.keys()].sort((a, b) => b - a).flatMap(score => fairAnalysisOrder(byScore.get(score)!));
}

const directions = ['positive', 'negative', 'neutral'] as const;
function validImpact(value: unknown): value is InvestmentImpact {
  return directions.some(direction => direction === value);
}
function validReason(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 240 && /[가-힣]/.test(value) &&
    !/분석 (?:대기|제외|실패)|https?:\/\//i.test(value);
}

export function parseScreeningBatch(text: string, events: NewsEvent[], now = new Date(), isolateInvalid = false): Map<string, Screen> {
  const result = JSON.parse(text);
  if (result.items && !Array.isArray(result.items) && typeof result.items === 'object') {
    result.items = Object.entries(result.items).map(([id, value]: [string, any]) => ({ ...value, id }));
  }
  if (!Array.isArray(result.items) || result.items.length > events.length ||
      (!isolateInvalid && result.items.length !== events.length)) throw new Error('screening_missing_results');
  const expected = new Map(events.map(e => [e.id,e]));
  const validated = new Map<string, Screen>();
  // A missing ID or a malformed verdict need not consume retries for its
  // peers. Reject unknown or repeated IDs before the caller writes anything.
  const seen = new Set<string>();
  for (const item of result.items) {
    const event = expected.get(item?.id);
    if (!event || seen.has(item.id)) throw new Error('screening_invalid_results');
    seen.add(item.id);
    const verdict = parseVerdict(item, event, now);
    if (verdict) validated.set(item.id, verdict);
    else if (!isolateInvalid) throw new Error('screening_invalid_results');
  }
  return validated;
}

function parseVerdict(item: any, event: NewsEvent, now: Date): Screen | undefined {
  if (!Number.isInteger(item.score) || item.score < 1 || item.score > 5 ||
      typeof item.uncertain !== 'boolean' || !validReason(item.reason)) return;
  const companies = screeningCompanies(event);
  const multi = companies.length > 1;
  if (multi ? (!item.impacts || Array.isArray(item.impacts) || Object.keys(item.impacts).length !== companies.length)
            : !validImpact(item.impact)) return;
  const companyImpacts: NonNullable<Screen['companyImpacts']> = [];
  for (const company of companies) {
    const verdict = multi ? item.impacts[company.companyId] : item;
    const rationale = multi ? verdict?.rationale : item.reason;
    if (!validImpact(verdict?.impact) || !validReason(rationale)) return;
    companyImpacts.push({ ...company, impact: verdict.impact, rationale: rationale.trim() });
  }
  const snippet = event.primarySource?.snippet || '';
  return {
    companyImpacts, ...(!companies.length ? { impact: item.impact } : {}),
    score: item.score, reason: item.reason.trim(), uncertain: item.uncertain || snippet.trim().length < 50,
    evidenceKey: screeningEvidenceKey(event), evaluatedAt: now.toISOString(),
  };
}

export function screeningResponseSchema(events: NewsEvent[]) {
  const impact = { type: Type.STRING, enum: [...directions] };
  const reason = { type: Type.STRING, maxLength: 240 };
  const verdict = { type: Type.OBJECT, properties: { impact, rationale: reason }, required: ['impact','rationale'] };
  const items = Object.fromEntries(events.map(e => {
    const ids = screeningCompanies(e).map(c => c.companyId);
    const properties = {
      score: { type: Type.INTEGER, enum: [1,2,3,4,5] }, reason, uncertain: { type: Type.BOOLEAN },
      ...(ids.length > 1 ? { impacts: { type: Type.OBJECT,
        properties: Object.fromEntries(ids.map(id => [id, verdict])), required: ids } } : { impact }),
    };
    return [e.id, { type: Type.OBJECT, properties, required: Object.keys(properties) }];
  }));
  return { type: Type.OBJECT, properties: { items: { type: Type.OBJECT,
    properties: items, required: events.map(e => e.id),
  } }, required: ['items'] };
}

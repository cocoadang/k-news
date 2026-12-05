import { createHash } from 'node:crypto';
import { Type } from '@google/genai';
import type { NewsEvent } from './types';

/** Short screening covers the whole eligible queue before any long analysis. */
export function screeningEvidenceKey(event: NewsEvent): string {
  return createHash('sha256').update(JSON.stringify([
    event.originalTitle || event.title, event.primarySource,
    (event.relatedSources || []).map(s => [s.url, s.title, s.snippet]),
  ])).digest('hex').slice(0, 24);
}

export function needsDetailedAnalysis(event: NewsEvent): boolean {
  // 사용자 결정(2026-11-01): 간단 평가 4점 이상만 상세 분석(애매·키워드 기사는 간단 평가 결과만 표시)
  return !!event.screening && event.screening.score >= 4;
}

/** 상세 분석은 최근 7일 기사만 (오래된 기사는 간단 평가 결과만 표시) */
export const DETAIL_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
export function withinDetailWindow(event: NewsEvent, now: Date): boolean {
  return now.getTime() - (Date.parse(event.firstSeenAt) || 0) <= DETAIL_MAX_AGE_MS;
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

export function parseScreeningBatch(text: string, events: NewsEvent[], now = new Date()): Map<string, NonNullable<NewsEvent['screening']>> {
  const result = JSON.parse(text);
  if (result.items && !Array.isArray(result.items) && typeof result.items === 'object') {
    result.items = Object.entries(result.items).map(([id, value]: [string, any]) => ({ ...value, id }));
  }
  if (!Array.isArray(result.items) || result.items.length !== events.length) throw new Error('screening_missing_results');
  const expected = new Map(events.map(e => [e.id,e]));
  const validated = new Map<string, NonNullable<NewsEvent['screening']>>();
  for (const item of result.items) {
    const event = expected.get(item.id);
    if (!event || validated.has(item.id) || !Number.isInteger(item.score) || item.score < 1 || item.score > 5 ||
        typeof item.uncertain !== 'boolean' || typeof item.reason !== 'string' || !item.reason.trim() || item.reason.length > 240) {
      throw new Error('screening_invalid_results');
    }
    const snippet = event.primarySource?.snippet || '';
    validated.set(item.id, {
      score: item.score, reason: item.reason, uncertain: item.uncertain || snippet.trim().length < 50,
      evidenceKey: screeningEvidenceKey(event), evaluatedAt: now.toISOString(),
    });
  }
  return validated;
}

export function screeningResponseSchema(events: NewsEvent[]) {
  return { type: Type.OBJECT, properties: { items: { type: Type.OBJECT,
    properties: Object.fromEntries(events.map(e => [e.id, { type: Type.OBJECT,
      properties: { score: { type: Type.INTEGER, enum: [1,2,3,4,5] },
        reason: { type: Type.STRING, maxLength: 240 }, uncertain: { type: Type.BOOLEAN } },
      required: ['score','reason','uncertain'] }])), required: events.map(e => e.id),
  } }, required: ['items'] };
}

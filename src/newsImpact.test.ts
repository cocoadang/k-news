import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EventCard } from './components/EventCard';
import { EventDetailModal } from './components/EventDetailModal';
import { newsCompanyImpacts, newsEvaluationStatus } from './newsImpact';
import type { NewsEvent } from './types';

const item = {
  title: '공급 계약 변경', category: '기타', analysisStatus: 'completed', importance: 4,
  primarySource: { name: 'News', url: 'https://example.org/story', publishedAt: '2026-12-20T20:00:00Z' },
  relatedCompanies: ['Alphabet', 'Google', 'NVIDIA', 'NASA'],
  companyImpacts: [
    { companyId: 'googl', companyName: 'Alphabet (Google)', ticker: 'GOOGL', impact: 'positive', rationale: '비용 절감' },
    { companyId: 'nvda', companyName: 'NVIDIA', ticker: 'NVDA', impact: 'negative', rationale: '판매량 감소' },
    { companyId: 'msft', companyName: 'Microsoft', impact: 'neutral', rationale: '공급 조건 유지' },
  ],
} as NewsEvent;
const card = (event: NewsEvent) => renderToStaticMarkup(createElement(EventCard, { event, onOpenDetail() {} }));
const detail = (event: NewsEvent) => renderToStaticMarkup(createElement(EventDetailModal, { event, onClose() {} }));

test('news cards pair each assessed company with its own direction and the dialog keeps the reasons', () => {
  const html = card(item);
  assert.match(html, /aria-label="Google 호재 · NVIDIA 악재 · Microsoft 중립 · NASA · 공급 계약 변경 · 자세히"/);
  assert.doesNotMatch(html, /Alphabet|NASA (호재|악재|중립)/);
  assert.match(detail(item), /Google \(GOOGL\).*호재.*비용 절감.*NVIDIA \(NVDA\).*악재.*판매량 감소.*Microsoft.*중립.*공급 조건 유지/s);
  assert.deepEqual(newsCompanyImpacts(item, 'en').map(row => row.label), ['Positive', 'Negative', 'Neutral']);
});

test('scores, in-progress values and placeholder rows cannot produce a company signal', () => {
  const placeholder = { ...item.companyImpacts[2], rationale: 'Gemini AI 분석 대기' };
  for (const analysisStatus of ['screened', 'pending', 'skipped', 'failed'] as const) {
    const event = { ...item, analysisStatus, companyImpacts: [...item.companyImpacts, placeholder] };
    assert.doesNotMatch(card(event) + detail(event), /호재|악재|중립|분석 대기/);
  }
  assert.deepEqual(newsCompanyImpacts({ ...item, companyImpacts: [placeholder] }, 'ko'), []);
  assert.deepEqual(newsCompanyImpacts({ ...item, importance: 0 }, 'ko'), []);
  assert.deepEqual(newsCompanyImpacts({ ...item, impact: 'negative', companyImpacts: [] }, 'ko'), []);
});

const screened = {
  ...item, analysisStatus: 'screened', importance: 0, relatedCompanies: ['NVIDIA'],
  companyImpacts: [{ ...item.companyImpacts[1], impact: 'neutral', rationale: 'Gemini AI 분석 대기' }],
  impactRationale: 'AI 분석 대기', summaryBulletPoints: ['판매량 감소'],
  screening: {
    score: 3, uncertain: false, reason: '간단 평가 근거', evidenceKey: 'key', evaluatedAt: '2026-12-21T04:00:00Z',
    companyImpacts: [item.companyImpacts[1]],
  },
} satisfies NewsEvent;

test('a pending NVIDIA article has a visible status and keeps its real verdict when it arrives', () => {
  const event = { ...screened, analysisStatus: 'pending' as const, screening: undefined, summaryBulletPoints: [] };
  assert.equal(newsEvaluationStatus(event, 'en'), 'Assessment pending');
  assert.match(card(event), /aria-label="NVIDIA · 평가 중 ·/);
  for (const html of [card(event), detail(event)]) {
    assert.match(html, />평가 중</);
    assert.doesNotMatch(html, /호재|악재|중립|분석 대기/);
  }
  assert.match(card({ ...event, analysisStatus: 'screened' }), /평가 중/);
  for (const analysisStatus of ['failed', 'skipped', 'completed'] as const) {
    assert.doesNotMatch(card({ ...event, analysisStatus }), /평가 중/);
  }
  for (const analysisStatus of ['pending', 'screened', 'failed'] as const) {
    const ready = { ...screened, analysisStatus };
    assert.doesNotMatch(card(ready) + detail(ready), /평가 중|평가 실패/);
    assert.match(card(ready), /NVIDIA 악재/);
  }
});

test('screened verdict and rationale stay visible during detail processing and are never inferred from score', () => {
  for (const analysisStatus of ['screened', 'pending', 'failed'] as const) {
    const event = { ...screened, analysisStatus };
    const html = card(event);
    assert.match(html, /NVIDIA 악재/);
    assert.match(html, /판매량 감소/);
    const dialog = detail(event);
    assert.match(dialog, /기업별 영향.*NVIDIA.*악재.*판매량 감소.*간단 평가 3★/s);
    assert.equal(dialog.match(/판매량 감소/g)?.length, 1);
    assert.doesNotMatch(html + dialog, /중립|분석 대기|간단 평가 근거/);
  }
  assert.deepEqual(newsCompanyImpacts({ ...screened, analysisStatus: 'skipped' }, 'ko'), []);
  assert.deepEqual(newsCompanyImpacts({ ...screened, screening: { ...screened.screening, companyImpacts: undefined } }, 'ko'), []);
});

test('detailed judgments override only their own company and shared reasons appear once', () => {
  const event = {
    ...item, relatedCompanies: ['NVIDIA', 'Google'], companyImpacts: [item.companyImpacts[0]],
    screening: { ...screened.screening, companyImpacts: [
      { ...item.companyImpacts[0], impact: 'negative', rationale: '이전 판단' },
      { ...item.companyImpacts[1], rationale: '비용 절감' }, item.companyImpacts[2],
    ] },
    whyItMatters: '비용 절감',
  } satisfies NewsEvent;
  assert.deepEqual(newsCompanyImpacts(event, 'en').map(row => [row.name, row.label]),
    [['Google', 'Positive'], ['NVIDIA', 'Negative']]);
  for (const html of [card(event), detail(event)]) {
    assert.equal(html.match(/비용 절감/g)?.length, 1);
    assert.doesNotMatch(html, /Microsoft|이전 판단|간단 평가/);
  }
  assert.match(detail(event), /중요도 4★/);
});

test('an explicit article-level screen is only displayed for news without a matched company', () => {
  const screening = { ...screened.screening, impact: 'neutral', companyImpacts: [], reason: '영향이 제한적입니다.' } satisfies NewsEvent['screening'];
  const event = { ...screened, screening, companyImpacts: [], relatedCompanies: [] } satisfies NewsEvent;
  assert.match(card(event), /기사 중립.*영향이 제한적입니다/s);
  assert.match(detail(event), /영향 평가.*기사.*중립.*영향이 제한적입니다/s);
  assert.equal(newsCompanyImpacts(event, 'en')[0].name, 'Article');
  for (const association of [{ relatedCompanies: ['NVIDIA'] }, { companyImpacts: screened.companyImpacts },
    { primaryCompanyId: 'nvda' }, { matchedCompanyIds: ['nvda'] }]) {
    assert.deepEqual(newsCompanyImpacts({ ...event, ...association }, 'ko'), []);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EventCard } from './components/EventCard';
import { EventDetailModal } from './components/EventDetailModal';
import { newsCompanyImpacts } from './newsImpact';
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

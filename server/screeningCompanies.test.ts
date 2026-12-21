import './testing/isolatedDatabase.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeArticleWithGemini, createUnanalyzedEvent } from './articleAnalysis';
import { INITIAL_COMPANIES } from './companyProfiles';
import { db } from './db';
import { screeningCompanies } from './screeningCompanies';
import type { NewsEvent, RawArticle } from './types';

function article(title: string, snippet = ''): RawArticle {
  const date = new Date().toISOString();
  return { title, snippet, source: 'Reuters', id: 'test', firstSeenAt: date, publishedAt: date, link: 'https://example.org/test' };
}

const legacy = (title: string, snippet = '') => ({
  originalTitle: title, primarySource: { snippet }, relatedCompanies: ['SpaceX'],
  companyImpacts: [{ companyId: 'spacex', companyName: 'SpaceX', ticker: 'SPACEX', impact: 'neutral', rationale: 'Gemini AI 분석 대기' }],
} as NewsEvent);

test('legacy placeholders do not override the article or become evidence', () => {
  const item = legacy('Anthropic and Apple', 'Amazon, AWS, Broadcom, Meta, 구글, 엔비디아, 테슬라, 마이크로소프트');
  const targets = screeningCompanies(item);
  assert.deepEqual(targets.map(c => c.companyId), ['aapl','amzn','ant','avgo','googl','meta','msft','nvda','tsla']);
  assert.deepEqual(screeningCompanies(legacy('Output forecasts')), []);
  assert.deepEqual(screeningCompanies(legacy('Starlink service expands')), [{companyId:'spacex',companyName:'SpaceX',ticker:'SPCX'}]);
  const stored = { ...item, relatedCompanies: targets.map(c => c.companyName),
    companyImpacts: targets.map(c => ({ ...c, impact: 'neutral' as const, rationale: '예시' })) };
  assert.deepEqual(screeningCompanies(stored), targets);
});

test('product names, explicit feed IDs and custom company profiles survive storage', t => {
  const custom = { ...INITIAL_COMPANIES[0], id: 'company-custom', name: 'Example Labs', ticker: 'EX' };
  t.mock.method(db, 'getCompanies', () => [...INITIAL_COMPANIES, custom]);
  const item = createUnanalyzedEvent({ ...article('iPhone and Claude', 'VMware / Waymo'),
    matchedCompanyIds: ['company-custom', 'unknown', 'spacex', 'aapl', 'aapl'] });
  assert.deepEqual(item.matchedCompanyIds, ['aapl', 'company-custom', 'spacex']);
  const targets = screeningCompanies(JSON.parse(JSON.stringify(item)));
  assert.deepEqual(targets.map(c => c.companyId), ['aapl', 'ant', 'avgo', 'company-custom', 'googl', 'spacex']);
  assert.deepEqual(targets[3], {companyId:'company-custom',companyName:'Example Labs',ticker:'EX'});
  assert.deepEqual(createUnanalyzedEvent(article('Market commentary')).relatedCompanies, []);
});

test('detailed analysis never manufactures a SpaceX or neutral verdict for invalid data', async t => {
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-key';
  t.after(() => {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  });
  const output = { impact: 'positive', relatedCompanies: [], companyImpacts: [] as object[] };
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    status: 'completed', usage: { input_tokens: 2, output_tokens: 5 },
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(output) }] }],
  }));
  const empty = await analyzeArticleWithGemini(article('Market commentary'));
  assert.equal(empty.analysisStatus, 'completed');
  assert.deepEqual(empty.relatedCompanies, []);
  assert.deepEqual(empty.companyImpacts, []);
  output.companyImpacts = [{ companyId: 'aapl', companyName: 'Apple', impact: 'unrated', rationale: 'unknown' }];
  const invalid = await analyzeArticleWithGemini(article('Apple announces results'));
  assert.equal(invalid.analysisFailureCode, 'invalid_json_response');
  assert.notEqual(invalid.analysisStatus, 'completed');
});

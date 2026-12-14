import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessStatementStance, sortStatementTimeline } from './statementStance.mjs';

const source = readFileSync(new URL('./InvestorHistory.tsx', import.meta.url), 'utf8');
const timeline = readFileSync(new URL('./CeoTimelineCandidate.tsx', import.meta.url), 'utf8');

test('the shared rating comes from the latest timeline row, with reviewed ratings tied to the exact evidence', () => {
  assert.match(source, /const leopoldAssessment: Stance = \{\s*level: 2,\s*scope: \['AI 기술·산업 전망'/);
  assert.match(source, /evidence\?\.date === entry\.date && evidence\.url === entry\.url && evidence\.text\[1\] === entry\.text\[1\]/);
  assert.match(timeline, /const latest = entries\[0\]/);
  assert.match(timeline, /reviewedStanceForEntry\(scopeKey, sourced\)/);
  assert.match(timeline, /<MarketStance stance=\{stance\} date=\{latest.date\}/);
  assert.doesNotMatch(source, /isLeopold|긍정 · 연구·생산성|부정 · 일자리·AI 통제 위험/);
});

test('the timeline uses the newest dated, timed statement before earlier or undated entries', () => {
  const rows = sortStatementTimeline([
    { id: 'undated', date: null },
    { id: 'earlier-today', date: '2026-12-14', publishedAt: '2026-12-14T01:00:00Z' },
    { id: 'yesterday', date: '2026-12-13', publishedAt: '2026-12-13T23:00:00Z' },
    { id: 'date-only', date: '2026-12-14' },
    { id: 'latest', date: '2026-12-14', publishedAt: '2026-12-14T04:00:00Z' },
  ]);
  assert.deepEqual(rows.map(row => row.id), ['latest', 'earlier-today', 'date-only', 'yesterday', 'undated']);
});

test('only a directional claim on a relevant subject receives a score', () => {
  const evaluate = (original, translation) => assessStatementStance({ original, translation }).level;
  assert.equal(evaluate('Nvidia’s revenue grew 18% and demand remains strong.'), 1);
  assert.equal(evaluate('회사는 다음 분기 매출 하향을 예상했습니다.'), -1);
  assert.equal(evaluate('Stocks have upside potential, but the downside risk is meaningful.'), 0);
  assert.equal(evaluate('The economy is hard to predict, so I favor capital preservation.'), 0);
  assert.equal(evaluate('Great to meet the CEO today!'), null);
  assert.equal(evaluate('I never said Nvidia had strong demand.', '엔비디아 수요는 견조했습니다.'), null);
  assert.equal(evaluate('Nvidia expects weak demand.', '엔비디아 수요가 늘었다고 밝혔습니다.'), null);
  assert.equal(evaluate('Tesla Christmas/Holiday Update https://t.co/example'), null);
  assert.equal(evaluate('We’re starting to see AI safety bills. It’s too early for us to take a position.'), 0);
  assert.equal(evaluate('6.3 Astra can create complex software systems.'), 1);
});

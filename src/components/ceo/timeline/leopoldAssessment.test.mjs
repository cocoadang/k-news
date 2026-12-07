import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./InvestorHistory.tsx', import.meta.url), 'utf8');

test('Leopold keeps his scoped rating and shares the normal CEO meter without extra notes', () => {
  assert.match(source, /const leopoldAssessment: Stance = \{\s*level: 2,\s*scope: \['AI 기술·산업 전망'/);
  assert.match(source, /\[leopoldId\]: leopoldAssessment/);
  assert.match(source, /<p className="tl-stance-line"><strong>\{label\}<\/strong><\/p>/);
  assert.match(source, /role="meter" aria-label=\{.*stance.scope/);
  assert.doesNotMatch(source, /isLeopold|긍정 · 연구·생산성|부정 · 일자리·AI 통제 위험/);
});

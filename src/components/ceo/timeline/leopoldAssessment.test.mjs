import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./InvestorHistory.tsx', import.meta.url), 'utf8');

test('Leopold has a scoped five-step rating with separately linked upside and downside', () => {
  assert.match(source, /const leopoldAssessment: Stance = \{\s*level: 2,\s*scope: \['AI 기술·산업 전망'/);
  assert.match(source, /\[leopoldId\]: leopoldAssessment/);
  assert.match(source, /isLeopold && <div[\s\S]*긍정 · 연구·생산성[\s\S]*부정 · 일자리·AI 통제 위험/);
  assert.match(source, /href=\{leopoldInterview\}/);
  assert.match(source, /href=\{leopoldAlignment\}/);
  assert.match(source, /미국 증시 전체나 개별 종목의 수익률 평가는 아닙니다/);
});

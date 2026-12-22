import test from 'node:test';
import assert from 'node:assert/strict';
import type { Firestore } from '@google-cloud/firestore';
import { withNewsBudget } from './newsAnalysisBudget';
import type { ScheduledEvaluation } from './collectionSchedule';

const windowKey = '2026-12-22-13';
const news = { kind: 'news', key: '2026-12-22-news-13', report: false, windowKey } as const;
const extra = { kind: 'extra', windowKey } as const;
const later = { kind: 'analysis', windowKey } as const;

function harness() {
  const docs = new Map<string, any>();
  const reports: any[] = [];
  const grants: number[] = [];
  let now = 1;
  const fs = {
    collection(name: string) {
      assert.equal(name, 'newsAnalysisWindows');
      return { doc: (key: string) => key };
    },
    async runTransaction(fn: (tx: any) => Promise<any>) {
      return fn({
        get: async (key: string) => ({ data: () => structuredClone(docs.get(key)) }),
        set: (key: string, data: any) => docs.set(key, structuredClone(data)),
      });
    },
  } as unknown as Firestore;
  const run = (slot: ScheduledEvaluation, tokens: number, fail = false) => withNewsBudget(fs, slot, async grant => {
    grants.push(grant);
    if (fail) throw new Error('interrupted');
    return { accountedTokens: tokens, actualTokens: tokens, estimatedCalls: 0, screened: 0, reused: 0,
      detailed: 0, failed: 0, unassessed: 0, awaitingDetail: 0, storageFailures: 0,
      eligible: 17, excluded: 2, screeningCalls: 1, detailedCalls: 0,
      screeningOnly: slot.kind === 'extra', isRateLimited: false, timeBudgetExceeded: false,
      apiErrors: 0, invalidResponses: 0,
      screeningStopReason: 'completed', detailStopReason: 'no_pending', completedEventIds: ['sensitive'] };
  }, info => reports.push(info), () => now);
  return { run, docs, grants, reports, advance: (ms: number) => { now += ms; } };
}

test('three same-window polls use the actual shared remainder and keep room for details', async () => {
  const { run, docs, grants, reports } = harness();
  await run(news, 54_000);
  await run(extra, 40_000);
  await run(later, 26_000);
  assert.deepEqual(grants, [60_000, 46_000, 26_000]);
  assert.equal(reports.at(-1).remaining, 0);
  assert.equal(reports.at(-1).used, 120_000);
  assert.doesNotMatch(JSON.stringify(docs.get(windowKey)), /sensitive/);
  const receipt = docs.get(windowKey).runs.extra.usage;
  assert.equal(receipt.screeningOnly, true);
  assert.equal(receipt.screeningCalls, 1);
  assert.equal(receipt.eligible, 17);
  assert.equal(receipt.isRateLimited, false);
  assert.equal(receipt.invalidResponses, 0);
  await run({ ...news, windowKey: '2026-12-22-19' }, 0);
  assert.equal(grants.at(-1), 60_000);
  assert.equal(reports.at(-1).remaining, 120_000);
});

test('duplicate and overlapping invocations do not evaluate twice', async () => {
  const { run, grants, reports, docs, advance } = harness();
  await run(news, 11_000);
  assert.equal(await run(news, 11_000), null);
  assert.equal(reports.at(-1).status, 'duplicate');
  docs.get(windowKey).runs.news.status = 'running';
  assert.equal(await run(extra, 1), null);
  assert.equal(reports.at(-1).status, 'busy');
  advance(300_001);
  await run(extra, 0);
  assert.deepEqual(grants, [60_000, 40_000]);
  assert.equal(reports.at(-1).used, 60_000);
});

test('an interrupted request keeps the reservation and a consumed window stops before calling AI', async () => {
  const { run, grants, reports } = harness();
  await assert.rejects(run(news, 0, true), /interrupted/);
  assert.equal(reports.at(-1).status, 'failed');
  await run(extra, 60_001);
  assert.equal(await run(later, 1), null);
  assert.equal(reports.at(-1).status, 'budget_exhausted');
  assert.equal(reports.at(-1).used, 120_001);
  assert.deepEqual(grants, [60_000, 40_000]);
});

test('mid-window activation preserves the previous poll allowance; no work releases the grant', async () => {
  const { run, grants } = harness();
  await run(extra, 0);
  await run(later, 0);
  assert.deepEqual(grants, [40_000, 60_000]);
  const active = harness();
  await active.run(extra, 32_000);
  await active.run(later, 28_000);
  assert.deepEqual(active.grants, [40_000, 28_000]);
});

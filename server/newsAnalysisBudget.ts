import type { Firestore } from '@google-cloud/firestore';
import type { ScheduledEvaluation } from './collectionSchedule';

export const WINDOW_LIMIT = 120_000;
export const RUN_LIMIT = 60_000;
const DETAIL_HEADROOM = 20_000;
type Phase = ScheduledEvaluation['kind'];
type Usage = {
  accountedTokens: number; actualTokens: number; estimatedCalls: number;
  screened: number; reused: number; detailed: number; failed: number;
  unassessed: number; awaitingDetail: number; storageFailures: number;
  screeningStopReason: string; detailStopReason: string;
  eligible: number; excluded: number; screeningCalls: number; detailedCalls: number;
  screeningOnly: boolean; isRateLimited: boolean; timeBudgetExceeded: boolean;
  apiErrors: number; invalidResponses: number;
};
type Run = {
  status: 'running' | 'completed' | 'failed';
  startedAt: number; reserved: number; finishedAt?: number;
  usage?: Usage;
};
type Window = Partial<Record<Phase, Run>>;
type Decision = 'duplicate' | 'busy' | 'budget_exhausted' | 'completed' | 'failed';
type Report = {
  slot: Phase; status: Decision; windowKey: string;
  limit: number; used: number; remaining: number; reserved: number;
};

// Pending and interrupted attempts keep the full reservation. A completed run
// releases only the unused portion. Count overages even if a provider returns
// more tokens than were estimated at request time.
function consumed(runs: Window): number {
  return Object.values(runs).reduce((sum, run) => sum +
    (run.status === 'completed' && run.usage ? run.usage.accountedTokens : run.reserved), 0);
}

export async function withNewsBudget<T extends Usage>(
  store: Firestore, slot: ScheduledEvaluation,
  evaluate: (budget: number) => Promise<T>,
  report: (info: Report) => void,
  clock = Date.now,
): Promise<T | null> {
  const { windowKey, kind } = slot;
  const ref = store.collection('newsAnalysisWindows').doc(windowKey);
  const startedAt = clock();
  const snapshot = (runs: Window, status: Decision, reserved = 0): Report => {
    const used = consumed(runs);
    return { slot: kind, status, windowKey, limit: WINDOW_LIMIT, used, reserved,
      remaining: Math.max(0, WINDOW_LIMIT - used) };
  };
  // Hold the reservation before any model request. Re-delivered scheduler
  // requests and other Cloud Run instances see the same slot and allowance.
  const claim = await store.runTransaction(async tx => {
    const runs: Window = (await tx.get(ref)).data()?.runs ?? {};
    if (runs[kind]) return snapshot(runs, 'duplicate');
    if (Object.values(runs).some(run => run.status === 'running' && startedAt - run.startedAt < 300_000))
      return snapshot(runs, 'busy');
    // A deployment or delayed first poll can leave a window without a receipt.
    // Allow for a full legacy news run and keep capacity for detail/alerts.
    const held = (kind !== 'news' && !runs.news ? RUN_LIMIT : 0) +
      (kind === 'extra' && !runs.analysis ? DETAIL_HEADROOM : 0);
    const reserved = Math.min(RUN_LIMIT, WINDOW_LIMIT - consumed(runs) - held);
    if (reserved <= 0) return snapshot(runs, 'budget_exhausted');
    runs[kind] = { status: 'running', startedAt, reserved };
    tx.set(ref, { windowKey, limit: WINDOW_LIMIT, runs });
    return reserved;
  });
  if (typeof claim !== 'number') {
    report(claim);
    return null;
  }

  const finish = async (usage?: Usage) => {
    const info = await store.runTransaction(async tx => {
      const runs: Window = (await tx.get(ref)).data()?.runs ?? {};
      const run = runs[kind];
      if (!run || run.startedAt !== startedAt || run.status !== 'running')
        throw new Error('Missing news analysis reservation');
      const status = usage ? 'completed' : 'failed';
      runs[kind] = { ...run, status, finishedAt: clock(), ...(usage ? { usage } : {}) };
      tx.set(ref, { windowKey, limit: WINDOW_LIMIT, runs });
      return snapshot(runs, status, claim);
    });
    report(info);
  };
  let result: T;
  try {
    result = await evaluate(claim);
    if (!Number.isSafeInteger(result.accountedTokens) || result.accountedTokens < 0)
      throw new Error('Invalid news analysis usage');
  } catch (error) {
    await finish();
    throw error;
  }
  // Keep aggregate counts only. Never store article text, IDs or API errors here.
  const { accountedTokens, actualTokens, estimatedCalls, screened, reused, detailed,
    failed, unassessed, awaitingDetail, storageFailures, screeningStopReason, detailStopReason,
    eligible, excluded, screeningCalls, detailedCalls, screeningOnly, isRateLimited,
    timeBudgetExceeded, apiErrors, invalidResponses } = result;
  await finish({ accountedTokens, actualTokens, estimatedCalls, screened, reused, detailed,
    failed, unassessed, awaitingDetail, storageFailures, screeningStopReason, detailStopReason,
    eligible, excluded, screeningCalls, detailedCalls, screeningOnly, isRateLimited,
    timeBudgetExceeded, apiErrors, invalidResponses });
  return result;
}

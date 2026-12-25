const seoulTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export type ScheduledEvaluation =
  | { kind: 'news'; key: string; windowKey: string; report: boolean }
  | { kind: 'extra' | 'analysis'; windowKey: string };
export type CollectionSlot =
  | { kind: 'legacy' | 'skip' }
  | { kind: 'ceo'; key: string; report: boolean }
  | ScheduledEvaluation;

// The existing job can switch from the old :00 scheduler without a rollout race.
// Production cron: 5,25 1-22/3 * * * (Asia/Seoul).
export function getCollectionSlot(scheduledAt: string | undefined, now = Date.now()): CollectionSlot {
  if (!scheduledAt) return { kind: 'legacy' };
  const timestamp = Date.parse(scheduledAt);
  if (!Number.isFinite(timestamp)) return { kind: 'skip' };
  const parts = Object.fromEntries(seoulTime.formatToParts(timestamp).map(({type, value}) => [type, value]));
  if (parts.minute === '00') return { kind: 'legacy' };

  const hour = Number(parts.hour);
  const phase = hour % 6;
  if (timestamp > now + 60_000 || now - timestamp >= 3 * 60 * 60_000 || (phase !== 1 && phase !== 4)) {
    return { kind: 'skip' };
  }
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  const windowKey = `${day}-${String(phase === 4 ? hour - 3 : hour).padStart(2, '0')}`;
  if (parts.minute === '05') {
    if (phase === 4) return { kind: 'analysis', windowKey };
    return { kind: 'news', key: `${day}-news-${parts.hour}`, windowKey, report: hour === 7 };
  }
  if (parts.minute === '25') {
    if (phase === 4) return { kind: 'ceo', key: `${day}-ceo-${parts.hour}`, report: false };
    // A late catch-up must not race the following analysis-only slot.
    if (now - timestamp >= 160 * 60_000) return { kind: 'skip' };
    return { kind: 'extra', windowKey };
  }
  return { kind: 'skip' };
}

// Cloud Run's scheduler is always external, even if a stale environment switch
// accidentally requests the local interval. Explicit local opt-in still works.
export function internalSchedulerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !env.K_SERVICE && env.ENABLE_INTERNAL_SCHEDULER === 'true';
}

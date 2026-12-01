const seoulTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export type CollectionSlot =
  | { kind: 'legacy' | 'skip' | 'analysis' }
  | { kind: 'news' | 'ceo'; key: string; report: boolean };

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
  if (parts.minute === '05' && phase === 4) return { kind: 'analysis' };
  const kind = parts.minute === '05' ? 'news' : parts.minute === '25' && phase === 4 ? 'ceo' : null;
  if (!kind) return { kind: 'skip' };
  return {
    kind,
    key: `${parts.year}-${parts.month}-${parts.day}-${kind}-${parts.hour}`,
    report: kind === 'news' && hour === 7,
  };
}

// Same public document as useStrategyData. Its asOf is a US trading date, not a live quote.
const liveUrl = 'https://firestore.googleapis.com/v1/projects/busan-redevelopment/databases/(default)/documents/kswealth_public/strategy';
const nyDay = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});

export function strategySentiment(doc: any, now = Date.now()) {
  const raw = doc?.fields?.payload?.stringValue;
  if (typeof raw !== 'string' || raw.length > 500000) return null;
  let live;
  try { live = JSON.parse(raw); } catch { return null; }
  const date = live?.asOf, fg = live?.market?.fearGreed;
  if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date) || new Date(date).toJSON()?.slice(0,10) !== date ||
      !Number.isFinite(fg?.score) || fg.score < 0 || fg.score > 100 || live.market.stale === true) return null;
  const age = Date.parse(nyDay.format(now)) - Date.parse(date);
  if (age < 0 || age > 7*86400000) return null;
  return {provider:'KS Wealth' as const, stored:true, value:fg.score, asOf:date,
    label: typeof fg.label === 'string' ? fg.label.slice(0,40) : ''};
}

export async function fetchStrategySentiment() {
  const res = await fetch(liveUrl, {signal:AbortSignal.timeout(4000),redirect:'error',credentials:'omit'});
  if (!res.ok) return null;
  return strategySentiment(await res.json());
}

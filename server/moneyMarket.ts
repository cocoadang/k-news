import { seriesPages } from '../shared/systemObservations';
type Observation = { date: string; value: number };

// ICI lists the most recent weeks in reverse order, interspersed with a $ Change column.
function weeklyTotals(html: string, cutoff: string) {
  // The release can contain nonbreaking spaces between heading elements.
  const table = html.replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').match(/Assets of Money Market Funds(?:<[^>]+>|\s)*Billions of dollars[\s\S]*?<table\b[^>]*>([\s\S]*?)<\/table>/i)?.[1];
  if (!table) throw new Error('Missing ICI money market table in billions of dollars');
  const rows = Array.from(table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi), row =>
    Array.from(row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi), cell =>
      cell[1].replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;/gi, ' ').trim()));
  const [header] = rows;
  const totals = rows.filter(row => /^Total$/i.test(row[0]));
  if (totals.length !== 1) throw new Error('Ambiguous ICI money market totals');
  const [total] = totals;
  if (!total || total.length !== header.length) throw new Error('Missing ICI money market totals');

  const observations: Observation[] = [];
  for (const [index, label] of header.entries()) {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(label);
    if (!match) continue;
    const [, month, day, year] = match;
    const date = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
    if (new Date(date).toJSON()?.slice(0, 10) !== date) throw new Error('Invalid ICI observation date');
    if (date > cutoff) continue;
    const raw = total[index];
    const value = Number(raw.replaceAll(',', ''));
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw) || !Number.isFinite(value) || value <= 0) {
      throw new Error('Invalid ICI money market total');
    }
    observations.push({ date, value });
  }
  observations.sort((a, b) => a.date.localeCompare(b.date));
  if (observations.length < 2 || observations.some((point, i) => i > 0 &&
    Date.parse(point.date) - Date.parse(observations[i - 1].date) !== 7 * 86_400_000)) {
    throw new Error('Missing consecutive ICI weekly totals');
  }
  return observations;
}

export async function recentMoneyMarket(collectedAt: string): Promise<Observation[]> {
  const response = await fetch(seriesPages.ICI, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('ICI returned HTTP ' + response.status);
  return weeklyTotals(await response.text(), collectedAt.slice(0, 10));
}

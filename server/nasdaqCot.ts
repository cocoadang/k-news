export const NASDAQ_COT_SOURCE = 'https://publicreportinghub.cftc.gov/d/gpe5-46if';
const endpoint = 'https://publicreporting.cftc.gov/resource/gpe5-46if.json';
const code = '209742';
const dateKey = 'report_date_as_yyyy_mm_dd';
const fields = ['asset_mgr_positions_long', 'asset_mgr_positions_short', 'lev_money_positions_long', 'lev_money_positions_short'] as const;
const position = (long: number, short: number) => ({ long, short, net: long - short });

export function parseNasdaqCot(raw: unknown) {
  if (!Array.isArray(raw)) throw new Error('CFTC response is not an array');
  const dates = new Set<string>();
  const rows = raw.map(row => {
    if (row?.cftc_contract_market_code !== code || row?.futonly_or_combined !== 'FutOnly') throw new Error('Unexpected CFTC contract or report');
    const date = typeof row[dateKey] === 'string' ? row[dateKey].split('T')[0] : '';
    const time = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date || dates.has(date)) throw new Error('Invalid or duplicate report date');
    dates.add(date);
    const values = fields.map(field => {
      const value: unknown = row[field];
      if (!((typeof value === 'string' && /^\d+$/.test(value)) || typeof value === 'number') || !Number.isSafeInteger(Number(value)) || Number(value) < 0) throw new Error('Missing or invalid position count');
      return Number(value);
    });
    return { date, assetManagers: position(values[0], values[1]), leveragedFunds: position(values[2], values[3]) };
  }).sort((a, b) => b.date.localeCompare(a.date));
  if (rows.length < 2) throw new Error('Missing current or prior CFTC position');
  const [latest, prior] = rows;
  const start = new Date(latest.date + 'T00:00:00Z');
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  return { source: NASDAQ_COT_SOURCE, contractCode: code, latest, prior,
    change: { assetManagers: latest.assetManagers.net - prior.assetManagers.net, leveragedFunds: latest.leveragedFunds.net - prior.leveragedFunds.net },
    history: rows.filter(row => row.date >= start.toISOString().slice(0, 10)).reverse() };
}

export async function fetchNasdaqCot() {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    cftc_contract_market_code: code,
    '$select': ['cftc_contract_market_code', 'futonly_or_combined', dateKey, ...fields].join(','),
    '$order': dateKey + ' DESC', '$limit': '70',
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error('Official CFTC data unavailable');
  return parseNasdaqCot(await response.json());
}

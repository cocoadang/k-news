export const NASDAQ_COT_SOURCE = 'https://publicreportinghub.cftc.gov/d/gpe5-46if';
const endpoint = 'https://publicreporting.cftc.gov/resource/gpe5-46if.json';
const code = '209742';
const dateKey = 'report_date_as_yyyy_mm_dd';
const fields = ['asset_mgr_positions_long', 'asset_mgr_positions_short', 'lev_money_positions_long', 'lev_money_positions_short'] as const;
const reportDate = (value: unknown) => {
  const date = typeof value === 'string' ? value.split('T')[0] : '';
  const time = Date.parse(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) throw new Error('Invalid report date');
  return date;
};
const yearStart = (date: string) => {
  const start = new Date(date + 'T00:00:00Z');
  const month = start.getUTCMonth();
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  if (start.getUTCMonth() !== month) start.setUTCDate(0);
  return start.toISOString().slice(0, 10);
};
const position = (long: number, short: number) => ({ long, short, net: long - short });

export function parseNasdaqCot(raw: unknown) {
  if (!Array.isArray(raw)) throw new Error('CFTC response is not an array');
  const dates = new Set<string>();
  const rows = raw.map(row => {
    if (row?.cftc_contract_market_code !== code || row?.futonly_or_combined !== 'FutOnly') throw new Error('Unexpected CFTC contract or report');
    const date = reportDate(row[dateKey]);
    if (dates.has(date)) throw new Error('Duplicate report date');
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
  return { source: NASDAQ_COT_SOURCE, contractCode: code, latest, prior,
    change: { assetManagers: latest.assetManagers.net - prior.assetManagers.net, leveragedFunds: latest.leveragedFunds.net - prior.leveragedFunds.net },
    history: rows.filter(row => row.date >= yearStart(latest.date)).reverse() };
}

export async function fetchNasdaqCot() {
  const signal = AbortSignal.timeout(12000);
  const get = async (params: Record<string, string>) => {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({
      cftc_contract_market_code: code, futonly_or_combined: 'FutOnly',
      '$order': dateKey + ' DESC', ...params,
    }).toString();
    const response = await fetch(url, { signal, headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error('Official CFTC data unavailable');
    return await response.json() as unknown;
  };
  const head = await get({ '$select': dateKey, '$limit': '1' });
  if (!Array.isArray(head) || head.length !== 1) throw new Error('Missing latest CFTC date');
  const latest = reportDate(head[0]?.[dateKey]);
  const start = yearStart(latest);
  // Filter at the source, then check its size before parsing; never silently truncate history.
  const raw = await get({
    '$select': ['cftc_contract_market_code', 'futonly_or_combined', dateKey, ...fields].join(','),
    '$where': `${dateKey} between '${start}T00:00:00.000' and '${latest}T00:00:00.000'`,
    '$limit': '500',
  });
  if (!Array.isArray(raw) || raw.length >= 500) throw new Error('Incomplete CFTC annual series');
  const result = parseNasdaqCot(raw);
  if (result.latest.date !== latest) throw new Error('CFTC data changed during lookup');
  return result;
}

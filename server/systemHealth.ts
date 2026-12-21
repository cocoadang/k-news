import { recentTreasuryCapital } from './treasuryCapital';
import { recentMoneyMarket } from './moneyMarket';
import { seriesPages, verifiedOn, verifiedSeries } from '../shared/systemObservations';

const economies = ['USA', 'CHN', 'EUU', 'JPN', 'IND', 'KOR', 'WLD'];
const indicators = ['NY.GDP.MKTP.CD', 'NY.GDP.MKTP.KD.ZG', 'SL.GDP.PCAP.EM.KD', 'BX.KLT.DINV.CD.WD', 'BX.PEF.TOTL.CD.WD'];
const researchId = 'GB.XPD.RSDV.GD.ZS';
const accountId = 'BN.CAB.XOKA.CD';
const debtId = 'GC.DOD.TOTL.GD.ZS';
const fredIds = ['CP', 'NFCI', 'DTWEXBGS', 'A191RL1Q225SBEA'] as const;
const coferKey = 'G001.AFXRA.CI_USD.SHRO_PT.Q';
type Observation = { date: string; value: number };
type WorldBankRow = { date: string; value: number | null; obs_status?: string; countryiso3code: string; indicator: { id: string } };

async function source(url: string, timeout = 15000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`Economic data source returned ${response.status}`);
  return response;
}

function lastEight(dates: Map<string, number>): Observation[] {
  return [...dates].sort(([a], [b]) => a.localeCompare(b)).slice(-8).map(([date, value]) => ({ date, value }));
}

async function recentFred(id: typeof fredIds[number], collectedAt: string): Promise<Observation[]> {
  const start = Number(collectedAt.slice(0, 4)) - 2;
  const response = await source(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${start}-01-01`,
    id === 'DTWEXBGS' || id === 'A191RL1Q225SBEA' ? 9000 : 15000);
  const [header, ...rows] = (await response.text()).trim().split(/\r?\n/);
  if (!['DATE', 'observation_date'].some(name => header === name + ',' + id)) throw new Error(`Unexpected FRED header for ${id}`);
  const dates = new Map<string, number>();
  for (const row of rows) {
    const [date, raw] = row.split(',');
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= collectedAt.slice(0, 10) && new Date(date).toJSON()?.slice(0, 10) === date &&
      /^[-+]?\d+(?:\.\d+)?$/.test(raw?.trim()) && Number.isFinite(Number(raw)) && (id !== 'DTWEXBGS' || Number(raw) > 0) &&
      (id !== 'A191RL1Q225SBEA' || /-(01|04|07|10)-01$/.test(date))) {
      dates.set(date, Number(raw));
    }
  }
  if (!dates.size) throw new Error(`Missing FRED observation for ${id}`);
  return lastEight(dates);
}

// Original publishers of the two FRED series. Keep the observation period, never the release date.
async function publisherSeries(provider: 'BEA' | 'Fed', collectedAt: string) {
  const html = await (await source(seriesPages[provider], 6000)).text();
  const text = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/\s+/g, ' ');
  const cutoff = collectedAt.slice(0, 10);
  const dates = new Map<string, number>();
  if (provider === 'Fed') {
    const daily = text.split(/Nominal Broad Dollar Index\s*[-–]\s*Daily Index/i)[1];
    if (!daily) throw new Error('Missing Fed daily nominal broad dollar series');
    const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
    for (const [, day, month, year, raw] of daily.matchAll(/\b(\d{1,2})-([A-Z]{3})-(\d{2})\s+(\d+\.\d+)(?=\s|$)/g)) {
      const date = ['20' + year, String(months.indexOf(month) + 1).padStart(2, '0'), day.padStart(2, '0')].join('-');
      if (date <= cutoff && new Date(date).toJSON()?.slice(0, 10) === date && Number.isFinite(+raw) && +raw > 0) dates.set(date, +raw);
    }
  } else {
    if (!/real gross domestic product \(GDP\)[^.]{0,100}annual rate/i.test(text)) throw new Error('Missing BEA annualized real GDP');
    const table = html.match(/<table\b[^>]*\bbea-special\b[^>]*>([\s\S]*?)<\/table>/i)?.[1] ?? '';
    for (const [, row] of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = Array.from(row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), x => x[1].replace(/<[^>]*>/g, '').trim());
      const period = /^Q([1-4]) (\d{4})(?: \([^)]*\))?$/.exec(cells[0]);
      const rate = /^([+-]?\d+(?:\.\d+)?)%$/.exec(cells[1]?.replace(/−|&minus;/g, '-'));
      if (!period || !rate || !Number.isFinite(+rate[1])) continue;
      const month = (+period[1] - 1) * 3;
      if (Date.UTC(+period[2], month + 3, 1) <= Date.parse(cutoff)) {
        dates.set(new Date(Date.UTC(+period[2], month, 1)).toISOString().slice(0, 10), +rate[1]);
      }
    }
  }
  if (!dates.size) throw new Error('No valid publisher observations');
  return lastEight(dates);
}

async function recentOfr(collectedAt: string): Promise<Observation[]> {
  const response = await source('https://www.financialresearch.gov/financial-stress-index/data/fsi.csv');
  const [header, ...rows] = (await response.text()).trim().split(/\r?\n/);
  const columns = header.split(',').map(name => name.trim());
  const dateIndex = columns.indexOf('Date');
  // United States is a contribution to the global index, not the OFR FSI itself.
  const valueIndex = columns.indexOf('OFR FSI');
  if (dateIndex < 0 || valueIndex < 0) throw new Error('Unexpected OFR header');
  const dates = new Map<string, number>();
  const today = collectedAt.slice(0, 10);
  for (const row of rows) {
    const fields = row.split(',');
    const date = fields[dateIndex]?.trim();
    const raw = fields[valueIndex]?.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || !raw || !Number.isFinite(Number(raw))) continue;
    if (new Date(date).toJSON()?.slice(0, 10) === date) dates.set(date, Number(raw));
  }
  return lastEight(dates);
}

async function recentCofer(collectedAt: string): Promise<Observation[]> {
  const response = await source(`https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.STA/COFER/~/${coferKey}?lastNObservations=8`);
  const { data } = await response.json();
  const dimensions = data.structures[0].dimensions;
  const series = Object.values(data.dataSets[0].series);
  const key = dimensions.series.map((d: { values: { id: string }[] }) => d.values[0].id).join('.');
  if (series.length !== 1 || key !== coferKey || dimensions.observation[0].id !== 'TIME_PERIOD') {
    throw new Error('Unexpected IMF COFER series');
  }
  // SDMX observation keys index the period array. They need not be contiguous or chronological.
  const periods = dimensions.observation[0].values;
  const { observations } = series[0] as { observations: Record<string, unknown[]> };
  const currentQuarter = `${collectedAt.slice(0, 4)}-Q${Math.ceil(Number(collectedAt.slice(5, 7)) / 3)}`;
  const dates = new Map<string, number>();
  for (const [index, observation] of Object.entries(observations)) {
    const date = periods[index]?.value;
    if (typeof date !== 'string' || !/^\d{4}-Q[1-4]$/.test(date) || date > currentQuarter || !Array.isArray(observation)) continue;
    const raw = observation[0];
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) continue;
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 0 && value <= 100) dates.set(date, value);
  }
  return lastEight(dates);
}

async function recentWorldBank(collectedAt: string) {
  const currentYear = Number(collectedAt.slice(0, 4));
  const request = `https://api.worldbank.org/v2/country/${economies.join(';')}/indicator/${[...indicators, debtId, researchId, accountId].join(';')}?source=2&format=json&date=2022:${currentYear}&per_page=500`;
  const wdiResponse = await source(request);
  const [metadata, records] = await wdiResponse.json() as [{ lastupdated: string; pages: number }, WorldBankRow[]];
  if (metadata?.pages !== 1 || !metadata.lastupdated || !Array.isArray(records)) throw new Error('Incomplete World Bank response');
  const rows = records.filter(row => Number.isFinite(row?.value) && row.obs_status !== 'F' &&
    typeof row.date === 'string' && /^\d{4}$/.test(row.date) && Number(row.date) <= currentYear &&
    economies.includes(row.countryiso3code) && row.indicator?.id);
  const values = new Map(rows.map(row => [`${row.countryiso3code}:${row.indicator.id}:${row.date}`, row.value]));
  const years = [...new Set(rows.filter(row => indicators.includes(row.indicator.id)).map(row => Number(row.date)))].sort((a, b) => a - b);
  const worldBank = Object.fromEntries(economies.map(code => [
    code, years.map(year => indicators.map(id => values.get(`${code}:${id}:${year}`) ?? null)),
  ]));
  const latestYear = [...years].reverse().find(year => economies.every(code => values.has(`${code}:${indicators[0]}:${year}`)));
  if (latestYear === undefined) throw new Error('Missing comparable GDP observations');
  const debt = rows.filter(row => row.countryiso3code === 'USA' && row.indicator.id === debtId)
    .sort((a, b) => a.date.localeCompare(b.date)).slice(-8).map(({ date, value }) => ({ date, value: value! }));
  const countrySeries = (id: string) => Object.fromEntries(economies.map(code => [
    code, years.map(year => values.get(`${code}:${id}:${year}`) ?? null),
  ]));
  return { research: countrySeries(researchId), currentAccount: countrySeries(accountId), updated: metadata.lastupdated, years, latestYear, worldBank, debt };
}

type Metric = keyof typeof verifiedSeries;
type Provider = 'FRED' | keyof typeof seriesPages;
type Saved = { provider: Provider; checkedAt: string; rows: Observation[] };
type SeriesCache = Partial<Record<Metric, Saved>>;

export async function fetchSystemHealth(cache?: SeriesCache) {
  const collectedAt = new Date().toISOString();
  const providers: Record<Metric, Provider> = { dollar: 'FRED', growth: 'FRED', mmf: 'ICI' };
  const seriesInfo: Partial<Record<Metric, { provider: Provider; checkedAt: string; stored: boolean }>> = {};
  // Keep independent sources usable even if a provider times out or sends invalid data.
  const [wdi, ...results] = await Promise.allSettled([
    recentWorldBank(collectedAt),
    recentOfr(collectedAt),
    recentCofer(collectedAt),
    recentMoneyMarket(collectedAt),
    recentTreasuryCapital(collectedAt),
    ...fredIds.map(id => recentFred(id, collectedAt).catch(error => {
      if (id === 'DTWEXBGS') {
        providers.dollar = 'Fed';
        return publisherSeries('Fed', collectedAt);
      }
      if (id === 'A191RL1Q225SBEA') {
        providers.growth = 'BEA';
        return publisherSeries('BEA', collectedAt);
      }
      throw error;
    })),
  ] as const);
  const bank = wdi.status === 'fulfilled' ? wdi.value : undefined;
  const histories = results.map(result => result.status === 'fulfilled' ? result.value : []);
  if (!bank && histories.every(series => !series.length)) throw new Error('No system health data available');

  // At most three histories per router. A failed refresh never extends a stored reading's lifetime.
  function readings(key: Metric, rows: Observation[]) {
    const last = cache?.[key];
    if (rows.length && (!last || last.rows.at(-1)!.date <= rows.at(-1)!.date)) {
      const provider = providers[key];
      seriesInfo[key] = { provider, checkedAt: collectedAt, stored: false };
      if (cache) cache[key] = { provider, checkedAt: collectedAt, rows };
      return rows;
    }
    if (!cache) return rows;
    const saved = last ?? { provider: key === 'mmf' ? 'ICI' : 'FRED', checkedAt: verifiedOn, rows: verifiedSeries[key] };
    const age = Date.parse(collectedAt) - Date.parse(saved.checkedAt);
    if (age < 0 || age > 14 * 86400000) return [];
    seriesInfo[key] = { provider: saved.provider, checkedAt: saved.checkedAt, stored: true };
    return saved.rows;
  }
  const [ofr, cofer, moneyMarketRows, tic, profits, nfci, dollarRows, growthRows] = histories;
  const mmf = readings('mmf', moneyMarketRows), dollar = readings('dollar', dollarRows), growth = readings('growth', growthRows);
  const debt = bank?.debt ?? [];
  return {
    collectedAt, seriesInfo, updated: bank?.updated, years: bank?.years, latestYear: bank?.latestYear, worldBank: bank?.worldBank,
    research: bank?.research, currentAccount: bank?.currentAccount,
    additional: { ofr, cofer, mmf, tic },
    usHistory: { profits, nfci, dollar, growth, debt },
    us: { profits: profits.at(-1) ?? null, nfci: nfci.at(-1) ?? null, dollar: dollar.at(-1) ?? null,
      growth: growth.at(-1) ?? null, debt: debt.at(-1) ?? null },
  };
}

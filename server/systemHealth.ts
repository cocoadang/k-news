const economies = ['USA', 'CHN', 'EUU', 'JPN', 'IND', 'KOR', 'WLD'];
const indicators = ['NY.GDP.MKTP.CD', 'NY.GDP.MKTP.KD.ZG', 'SL.GDP.PCAP.EM.KD', 'BX.KLT.DINV.CD.WD', 'BX.PEF.TOTL.CD.WD'];
const debtId = 'GC.DOD.TOTL.GD.ZS';
const fredIds = ['CP', 'NFCI', 'DTWEXBGS', 'A191RL1Q225SBEA'] as const;
type Observation = { date: string; value: number };
type WorldBankRow = { date: string; value: number | null; obs_status?: string; countryiso3code: string; indicator: { id: string } };

async function source(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Economic data source returned ${response.status}`);
  return response;
}

async function recentFred(id: typeof fredIds[number], collectedAt: string): Promise<Observation[]> {
  const start = Number(collectedAt.slice(0, 4)) - 2;
  const response = await source(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${start}-01-01`);
  const [header, ...rows] = (await response.text()).trim().split(/\r?\n/);
  if (!header.endsWith(`,${id}`)) throw new Error(`Unexpected FRED header for ${id}`);
  const dates = new Map<string, number>();
  for (const row of rows) {
    const [date, raw] = row.split(',');
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= collectedAt.slice(0, 10) && raw?.trim() && Number.isFinite(Number(raw))) {
      dates.set(date, Number(raw));
    }
  }
  if (!dates.size) throw new Error(`Missing FRED observation for ${id}`);
  return [...dates].sort(([a], [b]) => a.localeCompare(b)).slice(-8).map(([date, value]) => ({ date, value }));
}

async function recentWorldBank(collectedAt: string) {
  const currentYear = Number(collectedAt.slice(0, 4));
  const request = `https://api.worldbank.org/v2/country/${economies.join(';')}/indicator/${[...indicators, debtId].join(';')}?source=2&format=json&date=2022:${currentYear}&per_page=500`;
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
  return { updated: metadata.lastupdated, years, latestYear, worldBank, debt };
}

export async function fetchSystemHealth() {
  const collectedAt = new Date().toISOString();
  // Keep independent sources usable even if a provider times out or sends invalid data.
  const [wdi, ...results] = await Promise.allSettled([
    recentWorldBank(collectedAt),
    ...fredIds.map(id => recentFred(id, collectedAt)),
  ] as const);
  const bank = wdi.status === 'fulfilled' ? wdi.value : undefined;
  const fred = results.map(result => result.status === 'fulfilled' ? result.value : []);
  if (!bank && fred.every(series => !series.length)) throw new Error('No system health data available');

  const [profits, nfci, dollar, growth] = fred;
  const debt = bank?.debt ?? [];
  return {
    collectedAt, updated: bank?.updated, years: bank?.years, latestYear: bank?.latestYear, worldBank: bank?.worldBank,
    usHistory: { profits, nfci, dollar, growth, debt },
    us: { profits: profits.at(-1) ?? null, nfci: nfci.at(-1) ?? null, dollar: dollar.at(-1) ?? null,
      growth: growth.at(-1) ?? null, debt: debt.at(-1) ?? null },
  };
}

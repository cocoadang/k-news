import React, { useEffect, useState } from 'react';
import type { fetchSystemHealth } from '../../server/systemHealth';
import { DetailDialog } from './DetailDialog';
import { seriesPages, verifiedSeries } from '../../shared/systemObservations';

type SystemHealth = Awaited<ReturnType<typeof fetchSystemHealth>>;

const regions = { USA: '미국', CHN: '중국', EUU: 'EU', JPN: '일본', IND: '인도', KOR: '한국' } as const;
type Region = keyof typeof regions;
const seedYears = [2022, 2023, 2024, 2025];
const seedWorldBank: Record<Region | 'WLD', (number | null)[][]> = {"USA":[[26054614000000,2.52421385073222,148959.870283952,425816000000,2586000000],[27811517000000,2.93436322440155,150827.869327122,349697000000,45460000000],[29298013000000,2.79318715363841,153968.886553243,248584000000,307492000000],[30769700000000,2.16138195623856,156983.220016809,307018000000,748760000000]],"CHN":[[18316765021690.2,3.13385438389491,41490.0973232562,190203789092.51,38464324948.92],[18270356654533.2,5.41600334493752,43341.7549240862,51338076801.59,11291258950.41],[18729668435848,4.95830378787745,45833.832061636,42646542014.57,-12750703764.9],[19498039388042.6,4.95994886238805,48125.7905914285,79979865650.02,35761944465.28]],"EUU":[[17046522710617.6,3.61724988627181,117158.606647533,248931439059.474,14753957394.8616],[18702313011318.8,0.440346691192772,116385.060260014,-228492302412.809,222743474393.587],[19618891328430.7,1.43424425933647,117624.29216338,201910057103.129,718001063196.164],[21325260007167.6,1.39916919064207,119441.367123713,299018877269.036,863579160713.108]],"JPN":[[4447976207314.78,1.33164750653741,87268.6309096929,48153832744.0586,-8289793060.56092],[4384854269961.93,0.720785304749811,87546.4872756228,20007989122.9042,25135296918.8012],[4190008188358.57,-0.240084236041696,86865.5866268669,18874093729.4008,13566220219.8966],[4435162999976.94,1.19311288444599,87888.272953476,45805721094.5082,57424264211.3909]],"IND":[[3257326738089.27,7.85399867475213,22014.7089342034,49940258404.2659,-16572089325.951],[3511701744072.44,7.32458491438675,22657.5763720445,28086193530.3979,21427093556.532],[3759774813082.04,7.19386279098725,23528.9222594535,27139853378.1402,-827439999.99999],[3908963178796.46,7.81882437165595,25005.6405586953,40791693366.9814,-18535150000.0001]],"KOR":[[1802760469705.1,2.90863775204883,97209.9305914695,25044700000,-5096200000],[1843949565833.44,1.48249535288623,97180.4142616982,19042300000,11710200000],[1880776895571.65,2.19314603044359,98597.2064068706,12862500000,2385800000],[1881747723984.24,1.13903989041719,99517.2492574251,15804100000,-5754200000]],"WLD":[[102945962594237,3.45755895562081,48037.5313530342,1963186150317.18,42995837453.1356],[107497875590360,2.86043018935295,48625.6921457651,1004595164211.9,267840059682.933],[111929253908205,2.98309191782802,49668.1246396595,1380029321848.91,991095458371.583],[118618878739043,2.94930181793272,50918.7524168109,1836741181533.47,1769576553806.76]]};
const seedResearch = {"USA":[3.48097,3.43591,null,null],"CHN":[2.4945,2.57728,null,null],"EUU":[2.22722503594343,2.26145610097042,null,null],"JPN":[3.25871,3.30651,null,null],"IND":[0.81699,null,null,null],"KOR":[4.84753,4.94352,null,null],"WLD":[2.48571795846324,2.58216029401052,null,null]};
const seedAccounts = {"USA":[-972359000000,-931394000000,-1198628000000,-1177068000000],"CHN":[404141947756.877,257029393581.815,462283038233.159,735021965565.35],"EUU":[null,null,null,null],"JPN":[90209904940.9152,158349160012.648,193663188265.458,215768947339.997],"IND":[-79050941951.3239,-31955497930.2044,-32015418428.3173,-20227690663.9122],"KOR":[23238400000,32530200000,99973500000,123053800000],"WLD":[null,null,null,null]};
const format = (value: number | null, unit: string, digits = 1) => value === null ? '—' : `${value.toLocaleString('ko-KR', {maximumFractionDigits: digits})}${unit}`;
const scaled = (value: number | null, divisor: number) => value === null ? null : value / divisor;
const sourceLink = 'text-cyan-300 hover:underline underline-offset-4 focus-visible:outline-cyan-400';
const panel = 'rounded-xl border border-slate-700 bg-slate-900 p-4';
const usMetricInfo = {
  growth: { label: '실질 GDP 성장률 (연율)', unit: '%', digits: 2, scale: 1, url: 'https://fred.stlouisfed.org/series/A191RL1Q225SBEA' },
  profits: { label: '기업 이익 (세후)', unit: '조 달러', digits: 2, scale: 1000, url: 'https://fred.stlouisfed.org/series/CP' },
  debt: { label: '중앙정부 부채 / GDP', unit: '%', digits: 1, scale: 1, url: 'https://data.worldbank.org/indicator/GC.DOD.TOTL.GD.ZS?locations=US' },
  nfci: { label: '미국 금융여건 (NFCI)', unit: '', digits: 3, scale: 1, url: 'https://fred.stlouisfed.org/series/NFCI' },
  dollar: { label: '광의 달러 지수', unit: '', digits: 2, scale: 1, url: 'https://fred.stlouisfed.org/series/DTWEXBGS' },
} as const;
type UsMetricKey = keyof typeof usMetricInfo;
const usKeys = Object.keys(usMetricInfo) as UsMetricKey[];

type Observation = NonNullable<SystemHealth['us'][UsMetricKey]>;
type Comparison = Pick<SystemHealth, 'years' | 'worldBank' | 'latestYear'> & Partial<Pick<SystemHealth, 'research' | 'currentAccount'>>;

// Last verified observations. Dates and units match the provider series, including revised values.
const savedSeries = {
  ofr: [{date: '2026-12-15', value: -1.317}, {date: '2026-12-16', value: -1.294}],
  cofer: [{date: '2026-Q2', value: 56.8152313232422}, {date: '2026-Q3', value: 56.3319969177246}],
  tic: [{date: '2026-09', value: 191.7}, {date: '2026-10', value: -29.1}],
  mmf: verifiedSeries.mmf,
};
type Series = keyof typeof savedSeries;
type Readings = { current: Observation; history: Observation[]; note: string; provider?: 'BEA' | 'Fed' };

type HealthView = {
  comparison: Comparison;
  comparisonNote: string;
  metrics: Record<UsMetricKey, Readings>;
  additional: Partial<Record<Series, Readings>>;
};

function storedReadings(first: [string, number], ...rest: [string, number][]): Readings {
  const history = [first, ...rest].map(([date, value]) => ({ date, value }));
  return { current: history.at(-1)!, history, note: ' · 저장값' };
}

const initialHealth: HealthView = {
  comparison: { years: seedYears, worldBank: seedWorldBank, research: seedResearch, currentAccount: seedAccounts, latestYear: seedYears.at(-1)! },
  comparisonNote: ' · 저장값',
  // FRED and World Bank series from the complete 2026-12-21 response.
  // Keep a dated series available when a provider omits an entire indicator.
  metrics: {
    growth: {current: verifiedSeries.growth.at(-1)!, history: verifiedSeries.growth, note: ' · 저장값'},
    profits: storedReadings(
      ['2024-10-01', 3618.354], ['2025-01-01', 3359.725], ['2025-04-01', 3380.441], ['2025-07-01', 3590.334],
      ['2025-10-01', 3783.725], ['2026-01-01', 3948.352], ['2026-04-01', 4279.937], ['2026-07-01', 4419.035],
    ),
    debt: storedReadings(
      ['2022', 112.71753248772], ['2023', 114.73985759209], ['2024', 116.235397943198], ['2025', 117.610178194783],
    ),
    nfci: storedReadings(
      ['2026-10-23', -0.459], ['2026-10-30', -0.449], ['2026-11-06', -0.439], ['2026-11-13', -0.433],
      ['2026-11-20', -0.427], ['2026-11-27', -0.426], ['2026-12-04', -0.429], ['2026-12-11', -0.433],
    ),
    dollar: {current: verifiedSeries.dollar.at(-1)!, history: verifiedSeries.dollar, note: ' · 저장값'},
  },
  additional: {},
};

function validReading(key: UsMetricKey, reading: Observation | null | undefined): reading is Observation {
  if (!reading || typeof reading.date !== 'string' || !Number.isFinite(reading.value)) return false;
  return key === 'debt' ? /^\d{4}$/.test(reading.date)
    : /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(reading.date) && Number.isFinite(Date.parse(reading.date));
}

// Validate the matrix as a unit. Never pair years from one response with rows from another.
function comparisonFrom(data: Partial<SystemHealth>): Comparison | undefined {
  const { years, latestYear, worldBank } = data;
  if (!Array.isArray(years) || !years.length || !years.every(Number.isInteger)
    || !years.includes(latestYear) || !worldBank) return;
  for (const code of [...Object.keys(regions), 'WLD']) {
    const rows = worldBank[code];
    if (!Array.isArray(rows) || rows.length !== years.length
      || !rows.every(row => Array.isArray(row) && row.length === 5
        && row.every(value => value === null || Number.isFinite(value)))) return;
  }
  const series = (values: SystemHealth['research']) => values && Object.keys(regions).every(region => {
    const row = values[region];
    return Array.isArray(row) && row.length === years.length && row.every(v => v === null || Number.isFinite(v));
  }) ? values : undefined;
  return { years, latestYear, worldBank, research: series(data.research), currentAccount: series(data.currentAccount) };
}

export function mergeHealthResponse(payload: unknown, previous: HealthView = initialHealth): HealthView {
  const data: Partial<SystemHealth> = payload && typeof payload === 'object' ? payload : {};
  const comparison = comparisonFrom(data);
  const metrics = { ...previous.metrics };
  for (const key of usKeys) {
    const current = data.us?.[key];
    const history = data.usHistory?.[key];
    const last = previous.metrics[key];
    if (validReading(key, current)) {
      const info = key === 'growth' || key === 'dollar' ? data.seriesInfo?.[key] : null;
      const provider = info?.provider === 'BEA' || info?.provider === 'Fed' ? info.provider : undefined;
      if (info?.stored && current.date < last.current.date) continue;
      metrics[key] = { current, provider, note: info?.stored ? ' · 저장값' : '', history: Array.isArray(history)
        ? history.filter(item => validReading(key, item)) : [] };
    } else if (!last.note) {
      metrics[key] = { ...last, note: ' · 이전 조회값' };
    }
  }
  const additional: HealthView['additional'] = {};
  for (const key of Object.keys(savedSeries) as Series[]) {
    const rows = data.additional?.[key];
    const history = Array.isArray(rows) ? rows.filter(row => {
      if (typeof row?.date !== 'string' || !Number.isFinite(row.value)) return false;
      if (key === 'tic') return /^\d{4}-(0[1-9]|1[0-2])$/.test(row.date);
      if (key === 'cofer') return /^\d{4}-Q[1-4]$/.test(row.date) && row.value >= 0 && row.value <= 100;
      return /^\d{4}-\d{2}-\d{2}$/.test(row.date) && new Date(row.date).toJSON()?.slice(0, 10) === row.date
        && (key !== 'mmf' || row.value > 0);
    }).sort((a, b) => a.date.localeCompare(b.date)) : [];
    const current = history.at(-1);
    const last = previous.additional[key];
    if (current && current.date >= (last?.current ?? savedSeries[key].at(-1)!).date) {
      additional[key] = { current, history, note: key === 'mmf' && data.seriesInfo?.mmf?.stored ? ' · 저장값' : '' };
    } else if (last) {
      additional[key] = { ...last, note: ' · 이전 조회값' };
    }
  }
  return {
    additional,
    comparison: comparison ?? previous.comparison,
    comparisonNote: comparison ? '' : previous.comparisonNote || ' · 이전 조회값',
    metrics,
  };
}

function observationPeriod(key: UsMetricKey, date: string) {
  if (key === 'growth' || key === 'profits') return `${date.slice(0, 4)}년 ${Math.ceil(Number(date.slice(5, 7)) / 3)}분기`;
  return key === 'debt' ? `${date}년` : date;
}

function UsMetrics({ metrics, additional }: Pick<HealthView, 'metrics' | 'additional'>) {
  const [selected, setSelected] = useState<UsMetricKey | null>(null);
  const active = selected ? usMetricInfo[selected] : null;
  const history = selected ? metrics[selected].history : [];
  const current = selected && metrics[selected].current;
  const provider = selected && metrics[selected].provider;
  const rows = current ? [current, ...history.filter(point => point.date < current.date).reverse()] : [];
  return <section className={`${panel} scroll-mt-24`} id="system-domestic-sources" tabIndex={-1}>
    <h2 className="font-semibold">미국 내부 시스템 건전성</h2>
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-6 lg:grid-cols-5">
      {usKeys.map(key => {
        const info = usMetricInfo[key];
        const reading = metrics[key].current;
        return <button key={key} id={`system-${key}`} type="button" data-open-from-search aria-haspopup="dialog"
          className="min-w-0 scroll-mt-24 cursor-pointer rounded-lg border border-transparent bg-slate-800/70 p-2.5 text-left hover:border-cyan-400/60 focus-visible:outline-2 focus-visible:outline-cyan-400 max-sm:last:col-span-2 sm:max-lg:col-span-2 sm:max-lg:nth-[n+4]:col-span-3"
          onClick={() => setSelected(key)}>
          <span className="block text-xs text-cyan-300">{info.label}</span>
          <strong className="mt-1 block tabular-nums">{format(scaled(reading.value, info.scale), info.unit, info.digits)}</strong>
          <span className="mt-1 block text-xs text-slate-400">{observationPeriod(key, reading.date)}{metrics[key].note}</span>
        </button>;
      })}
    </div>
    {selected && active && current && <DetailDialog
      source={provider ?? (selected === 'debt' ? '세계은행' : 'FRED')} title={active.label} href={provider ? seriesPages[provider] : active.url}
      date={null} dateLabel={observationPeriod(selected, current.date) + (metrics[selected].note)}
      onClose={() => setSelected(null)}>
      <table id="us-metric-detail" className="w-full text-sm tabular-nums sm:text-base" aria-label={active.label + ' 추이'}>
        <thead><tr className="border-b border-slate-700 text-slate-400"><th scope="col" className="pb-2 text-left">관측 시기</th><th scope="col" className="pb-2 text-right">관측값</th></tr></thead>
        <tbody>{rows.map(({date, value}) => <tr key={date} className="border-b border-slate-800 first:font-semibold first:text-cyan-200 last:border-0">
          <th scope="row" className="py-2 text-left [font-weight:inherit]">{observationPeriod(selected, date)}</th>
          <td className="py-2 text-right">{format(scaled(value, active.scale), active.unit, active.digits)}</td>
        </tr>)}</tbody>
      </table>
    </DetailDialog>}
    <div className="mt-3 grid gap-2 md:grid-cols-3">
      <Indicator title="S&amp;P 500 주주환원" href="https://sensadvisor.com/sp500-erp/" value="4,175억 달러"
        comparison="자사주 매입 2,394억 · 배당 1,781억 달러" basis="2026년 3분기 · 잠정 482개사 · SENS 집계"/>
      <SeriesCard name="cofer" reading={additional.cofer} />
      <SeriesCard name="ofr" reading={additional.ofr} />
    </div>
  </section>;
}

function Indicator({ title, href, value, comparison, basis }: {
  title: string; href: string; value: string; comparison?: string; basis: string;
}) {
  return <div className="flex min-w-0 flex-col rounded-lg border border-slate-700/80 bg-slate-950/30 p-3">
    <h3 className="text-sm font-medium"><a href={href} className={sourceLink} target="_blank" rel="noopener noreferrer">{title} ↗</a></h3>
    <div className="my-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 tabular-nums">
      <strong className="text-lg">{value}</strong>
      {comparison && <span className="text-xs text-slate-300">{comparison}</span>}
    </div>
    <span className="mt-auto text-xs text-slate-400">{basis}</span>
  </div>;
}

const seriesInfo = {
  ofr: {title: '글로벌 금융 스트레스 지수', provider: 'OFR FSI', href: 'https://www.financialresearch.gov/financial-stress-index/',
    scale: 1, unit: '', digits: 3, changeScale: 1, changeUnit: '', changeDigits: 3, period: '직전 대비'},
  cofer: {title: '세계 외환보유액 중 달러 비중', provider: 'IMF COFER', href: 'https://data.imf.org/en/datasets/IMF.STA%3ACOFER',
    scale: 1, unit: '%', digits: 2, changeScale: 1, changeUnit: '%p', changeDigits: 2, period: '직전 대비'},
  tic: {title: '외국인의 미국 주식·장기채 순매수', provider: '미국 재무부 TIC', href: 'https://home.treasury.gov/data/treasury-international-capital-tic-system',
    scale: 0.1, unit: '억 달러', digits: 0, changeScale: 10, changeUnit: '억 달러', changeDigits: 0, period: '직전 대비'},
  mmf: {title: '미국 MMF 순자산', provider: 'ICI', href: seriesPages.ICI,
    scale: 1000, unit: '조 달러', digits: 2, changeScale: 10, changeUnit: '억 달러', changeDigits: 1, period: '전주 대비'},
};

function SeriesCard({ name, reading }: { name: Series; reading?: Readings }) {
  const info = seriesInfo[name];
  const history = reading?.history ?? savedSeries[name];
  const current = history.at(-1)!;
  const prior = history.at(-2);
  const change = prior && (current.value - prior.value) * info.changeScale;
  const date = current.date.replace(/^(\d+)-Q(\d)$/, '$1년 $2분기').replace(/^(\d+)-(\d{2})$/, '$1년 $2월');
  return <Indicator title={info.title} href={info.href} value={format(current.value / info.scale, info.unit, info.digits)}
    comparison={prior && `${info.period} ${change > 0 ? '+' : ''}${format(change, info.changeUnit, info.changeDigits)}`}
    basis={`${date} · ${info.provider}${reading?.note ?? ' · 저장값'}`} />;
}

export function SystemHealthMenu() {
  const [selected, setSelected] = useState<Region>('USA');
  const [yearChoice, setYear] = useState<number>();
  const [snapshot, setSnapshot] = useState(initialHealth);
  useEffect(() => {
    const controller = new AbortController();
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || document.visibilityState !== 'visible') return;
      refreshing = true;
      let result: unknown;
      try {
        const response = await fetch('/api/market/system-health', {signal: controller.signal});
        if (response.ok) result = await response.json();
      } catch {
        // Keep the last valid observations if the connection or JSON decoding fails.
      } finally {
        refreshing = false;
        if (!controller.signal.aborted) setSnapshot(previous => mergeHealthResponse(result, previous));
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 300_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const { years, worldBank, latestYear } = snapshot.comparison;
  const year = yearChoice !== undefined && years.includes(yearChoice) ? yearChoice : latestYear;
  const index = years.indexOf(year);
  const [gdp, growth, productivity, fdi, equity] = worldBank[selected][index];
  const worldGdp = worldBank.WLD[index][0];
  const gdpShare = gdp !== null && worldGdp ? gdp / worldGdp * 100 : null;
  const research = snapshot.comparison.research?.[selected] ?? [];
  const researchYear = years.reduce((best, y, i) => y <= year && Number.isFinite(research[i]) && y > best ? y : best, 0);
  const currentAccount = snapshot.comparison.currentAccount?.[selected]?.[index] ?? null;
  const metrics = [
    ['실질 GDP 성장률', format(growth, '%', 2), 'NY.GDP.MKTP.KD.ZG'],
    ['명목 GDP', format(scaled(gdp, 1e12), '조 달러', 2), 'NY.GDP.MKTP.CD'],
    ['세계 명목 GDP 비중', format(gdpShare, '%', 2), 'NY.GDP.MKTP.CD'],
    ['취업자 1인당 GDP', format(productivity, ' 국제달러', 0), 'SL.GDP.PCAP.EM.KD'],
    [`R&D 지출 / GDP${researchYear && researchYear !== year ? ` · ${researchYear}년` : ''}`, format(research[years.indexOf(researchYear)] ?? null, '%', 2), 'GB.XPD.RSDV.GD.ZS'],
    ['경상수지', format(scaled(currentAccount, 1e9), '십억 달러'), 'BN.CAB.XOKA.CD'],
    ['외국인 직접투자 순유입', format(scaled(fdi, 1e9), '십억 달러'), 'BX.KLT.DINV.CD.WD'],
    ['포트폴리오 주식 순유입', format(scaled(equity, 1e9), '십억 달러'), 'BX.PEF.TOTL.CD.WD'],
  ];
  const rankings = (column: number) => (Object.keys(regions) as Region[])
    .map(region => ({region, value: worldBank[region][index][column]}))
    .filter((row): row is {region: Region; value: number} => row.value !== null)
    .sort((a, b) => b.value - a.value);
  return (
    <section className="space-y-5 text-slate-100" aria-label="미국 시스템">
      <UsMetrics metrics={snapshot.metrics} additional={snapshot.additional}/>
      <section id="system-country-comparison" tabIndex={-1} className={`${panel} scroll-mt-24`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="scroll-mt-24 font-semibold" id="system-competitiveness-sources" tabIndex={-1}>국가별 상대 경쟁력<span className="text-xs font-normal text-slate-400"> · 세계은행</span>{snapshot.comparisonNote && <span className="text-xs font-normal text-slate-400">{snapshot.comparisonNote}</span>}</h2>
          <select aria-label="기준연도" className="min-h-10 rounded border border-slate-600 bg-slate-900 p-1.5 text-sm text-slate-300" value={year} onChange={event => setYear(Number(event.target.value))}>
            {years.map(y => <option key={y} value={y}>{y}년</option>)}
          </select>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="국가 선택">
          {(Object.keys(regions) as Region[]).map(r => <button key={r} id={`system-country-${r}`} type="button" data-open-from-search aria-pressed={selected === r}
            onClick={() => setSelected(r)}
            className={`min-h-11 scroll-mt-24 rounded-lg border px-3 py-2 text-sm ${selected === r ? 'border-cyan-400 bg-cyan-900 text-white' : 'border-slate-700 text-slate-300'}`}>{regions[r]}</button>)}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label={regions[selected] + ' 경제 지표'}>
          {metrics.map(([label, value, id]) => <div key={label} className="min-w-0 rounded-lg bg-slate-800/70 p-2.5">
            <dt className="text-xs"><a className={sourceLink} target="_blank" rel="noopener noreferrer" href={`https://data.worldbank.org/indicator/${id}?locations=${selected}`}>{label}</a></dt>
            <dd className="mt-1 break-keep font-semibold tabular-nums">{value}</dd>
          </div>)}
        </dl>
      </section>
      <section id="system-capital-rank" tabIndex={-1} className={`${panel} scroll-mt-24`}>
        <h2 className="font-semibold">{year}년 자본 유입 순위 <span className="text-xs font-normal text-slate-400">· 십억 달러</span></h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {([[3, '외국인 직접투자 순유입'], [4, '포트폴리오 주식 순유입']] as const).map(([column, label]) =>
            <div key={column}>
              <h3 className="text-sm font-semibold">{label}</h3>
              <ol className="mt-1 list-decimal pl-6 text-sm">
                {rankings(column).map(({region, value}) => <li key={region} className="border-b border-slate-800 py-1.5">
                  <div className="flex justify-between gap-2"><span>{regions[region]}</span><span className="tabular-nums">{format(value / 1e9, '', 2)}</span></div>
                </li>)}
              </ol>
            </div>)}
        </div>
      </section>
      <section id="system-global-capital-sources" tabIndex={-1} className={`${panel} scroll-mt-24`}>
        <h2 className="font-semibold">글로벌 자본 이동</h2>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          <SeriesCard name="tic" reading={snapshot.additional.tic} />
          <Indicator title="해외 증권 보유액" href="https://data.imf.org/en/news/imf%20data%20brief%20october%207"
            value="103.6조 달러" comparison="전년 대비 +22.8%" basis="2025년 말 · 80개국 · IMF PIP" />
          <SeriesCard name="mmf" reading={snapshot.additional.mmf} />
        </div>
      </section>
    </section>
  );
}

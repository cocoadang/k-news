import { NasdaqPositioning } from './NasdaqPositioning';
import {MarketScheduleCalendar} from './MarketScheduleCalendar';
import {LineChart, type Line} from './StrategyLineChart';
import {useStrategyData, type Backtest, type Live, type Strat, type Variant} from './useStrategyData';
import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {X} from 'lucide-react';
import {chipClass} from './ui';
import {tripodVariants, tripodLiveSeed} from './tripodBacktest';
import {useLang, tr, getLang} from '../i18n';
import {startVisiblePolling} from '../screenPolling';
import type {MarketIndicators} from '../../server/marketIndicators';

const COLORS: Record<string, string> = {old: '#e0a040', b3325: '#4c9be8', mubot: '#e06a70', qqq: '#a07ee6', tripod: '#39c9a0'};
const ORDER = ['old', 'b3325', 'mubot', 'qqq'];
const LABELS = (): Record<string, string> => ({tripod: tr('트라이팟', 'Tripod'), old: '5/10/20', b3325: '3/25', mubot: tr('무한매수 20분할', 'Infinite Buying (20 splits)'), qqq: tr('QQQ 적립', 'QQQ DCA')});
const RULES = (): Record<string, string> => ({
  tripod: tr('250일선 대비 +1% 이상이면 VIX 평균 28 미만 및 52주 낙폭 9% 이내에서 TQQQ 100%, 그 외는 QQQ·QLD 각 50%. −5% 이하에서는 VIX 평균 18 미만이면 QQQ·QLD 각 50%, 그 외는 현금 100%. 중간 구간에서는 직전 신호 유지.', 'At +1% or above vs. the 250-day MA, use 100% TQQQ if average VIX is below 28 and drawdown is at most 9%; otherwise split 50/50 between QQQ and QLD. At −5% or below, split 50/50 between QQQ and QLD if average VIX is below 18; otherwise use 100% cash. In between, retain the previous signal.'),
  b3325: tr('하락폭 3% 미만 SGOV · 3~25% QQQ · 25% 이상 TQQQ(+SGOV를 1/6씩 이동) · 전고점 돌파 시 TQQQ→QQQ', 'Drawdown <3% SGOV · 3–25% QQQ · ≥25% TQQQ (+move SGOV in 1/6 steps) · at a new high TQQQ→QQQ'),
  old: tr('하락폭 5% 미만 SGOV · 5~10% SCHD · 10~20% QQQ · 20% 이상 TQQQ · 전고점 돌파 시 TQQQ→QQQ', 'Drawdown <5% SGOV · 5–10% SCHD · 10–20% QQQ · ≥20% TQQQ · at a new high TQQQ→QQQ'),
  mubot: tr('라오어 무한매수 V4.0(TQQQ 20분할) 근사 이식', 'Approximation of Laoer\'s Infinite Buying V4.0 (TQQQ, 20 splits)'),
  qqq: tr('같은 날 같은 금액을 QQQ에 적립', 'Same amount into QQQ on the same days'),
});
const VARIANT_EN: Record<string, string> = {
  gfc: 'GFC low',
  trade: 'US–China trade war low',
  covid: 'COVID low',
  rate: '2022 rate-hike low',
};
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pct = (v: unknown, d = 2) => { const n = num(v); return n === null ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(d)}%`; };
const bestMetric = (values: unknown[], drawdown = false) => Math.max(...values
  .map(num)
  .filter((value): value is number => value !== null)
  .map(value => drawdown ? -Math.abs(value) : value));

function highlightedPct(value: unknown, best: number, digits = 2, drawdown = false) {
  const n = num(value);
  const formatted = pct(n, digits);
  return n !== null && (drawdown ? -Math.abs(n) : n) === best
    ? <strong className="font-bold text-white">{formatted}</strong>
    : formatted;
}

const won = (v: unknown) => { const n = num(v); if (n === null) return '—'; const a = Math.abs(n); const sign = n < 0 ? '−' : '';
  if (getLang() === 'en') return sign + (a >= 1e9 ? `₩${(a / 1e9).toFixed(2)}B` : `₩${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`);
  return sign + (a >= 1e8 ? `${(a / 1e8).toFixed(2)}억` : `${Math.round(a / 1e4).toLocaleString('ko-KR')}만`); };
const dot = (d: string) => d.replace(/-/g, '.');
const label = (k: string, fallback?: string) => LABELS()[k] || fallback || k;

function Dot({k}: {k: string}) { return <span className="mr-2 inline-block h-2.5 w-2.5 shrink-0 rounded-full align-middle" style={{background: COLORS[k]}} aria-hidden="true"/>; }

function Table({head, children}: {head: string[]; children: React.ReactNode}) {
  return <table className="w-full table-fixed border-collapse text-sm [overflow-wrap:anywhere]">
    <thead><tr>{head.map((h, i) => <th key={h} scope="col" className={`border-b border-slate-800 px-2 py-2 text-xs font-medium text-slate-400 ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table>;
}
const td = 'border-b border-slate-800/70 px-2 py-2 text-right tabular-nums';
const tdL = 'border-b border-slate-800/70 px-2 py-2 text-left';
type ComparisonCell = {value: React.ReactNode; mobileDrawdown?: React.ReactNode};
type ComparisonRow = {key: string | number; title: React.ReactNode; cells: ComparisonCell[]; note?: string};

function ComparisonTable({head, shortHead, rows, historical = false, columnWidths}: {
  head: string[];
  shortHead: string[];
  rows: ComparisonRow[];
  historical?: boolean;
  columnWidths?: string[];
}) {
  const {t} = useLang();
  const [showDrawdown, setShowDrawdown] = useState(false);
  const cellPadding = 'border-b border-slate-800/70 px-0.5 py-1.5 sm:px-2 sm:py-2';
  return <>
    {historical && <div role="group" aria-label={t('표시 지표', 'Displayed metric')} className="mb-1 flex gap-1 sm:hidden">
      <button type="button" aria-pressed={!showDrawdown} className={chipClass(!showDrawdown)} onClick={() => setShowDrawdown(false)}>IRR</button>
      <button type="button" aria-pressed={showDrawdown} className={chipClass(showDrawdown)} onClick={() => setShowDrawdown(true)}>{t('최대낙폭', 'Max drawdown')}</button>
    </div>}
    <table className="w-full table-fixed border-collapse text-[11px] leading-4 tabular-nums sm:text-sm sm:leading-5">
      {columnWidths && <colgroup>{head.map((heading, i) => <col key={heading} className={columnWidths[i]}/>)}</colgroup>}
      <thead><tr>{head.map((heading, i) => <th key={heading} scope="col" aria-label={heading}
        className={`${cellPadding} font-medium text-slate-400 sm:text-xs ${i ? 'text-right' : 'text-left'}`}>
        <span className="break-keep sm:hidden">{shortHead[i]}</span><span className="hidden sm:inline">{heading}</span>
      </th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.key}>
        <th scope="row" className={`${cellPadding} text-left font-medium [overflow-wrap:anywhere]`}>{row.title}</th>
        {row.note ? <td colSpan={head.length - 1} className={`${cellPadding} text-slate-400`}>{row.note}</td> :
          row.cells.map((cell, i) => <td key={head[i + 1]} className={`${cellPadding} whitespace-nowrap text-right`}>
            {historical ? <>
              <span className={showDrawdown ? 'hidden sm:inline' : ''}>{cell.value}</span>
              <span className={showDrawdown ? 'text-slate-200 sm:hidden' : 'hidden'}>{cell.mobileDrawdown ?? '—'}</span>
            </> : cell.value}
          </td>)}
      </tr>)}</tbody>
    </table>
  </>;
}

const card = 'strategy-card min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5';

function Kpi({id, title, value, average, tone, historyLabel, basis, onOpen}: {
  basis?: string;
  id: string; title: string; value: string; average: string; tone?: 'ok' | 'warn' | 'bad'; historyLabel: string; onOpen: () => void;
}) {
  const {t} = useLang();
  const valuesId = useId();
  const color = tone === 'bad' ? 'text-rose-300' : tone === 'warn' ? 'text-amber-300' : tone === 'ok' ? 'text-emerald-300' : 'text-white';
  return <button id={id} type="button" data-open-from-search aria-haspopup="dialog" aria-label={historyLabel} aria-describedby={valuesId} onClick={onOpen}
    className="strategy-kpi min-w-0 scroll-mt-24 cursor-pointer rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2.5 text-left hover:border-cyan-400/60 focus-visible:outline focus-visible:outline-cyan-400 sm:px-3.5 sm:py-3">
    <span className="block text-xs leading-4 text-slate-400">{title}</span>
    <span id={valuesId} className="block">
      <span className={`mt-1 block text-xl font-bold leading-6 tabular-nums ${color}`}>{value}</span>
      <span className="mt-0.5 block text-xs leading-4 tabular-nums text-slate-400">{t('평균', 'Mean')} {average}</span>
      {basis && <span className="mt-0.5 block text-xs leading-4 text-slate-400">{basis}</span>}
    </span>
  </button>;
}

export function StrategyMenu() {
  const {t, lang} = useLang();
  const {live, backtest: bt, status} = useStrategyData();
  const [selectedVariant, setVariant] = useState('');
  const variant = selectedVariant || (bt && Object.keys(bt.variants)[0]) || '';

  return <section aria-label={t('전략', 'Strategy')} className="strategy-menu min-w-0 space-y-4 text-slate-200">
    {status === 'loading' && <p role="status">{t('자료를 불러오는 중입니다.', 'Loading…')}</p>}
    {status === 'error' && <p role="alert">{t('자료를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.', 'Could not load data. Please refresh in a moment.')}</p>}
    <MarketIndicatorCards live={live}/>
    <NasdaqPositioning />
    <MarketScheduleCalendar/>
    {live && <LiveSection live={live}/>}
    {bt && variant && <BacktestSection key={lang} bt={bt} variant={variant} setVariant={setVariant}/>}
  </section>;
}

// Historical daily-close snapshot. The current market cards update independently.
const indicatorHistory = {
  vix: {
    start: '1990-01-02', end: '2026-11-20', mean: 19.42,
    rows: [
      ["≥ 20",258,"2026-11-16",15],
      ["≥ 25",171,"2026-11-19",21],
      ["≥ 30",94,"2026-11-20",26],
      ["≥ 40",33,"2025-04-10",21],
    ],
  },
  fear: {
    start: '2021-02-01', end: '2026-11-20', mean: 46.84,
    rows: [
      ["extreme fear",39,"2026-11-19",21],
      ["fear",88,"2026-11-09",14],
      ["neutral",90,"2026-10-12",14],
      ["greed",60,"2026-08-27",21],
      ["extreme greed",13,"2025-07-23",57],
    ],
  },
  rsi: {
    start: '2016-12-12', end: '2026-11-20', mean: 56.21,
    rows: [
      ["≤ 20",0,null,null],
      ["≤ 30",18,"2026-11-20",109],
      ["≥ 70",64,"2026-05-21",22],
      ["≥ 80",13,"2026-05-14",150],
    ],
  },
} as const;

type IndicatorHistoryKey = keyof typeof indicatorHistory;
type MarketHistoryKey = 'drawdown' | IndicatorHistoryKey;

const fearGreedBands: Record<string, {labelKo: string; cutoff: string; range: string}> = {
  'extreme fear': {labelKo: '극단적공포', cutoff: '<25', range: '0–<25'},
  fear: {labelKo: '공포', cutoff: '<45', range: '25–<45'},
  neutral: {labelKo: '중립', cutoff: '<55', range: '45–<55'},
  greed: {labelKo: '탐욕', cutoff: '<75', range: '55–<75'},
  'extreme greed': {labelKo: '극단적탐욕', cutoff: '≥75', range: '75–100'},
};

function FearGreedBand({rating}: {rating: string}) {
  const {lang} = useLang();
  const band = fearGreedBands[rating];
  return <span className="whitespace-nowrap text-[10px] sm:text-sm" title={band.range}>
    {lang === 'en' && rating.startsWith('extreme ') ? <>
      <span className="sr-only sm:not-sr-only">{rating}</span>
      <span aria-hidden="true" className="sm:hidden">{rating.replace('extreme ', 'Ext. ')}</span>
    </> : lang === 'en' ? rating : band.labelKo}{' '}
    <span className="tabular-nums text-slate-400">{band.cutoff}</span>
  </span>;
}

const drawdownHistoryPeriod = {start: '1986-01-02', end: '2026-11-20'};

function annualEntryRate(count: number, start: string, end: string) {
  const years = (Date.parse(end) - Date.parse(start)) / (86_400_000 * 365.2425);
  return (count / years).toFixed(2);
}

function IndicatorHistory({indicator}: {indicator: IndicatorHistoryKey}) {
  const {t} = useLang();
  const history = indicatorHistory[indicator];
  return <ComparisonTable head={[t('구간', 'Threshold'), t('발생 횟수', 'Entries'), t('발생 빈도', 'Frequency'), t('최근 도달일', 'Last entry'), t('간격 중앙값', 'Median gap')]}
      shortHead={[t('구간', 'Threshold'), t('횟수', 'Count'), t('빈도', 'Rate'), t('최근일', 'Last date'), t('중앙값', 'Median')]} columnWidths={indicator === 'fear'
        ? ['w-[29%] sm:w-[24%]', 'w-[10%] sm:w-[19%]', 'w-[18%] sm:w-[19%]', 'w-[25%] sm:w-[19%]']
        : ['w-[21%] sm:w-[24%]', 'w-[13%] sm:w-[19%]', 'w-[20%] sm:w-[19%]', 'w-[25%] sm:w-[19%]']}
      rows={history.rows.map(([threshold, count, date, median]) => ({
        key: threshold,
        title: indicator === 'fear' ? <FearGreedBand rating={threshold}/> : threshold,
        cells: [
          {value: count.toLocaleString()},
          {value: <span className="whitespace-normal">{annualEntryRate(count, history.start, history.end)}<wbr/>{t('회/년', '/year')}</span>},
          {value: date ?? '—'},
          {value: median === null ? '—' : t(`${median}일`, `${median} days`)},
        ],
      }))}/>;
}

function DrawdownHistory() {
  const {t} = useLang();
  return <>
    <p className="mb-2 text-xs tabular-nums text-slate-400">{dot(drawdownHistoryPeriod.start)}~{dot(drawdownHistoryPeriod.end)}</p>
    <ComparisonTable head={[
      t('전고점 대비 하락폭', 'Drawdown from peak'),
      t('발생 횟수', 'Entries'),
      t('발생 빈도', 'Frequency'),
      t('최근 도달일', 'Last entry'),
      t('간격 중앙값', 'Median gap'),
    ]}
      shortHead={[t('구간', 'Threshold'), t('횟수', 'Count'), t('빈도', 'Rate'), t('최근일', 'Last date'), t('중앙값', 'Median')]}
      columnWidths={['w-[21%] sm:w-[24%]', 'w-[13%] sm:w-[19%]', 'w-[20%] sm:w-[19%]', 'w-[25%] sm:w-[19%]']}
      rows={([
        [10, 35, '2026-11-02', t('약 7개월', '≈7 months')],
        [20, 8, '2025-04-04', t('약 2.8년', '≈2.8 years')],
        [30, 4, '2022-06-13', t('약 9.5년', '≈9.5 years')],
        [40, 1, '2000-11-20', '—'],
        [50, 1, '2000-12-20', '—'],
      ] as const).map(([threshold, count, date, median]) => ({
        key: threshold, title: `−${threshold}%`,
        cells: [
          {value: count},
          {value: <span className="whitespace-normal">{annualEntryRate(count, drawdownHistoryPeriod.start, drawdownHistoryPeriod.end)}<wbr/>{t('회/년', '/year')}</span>},
          {value: date},
          {value: median},
        ],
      }))}/>
  </>;
}

function isBackdrop(event: React.MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const {left, right, top, bottom} = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

function StrategyDialog({title, onClose, children}: {
  title: string; onClose: () => void; children: React.ReactNode;
}) {
  const {t} = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedBackdrop = useRef(false);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return <dialog ref={dialog} aria-labelledby={titleId} onClose={onClose}
    className="m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-3xl overflow-auto overscroll-contain rounded-2xl border border-slate-700 bg-slate-900 text-slate-200 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    onPointerDown={event => { pressedBackdrop.current = isBackdrop(event); }}
    onClick={event => {
      if (pressedBackdrop.current && isBackdrop(event)) event.currentTarget.close();
      pressedBackdrop.current = false;
    }}>
    <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1 sm:px-4">
      <h2 id={titleId} className="text-sm font-semibold text-white sm:text-base">{title}</h2>
      <form method="dialog">
        <button autoFocus aria-label={t('닫기', 'Close')}
          className="inline-flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-cyan-400">
          <X aria-hidden="true" className="size-5"/>
        </button>
      </form>
    </header>
    <div className="p-3 sm:p-4">{children}</div>
  </dialog>;
}

const quoteDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function fearGreedReading(cnn: MarketIndicators['fearGreed'], live: Live | null, now = Date.now()) {
  const score = num(live?.market?.fearGreed?.score), date = live?.asOf;
  const today = quoteDate.format(now);
  const strategy = live?.market?.stale !== true && score !== null && score >= 0 && score <= 100 && date && /^\d{4}-\d\d-\d\d$/.test(date) &&
    new Date(date).toJSON()?.slice(0, 10) === date && date <= today && Date.parse(today) - Date.parse(date) <= 7 * 86400000
    ? { value: score, date, provider: 'KS Wealth', stored: true } : null;
  if (cnn?.provider === 'KS Wealth') {
    const day = cnn.asOf;
    if (!Number.isFinite(cnn.value) || cnn.value < 0 || cnn.value > 100 || !/^\d{4}-\d\d-\d\d$/.test(day) ||
        new Date(day).toJSON()?.slice(0,10) !== day || day > today || Date.parse(today) - Date.parse(day) > 7*86400000) return strategy;
    return strategy && strategy.date >= day ? strategy : {value:cnn.value, date:day, provider:'KS Wealth', stored:true};
  }
  const time = Date.parse(cnn?.asOf ?? '');
  if (!cnn || !Number.isFinite(cnn.value) || cnn.value < 0 || cnn.value > 100 ||
    !Number.isFinite(time) || time > now || now - time > 4 * 86400000) return strategy;
  const cnnDate = quoteDate.format(time);
  return strategy && strategy.date > cnnDate ? strategy
    : { value: cnn.value, date: cnnDate, provider: 'CNN', stored: cnn.stored };
}

function MarketIndicatorCards({live}: {live: Live | null}) {
  const {t} = useLang();
  const [quotes, setQuotes] = useState<MarketIndicators | null>(null);
  const [activeIndicator, setActiveIndicator] = useState<MarketHistoryKey | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    const refresh = async () => {
      if (pending || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        const response = await fetch('/api/market/indicators', {signal: controller.signal});
        if (!response.ok) throw new Error('Market indicators unavailable');
        const latest: MarketIndicators = await response.json();
        if (!controller.signal.aborted) setQuotes(latest);
      } catch {
        if (!controller.signal.aborted) setQuotes({ndx: null, vix: null, fearGreed: null, rsi: null});
      } finally {
        pending = false;
      }
    };
    const stop = startVisiblePolling(refresh, document, 180_000);
    return () => {
      stop();
      controller.abort();
    };
  }, []);

  const m = live?.market;
  const ndx = quotes?.ndx;
  const usableNdx = ndx && (!live || quoteDate.format(new Date(ndx.asOf)) >= live.asOf) ? ndx : null;
  const peak = usableNdx ? Math.max(num(m?.peak) ?? 0, usableNdx.drawdownAverage?.peak ?? 0, usableNdx.recentClosingPeak, usableNdx.value) : num(m?.peak);
  const dd = usableNdx && peak ? (1 - usableNdx.value / peak) * 100 : num(m?.dd);
  const vixQuote = quotes?.vix && (!live || quoteDate.format(new Date(quotes.vix.asOf)) >= live.asOf) ? quotes.vix : null;
  const vix = vixQuote?.value ?? num(m?.vix?.value);
  const fear = fearGreedReading(quotes?.fearGreed, live);
  const fg = fear?.value ?? null;
  const rsi = quotes?.rsi;
  const drawdownAverage = ndx?.drawdownAverage;
  const historyLabels: Record<MarketHistoryKey, string> = {
    drawdown: t('나스닥100 하락폭 발생 통계', 'Nasdaq-100 drawdown frequency'),
    vix: t('VIX 과거 발생 통계', 'VIX historical entries'),
    fear: t('Fear & Greed 과거 발생 통계', 'Fear & Greed historical entries'),
    rsi: t('QQQ RSI 과거 발생 통계', 'QQQ RSI historical entries'),
  };
  return <>
    <div className="grid grid-cols-2 gap-2.5">
      <Kpi id="strategy-drawdown" title={t('나스닥100 하락폭', 'Nasdaq-100 drawdown')}
        value={dd === null ? '—' : dd === 0 ? '0.00%' : `−${dd.toFixed(2)}%`}
        average={drawdownAverage ? `−${drawdownAverage.mean.toFixed(2)}%` : '—'}
        tone={dd === null ? undefined : dd < 10 ? 'ok' : dd < 20 ? 'warn' : 'bad'}
        historyLabel={historyLabels.drawdown} onOpen={() => setActiveIndicator('drawdown')}/>
      <Kpi id="strategy-vix" title="VIX" value={vix === null ? '—' : vix.toFixed(2)} average={indicatorHistory.vix.mean.toFixed(2)}
        tone={vix === null ? undefined : vix < 20 ? 'ok' : vix < 30 ? 'warn' : 'bad'}
        historyLabel={historyLabels.vix} onOpen={() => setActiveIndicator('vix')}/>
      <Kpi id="strategy-fear" title="Fear & Greed" value={fg === null ? '—' : fg.toFixed(1)} average={indicatorHistory.fear.mean.toFixed(2)}
        basis={fear ? [fear.date, fear.provider, fear.stored && t('저장값', 'Saved')].filter(Boolean).join(' · ') : t('확인 대기', 'Unavailable')}
        tone={fg === null ? undefined : fg < 25 || fg > 75 ? 'bad' : fg < 45 || fg > 55 ? 'warn' : undefined}
        historyLabel={historyLabels.fear} onOpen={() => setActiveIndicator('fear')}/>
      <Kpi id="strategy-rsi" title="QQQ RSI(14)" value={rsi ? rsi.value.toFixed(1) : '—'} average={indicatorHistory.rsi.mean.toFixed(2)}
        historyLabel={historyLabels.rsi} onOpen={() => setActiveIndicator('rsi')}/>
    </div>
    {activeIndicator && <StrategyDialog title={historyLabels[activeIndicator]} onClose={() => setActiveIndicator(null)}>
      {activeIndicator === 'drawdown' ? <DrawdownHistory/> : <IndicatorHistory indicator={activeIndicator}/>}
    </StrategyDialog>}
  </>;
}

function LiveSection({live}: {live: Live}) {
  const {t} = useLang();
  const order = (live.order || ORDER).filter(k => live.virtual[k]);
  const [activeRule, setActiveRule] = useState<string | null>(null);
  const [tripod, setTripod] = useState<typeof tripodLiveSeed | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      fetch('/api/market/tripod-portfolio', {signal: controller.signal})
        .then(response => response.ok ? response.json() : null)
        .then(result => { if (result && !controller.signal.aborted) setTripod(result); })
        .catch(() => {});
    };
    refresh();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 600_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);
  const tracked = tripod?.start === live.start && tripod.asOf >= tripodLiveSeed.asOf ? tripod : tripodLiveSeed.start === live.start ? tripodLiveSeed : null;
  const lines: Line[] = order.map(k => ({key: k, label: label(k, live.virtual[k].label), color: COLORS[k],
    dashed: k === 'qqq', width: k === 'qqq' ? 2 : undefined,
    points: live.virtual[k].series.map(([d, u]) => ({t: Date.parse(d), y: u * 100}))}));
  if (tracked) lines.push({key: 'tripod', label: label('tripod'), color: COLORS.tripod, points: tracked.series.map(([d, u]) => ({t: Date.parse(d), y: u * 100}))});
  const rules = RULES();
  const strategyButton = (key: string, name: string) => {
    if (!rules[key]) return <><Dot k={key}/>{name}</>;
    return <button type="button" aria-haspopup="dialog"
      className="inline-flex min-h-11 sm:min-h-7 max-w-full cursor-pointer select-none items-center rounded text-left hover:text-cyan-300 focus-visible:outline focus-visible:outline-cyan-400"
      onClick={event => {
        event.currentTarget.focus({preventScroll: true});
        setActiveRule(key);
      }}>
      <Dot k={key}/>{name}
    </button>;
  };
  return <section id="strategy-live" tabIndex={-1} className={`${card} scroll-mt-24`}>
    <h2 className="text-base font-semibold text-white">{t('실전 추적', 'Live tracking')}</h2>
    <div className="mt-3 space-y-2 sm:hidden" aria-label={t('모바일 전략별 실전 추적', 'Mobile strategy tracking')}>
      {[...order, 'tripod'].map(k => {
        const v = k === 'tripod' ? null : live.virtual[k];
        return <div key={k} className="grid grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2">
          <div className="min-w-0 text-sm font-semibold leading-5 break-keep">{strategyButton(k, label(k, v?.label))}</div>
          <div><div className="text-xs text-slate-400">{t('수익률', 'Return')}</div><div className="text-sm font-semibold tabular-nums">{pct(k === 'tripod' ? tracked?.twr : v?.twr)}</div></div>
          <div><div className="text-xs text-slate-400">{t('최대낙폭', 'Max DD')}</div><div className="text-sm font-semibold tabular-nums">{pct(k === 'tripod' ? tracked?.mdd : v?.mdd)}</div></div>
          {k === 'tripod' && tracked && tracked.asOf !== live.asOf && <p className="col-span-full pb-2 text-xs text-slate-400">{t('평가 기준', 'Valued through')} {dot(tracked.asOf)}</p>}
        </div>;
      })}
    </div>
    <div className="mt-3 hidden sm:block"><Table head={[t('전략', 'Strategy'), t('수익률', 'Return'), t('최대낙폭', 'Max DD')]}>
      {order.map(k => {
        const v = live.virtual[k];
        return <tr key={k}><td className={tdL}>{strategyButton(k, label(k, v.label))}</td><td className={td}>{pct(v.twr)}</td><td className={td}>{pct(v.mdd)}</td></tr>;
      })}
      <tr>
        <td className={tdL}>{strategyButton('tripod', label('tripod'))}
          {tracked && tracked.asOf !== live.asOf && <span className="block text-xs font-normal text-slate-400">{t('평가 기준', 'Valued through')} {dot(tracked.asOf)}</span>}
        </td>
        <td className={td}>{pct(tracked?.twr)}</td>
        <td className={td}>{pct(tracked?.mdd)}</td>
      </tr>
    </Table></div>
    <div className="mt-4"><LineChart lines={lines} yFormat={v => v.toFixed(1)} height={220} ariaLabel={t('실전 추적 가상 계좌 단위가치', 'Live tracking unit value')}/></div>
    {activeRule && <StrategyDialog title={label(activeRule, live.virtual[activeRule]?.label)} onClose={() => setActiveRule(null)}>
      <p className="text-sm leading-6 text-slate-200">{rules[activeRule]}</p>
    </StrategyDialog>}
  </section>;
}

export function BacktestSection({bt, variant, setVariant}: {bt: Backtest; variant: string; setVariant: (v: string) => void}) {
  const {t, lang} = useLang();
  const vName = (k: string, v: Variant) => (lang === 'en' ? VARIANT_EN[k] ?? v.name : v.name);
  const order = bt.order || ORDER, V = bt.variants[variant] || Object.values(bt.variants)[0];
  const comparison = tripodVariants[variant];
  const includeTripod = comparison && comparison.start === V.period[0] && comparison.end === V.period[1]
    && V.strategies.qqq?.invested === comparison.invested && bt.monthly === 1_000_000;
  const primaryOrder = includeTripod ? [...order, 'tripod'] : order;
  const S: Record<string, Strat> = includeTripod ? {...V.strategies, tripod: {...comparison, label: 'Tripod', note: ''}} : V.strategies;
  const ok = primaryOrder.filter(k => S[k] && !S[k].na);
  const bI = bestMetric(ok.map(k => S[k].irr));
  const bL = bestMetric(ok.map(k => S[k].irrLiq));
  const bM = bestMetric(ok.map(k => S[k].mdd), true);
  const historicalCells = (returns: unknown[], drawdowns: unknown[]): ComparisonCell[] => {
    const topReturn = bestMetric(returns);
    const shallowestDrawdown = bestMetric(drawdowns, true);
    return returns.map((irr, i) => {
      const drawdown = highlightedPct(drawdowns[i], shallowestDrawdown, 0, true);
      return {
        value: <>
          {highlightedPct(irr, topReturn)}
          {num(drawdowns[i]) !== null && <span className="ml-1 hidden text-xs text-slate-400 sm:inline">{drawdown}</span>}
        </>,
        mobileDrawdown: drawdown,
      };
    });
  };
  const strategyShortName = (key: string) => key === 'mubot' ? t('무한매수', 'Infinite') : key === 'qqq' ? 'QQQ' : label(key);
  const strategyName = (key: string, fallback?: string) => <>
    <span className="hidden sm:inline"><Dot k={key}/>{label(key, fallback)}</span>
    <span className="sm:hidden">{strategyShortName(key)}</span>
  </>;
  const lines: Line[] = useMemo(() => {
    const ls: Line[] = ok.map(k => ({key: k, label: label(k, S[k].label), color: COLORS[k], dashed: k === 'qqq', width: k === 'qqq' ? 2 : undefined, points: (S[k].curve || []).map(p => ({t: Date.parse(p[0].length > 7 ? p[0] : `${p[0]}-15`), y: p[1]}))}));
    return ls;
  }, [bt, variant, lang]);
  const M = bt.summary;
  const bestStartAvg = bestMetric(order.map(k => M[k]?.startAvg));
  const bestWorstMdd = bestMetric(order.map(k => M[k]?.startWorstMdd), true);
  const bestFiveAvg = bestMetric(order.map(k => M[k]?.fiveAvg));
  const bestFiveMin = bestMetric(order.map(k => M[k]?.fiveMin));
  return <section id="strategy-backtest" tabIndex={-1} className={`${card} scroll-mt-24`}>
    <h2 className="text-base font-semibold text-white">{lang === 'en' ? `Backtest — start at a crisis low, add ${won(bt.monthly)} every month` : `백테스트 — 위기 저점에서 시작해 매달 ${Math.round(bt.monthly / 1e4)}만 원 적립`}</h2>
    <div className="mt-3 flex flex-wrap gap-2" aria-label={t('시작 시점', 'Start point')}>{Object.entries(bt.variants).map(([k, v]) =>
      <button key={k} type="button" className={chipClass(k === variant)} aria-pressed={k === variant} onClick={() => setVariant(k)}>{vName(k, v)}</button>)}</div>
    <p className="mt-2 text-sm leading-6 text-slate-400"><span className="font-semibold text-slate-200">{dot(V.period[0])} ~ {dot(V.period[1])}</span></p>
    <div className="mt-3"><ComparisonTable head={[t('전략', 'Strategy'), t('세전 IRR', 'IRR pre-tax'), t('세후 IRR', 'IRR after tax'), t('최대낙폭', 'Max DD'), t('최종 금액', 'Final value'), t('넣은 돈', 'Contributed')]}
      shortHead={[t('전략', 'Strategy'), t('세전', 'Pre-tax'), t('세후', 'After-tax'), t('낙폭', 'Max DD'), t('최종', 'Final'), t('원금', 'Paid in')]}
      columnWidths={['w-[19%] sm:w-[22%]']}
      rows={primaryOrder.filter(k => S[k]).map(k => {
        const s = S[k];
        return {
          key: k, title: strategyName(k, s.label), note: s.na,
          cells: [
            {value: highlightedPct(s.irr, bI)}, {value: highlightedPct(s.irrLiq, bL)},
            {value: highlightedPct(s.mdd, bM, 2, true)},
            {value: won(s.final)}, {value: won(s.invested)},
          ],
        };
      })}/></div>
    <div className="mt-4"><LineChart key={variant} lines={lines} yFormat={v => won(v)} ariaLabel={t('백테스트 자산 곡선', 'Backtest equity curve')}/></div>
    <section aria-labelledby="strategy-start-years" className="mt-3 rounded-lg border border-slate-800 p-3">
      <h3 id="strategy-start-years" tabIndex={-1} className="scroll-mt-24 text-sm font-semibold text-slate-200">
        {t('매년 1월 시작 결과', 'Starting each January')} ({bt.startRange[0]}–{bt.startRange[1]})
      </h3>
      <div className="mt-3"><ComparisonTable head={[t('전략', 'Strategy'), t('시작연도 평균', 'Avg by start yr'), t('최악 낙폭', 'Worst DD'), t('5년 평균', '5-yr avg'), t('5년 최저', '5-yr min'), t('5년 QQQ 이김', 'Beat QQQ (5-yr)')]}
        shortHead={[t('전략', 'Strategy'), t('시작 평균', 'Start avg'), t('최악 낙폭', 'Worst DD'), t('5년 평균', '5y avg'), t('5년 최저', '5y min'), t('QQQ 초과', 'Beat QQQ')]}
        columnWidths={['w-[19%] sm:w-[22%]']}
        rows={order.map(k => ({
          key: k, title: strategyName(k),
          cells: [
            {value: highlightedPct(M[k]?.startAvg, bestStartAvg)},
            {value: highlightedPct(M[k]?.startWorstMdd, bestWorstMdd, 2, true)},
            {value: highlightedPct(M[k]?.fiveAvg, bestFiveAvg)},
            {value: highlightedPct(M[k]?.fiveMin, bestFiveMin)},
            {value: M[k]?.fiveBeatQqq == null ? '—' : `${M[k].fiveBeatQqq} / ${M[k].fiveN}`},
          ],
        }))}/></div>
      <div className="mt-3"><ComparisonTable historical head={[t('시작', 'Start'), ...order.map(k => label(k))]}
        shortHead={[t('시작', 'Start'), ...order.map(strategyShortName)]} columnWidths={['w-[16%] sm:w-[20%]']}
        rows={bt.startYears.map(r => ({
          key: r.year, title: r.year,
          cells: historicalCells(order.map(k => r[k]?.[0]), order.map(k => r[k]?.[0] == null ? undefined : r[k][1])),
        }))}/></div>
    </section>
    <section aria-labelledby="strategy-five-year" className="mt-2 rounded-lg border border-slate-800 p-3">
      <h3 id="strategy-five-year" tabIndex={-1} className="scroll-mt-24 text-sm font-semibold text-slate-200">
        {t('5년 보유 구간별 결과', '5-year holding windows')} ({lang === 'en' ? `starts ${bt.fiveRange[0]}–${bt.fiveRange[1]}` : `${bt.fiveRange[0]}~${bt.fiveRange[1]}년 시작`})
      </h3>
      <div className="mt-3"><ComparisonTable historical head={[t('구간', 'Window'), ...order.map(k => label(k))]}
        shortHead={[t('구간', 'Window'), ...order.map(strategyShortName)]} columnWidths={['w-[24%] sm:w-[20%]']}
        rows={bt.fiveYear.map(r => ({
          key: r.year, title: `${r.year}~${r.year + 5}`,
          cells: historicalCells(order.map(k => r[k]), order.map(k => r.mdd?.[k])),
        }))}/></div>
    </section>
  </section>;
}

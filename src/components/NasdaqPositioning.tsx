import { useEffect, useRef, useState } from 'react';
import { useLang } from '../i18n';
import type { parseNasdaqCot } from '../../server/nasdaqCot';

type Cot = ReturnType<typeof parseNasdaqCot>;

export function NasdaqNetChart({ data }: { data: Cot }) {
  const { t, locale } = useLang();
  const chart = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(360);
  useEffect(() => {
    const svg = chart.current;
    if (!svg) return;
    const updateWidth = (measured: number) => {
      if (measured > 0) setWidth(Math.round(measured));
    };
    updateWidth(svg.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => updateWidth(entry.contentRect.width));
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const plotLeft = 68;
  const plotRight = width - 12;
  const compact = width < 600;
  const height = compact ? 176 : 242;
  const plotTop = 18;
  const plotHeight = height - 50;
  const count = (value: number) => value.toLocaleString(locale, { signDisplay: 'exceptZero' });
  const groups = [
    ['assetManagers', t('자산운용사·기관', 'Asset managers / institutions'), '#67e8f9'],
    ['leveragedFunds', t('레버리지 펀드', 'Leveraged funds'), '#fbbf24'],
  ] as const;
  const rawExtent = Math.max(1, ...data.history.flatMap(row => groups.map(([key]) => Math.abs(row[key].net))));
  const unit = 10 ** Math.floor(Math.log10(rawExtent));
  const extent = Math.ceil(rawExtent / unit) * unit;
  const first = data.history[0].date;
  const timeSpan = Math.max(1, Date.parse(data.latest.date) - Date.parse(first));
  const chartX = (date: string) => plotLeft + (plotRight - plotLeft) * (Date.parse(date) - Date.parse(first)) / timeSpan;
  const chartY = (net: number) => plotTop + plotHeight * (1 - net / extent) / 2;
  return <>
    <ul aria-label={t('그래프 범례', 'Chart legend')} className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {groups.map(([key,label,color]) => <li key={key} className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2 w-2 rounded-full" style={{backgroundColor: color}} />{label}</li>)}
    </ul>
    <svg ref={chart} className="mt-2 block w-full" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t('최근 1년 보고일별 순포지션. 가운데 선은 0이며 위는 순롱, 아래는 순숏입니다.', 'Net positions on reported dates over one year. Values above zero are net long, below zero are net short.')}>
      {[extent, 0, -extent].map(n => <g key={n}>
        <line x1={plotLeft} y1={chartY(n)} x2={plotRight} y2={chartY(n)} stroke="#64748b" strokeOpacity={n === 0 ? 1 : 0.35} strokeDasharray={n === 0 ? '3 3' : undefined} />
        <text x={plotLeft - 7} y={chartY(n) + 4} textAnchor="end" fontSize="12" fill="#cbd5e1">{count(n)}</text>
      </g>)}
      {groups.map(([key,label,color]) => <g key={key} fill={color}>{data.history.map(row => <circle key={row.date} r={compact ? 2.5 : 3.5} cx={chartX(row.date)} cy={chartY(row[key].net)}><title>{`${row.date} ${label} ${count(row[key].net)}`}</title></circle>)}</g>)}
      <text x={plotLeft} y={height - 9} fontSize="12" fill="#cbd5e1">{first}</text>
      <text x={plotRight} y={height - 9} textAnchor="end" fontSize="12" fill="#cbd5e1">{data.latest.date}</text>
    </svg>
  </>;
}

export function NasdaqPositioning() {
  const { t } = useLang();
  const [data, setData] = useState<Cot | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/market/nasdaq-cot', { credentials: 'omit', signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error(); return response.json() as Promise<Cot>; })
      .then(setData).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const title = t('나스닥 100 E-mini 선물 순포지션', 'Nasdaq-100 E-mini futures net positions');
  return <section id="strategy-positions" tabIndex={-1} aria-label={title} className="min-w-0 scroll-mt-24 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-slate-200 sm:p-4">
    <h2 className="font-semibold text-slate-100">{title}</h2>
    {data ? <NasdaqNetChart data={data} /> : <p className="mt-2 text-sm text-slate-300" role={failed ? 'alert' : 'status'}>{failed ? t('CFTC 자료를 불러오지 못했습니다.', 'CFTC data is unavailable.') : t('CFTC 포지션을 불러오는 중…', 'Loading CFTC positions…')}</p>}
  </section>;
}

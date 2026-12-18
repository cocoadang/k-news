import { useEffect, useState } from 'react';
import { useLang } from '../i18n';
import type { parseNasdaqCot } from '../../server/nasdaqCot';

type Cot = ReturnType<typeof parseNasdaqCot>;
export function NasdaqPositioning() {
  const { t, locale } = useLang();
  const [data, setData] = useState<Cot | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/market/nasdaq-cot', { credentials: 'omit', signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error(); return response.json() as Promise<Cot>; })
      .then(setData).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const count = (value: number, signed = false) => value.toLocaleString(locale, { signDisplay: signed ? 'exceptZero' : 'auto' });
  const groups = [
    ['assetManagers', t('자산운용사', 'Asset managers'), '#67e8f9'],
    ['leveragedFunds', t('레버리지 펀드', 'Leveraged funds'), '#fbbf24'],
  ] as const;
  const extent = data ? Math.max(1, ...data.history.flatMap(row => groups.map(([key]) => Math.abs(row[key].net)))) : 1;
  const chartX = (date: string) => data ? 12 + 336 * (Date.parse(date) - Date.parse(data.history[0].date)) /
    Math.max(1, Date.parse(data.latest.date) - Date.parse(data.history[0].date)) : 12;
  const chartY = (net: number) => 50 - 42 * net / extent;
  return <section aria-label={t('나스닥 100 E-mini 선물 포지션', 'Nasdaq-100 E-mini futures positions')} className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-3 sm:p-4">
    <h2 className="font-semibold text-slate-100">{t('나스닥 100 E-mini 선물 포지션', 'Nasdaq-100 E-mini futures positions')}</h2>
    <p className="mt-1 text-xs text-slate-300">{t('CFTC TFF · 선물만 · 계약 수 · 순포지션 = 롱 − 숏', 'CFTC TFF · Futures only · Contracts · Net = longs − shorts')}</p>
    {!data && <p className="mt-2 text-sm text-slate-300" role={failed ? 'alert' : 'status'}>{failed ? t('CFTC 자료를 불러오지 못했습니다.', 'CFTC data is unavailable.') : t('CFTC 포지션을 불러오는 중…', 'Loading CFTC positions…')}</p>}
    {data && <>
      <p className="mt-2 break-words text-xs text-slate-300">{t('포지션 기준일', 'Position date')} {data.latest.date} · {t('직전 보고 기준일', 'Prior position date')} {data.prior.date} · <a className="underline text-cyan-300" href={data.source} target="_blank" rel="noopener noreferrer">{t('CFTC 원자료', 'CFTC source')}</a></p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {groups.map(([key,label,color]) => <div key={key} className="min-w-0 rounded-lg border border-slate-700 p-2"><h3 style={{color}} className="text-sm font-semibold">{label}</h3>
          <dl className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 text-sm tabular-nums">
            <dt>{t('롱', 'Long')}</dt><dd>{count(data.latest[key].long)}</dd>
            <dt>{t('숏', 'Short')}</dt><dd>{count(data.latest[key].short)}</dd>
            <dt>{t('현재 순포지션', 'Current net')}</dt><dd>{count(data.latest[key].net, true)}</dd>
            <dt>{t('직전 순포지션', 'Prior net')}</dt><dd>{count(data.prior[key].net, true)}</dd>
            <dt>{t('직전 대비', 'Change vs. prior')}</dt><dd>{count(data.change[key], true)}</dd>
          </dl></div>)}
      </div>
      <details className="mt-3"><summary className="cursor-pointer text-sm text-cyan-300">{t('최근 1년 순포지션', 'Net positions over the past year')}</summary>
        <svg className="mt-2 w-full" viewBox="0 0 360 100" role="img" aria-label={t('보고일별 순포지션, 점은 실제 보고값, 가운데 선은 0', 'Net positions on reported dates; dots are observations and the middle line is zero')}>
          <line x1="8" y1="50" x2="352" y2="50" stroke="#64748b" strokeDasharray="3 3" />
          {groups.map(([key,label,color]) => <g key={key} fill={color}>{data.history.map(row => <circle key={row.date} r="2.6" cx={chartX(row.date)} cy={chartY(row[key].net)}><title>{row.date} {label} {count(row[key].net, true)}</title></circle>)}</g>)}
        </svg>
        <div className="flex justify-between gap-2 text-xs text-slate-300"><span>{data.history[0]?.date}</span><span>{data.latest.date}</span></div>
        <details className="mt-2"><summary className="cursor-pointer text-xs text-cyan-300">{t('기준일별 값', 'Values by position date')}</summary><table className="mt-1 w-full table-fixed text-left text-xs tabular-nums"><thead><tr><th>{t('기준일', 'Position date')}</th>{groups.map(([key,label]) => <th key={key}>{label}</th>)}</tr></thead><tbody>{[...data.history].reverse().map(row => <tr key={row.date}><td>{row.date}</td>{groups.map(([key]) => <td key={key}>{count(row[key].net, true)}</td>)}</tr>)}</tbody></table></details>
      </details>
    </>}
  </section>;
}

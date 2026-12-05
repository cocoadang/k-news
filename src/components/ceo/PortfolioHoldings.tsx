import {useState} from 'react';
import {useLang} from '../../i18n';
import {
  allSecurities, compareHolding, holdingChange, holdingKey, holdingName, holdingSymbol,
  matchesHolding, portfolios, portfolioTotal, weightInShares,
  type Holding, type HoldingKind, type Portfolio,
} from './holdings13f';

const inputClass = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-400';
const secondaryButton = 'min-h-11 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-cyan-400';
const pageSize = 25;
type ChangeFilter = 'all' | ReturnType<typeof holdingChange>['status'];

function FilingLinks({portfolio}: {portfolio: Portfolio}) {
  const {t} = useLang();
  return <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-300">
    {portfolio.periods.map((period, index) => (
      <div key={period} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <time dateTime={period}>{period}</time>
        {portfolio.sources[index].map((source, sourceIndex) => (
          <a key={source.url} href={source.url} target="_blank" rel="noreferrer"
            className="inline-flex min-h-6 items-center text-cyan-300 underline underline-offset-2"
            aria-label={`${portfolio.manager} · ${period} · ${source.filed} · SEC`}>
            {sourceIndex ? t('정정', 'Amended') : t('공개', 'Filed')} {source.filed} ↗
          </a>
        ))}
      </div>
    ))}
  </div>;
}

export default function PortfolioHoldings() {
  const {t, lang, locale} = useLang();
  const [view, setView] = useState<'manager' | 'security'>('manager');
  const [managerId, setManagerId] = useState(portfolios[0].id);
  const [kind, setKind] = useState<HoldingKind>('share');
  const [change, setChange] = useState<ChangeFilter>('all');
  const [managerQuery, setManagerQuery] = useState('');
  const [securityQuery, setSecurityQuery] = useState('');
  const [selected, setSelected] = useState<Holding | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const portfolio = portfolios.find(p => p.id === managerId) ?? portfolios[0];
  const nameIndex = lang === 'ko' ? 0 : 1;
  const formats = {
    quantity: new Intl.NumberFormat(locale),
    change: new Intl.NumberFormat(locale, {style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1}),
    weight: new Intl.NumberFormat(locale, {style: 'percent', maximumFractionDigits: 2}),
  };
  const kindNames = {
    share: t('주식·ETF', 'Shares & ETFs'),
    call: t('콜옵션', 'Calls'),
    put: t('풋옵션', 'Puts'),
    principal: t('원금 표시 증권', 'Principal amount'),
  };
  const statuses = {
    new: t('신규 공시', 'Newly reported'), removed: t('공시 제외', 'No longer reported'),
    unchanged: t('유지', 'Unchanged'), increased: t('확대', 'Increased'), reduced: t('축소', 'Reduced'),
  };

  function compare(row: Holding) {
    setSelected(row);
    setSecurityQuery(holdingSymbol(row) ?? holdingName(row));
    setView('security');
  }

  function amounts(row: Holding, total: number) {
    const [, , , , prior, latest] = row;
    const {status, rate} = holdingChange(prior, latest);
    const weight = weightInShares(row, total);
    return <>
      <td className="px-1 py-2 text-right text-[11px] tabular-nums text-slate-300 sm:text-sm">{formats.quantity.format(prior)}</td>
      <td className="px-1 py-2 text-right text-[11px] tabular-nums sm:text-sm">
        <strong className="text-slate-100">{formats.quantity.format(latest)}</strong>
        <span className="block text-xs text-cyan-200">
          {statuses[status]}{rate !== null && rate !== 0 ? ` ${formats.change.format(rate)}` : ''}
        </span>
        {weight !== null && latest > 0 && <span className="block text-xs text-slate-400">
          {t('비중', 'Weight')} {formats.weight.format(weight)}
        </span>}
      </td>
    </>;
  }

  const total = portfolioTotal(portfolio);
  const availableKinds = (Object.keys(kindNames) as HoldingKind[]).filter(value => portfolio.holdings.some(row => row[1] === value));
  const activeKind = availableKinds.includes(kind) ? kind : availableKinds[0];
  const rows = portfolio.holdings.filter(row => row[1] === activeKind && matchesHolding(row, managerQuery)
    && (change === 'all' || holdingChange(row[4], row[5]).status === change))
    .sort((a, b) => b[7] - a[7] || b[6] - a[6]);
  const matches = view === 'security' && securityQuery.trim() && !selected
    ? allSecurities.filter(row => matchesHolding(row, securityQuery))
    : [];
  const comparisons = selected ? compareHolding(selected) : [];

  function headings(first: string, periods: Portfolio['periods']) {
    return <thead className="border-b border-slate-700 text-xs text-slate-300">
      <tr>
        <th scope="col" className="py-2 pr-2 text-left">{first}</th>
        {periods.map(period => <th key={period} scope="col" className="px-1 py-2 text-right tabular-nums">
          <time dateTime={period}>{period.slice(0, 7).replace('-', '.')}</time>
        </th>)}
      </tr>
    </thead>;
  }

  return <section aria-label={t('운용사 13F 보유 현황', 'Manager 13F holdings')}
    className="min-w-0 space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-3 sm:p-5">
    <div role="group" aria-label={t('보유 현황 보기', 'Holdings views')} className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={view === 'manager'} onClick={() => setView('manager')}
        className={`${secondaryButton} aria-pressed:border-cyan-600 aria-pressed:bg-cyan-950 aria-pressed:text-cyan-200`}>
        {t('운용사별', 'By manager')}
      </button>
      <button type="button" aria-pressed={view === 'security'} onClick={() => setView('security')}
        className={`${secondaryButton} aria-pressed:border-cyan-600 aria-pressed:bg-cyan-950 aria-pressed:text-cyan-200`}>
        {t('종목별 비교', 'Compare by security')}
      </button>
    </div>

    {view === 'manager' ? <>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <label className="min-w-0 space-y-1 text-xs text-slate-300">
          <span>{t('보유 변화', 'Position change')}</span>
          <select value={change} onChange={e => { setChange(e.target.value as ChangeFilter); setLimit(pageSize); }}
            className={inputClass}>
            <option value="all">{t('전체', 'All')}</option>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-0 space-y-1 text-xs text-slate-300">
          <span>{t('운용사', 'Manager')}</span>
          <select value={managerId} onChange={e => {
            setManagerId(e.target.value);
            setKind('share');
            setLimit(pageSize);
          }} className={inputClass}>
            {portfolios.map(p => <option key={p.id} value={p.id}>{p.labels[nameIndex]}</option>)}
          </select>
        </label>
        <label className="min-w-0 space-y-1 text-xs text-slate-300">
          <span>{t('종류', 'Security type')}</span>
          <select value={activeKind} onChange={e => {
            setKind(e.target.value as HoldingKind);
            setLimit(pageSize);
          }} className={inputClass}>
            {availableKinds.map(value => <option key={value} value={value}>{kindNames[value]}</option>)}
          </select>
        </label>
        <label className="min-w-0 space-y-1 text-xs text-slate-300">
          <span>{t('종목 검색', 'Search securities')}</span>
          <input type="search" value={managerQuery} placeholder={t('티커·종목명·CUSIP', 'Ticker, name or CUSIP')}
            onChange={e => { setManagerQuery(e.target.value); setLimit(pageSize); }} className={inputClass}/>
        </label>
      </div>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-slate-100">{portfolio.manager}</h2>
        <FilingLinks portfolio={portfolio}/>
      </div>
      {activeKind !== 'share' && <p className="text-xs text-slate-400">
        {activeKind === 'principal' ? t('공시 원금 기준', 'Reported principal amount')
          : t('옵션 수량은 공시에 적힌 기초주식 수입니다.', 'Option quantities represent underlying shares.')}
      </p>}
      {rows.length ? <>
        <table className="w-full table-fixed text-sm" aria-label={t('분기별 보유 수량', 'Quarterly holdings quantities')}>
          <colgroup><col/><col className="w-[27%]"/><col className="w-[29%]"/></colgroup>
          {headings(t('종목', 'Security'), portfolio.periods)}
          <tbody className="divide-y divide-slate-800">
            {rows.slice(0, limit).map(row => <tr key={holdingKey(row)}>
              <th scope="row" className="py-1 pr-1 text-left">
                <button type="button" onClick={() => compare(row)}
                  className="min-h-11 w-full break-words text-left font-semibold text-slate-100 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-cyan-400">
                  {holdingName(row)}
                  <span className="block text-xs font-normal text-slate-400">{holdingSymbol(row) ?? row[3]}</span>
                </button>
              </th>
              {amounts(row, total)}
            </tr>)}
          </tbody>
        </table>
        {rows.length > limit && <button type="button" className={secondaryButton} onClick={() => setLimit(limit + pageSize)}>
          {t('더 보기', 'Show more')} ({Math.min(limit, rows.length)}/{rows.length})
        </button>}
      </> : <p role="status" className="text-sm text-slate-400">{t('일치하는 종목이 없습니다.', 'No matching securities.')}</p>}
    </> : <>
      <label className="block min-w-0 space-y-1 text-xs text-slate-300">
        <span>{t('비교할 종목', 'Security to compare')}</span>
        <input type="search" value={securityQuery} placeholder="GOOGL, TSLA, NVDA"
          onChange={e => { setSecurityQuery(e.target.value); setSelected(null); }} className={inputClass}/>
      </label>
      {selected ? <>
        <h2 className="text-sm font-semibold text-slate-100">
          {holdingName(selected)}{holdingSymbol(selected) ? ` (${holdingSymbol(selected)})` : ''} · {kindNames[selected[1]]}
        </h2>
        <table className="w-full table-fixed text-sm" aria-label={t('운용사별 보유 수량 비교', 'Holdings comparison by manager')}>
          <colgroup><col/><col className="w-[27%]"/><col className="w-[29%]"/></colgroup>
          {headings(t('운용사', 'Manager'), comparisons[0].portfolio.periods)}
          <tbody className="divide-y divide-slate-800">
            {comparisons.map(({portfolio: p, row}) => <tr key={p.id}>
              <th scope="row" className="break-words py-2 pr-1 text-left font-semibold text-slate-100">
                {p.labels[nameIndex]}
                <div className="flex flex-wrap gap-x-2 text-xs font-normal">
                  {p.sources.flatMap((sources, periodIndex) => sources.map((source, sourceIndex) => (
                    <a key={source.url} href={source.url} target="_blank" rel="noreferrer"
                      aria-label={`${p.manager} · ${p.periods[periodIndex]} · ${source.filed} · SEC`}
                      className="inline-flex min-h-6 items-center text-cyan-300 underline underline-offset-2">
                      {p.periods[periodIndex].slice(5, 7)}{t('월', '')} {sourceIndex ? t('정정', 'Amended') : 'SEC'} ↗
                    </a>
                  )))}
                </div>
              </th>
              {amounts(row, portfolioTotal(p))}
            </tr>)}
          </tbody>
        </table>
        {selected[1] === 'call' || selected[1] === 'put' ? <p className="text-xs text-slate-400">
          {t('옵션 수량은 공시에 적힌 기초주식 수입니다.', 'Option quantities represent underlying shares.')}
        </p> : null}
      </> : matches.length ? <div>
        <ul className="divide-y divide-slate-800">
          {matches.slice(0, 12).map(row => <li key={holdingKey(row)}>
            <button type="button" onClick={() => compare(row)}
              className="min-h-11 w-full break-words py-2 text-left text-sm text-slate-100 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-cyan-400">
              {holdingName(row)}{holdingSymbol(row) ? ` (${holdingSymbol(row)})` : ''}
              <span className="ml-2 text-xs text-slate-400">{row[3]} · {kindNames[row[1]]}</span>
            </button>
          </li>)}
        </ul>
        {matches.length > 12 && <p role="status" className="pt-2 text-xs text-slate-400">
          {t('검색어를 더 구체적으로 입력하면 결과를 좁힐 수 있습니다.', 'Enter a more specific search to narrow the results.')}
        </p>}
      </div> : securityQuery.trim() && <p role="status" className="text-sm text-slate-400">
        {t('일치하는 종목이 없습니다.', 'No matching securities.')}
      </p>}
    </>}
    <p className="text-xs leading-relaxed text-slate-400">
      {t('SEC 13F 분기 말 기준 · 비중은 공시된 주식·ETF 평가액 합계 기준',
        'SEC 13F quarter-end holdings · Weights use the total reported value of shares and ETFs')}
    </p>
  </section>;
}

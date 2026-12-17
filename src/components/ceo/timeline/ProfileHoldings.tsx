import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useLang } from '../../../i18n';
import { holdingKey, holdingName, holdingQuantityChange, holdingSymbol, latestHoldings, portfolios, sortHoldings, type HoldingSort } from '../holdings13f';
import type { QuarterlyComparison } from './quarterlyComparisons';

const PAGE_SIZE = 30;

type HoldingsSource = {portfolioId: string; comparison?: never} | {comparison: QuarterlyComparison; portfolioId?: never};

export default function ProfileHoldings({portfolioId, comparison}: HoldingsSource) {
  const {t, locale} = useLang();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [sort, setSort] = useState<HoldingSort | null>(null);
  const portfolio = portfolios.find(item => item.id === portfolioId);
  const signedQuantity = new Intl.NumberFormat(locale, {signDisplay: 'exceptZero'});
  const signedPercent = new Intl.NumberFormat(locale, {
    style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 2,
  });
  const typeLabels = {
    share: t('주', 'shares'),
    call: t('콜옵션 · 기초주식(주)', 'Call · underlying shares'),
    put: t('풋옵션 · 기초주식(주)', 'Put · underlying shares'),
    principal: t('채권 · 신고 원금', 'Debt · reported principal'),
  };
  const view = comparison ? {
    holdings: comparison.rows.map(({name, prior, latest, symbol}) => ({key: name, name, detail: [symbol, typeLabels.share].filter(Boolean).join(' · '), prior, latest})),
    periods: [comparison.prior, comparison.latest],
  } : portfolio && {
    holdings: latestHoldings(portfolio).map(row => ({
      key: holdingKey(row),
      name: holdingName(row),
      detail: [holdingSymbol(row), typeLabels[row[1]]].filter(Boolean).join(' · '),
      prior: row[4],
      latest: row[5],
    })),
    periods: portfolio.periods.map((period, index) => ({period, filed: portfolio.sources[index][0]?.filed})),
  };
  if (!view) return null;
  const {holdings, periods} = view;
  const orderedHoldings = sort ? sortHoldings(holdings, sort) : holdings;
  const heading = comparison ? t('13F 주요 종목', 'Selected 13F holdings') : t('13F 보유 종목', '13F holdings');
  const sortColumns = [
    {column: 'quantity', label: t('보유 수량', 'Quantity')},
    {column: 'change', label: t('증감', 'Change')},
  ] as const;

  function toggleSort(column: HoldingSort['column']) {
    setSort(current => ({
      column,
      direction: current?.column === column && current.direction === 'descending' ? 'ascending' : 'descending',
    }));
  }

  return <section className="space-y-2 border-t border-slate-800 pt-3" aria-label={heading}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
      <h3>{heading}</h3>
      <span className="whitespace-nowrap text-xs tabular-nums text-slate-400">
        {periods.map(({period, filed}, index) => <span key={period}>
          {index > 0 && ' → '}
          <time dateTime={period} title={filed ? `${t('공개', 'Filed')} ${filed}` : undefined}>{period}</time>
        </span>)}
      </span>
    </div>
    <p className="text-xs text-slate-400">{t('종목 아래에 단위를 표시했습니다. 증감은 전분기 대비 절대량과 증감률입니다.',
      'Units are shown under each security. Change shows the absolute difference and percentage from the previous quarter.')}</p>
    <table className="w-full table-fixed border-collapse text-xs sm:text-sm"
      aria-label={t('13F 보유 수량 및 증감', '13F holdings and changes')}>
      <colgroup><col/><col className="w-[31%] sm:w-[26%]"/><col className="w-[32%] sm:w-[29%]"/></colgroup>
      <thead>
        <tr className="border-b border-slate-700 text-slate-300">
          <th scope="col" className="py-2 pr-2 text-left">{t('종목', 'Security')}</th>
          {sortColumns.map(({column, label}) => {
            const direction = sort?.column === column ? sort.direction : undefined;
            const Indicator = direction === 'ascending' ? ArrowUp : direction === 'descending' ? ArrowDown : ArrowUpDown;
            return <th key={column} scope="col" aria-sort={direction} className="pl-1 text-right">
              <button type="button" onClick={() => toggleSort(column)}
                className={`inline-flex min-h-11 w-full items-center justify-end gap-1 whitespace-nowrap rounded-sm hover:text-cyan-200 focus-visible:outline-2 focus-visible:outline-cyan-400 ${direction ? 'text-cyan-200' : ''}`}>
                <Indicator className={`size-3 shrink-0 ${direction ? '' : 'text-slate-400'}`} aria-hidden="true"/>
                {label}
              </button>
            </th>;
          })}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-800">
        {orderedHoldings.slice(0, limit).map(row => {
          const {amount, rate} = holdingQuantityChange(row);
          const changeColor = amount > 0 ? 'text-emerald-300' : amount < 0 ? 'text-rose-300' : 'text-slate-400';
          return <tr key={row.key}>
            <th scope="row" className="py-2 pr-2 text-left">
              <span className="block wrap-anywhere font-medium text-slate-100">{row.name}</span>
              {row.detail && <span className="block wrap-anywhere text-xs font-normal text-slate-400">{row.detail}</span>}
            </th>
            <td className="py-2 pl-1 text-right font-semibold whitespace-nowrap tabular-nums text-slate-100">
              {row.latest.toLocaleString(locale)}
            </td>
            <td className={`py-2 pl-1 text-right whitespace-nowrap tabular-nums ${changeColor}`}>
              {signedQuantity.format(amount)}
              <span className="block text-xs">
                {rate === null ? t('신규', 'New') : signedPercent.format(rate)}
              </span>
            </td>
          </tr>;
        })}
      </tbody>
    </table>
    {limit < holdings.length && <button type="button" onClick={() => setLimit(value => value + PAGE_SIZE)}
      className="min-h-11 rounded-lg border border-slate-700 px-3 text-sm text-cyan-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-cyan-400">
      {t('종목 더 보기', 'Show more holdings')}
    </button>}
  </section>;
}

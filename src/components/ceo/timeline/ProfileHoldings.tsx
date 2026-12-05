import { useState } from 'react';
import { useLang } from '../../../i18n';
import { holdingKey, holdingName, holdingSymbol, latestHoldings, portfolios } from '../holdings13f';

const PAGE_SIZE = 30;

export default function ProfileHoldings({portfolioId}: {portfolioId: string}) {
  const {t} = useLang();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const portfolio = portfolios.find(item => item.id === portfolioId);
  if (!portfolio) return null;

  const holdings = latestHoldings(portfolio);
  const date = portfolio.periods[1];
  const typeLabels = {
    share: '',
    call: t('콜옵션', 'Call'),
    put: t('풋옵션', 'Put'),
    principal: t('채권', 'Debt'),
  };

  return <section className="space-y-2 border-t border-slate-800 pt-3" aria-label={t('13F 보유 종목', '13F holdings')}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
      <h3>{t('13F 보유 종목', '13F holdings')}</h3>
      <time dateTime={date} className="text-xs tabular-nums text-slate-400">{date}</time>
    </div>
    <ul className="grid gap-x-4 sm:grid-cols-2">
      {holdings.slice(0, limit).map(row => {
        const detail = [holdingSymbol(row) ?? row[3], typeLabels[row[1]]].filter(Boolean).join(' · ');
        return <li key={holdingKey(row)} className="min-w-0 border-b border-slate-800 py-2 text-sm">
          <span className="block wrap-anywhere font-medium text-slate-100">{holdingName(row)}</span>
          {detail && <span className="block wrap-anywhere text-xs text-slate-400">{detail}</span>}
        </li>;
      })}
    </ul>
    {limit < holdings.length && <button type="button" onClick={() => setLimit(value => value + PAGE_SIZE)}
      className="min-h-11 rounded-lg border border-slate-700 px-3 text-sm text-cyan-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-cyan-400">
      {t('종목 더 보기', 'Show more holdings')}
    </button>}
  </section>;
}

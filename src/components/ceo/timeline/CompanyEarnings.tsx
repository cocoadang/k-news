import { useId } from 'react';
import { useLang } from '../../../i18n';

type Quarter = {
  year: number;
  quarter: number;
  disclosedOn: string;
  revenueMillions: number;
  earnings: number;
};

type Comparison = {
  company: string;
  prior: Quarter;
  latest: Quarter;
  fiscalYear?: true;
  netIncome?: true;
};

// Revenue uses reported consolidated figures. Earnings use GAAP diluted EPS in USD,
// except Anthropic, whose prospectus gives quarterly net income in USD millions.
const comparisons: Readonly<Partial<Record<string, readonly Comparison[]>>> = {
  'jensen-huang': [{
    company: 'NVIDIA',
    fiscalYear: true,
    // EDGAR 0001045810-26-000088 and NVIDIA's August 26 FY27 Q2 release.
    prior: {year: 2027, quarter: 2, disclosedOn: '2026-08-26', revenueMillions: 96221, earnings: 2.46},
    latest: {year: 2027, quarter: 3, disclosedOn: '2026-11-17', revenueMillions: 115844, earnings: 2.70},
  }],
  'elon-musk': [{
    company: 'Tesla',
    // Tesla Q3 2026 Update, financial summary (also contains Q2).
    prior: {year: 2026, quarter: 2, disclosedOn: '2026-07-22', revenueMillions: 28236, earnings: 0.32},
    latest: {year: 2026, quarter: 3, disclosedOn: '2026-10-21', revenueMillions: 28046, earnings: 0.22},
  }, {
    company: 'SpaceX',
    // EDGAR 0001628280-26-052515 and 0001628280-26-066482, Exhibit 99.1.
    prior: {year: 2026, quarter: 2, disclosedOn: '2026-08-04', revenueMillions: 7814, earnings: -0.09},
    latest: {year: 2026, quarter: 3, disclosedOn: '2026-10-20', revenueMillions: 14575, earnings: 0.35},
  }],
  'satya-nadella': [{
    company: 'Microsoft',
    fiscalYear: true,
    // Microsoft IR press releases, FY26 Q4 and FY27 Q1.
    prior: {year: 2026, quarter: 4, disclosedOn: '2026-07-29', revenueMillions: 90007, earnings: 4.81},
    latest: {year: 2027, quarter: 1, disclosedOn: '2026-10-28', revenueMillions: 92279, earnings: 4.92},
  }],
  'sundar-pichai': [{
    company: 'Alphabet',
    // EDGAR 0001652044-26-000066 and 0001652044-26-000080, Exhibit 99.1.
    prior: {year: 2026, quarter: 2, disclosedOn: '2026-07-22', revenueMillions: 119796, earnings: 9.11},
    latest: {year: 2026, quarter: 3, disclosedOn: '2026-10-28', revenueMillions: 127577, earnings: 2.12},
  }],
  'dario-amodei': [{
    company: 'Anthropic',
    netIncome: true,
    // Form 424B4, 0001628280-26-074944, Quarterly Consolidated Statements of Operations.
    prior: {year: 2026, quarter: 2, disclosedOn: '2026-11-19', revenueMillions: 11555, earnings: -66309},
    latest: {year: 2026, quarter: 3, disclosedOn: '2026-11-19', revenueMillions: 16956, earnings: -23291},
  }],
  'bill-ackman': [{
    company: 'Pershing Square Inc.',
    // Form 10-Q, 0001193125-26-349628 and 0001193125-26-450239.
    prior: {year: 2026, quarter: 2, disclosedOn: '2026-08-12', revenueMillions: 54.176772, earnings: -0.11},
    latest: {year: 2026, quarter: 3, disclosedOn: '2026-11-02', revenueMillions: 56.603550, earnings: -0.05},
  }],
  'jamie-dimon': [{
    company: 'JPMorgan Chase & Co.',
    // JPMorgan Chase 3Q26 Form 10-Q, consolidated financial highlights, and Q2/Q3 releases.
    prior: {year: 2026, quarter: 2, disclosedOn: '2026-07-14', revenueMillions: 57347, earnings: 7.70},
    latest: {year: 2026, quarter: 3, disclosedOn: '2026-10-13', revenueMillions: 50172, earnings: 5.57},
  }],
};

export function getCompanyEarnings(personId: string): readonly Comparison[] {
  return Object.hasOwn(comparisons, personId) ? comparisons[personId] ?? [] : [];
}

export function CompanyEarnings({reports}: {reports: readonly Comparison[]}) {
  const {t, locale} = useLang();
  const headingId = useId();
  const currency = {style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol'} as const;
  const compact = new Intl.NumberFormat(locale, {...currency, notation: 'compact', maximumFractionDigits: 1});
  const compactChange = new Intl.NumberFormat(locale, {...currency, notation: 'compact', maximumFractionDigits: 1, signDisplay: 'exceptZero'});
  const perShare = new Intl.NumberFormat(locale, {...currency, minimumFractionDigits: 2, maximumFractionDigits: 2});
  const perShareChange = new Intl.NumberFormat(locale, {...currency, minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero'});
  const percentChange = new Intl.NumberFormat(locale, {style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero'});

  return <section className="space-y-2 border-t border-slate-800 pt-3" aria-labelledby={headingId}>
    <h3 id={headingId}>{t('분기 실적', 'Quarterly earnings')}</h3>
    {reports.map(({company, prior, latest, fiscalYear, netIncome}) => {
      const formatEarnings = (value: number) => netIncome ? compact.format(value * 1e6) : perShare.format(value);
      const difference = latest.earnings - prior.earnings;
      return <table key={company} aria-label={company} className="w-full table-fixed border-collapse text-xs sm:text-sm">
        {reports.length > 1 && <caption className="pb-1 pt-2 text-left font-semibold text-slate-100">{company}</caption>}
        <colgroup><col className="w-[26%]"/><col className="w-[26%]"/><col className="w-[26%]"/><col/></colgroup>
        <thead>
          <tr className="border-b border-slate-700 text-slate-300">
            <th scope="col"><span className="sr-only">{t('항목', 'Metric')}</span></th>
            {[prior, latest].map(period => <th key={period.quarter} scope="col" className="py-2 pl-1 text-right align-bottom">
              <span className="block tabular-nums">
                {fiscalYear ? `FY${period.year} Q${period.quarter}` : t(`${period.year}년 ${period.quarter}Q`, `${period.year} Q${period.quarter}`)}
              </span>
              <time dateTime={period.disclosedOn} title={t('공개일', 'Disclosure date')}
                className="mt-0.5 block text-[10px] font-normal tabular-nums text-slate-400">
                {period.disclosedOn.replaceAll('-', '.')}
              </time>
            </th>)}
            <th scope="col" className="py-2 pl-1 text-right align-bottom">{t('전분기 대비', 'QoQ change')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800 tabular-nums">
          <tr>
            <th scope="row" className="py-2 pr-1 text-left font-medium">{t('매출', 'Revenue')}</th>
            <td className="py-2 pl-1 text-right">{compact.format(prior.revenueMillions * 1e6)}</td>
            <td className="py-2 pl-1 text-right font-semibold text-white">{compact.format(latest.revenueMillions * 1e6)}</td>
            <td className="py-2 pl-1 text-right">
              {prior.revenueMillions ? percentChange.format((latest.revenueMillions - prior.revenueMillions) / prior.revenueMillions) : '—'}
            </td>
          </tr>
          <tr>
            <th scope="row" className="py-2 pr-1 text-left font-medium">
              {netIncome ? t('순이익', 'Net income') : t('희석 EPS', 'Diluted EPS')}
              <span className="block text-[10px] text-slate-400">GAAP</span>
            </th>
            <td className="py-2 pl-1 text-right">{formatEarnings(prior.earnings)}</td>
            <td className="py-2 pl-1 text-right font-semibold text-white">{formatEarnings(latest.earnings)}</td>
            <td className="py-2 pl-1 text-right">{netIncome ? compactChange.format(difference * 1e6) : perShareChange.format(difference)}</td>
          </tr>
        </tbody>
      </table>;
    })}
  </section>;
}

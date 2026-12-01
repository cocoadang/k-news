import {useEffect, useId, useRef} from 'react';
import {X} from 'lucide-react';
import {useLang} from '../../../i18n';
import {druckenmillerPersonId} from './DruckenmillerHistory';

type FilingPeriod = {period: string; filed: string};

type QuarterlyComparison = {
  manager: string;
  description: readonly [string, string];
  descriptionUrl: string;
  portraitUrl?: string;
  note?: readonly [string, string];
  prior: FilingPeriod;
  latest: FilingPeriod;
  rows: {name: string; prior: number; latest: number}[];
};

// Compare common shares by CUSIP and share class in both SEC information tables.
const comparisons: Readonly<Partial<Record<string, QuarterlyComparison>>> = {
  [druckenmillerPersonId]: {
    manager: 'Duquesne Family Office LLC',
    description: ['스탠리 드러켄밀러가 이끄는 패밀리오피스로, 가족 자산을 운용합니다.', 'The family office led by Stanley Druckenmiller manages family assets.'],
    descriptionUrl: 'https://www.chicagobooth.edu/research/clark/events-forums/events-and-forum-speakers/stanley-druckenmiller',
    prior: {
      period: '2026-06-30', filed: '2026-08-14',
    },
    latest: {
      period: '2026-09-30', filed: '2026-11-16',
    },
    rows: [
      {name: 'Amazon', prior: 541600, latest: 772600},
      {name: 'Beam Therapeutics', prior: 153600, latest: 699700},
      {name: 'BBB Foods', prior: 2901733, latest: 1647408},
      {name: 'ADMA Biologics', prior: 2784110, latest: 2212810},
      {name: 'Agnico Eagle Mines', prior: 0, latest: 231050},
      {name: 'Alphabet Class A', prior: 336300, latest: 0},
    ],
  },
  'bill-ackman': {
    manager: 'Pershing Square Inc.',
    description: ['빌 애크먼이 이끄는 대체자산 운용사로, 장기 투자를 하는 펀드 등을 운용합니다.', 'The alternative asset manager led by Bill Ackman manages funds focused on long-term investments.'],
    descriptionUrl: 'https://www.sec.gov/Archives/edgar/data/2026053/000119312526450239/ps-20260930.htm',
    // EDGAR 0001172661-26-003790 and 0001172661-26-005427.
    // Q2 amendment 0001172661-26-005426 adds a separate issuer.
    prior: {period: '2026-06-30', filed: '2026-08-14'},
    latest: {period: '2026-09-30', filed: '2026-11-16'},
    rows: [
      {name: 'Amazon', prior: 8563857, latest: 8505779},
      {name: 'Brookfield Class A', prior: 57481047, latest: 51331099},
      {name: 'Howard Hughes Holdings', prior: 27852064, latest: 27852064},
      {name: 'Microsoft', prior: 6206730, latest: 4064779},
      {name: 'Uber Technologies', prior: 34326200, latest: 34268279},
    ],
  },
  'ken-fisher': {
    manager: 'Fisher Asset Management, LLC',
    description: ['피셔 인베스트먼츠라는 이름으로 개인·가족과 연기금 등 기관의 자산을 운용합니다.', 'Operating as Fisher Investments, it manages assets for individuals, families, and institutions including pension funds.'],
    descriptionUrl: 'https://www.fisherinvestments.com/en-us/about/press-center/facts-and-figures/aum',
    // EDGAR 0000850529-26-000006 and 0000850529-26-000009.
    prior: {period: '2026-06-30', filed: '2026-08-04'},
    latest: {period: '2026-09-30', filed: '2026-11-06'},
    rows: [
      {name: 'NVIDIA', prior: 90935947, latest: 92832145},
      {name: 'Apple', prior: 57610104, latest: 58446275},
      {name: 'Alphabet Class A', prior: 39989840, latest: 40659406},
      {name: 'Microsoft', prior: 26611728, latest: 27143624},
      {name: 'Amazon', prior: 34978432, latest: 35573420},
    ],
  },
  'ken-griffin': {
    manager: 'Citadel Advisors LLC',
    description: ['켄 그리핀이 설립한 시타델의 자산운용사로, 주식·채권 등에서 여러 투자 전략을 운용합니다.', 'The investment adviser for Ken Griffin’s Citadel runs multiple strategies across markets including equities and credit.'],
    descriptionUrl: 'https://www.citadel.com/who-we-are/',
    // EDGAR 0001104659-26-104387 (Q2 restatement) and 0001104659-26-128228.
    // Sum each CUSIP's common-share rows across reporting managers in the filing.
    prior: {period: '2026-06-30', filed: '2026-09-02'},
    latest: {period: '2026-09-30', filed: '2026-11-16'},
    note: ['2분기는 9월 2일 정정 공시 기준입니다.', 'The Q2 figures use the September 2 restatement.'],
    rows: [
      {name: 'NVIDIA', prior: 11815467, latest: 11660790},
      {name: 'Microsoft', prior: 3770405, latest: 5839847},
      {name: 'Tesla', prior: 1226238, latest: 2549820},
      {name: 'Alphabet Class A', prior: 2990581, latest: 2201127},
      {name: 'Amazon', prior: 10882003, latest: 4793901},
    ],
  },
  'howard-marks': {
    manager: 'Oaktree Capital Management, L.P.',
    description: ['하워드 막스가 공동 설립한 대체자산 운용사로, 부실채권과 사모대출 등 신용 투자에 강점을 두고 있습니다.', 'Co-founded by Howard Marks, Oaktree invests in alternative assets with an emphasis on credit, including distressed debt and private lending.'],
    descriptionUrl: 'https://www.oaktreecapital.com/about',
    // EDGAR 0000949509-26-000005 (Q2) and 0001193125-26-467250 (Q3).
    // In Brookfield's Q3 restatement, manager number 7 identifies Oaktree Capital Management.
    prior: {period: '2026-06-30', filed: '2026-08-14'},
    latest: {period: '2026-09-30', filed: '2026-11-18'},
    note: ['3분기는 브룩필드 정정 공시에서 오크트리에 귀속된 종목 기준입니다.', 'Q3 shows holdings attributed to Oaktree in Brookfield’s restatement.'],
    rows: [
      {name: 'TORM', prior: 20329874, latest: 6329874},
      {name: 'Bausch + Lomb', prior: 3441042, latest: 4565719},
      {name: 'Core Scientific', prior: 4993708, latest: 3735346},
      {name: 'Barrick Mining', prior: 3206087, latest: 1642668},
      {name: 'Surgery Partners', prior: 862588, latest: 1612805},
    ],
  },
  'michael-burry': {
    manager: 'Scion Asset Management, LLC',
    description: ['마이클 버리가 설립한 자산운용사입니다. 미국 SEC 투자자문업 등록은 2025년 11월에 종료됐습니다.', 'Michael Burry founded Scion Asset Management. Its SEC investment adviser registration ended in November 2025.'],
    descriptionUrl: 'https://adviserinfo.sec.gov/Firm/167772',
    portraitUrl: 'https://news.vanderbilt.edu/2011/09/06/contributors-for-the-summer-2011-issue/',
    // EDGAR 0001879202-25-000038 and 0001649339-25-000007.
    prior: {period: '2025-06-30', filed: '2025-08-14'},
    latest: {period: '2025-09-30', filed: '2025-11-03'},
    note: ['2025년 2·3분기 과거 공시입니다.', 'Historical filings for Q2 and Q3 2025.'],
    rows: [
      {name: 'Lululemon', prior: 50000, latest: 100000},
      {name: 'Molina Healthcare', prior: 0, latest: 125000},
      {name: 'SLM', prior: 0, latest: 480054},
      {name: 'Estée Lauder Class A', prior: 150000, latest: 0},
      {name: 'UnitedHealth', prior: 20000, latest: 0},
    ],
  },
  'ray-dalio': {
    manager: 'Bridgewater Associates, LP',
    description: ['레이 달리오가 설립한 글로벌 매크로 운용사로, 각국 경제와 시장을 분석해 기관 자산을 운용합니다.', 'Founded by Ray Dalio, Bridgewater is a global macro manager that invests for institutions based on economic and market research.'],
    descriptionUrl: 'https://www.bridgewater.com/',
    // EDGAR 0001350694-26-000003 and 0001350694-26-000004.
    prior: {period: '2026-06-30', filed: '2026-08-14'},
    latest: {period: '2026-09-30', filed: '2026-11-16'},
    note: ['레이 달리오가 창업한 브리지워터의 기관 공시입니다.', 'Institutional filings of Bridgewater, founded by Ray Dalio.'],
    rows: [
      {name: 'NVIDIA', prior: 3866195, latest: 2688221},
      {name: 'Amazon', prior: 2025481, latest: 970756},
      {name: 'Alphabet Class A', prior: 1322176, latest: 460233},
      {name: 'Microsoft', prior: 711896, latest: 221261},
      {name: 'Tesla', prior: 0, latest: 7220},
    ],
  },
  'jamie-dimon': {
    manager: 'JPMorgan Chase & Co.',
    description: ['제이미 다이먼이 이끄는 금융그룹으로, 개인·기업금융과 투자은행, 자산운용 사업을 운영합니다.', 'Led by Jamie Dimon, the financial group operates consumer and commercial banking, investment banking, and asset management businesses.'],
    descriptionUrl: 'https://www.jpmorganchase.com/about',
    // EDGAR 0000019617-26-000325 and 0000019617-26-000404.
    // Sum all common-share rows per CUSIP; options are reported with separate CUSIPs.
    prior: {period: '2026-06-30', filed: '2026-08-12'},
    latest: {period: '2026-09-30', filed: '2026-11-12'},
    note: ['JP모건체이스 그룹의 기관 공시 기준입니다.', 'Based on JPMorgan Chase’s group institutional filings.'],
    rows: [
      {name: 'NVIDIA', prior: 449404578, latest: 462163595},
      {name: 'Amazon', prior: 167979147, latest: 179422440},
      {name: 'Microsoft', prior: 135173516, latest: 157973965},
      {name: 'Alphabet Class A', prior: 91919476, latest: 94118201},
      {name: 'Tesla', prior: 41972287, latest: 33111574},
    ],
  },
};

export function hasQuarterlyFilings(personId: string) {
  return Object.hasOwn(comparisons, personId);
}

export function QuarterlyFilings({personId, onClose}: {personId: string; onClose: () => void}) {
  const {t, locale} = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const comparison = comparisons[personId];

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  if (!comparison) return null;
  const {manager, description, descriptionUrl, portraitUrl, prior, latest, rows, note} = comparison;
  return <dialog ref={dialog} className="tl-directory tl-filing-dialog" aria-labelledby={titleId} onClose={onClose}>
    <header>
      <h2 id={titleId}>{manager}</h2>
      <form method="dialog">
        <button className="tl-directory-close" aria-label={t('닫기', 'Close')} autoFocus>
          <X size={21} aria-hidden="true"/>
        </button>
      </form>
    </header>
    <div className="space-y-3 p-3 sm:p-4">
      <p className="text-sm text-slate-200">{t(...description)}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <a href={descriptionUrl} target="_blank" rel="noreferrer">{t('회사 소개 출처', 'Company overview source')} ↗</a>
        {portraitUrl && <a href={portraitUrl} target="_blank" rel="noreferrer">{t('실제 사진 보기', 'View verified portrait')} ↗</a>}
      </div>
      <h3 className="border-t border-slate-800 pt-3">{t('분기 공시 · 13F', 'Quarterly filings · 13F')}</h3>
      <table className="w-full table-fixed border-collapse text-xs sm:text-sm" aria-label={t('분기별 보유 주식 수', 'Quarterly share counts')}>
        <colgroup><col/><col className="w-[29%]"/><col className="w-[29%]"/></colgroup>
        <thead>
          <tr className="border-b border-slate-700 text-slate-200">
            <th scope="col" className="py-2 pr-2 text-left align-bottom">{t('종목', 'Company')}</th>
            {[prior, latest].map(({period, filed}) => {
              const compactDate = filed.slice(filed.slice(0, 4) === period.slice(0, 4) ? 5 : 2).replaceAll('-', '.');
              return <th key={period} scope="col" className="py-2 pl-1 text-right align-bottom">
                <time dateTime={period} className="block whitespace-nowrap text-xs tabular-nums">{period}</time>
                <span className="mt-0.5 block whitespace-nowrap text-[11px] font-normal tabular-nums text-slate-400">
                  {t('공개', 'Filed')} <time dateTime={filed} title={filed}>
                    <span className="sm:hidden" aria-hidden="true">{compactDate}</span>
                    <span className="sr-only sm:not-sr-only">{filed}</span>
                  </time>
                </span>
              </th>;
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800">
          {rows.map(row => <tr key={row.name}>
            <th scope="row" className="break-words py-2 pr-2 text-left font-medium text-slate-100">
              {row.name}
              <span className="block text-xs text-cyan-300">{row.prior === 0 ? t('신규', 'New') : row.latest === 0 ? t('목록 제외', 'No longer listed') : row.latest > row.prior ? t('확대', 'Increased') : row.latest < row.prior ? t('축소', 'Reduced') : t('유지', 'Unchanged')}</span>
            </th>
            <td className="py-2 pl-1 text-right tabular-nums text-slate-300">{row.prior.toLocaleString(locale)}</td>
            <td className="py-2 pl-1 text-right font-semibold tabular-nums text-white">{row.latest.toLocaleString(locale)}</td>
          </tr>)}
        </tbody>
      </table>
      {note && <p className="text-xs text-slate-400">{t(...note)}</p>}
    </div>
  </dialog>;
}

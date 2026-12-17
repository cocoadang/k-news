import {deepStrictEqual, equal, match, ok} from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {holdingKey, holdingQuantityChange, holdingSymbol, latestHoldings, portfolios, sortHoldings, type Holding} from './holdings13f';
import {leopoldProfile, portfolioIdByPerson} from './timeline/filingProfiles';
import ProfileHoldings from './timeline/ProfileHoldings';
import {getQuarterlyComparison} from './timeline/quarterlyComparisons';
import {CompanyEarnings, getCompanyEarnings} from './timeline/CompanyEarnings';

const quantities = (row: Holding) => ({prior: row[4], latest: row[5]});

test('every 13F dataset is reachable from a distinct person profile', () => {
  deepStrictEqual(Object.values(portfolioIdByPerson).sort(), portfolios.map(p => p.id).sort());
  equal(portfolioIdByPerson[leopoldProfile.id], 'situational-awareness');
});

test('profile lists contain only the latest reported holdings in descending value order', () => {
  for (const p of portfolios) {
    const latest = latestHoldings(p);
    equal(new Set(latest.map(holdingKey)).size, latest.length);
    equal(latest.length, p.holdings.filter(row => row[5] > 0).length);
    ok(latest.every((row, index) => index === 0 || latest[index - 1][7] >= row[7]));
    ok(p.sources.every(sources => sources.length && sources.every(source => source.url.startsWith('https://www.sec.gov/Archives/edgar/data/'))));
  }
});

test('Duquesne drops exited Alphabet and shows Seagate shares and calls separately', () => {
  const portfolio = portfolios.find(p => p.id === 'duquesne')!;
  const latest = latestHoldings(portfolio);
  equal(latest[0][0], '632307104');
  ok(!latest.some(row => holdingKey(row) === '02079K305:share'));
  deepStrictEqual(latest.filter(row => row[0] === 'G7997R103').map(row => row[1]), ['share', 'call']);
});

test('quarterly changes distinguish new holdings, reductions, increases and unchanged quantities', () => {
  const portfolio = portfolios.find(p => p.id === 'duquesne')!;
  const shares = portfolio.holdings.find(row => holdingKey(row) === '632307104:share')!;
  const calls = portfolio.holdings.find(row => holdingKey(row) === 'G7997R103:call')!;
  deepStrictEqual(holdingQuantityChange(quantities(shares)), {amount: -25640, rate: -25640 / 3186306});
  deepStrictEqual(holdingQuantityChange(quantities(calls)), {amount: 98000, rate: null});
  const unchanged = portfolios.flatMap(latestHoldings).find(row => row[4] === row[5])!;
  deepStrictEqual(holdingQuantityChange(quantities(unchanged)), {amount: 0, rate: 0});
  const increased = portfolio.holdings.find(row => holdingKey(row) === '023135106:share')!;
  deepStrictEqual(holdingQuantityChange(quantities(increased)), {amount: 231000, rate: 231000 / 541600});
});

test('tickers identify the exact 13F security and do not substitute the filing class', () => {
  const pershing = portfolios.find(p => p.id === 'pershing-square')!;
  const expected = {
    '45866F104': 'ICE',
    '64110L106': 'NFLX',
    '71531T105': 'PSUS',
    '71531U102': 'PS',
    '90353T100': 'UBER',
    'H01301128': 'ALC',
  };
  for (const [cusip, symbol] of Object.entries(expected)) {
    const row = pershing.holdings.find(holding => holding[0] === cusip)!;
    equal(holdingSymbol(row), symbol);
  }
  equal(holdingSymbol(['UNKNOWN00', 'share', 'Unmapped', 'COM', 0, 1, 0, 1]), undefined);
  equal(holdingSymbol(['64110L106', 'principal', 'Netflix', 'NOTE', 0, 1, 0, 1]), undefined);
});

test('profile sorting uses numeric quantities and signed quantity changes without reordering the input', () => {
  const portfolio = portfolios.find(p => p.id === 'duquesne')!;
  const duquesne = latestHoldings(portfolio).map(row => ({key: holdingKey(row), ...quantities(row)}));
  const jpmorgan = getQuarterlyComparison('jamie-dimon')!.rows.map(row => ({key: row.name, ...row}));
  for (const rows of [duquesne, jpmorgan]) {
    const originalKeys = rows.map(row => row.key);
    for (const column of ['quantity', 'change'] as const) {
      const value = column === 'quantity'
        ? (row: typeof duquesne[number]) => row.latest
        : (row: typeof duquesne[number]) => row.latest - row.prior;
      for (const direction of ['ascending', 'descending'] as const) {
        const ordered = sortHoldings(rows, {column, direction});
        const sign = direction === 'ascending' ? 1 : -1;
        deepStrictEqual(ordered.map(value), rows.map(value).sort((a, b) => sign * (a - b)));
        deepStrictEqual(ordered.map(row => row.key).sort(), [...originalKeys].sort());
      }
    }
    deepStrictEqual(rows.map(row => row.key), originalKeys);
  }
});

test('selected filings and complete portfolios display the same sortable holdings columns', () => {
  const jpmorgan = renderToStaticMarkup(createElement(ProfileHoldings, {comparison: getQuarterlyComparison('jamie-dimon')!}));
  const duquesne = renderToStaticMarkup(createElement(ProfileHoldings, {portfolioId: 'duquesne'}));
  for (const markup of [jpmorgan, duquesne]) {
    match(markup, /<th[^>]*>종목<\/th>.*보유 수량<\/button>.*증감<\/button>/);
  }
  match(jpmorgan, /13F 주요 종목.*2026-06-30.*2026-09-30/);
  match(jpmorgan, /NVIDIA.*NVDA.*462,163,595.*\+12,759,017.*\+2\.84%/);
  match(jpmorgan, /Tesla.*TSLA.*33,111,574.*-8,860,713.*-21\.11%/);
  const scion = renderToStaticMarkup(createElement(ProfileHoldings, {comparison: getQuarterlyComparison('michael-burry')!}));
  match(scion, /Molina Healthcare.*125,000.*신규/);
  match(scion, /Estée Lauder Class A.*>0<\/td>.*-150,000.*-100%/);
});

test('profile units distinguish securities, absolute changes, percent changes and earnings per share', () => {
  const jpmorgan = renderToStaticMarkup(createElement(ProfileHoldings, {comparison: getQuarterlyComparison('jamie-dimon')!}));
  const duquesne = renderToStaticMarkup(createElement(ProfileHoldings, {portfolioId: 'duquesne'}));
  match(jpmorgan, /NVDA · 주/);
  match(jpmorgan, /절대량과 증감률/);
  match(duquesne, /콜옵션 · 기초주식\(주\)/);
  const alphabet = renderToStaticMarkup(createElement(CompanyEarnings, {reports: getCompanyEarnings('sundar-pichai')}));
  const anthropic = renderToStaticMarkup(createElement(CompanyEarnings, {reports: getCompanyEarnings('dario-amodei')}));
  match(alphabet, /분기 실적 · 미국 달러/);
  match(alphabet, /매출.*USD.*증감률.*희석 EPS.*GAAP · USD\/주.*USD\/주/s);
  match(anthropic, /순이익.*GAAP · USD.*USD/s);
});

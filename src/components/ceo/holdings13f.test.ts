import {deepStrictEqual, equal, ok} from 'node:assert/strict';
import {test} from 'node:test';
import {holdingKey, holdingQuantityChange, holdingSymbol, latestHoldings, portfolios, sortHoldings} from './holdings13f';
import {leopoldProfile, portfolioIdByPerson} from './timeline/filingProfiles';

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
  deepStrictEqual(holdingQuantityChange(shares), {amount: -25640, rate: -25640 / 3186306});
  deepStrictEqual(holdingQuantityChange(calls), {amount: 98000, rate: null});
  const unchanged = portfolios.flatMap(latestHoldings).find(row => row[4] === row[5])!;
  deepStrictEqual(holdingQuantityChange(unchanged), {amount: 0, rate: 0});
  const increased = portfolio.holdings.find(row => holdingKey(row) === '023135106:share')!;
  deepStrictEqual(holdingQuantityChange(increased), {amount: 231000, rate: 231000 / 541600});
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
  const rows = latestHoldings(portfolio);
  const originalKeys = rows.map(holdingKey);
  for (const column of ['quantity', 'change'] as const) {
    const value = column === 'quantity'
      ? (row: typeof rows[number]) => row[5]
      : (row: typeof rows[number]) => row[5] - row[4];
    for (const direction of ['ascending', 'descending'] as const) {
      const ordered = sortHoldings(rows, {column, direction});
      const sign = direction === 'ascending' ? 1 : -1;
      deepStrictEqual(ordered.map(value), rows.map(value).sort((a, b) => sign * (a - b)));
      deepStrictEqual(ordered.map(holdingKey).sort(), [...originalKeys].sort());
    }
  }
  deepStrictEqual(rows.map(holdingKey), originalKeys);
});

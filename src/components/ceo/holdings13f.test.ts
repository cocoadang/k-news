import {deepStrictEqual, equal, ok} from 'node:assert/strict';
import {test} from 'node:test';
import {
  allSecurities, compareHolding, holdingChange, holdingKey, matchesHolding, portfolios,
  portfolioTotal, weightInShares,
} from './holdings13f';

test('each portfolio contains unique position keys and two quarters of SEC sources', () => {
  equal(portfolios.length, 5);
  for (const p of portfolios) {
    equal(new Set(p.holdings.map(holdingKey)).size, p.holdings.length);
    ok(p.sources.every(sources => sources.length && sources.every(source => source.url.startsWith('https://www.sec.gov/Archives/edgar/data/'))));
  }
});

test('Duquesne shares and calls remain separate and only shares contribute to weights', () => {
  const portfolio = portfolios.find(p => p.id === 'duquesne')!;
  const seagate = portfolio.holdings.filter(row => matchesHolding(row, 'STX'));
  deepStrictEqual(seagate.map(row => [row[1], row[4], row[5]]), [
    ['call', 0, 98000], ['share', 122000, 341790],
  ]);
  const total = portfolioTotal(portfolio);
  equal(weightInShares(seagate[0], total), null);
  equal(weightInShares(seagate[1], total), 315247 / total);
  ok(Math.abs(portfolio.holdings.reduce((sum, row) => sum + (weightInShares(row, total) ?? 0), 0) - 1) < 1e-12);
});

test('the Alphabet Class A comparison excludes Class C and keeps the removed Duquesne position', () => {
  const alphabet = allSecurities.find(row => matchesHolding(row, 'GOOGL'))!;
  equal(holdingKey(alphabet), '02079K305:share');
  const comparison = compareHolding(alphabet);
  ok(comparison.length > 1);
  ok(comparison.every(({row}) => holdingKey(row) === '02079K305:share'));
  const duquesne = comparison.find(({portfolio}) => portfolio.id === 'duquesne')!.row;
  deepStrictEqual([duquesne[4], duquesne[5], holdingChange(duquesne[4], duquesne[5]).status], [336300, 0, 'removed']);
});

test('the Pershing Square prior quarter includes the filing that adds holdings', () => {
  const p = portfolios.find(portfolio => portfolio.id === 'pershing-square')!;
  deepStrictEqual(p.sources[0].map(source => source.filed), ['2026-08-14', '2026-11-16']);
  equal(p.holdings.reduce((sum, row) => sum + row[6], 0), 19465692772 + 6055759509);
});

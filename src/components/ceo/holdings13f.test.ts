import {deepStrictEqual, equal, ok} from 'node:assert/strict';
import {test} from 'node:test';
import {holdingKey, latestHoldings, portfolios} from './holdings13f';
import {filingOnlyProfiles, portfolioIdByPerson} from './timeline/filingProfiles';

test('every 13F dataset is reachable from a distinct person profile', () => {
  deepStrictEqual(Object.values(portfolioIdByPerson).sort(), portfolios.map(p => p.id).sort());
  ok(filingOnlyProfiles.every(person => portfolioIdByPerson[person.id]));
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

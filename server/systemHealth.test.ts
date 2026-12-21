import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchSystemHealth } from './systemHealth';

const ofr = 'https://www.financialresearch.gov/financial-stress-index/data/fsi.csv';
const cofer = 'https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.STA/COFER/~/G001.AFXRA.CI_USD.SHRO_PT.Q?lastNObservations=8';
const mmf = 'https://www.ici.org/research/stats/mmf';

function mockSources(t: test.TestContext, bodies: Record<string, string>) {
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url in bodies ? new Response(bodies[url]) : new Response(null, { status: 503 }));
}

function imfResponse(currency = 'CI_USD') {
  const series = ['G001', 'AFXRA', currency, 'SHRO_PT', 'Q'].map(id => ({ values: [{ id }] }));
  const values = ['2024-Q2', '2023-Q4', '2024-Q1', '2024-Q3', '2024-Q4', '2024-Q5', '9999-Q1'].map(value => ({ value }));
  const observations = { 0: ['56.815231'], 1: [57.2], 2: [null], 3: [''], 4: [101], 5: [55], 6: [52], 9: [51] };
  return JSON.stringify({ data: {
    structures: [{ dimensions: { series, observation: [{ id: 'TIME_PERIOD', values }] } }],
    dataSets: [{ series: { '0:0:0:0:0': { observations } } }],
  } });
}

test('OFR selects the global FSI, preserves zero and returns the latest eight valid dates in order', async t => {
  const rows = Array.from({ length: 9 }, (_, i) => `2024-01-0${i + 1},4,${i}`).reverse();
  mockSources(t, {
    [ofr]: ['Date,United States,OFR FSI', ...rows, '2024-01-09,5,-1.294', '2024-01-10,5,0',
      '2024-02-30,5,1', '2024-02-01,5,', '2024-02-02,5,NaN', '9999-01-01,5,1'].join('\r\n'),
    [cofer]: '<html>Provider error</html>',
  });
  const { additional, us } = await fetchSystemHealth();
  assert.equal(additional.ofr.length, 8);
  assert.deepEqual(additional.ofr[0], { date: '2024-01-03', value: 2 });
  assert.deepEqual(additional.ofr.slice(-2), [{ date: '2024-01-09', value: -1.294 }, { date: '2024-01-10', value: 0 }]);
  assert.deepEqual(additional.cofer, []);
  assert.deepEqual(additional.mmf, []);
  assert.equal(us.nfci, null);
});

test('COFER matches quarterly USD shares to their SDMX periods even when other providers fail', async t => {
  mockSources(t, { [cofer]: imfResponse(), [ofr]: 'Date,United States\n2024-02-01,-0.621' });
  const { additional } = await fetchSystemHealth();
  assert.deepEqual(additional.ofr, []);
  assert.deepEqual(additional.cofer, [{ date: '2023-Q4', value: 57.2 }, { date: '2024-Q2', value: 56.815231 }]);
});

test('ICI totals remain available independently, and another currency cannot appear as USD', async t => {
  mockSources(t, {
    [cofer]: imfResponse('CI_EUR'),
    [mmf]: '<h5>Assets of Money Market Funds<br>Billions of dollars</h5><table>' +
      '<tr><th></th><th>12/11/2024</th><th>12/4/2024</th></tr>' +
      '<tr><td>Total</td><td>8,067.57</td><td>8,090.79</td></tr></table>',
  });
  const { additional } = await fetchSystemHealth();
  assert.deepEqual(additional.cofer, []);
  assert.deepEqual(additional.mmf, [{ date: '2024-12-04', value: 8090.79 }, { date: '2024-12-11', value: 8067.57 }]);
});

const fedDaily = 'https://www.federalreserve.gov/releases/h10/summary/jrxwtfb_nb.htm';
const beaGdp = 'https://www.bea.gov/data/gdp/gross-domestic-product';

test('publisher fallback preserves exact daily dates and quarterly periods when FRED fails', async t => {
  t.mock.timers.enable({apis: ['Date'], now: new Date('2026-12-21T12:00:00Z')});
  mockSources(t, {
    [fedDaily]: '<h5>Nominal Broad Dollar Index - Daily Index</h5><table><tr><td>11-DEC-26</td><td>125.1602</td></tr>' +
      '<tr><td>10-DEC-26</td><td>125.2032</td></tr> 12-DEC-26 ND 31-FEB-26 999.00 22-DEC-26 999.00</table>',
    [beaGdp]: '<table class="bea-special table-invisible"><tr><td><div>Q3 2026 (2nd)</div></td><td>+4.3%</td></tr>' +
      '<tr><td>Q4 2026</td><td>+99%</td></tr><tr><td>Q2 2026</td><td>−0.5%</td></tr></table>' +
      'Real gross domestic product (GDP) increased at an annual rate of 4.3 percent.',
  });
  const result = await fetchSystemHealth();
  assert.deepEqual(result.usHistory.dollar, [{date: '2026-12-10', value: 125.2032}, {date: '2026-12-11', value: 125.1602}]);
  assert.deepEqual(result.usHistory.growth, [{date: '2026-04-01', value: -0.5}, {date: '2026-07-01', value: 4.3}]);
  assert.equal(result.seriesInfo.growth.provider, 'BEA');
  assert.equal(result.seriesInfo.dollar.provider, 'Fed');
  assert.equal(result.seriesInfo.dollar.stored, false);
});

test('a partial outage uses dated verified fallback and does not reset the cache lifetime', async t => {
  const seen = Date.parse('2026-12-21T12:00:00Z');
  t.mock.timers.enable({apis: ['Date'], now: seen});
  const sources = {
    [ofr]: 'Date,OFR FSI\n2026-12-15,-1.317',
    [beaGdp]: '<table class="bea-special"><tr><td>Q3 2026</td><td>+99%</td></tr></table>Nominal GDP',
    [fedDaily]: 'Real Broad Dollar Index - Monthly Index 11-DEC-26 999.99',
    [mmf]: '<h5>Assets of Money Market Funds&nbsp;<br>Billions of dollars</h5><table>' +
      '<tr><th></th><th>12/16/2026</th><th>12/9/2026</th></tr>' +
      '<tr><td>Total</td><td>8,067.57</td><td>8,090.79</td></tr></table>',
  };
  mockSources(t, sources);
  const cache = {};
  const initial = await fetchSystemHealth(cache);
  assert.equal(initial.seriesInfo.growth.stored, true);
  assert.equal(initial.seriesInfo.dollar.stored, true);
  assert.equal(initial.seriesInfo.mmf.stored, false);
  assert.equal(initial.us.dollar.date, '2026-12-11');
  delete sources[mmf];
  t.mock.timers.setTime(seen + 86400000);
  const next = await fetchSystemHealth(cache);
  assert.equal(next.seriesInfo.mmf.stored, true);
  assert.equal(next.seriesInfo.mmf.checkedAt, initial.collectedAt);
  assert.deepEqual(next.additional.mmf, initial.additional.mmf);
  t.mock.timers.setTime(seen + 15 * 86400000);
  const expired = await fetchSystemHealth(cache);
  assert.equal(expired.us.dollar, null);
  assert.equal(expired.us.growth, null);
  assert.deepEqual(expired.additional.mmf, []);
});

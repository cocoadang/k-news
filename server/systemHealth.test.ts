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

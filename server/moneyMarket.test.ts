import assert from 'node:assert/strict';
import test from 'node:test';
import { recentMoneyMarket } from './moneyMarket.ts';

const release = `
<h5><span><strong>Assets of Money Market Funds</strong></span><br><span>Billions of dollars</span></h5>
<table class="table"><tbody>
  <tr><td>&nbsp;</td><td><strong>12/16/2026</strong></td><td>12/9/2026</td><td>$ Change*</td><td>12/2/2026</td></tr>
  <tr><td>Government</td><td>6,676.04</td><td>6,705.49</td><td>-29.44</td><td>6,686.45</td></tr>
  <tr><td><span><strong>Total&nbsp;</strong></span></td>
    <td><p><strong>8,067.57</strong></p></td><td>8,090.79</td><td>-23.22</td><td>8,075.61</td></tr>
  <tr><td>Retail</td><td>3,130.29</td><td>3,126.82</td><td>3.47</td><td>3,114.98</td></tr>
</tbody></table>`;

test('ICI uses dated total assets in billions, oldest first, excluding future observations', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(release));
  const history = [
    { date: '2026-12-02', value: 8075.61 },
    { date: '2026-12-09', value: 8090.79 },
    { date: '2026-12-16', value: 8067.57 },
  ];
  assert.deepEqual(await recentMoneyMarket('2026-12-21T00:00:00Z'), history);
  assert.deepEqual(await recentMoneyMarket('2026-12-09T00:00:00Z'), history.slice(0, 2));
});

test('ICI rejects changed units, missing or malformed totals, gaps and HTTP failures', async t => {
  const responses = [
    new Response(release.replace('Billions', 'Millions')),
    new Response(release.replace('Total', 'Subtotal')),
    new Response(release.replace('8,067.57', '8,06.57')),
    new Response(release.replace('12/9/2026', '12/2/2026')),
    new Response(release.replace('12/16/2026', '12/31/2026')),
    new Response(release, { status: 503 }),
  ];
  let current: Response;
  t.mock.method(globalThis, 'fetch', async () => current);
  for (current of responses) await assert.rejects(recentMoneyMarket('2026-12-31'), /ICI/);
});

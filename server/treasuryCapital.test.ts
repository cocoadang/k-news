import assert from 'node:assert/strict';
import test from 'node:test';
import { recentTreasuryCapital } from './treasuryCapital.ts';

const table = [
  'Table 1: U.S. Long-Term Securities Held by Foreign Residents',
  'Millions of dollars\t\t\t',
  'country\tcountry_code\tdate\tfor_lt_total_pos\tfor_lt_total_net\tfor_lt_treas_net',
  'Grand Total\t99996\t2026-10\t39485942\t-29078\t-22782',
  'Grand Total\t99996\t2026-08\t39909734\t112118\t108705',
  'Grand Total\t99996\t2026-09\t39755769\t191727\t80766',
  'Of which Foreign Official\t99990\t2026-10\t10\t1\t2',
  'Grand Total\t99996\t2026-07\t100\tn.a.\t50',
].join('\r\n');

test('TIC uses global net U.S. sales, not positions or Treasury bonds alone, in billions', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(table));
  const history = [
    { date: '2026-08', value: 112.1 },
    { date: '2026-09', value: 191.7 },
    { date: '2026-10', value: -29.1 },
  ];
  assert.deepEqual(await recentTreasuryCapital('2026-12-21T00:00:00Z'), history);
  assert.deepEqual(await recentTreasuryCapital('2026-09-30T12:00:00Z'), history.slice(0, 2));
});

test('TIC rejects changed units, missing columns, duplicate months and failed requests', async t => {
  for (const response of [
    new Response(table.replace('Millions', 'Billions')),
    new Response(table.replace('for_lt_total_net', 'for_lt_total_valchg')),
    new Response(table.replace('2026-09', '2026-10')),
    new Response(table.replaceAll('99996', '99991')),
    new Response(table, { status: 503 }),
  ]) {
    const mock = t.mock.method(globalThis, 'fetch', async () => response);
    await assert.rejects(recentTreasuryCapital('2026-12-21'), /Treasury TIC/);
    mock.mock.restore();
  }
});

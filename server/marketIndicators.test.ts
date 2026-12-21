import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchFearGreed } from './marketIndicators';
import { fearGreedReading } from '../src/components/StrategyMenu';
import { mergeHealthResponse } from '../src/components/SystemHealthMenu';
import type { Live } from '../src/components/useStrategyData';

const now = Date.parse('2026-12-21T12:00:00Z');

test('a rejected CNN request backs off, carries the original date briefly and expires', async t => {
  t.mock.timers.enable({apis: ['Date'], now});
  let calls = 0;
  const index = {score: 40.5, timestamp: new Date(now).toISOString(), rating: 'fear'};
  t.mock.method(globalThis, 'fetch', async () => ++calls === 1
    ? Response.json({fear_and_greed: index}) : new Response(null, {status: 418}));
  const current = await fetchFearGreed();
  assert.equal(current.asOf, index.timestamp);
  t.mock.timers.setTime(now + 16 * 60_000);
  const [a, b] = await Promise.all([fetchFearGreed(), fetchFearGreed()]);
  assert.deepEqual(a, {...current, stored: true});
  assert.deepEqual(a, b);
  await fetchFearGreed();
  assert.equal(calls, 2);
  t.mock.timers.setTime(now + 5 * 86400000);
  assert.equal(await fetchFearGreed(), null);
});

test('the displayed sentiment score has the correct source and trading date and never uses invalid or future data', () => {
  const cnn = {value: 25, label: 'fear', asOf: '2026-12-19T00:30:00Z'};
  const live = {asOf:'2026-12-18', market: {fearGreed: {score: 35}}} as Live;
  assert.equal(fearGreedReading(cnn, live, now).date, '2026-12-18');
  assert.equal(fearGreedReading(cnn, live, now).provider, 'CNN');
  assert.deepEqual(fearGreedReading(null, live, now), {value:35, date:live.asOf, provider:'KS Wealth', stored:true});
  assert.equal(fearGreedReading(cnn, {...live, asOf:'2026-12-21'}, now).value, 35);
  assert.equal(fearGreedReading({...cnn, value:-1}, {...live, asOf:'2026-12-22'}, now), null);
  assert.equal(fearGreedReading(null, {...live, asOf:'2026-12-01'}, now), null);
});

test('economic cards identify stored observations and alternate original publishers', () => {
  const point = { date: '2026-07-01', value: 4.3 };
  const result = mergeHealthResponse({ us: { growth: point }, usHistory: { growth: [point] },
    seriesInfo: {growth: {provider: 'BEA', stored: false}, mmf: {provider: 'ICI', stored: true}},
    additional: { mmf: [{ date: '2026-12-16', value: 8067.57 }] } });
  assert.equal(result.metrics.growth.provider, 'BEA');
  assert.equal(result.metrics.growth.note, '');
  assert.match(result.additional.mmf.note, /저장값/);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INVESTING_CHANNELS } from '../server/wallstreet/programmes.mjs';
import { verifyInventoryLedger } from './outlook-inventory-ledger.mjs';

const channel = INVESTING_CHANNELS.find(row => row.id === 'jeoningu');
const through = '2026-12-17';
const ids = ['abcdefghij1', 'abcdefghij2', 'abcdefghij3'];
const observe = (id, patch = {}) => ({ id, channelId: channel.channelId,
  watchUrl: 'https://www.youtube.com/watch?v=' + id,
  publishedAt: '2020-01-01T00:15:00+09:00', isPublic: true, wasOrIsLive: false,
  inShortsTab: false, inStreamsTab: false, ...patch });
const witness = (patch = {}) => ({ version: 1, channelId: channel.channelId,
  videosTabUrl: 'https://www.youtube.com/channel/' + channel.channelId + '/videos',
  selectedTab: 'videos', sort: 'latest', observedAt: '2026-12-17T19:15:00+09:00',
  pages: [{ index: 1, ids: [ids[0]], after: 'more' }, { index: 2, ids: [ids[1], ids[2]], after: 'end' }],
  watch: ids.map(id => observe(id)), ...patch });

test('partial or uncertain final page never becomes a complete denominator', () => {
  for (const after of ['more', 'unknown']) {
    const output = verifyInventoryLedger(channel, witness({
      complete: true, pages: [{ index: 1, ids: [ids[0]], after }], watch: [observe(ids[0])],
    }), through);
    assert.equal(output.complete, false);
    assert.equal(output.witness.terminalObserved, false);
  }
});

test('exact KST date and authoritative exclusion survive normalization', () => {
  const output = verifyInventoryLedger(channel, witness({ watch: [
    observe(ids[0], { publishedAt: '2019-12-31T15:15:00Z' }),
    observe(ids[1], { inShortsTab: true }),
    observe(ids[2], { wasOrIsLive: true }),
  ] }), through);
  assert.equal(output.complete, true);
  assert.equal(output.witness.missingOrUnresolved, 0);
  assert.deepEqual(output.rows.map(row => row.format), ['regular', 'short', 'live']);
  assert.equal(output.rows[0].date, '2020-01-01');
});

test('terminal capture does not turn unknown, missing, or inaccessible source into zero', () => {
  const output = verifyInventoryLedger(channel, witness({
    watch: [observe(ids[0], { inShortsTab: null }), observe(ids[1], { isPublic: null })],
  }), through);
  assert.equal(output.witness.terminalObserved, true);
  assert.equal(output.complete, false);
  assert.equal(output.witness.missingOrUnresolved, 3);
  assert(output.rows.every(row => row.format === 'unknown'));
});

test('rejects duplicate IDs, skipped batches, wrong tab, fake dates and unbound watch source', () => {
  assert.throws(() => verifyInventoryLedger(channel, witness({ selectedTab: 'home' }), through), /official/);
  assert.throws(() => verifyInventoryLedger(channel, witness({ observedAt: '2026-12-16T14:59:59Z' }), through), /Korean/);
  assert.throws(() => verifyInventoryLedger(channel, witness({
    pages: [{ index: 1, ids: [ids[0]], after: 'more' }, { index: 3, ids: [ids[1], ids[2]], after: 'end' }],
  }), through), /sequence/);
  assert.throws(() => verifyInventoryLedger(channel, witness({
    pages: [{ index: 1, ids: [ids[0], ids[0]], after: 'end' }],
  }), through), /repeated video/);
  assert.throws(() => verifyInventoryLedger(channel, witness({
    watch: [observe(ids[0], { publishedAt: '2020-02-30T10:00:00+09:00' })],
  }), through), /timestamp/);
  assert.throws(() => verifyInventoryLedger(channel, witness({
    watch: [observe(ids[0], { publishedAt: '2026-12-17T19:16:00+09:00' })],
  }), through), /after observed/);
  assert.throws(() => verifyInventoryLedger(channel, witness({
    watch: [observe(ids[0], { watchUrl: 'https://www.youtube.com/watch?v=' + ids[1] })],
  }), through), /official watch/);
});

test('zero inventory requires official empty-tab witness, not missing batches', () => {
  assert.equal(verifyInventoryLedger(channel, witness({ pages: [], watch: [] }), through).complete, false);
  const pages = [{ index: 1, ids: [], after: 'end' }];
  assert.throws(() => verifyInventoryLedger(channel, witness({ pages, watch: [] }), through), /sequence/);
  assert.equal(verifyInventoryLedger(channel, witness({ pages, watch: [], emptyTabConfirmed: true }), through).complete, true);
});

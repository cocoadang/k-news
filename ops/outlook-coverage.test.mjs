import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INVESTING_CHANNELS } from '../server/wallstreet/programmes.mjs';
import { creatorOutlookEntries } from '../src/components/ceo/timeline/creatorVideoOutlooks.mjs';
import { channelCoverage, ytDlpCandidate } from './outlook-coverage.mjs';
const channel = INVESTING_CHANNELS[0];
const through = '2026-12-16';
const card = creatorOutlookEntries(channel.id)[0];
const first = new URL(card.url).searchParams.get('v');
const row = (id, date = '2020-01-01', format = 'regular') => ({ id, date, format });

test('cards never imply a complete inventory or a full review', () => {
  const inv = { rows: [row(first, card.date), row('abcdefghijA', null, 'unknown')] };
  const r = channelCoverage(channel, inv, [], through);
  assert.ok(r.cardVideos > 0);
  assert.equal(r.denominator, null);
  assert.equal(r.fullReview, 0);
  assert.equal(r.excerptOnly, 1);
  assert.equal(r.metadataPending, 1);
});

test('only fully reviewed regular uploads inside the date range are counted', () => {
  const inv = { complete: true, through, rows: [
    row(first, card.date), row('abcdefghijA'), row('abcdefghijB'), row('abcdefghijC', '2019-12-31'),
    row('abcdefghijD', '2024-10-15', 'short'), row('abcdefghijE', '2026-12-16', 'live'),
    row('abcdefghijF', '2026-12-17'),
  ] };
  const r = channelCoverage(channel, inv, [
    { id: first, status: 'outlook', seconds: 73, fullVideo: true, reviewedOn: through },
    { id: 'abcdefghijA', status: 'no_outlook', fullVideo: true, reviewedOn: through },
    { id: 'abcdefghijB', status: 'captions_unavailable' },
  ], through);
  assert.deepEqual([r.denominator, r.fullReview, r.reviewedOutlook, r.reviewedNoOutlook, r.captionsUnavailable], [3, 2, 1, 1, 1]);
  assert.equal(channelCoverage(channel, inv, [], '2026-12-15').denominator, null);
});

test('incomplete, invalid and contradictory claims fail closed', () => {
  const inv = { complete: true, through, rows: [row(first), row('abcdefghijA', null, 'unknown')] };
  assert.equal(channelCoverage(channel, inv, [], through).denominator, null);
  assert.throws(() => channelCoverage(channel, inv, [{ id: first, status: 'outlook' }], through), /Invalid/);
  assert.throws(() => channelCoverage(channel, inv, [{ id: first, status: 'no_outlook', fullVideo: true, reviewedOn: through }], through), /contradictory/);
  assert.throws(() => channelCoverage(channel, { rows: [row(first), row(first)] }, [], through), /Duplicate/);
});

test('per-video date is not inferred from list age, duration or title', () => {
  const src = { id: first, channel_id: channel.channelId, availability: 'public', live_status: 'not_live',
    timestamp: Date.now()/1000, duration: 500 };
  assert.deepEqual(ytDlpCandidate(channel, src), row(first, null, 'unknown'));
  assert.equal(ytDlpCandidate(channel, { ...src, live_status: 'was_live' }).format, 'live');
  assert.deepEqual(ytDlpCandidate(channel, { ...src, regularTabConfirmed: true, shortOrLiveTabMatch: false, upload_date: '20200101' }), row(first));
  assert.throws(() => ytDlpCandidate(channel, { ...src, _type: 'url' }), /metadata/);
});

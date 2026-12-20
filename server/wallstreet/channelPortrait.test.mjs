import assert from 'node:assert/strict';
import test from 'node:test';
import {createMigwajangChannelPortrait} from './channelPortrait.mjs';

const id = 'UC7JriZyW6E5phUSKfjoaEPA';
const url = 'https://yt3.googleusercontent.com/test-profile';
const freshMs = 6 * 60 * 60_000;
const retryMs = 15 * 60_000;
const result = (channelId = id, thumbnail = url) =>
  Response.json({items: [{id: channelId, snippet: {thumbnails: {medium: {url: thumbnail}}}}]});

test('uses the exact channels.list read and refreshes after six hours, coalescing concurrent calls', async () => {
  let calls = 0;
  let now = 10;
  const portrait = createMigwajangChannelPortrait({apiKey: 'fixture', now: () => now, fetcher: async (request, {signal}) => {
    calls++;
    assert.equal(request.origin + request.pathname, 'https://www.googleapis.com/youtube/v3/channels');
    assert.equal(request.searchParams.get('id'), id);
    assert.equal(request.searchParams.get('part'), 'snippet');
    assert.equal(request.searchParams.get('fields'), 'items(id,snippet(thumbnails))');
    assert.equal(request.searchParams.get('key'), 'fixture');
    assert.ok(signal instanceof AbortSignal);
    return result();
  }});
  const expected = {thumbnailUrl: url, expiresAt: now + freshMs};
  assert.deepEqual(await Promise.all([portrait(), portrait()]), [expected, expected]);
  now += freshMs - 1;
  assert.deepEqual(await portrait(), expected);
  assert.equal(calls, 1);
  now++;
  assert.deepEqual(await portrait(), {thumbnailUrl: url, expiresAt: now + freshMs});
  assert.equal(calls, 2);
});

test('does not request anything without the existing key; rejects wrong IDs and spoofed hosts', async () => {
  assert.equal(await createMigwajangChannelPortrait({apiKey: '', fetcher: () => assert.fail('provider contacted without credential')})(), null);
  for (const fetcher of [
    () => result('UC-other'),
    () => result(id, 'https://yt3.googleusercontent.com.invalid/test'),
    () => result(id, 'https://wrong.example@yt3.googleusercontent.com/test'),
    () => result(id, 'http://yt3.googleusercontent.com/test'),
    () => new Response('unavailable', {status: 403}),
    () => {throw Error('upstream failure');},
  ]) {
    assert.equal(await createMigwajangChannelPortrait({apiKey: 'fixture', fetcher})(), null);
  }
});

test('does not serve expired photos after failed refresh, or immediately retry failures', async () => {
  let calls = 0;
  let now = 0;
  const portrait = createMigwajangChannelPortrait({apiKey: 'fixture', now: () => now, fetcher: () => {
    calls++;
    return calls === 2 ? new Response('', {status: 429}) : result();
  }});
  assert.ok(await portrait());
  now = freshMs;
  assert.equal(await portrait(), null);
  assert.equal(await portrait(), null);
  assert.equal(calls, 2);
  now += retryMs;
  assert.ok(await portrait());
  assert.equal(calls, 3);
});

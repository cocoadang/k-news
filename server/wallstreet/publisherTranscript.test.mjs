import test from 'node:test';
import assert from 'node:assert/strict';
import { isPublisherVideo, publisherTranscript } from './publisherTranscript.mjs';

const video = { id: 'aB0-123456_', channelId: 'UCSHZKyawb77ixDdsGog4iWA', durationSeconds: 5000 };
const prefix = 'https://lexfridman.com/';
const url = prefix + 'example-guest-transcript';
const otherId = 'Zbcdefghijk';
const listing = (id, link) => `<span class="ep-links"><a href="https://www.youtube.com/watch?v=${id}">YouTube</a> |
  <a href="${link}">Transcript</a></span>`;
const index = listing(otherId, prefix + 'another-transcript') + listing(video.id, url);
const segment = (name, t, time, text, id = video.id) => `
  <div class="ts-segment">
    <span class="ts-name">${name}</span>
    <span class="ts-timestamp"><a href="https://youtube.com/watch?v=${id}&#038;t=${t}">(${time})</a> </span>
    <span class="ts-text">${text}</span>
  </div>`;
const intro = segment('Host', 0, '00:00:00', 'Hello.');
const guest = segment('Guest', 83, '00:01:23', 'It&#8217;s A &amp; B.');
const continued = segment('', 3723, '01:02:03', 'One more detail.');
const response = body => new Response(body, { headers: { 'content-type': 'text/html; charset=UTF-8' } });
const pages = (html, listingPage = index) => async path => response(path === prefix + 'podcast/' ? listingPage : html);

test('publisher lookup uses channel identity, never just the display name', async () => {
  assert.ok(isPublisherVideo(video));
  assert.ok(isPublisherVideo({ ...video, channelId: '@lexfridman' }));
  let requests = 0;
  for (const input of [null, { ...video, id: '../invalid!' }, { ...video, channelId: 'other', channelTitle: 'Lex Fridman' }]) {
    assert.equal(await publisherTranscript(input, () => requests++), null);
  }
  assert.equal(requests, 0);
});

test('pairs only exact links, preserves guest turns across chapters and converts seconds', async () => {
  const requests = [];
  const fake = pages(intro + guest + '<h2>Other chapter</h2>' + continued);
  const result = await publisherTranscript(video, (path, options) => {
    requests.push([path, options]);
    return fake(path);
  });
  assert.deepEqual(requests.map(r => r[0]), [prefix + 'podcast/', url + '/']);
  assert.equal(requests[0][1].redirect, 'error');
  assert.ok(requests[0][1].signal instanceof AbortSignal);
  assert.equal(requests[0][1].signal, requests[1][1].signal);
  assert.deepEqual(result, {
    sourceUrl: url + '/', text: 'Hello. It’s A & B. One more detail.',
    segments: [
      { start: 0, speaker: 'Host', text: 'Hello.' },
      { start: 83, speaker: 'Guest', text: 'It’s A & B.' },
      { start: 3723, speaker: 'Guest', text: 'One more detail.' },
    ],
  });
});

test('rejects wrong, ambiguous or unsafe links before requesting a transcript', async () => {
  for (const html of [listing(otherId, url), listing(video.id + 'x', url), listing(video.id, 'https://other.example/some-transcript'),
    listing(video.id, prefix + '../other-transcript'), index + listing(video.id, prefix + 'conflicting-transcript')]) {
    let count = 0;
    assert.equal(await publisherTranscript(video, async () => { count++; return response(html); }), null);
    assert.equal(count, 1);
  }
});

test('brief overlapping turns retain both original timestamps and speaker ownership', async () => {
  const overlap = segment('Host', 80, '00:01:20', 'Sorry.') + segment('', 84, '00:01:24', 'Please continue.');
  const result = await publisherTranscript(video, pages(intro + guest + overlap));
  assert.deepEqual(result.segments.map(s => [s.start, s.speaker]),
    [[0, 'Host'], [80, 'Host'], [83, 'Guest'], [84, 'Host']]);
});

test('rejects video, speaker, time, order and duration mismatches, including one bad row', async () => {
  for (const html of [intro + guest.replace(video.id, otherId), intro + guest.replace('t=83', 't=85'),
    intro + guest.replace('01:23', '60:23'), guest + intro, intro + guest.replace('ts-name', 'unknown') + continued,
    continued, intro + segment('Guest', 5000, '01:23:20', 'End.'), '<p>Transcript unavailable</p>']) {
    assert.equal(await publisherTranscript(video, pages(html)), null);
  }
});

test('timeouts, redirects, errors and overlarge responses yield null', async () => {
  for (const fake of [async () => { throw Error('timeout'); }, async () => Response.redirect(url),
    async () => new Response(null, { status: 404 }), pages(guest, index + ' '.repeat(2 * 1024 ** 2)),
    pages(guest + ' '.repeat(4 * 1024 ** 2))]) {
    assert.equal(await publisherTranscript(video, fake), null);
  }
});

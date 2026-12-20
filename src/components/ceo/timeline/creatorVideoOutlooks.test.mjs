import assert from 'node:assert/strict';
import test from 'node:test';
import { investingChannelEpisodes } from '../../../../server/wallstreet/reviewedInvestingChannelEpisodes.mjs';
import { creatorProfiles, creatorOutlookEntries } from './creatorVideoOutlooks.mjs';
import { assessStatementStance } from './statementStance.mjs';

test('creator outlooks cite reviewed video passages and preserve host attribution', () => {
  const dateInSeoul = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short' });
  assert.deepEqual(new Set([...creatorProfiles.values()].map(channel => channel.id)), new Set([...investingChannelEpisodes.map(video => video.programme), 'migwajang']));
  for (const channel of creatorProfiles.values()) {
    const entries = creatorOutlookEntries(channel.id);
    if (channel.id !== 'migwajang') assert.ok(entries.length > 1, channel.id);
    assert.equal(new Set(entries.map(entry => entry.url)).size, entries.length, channel.id);
    for (const entry of entries) {
      const url = new URL(entry.url);
      assert.equal(url.origin, 'https://www.youtube.com');
      assert.match(url.searchParams.get('v'), /^[\w-]{11}$/);
      assert.match(url.searchParams.get('t'), /^\d+s$/);
      assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
      const episode = investingChannelEpisodes.find(video => video.id === url.searchParams.get('v'));
      if (episode) {
        assert.equal(episode.programme, channel.id);
        assert.equal(entry.date, dateInSeoul.format(episode.publishedAt));
        assert.ok(episode.topics.some(([seconds]) => url.searchParams.get('t') === `${seconds}s`));
      }
      if (entry.reviewedStance) {
        assert.equal(assessStatementStance({ original: entry.text[1], translation: entry.text[0],
          scope: entry.reviewedStance.scope, reviewedLevel: entry.reviewedStance.level }).level, entry.reviewedStance.level, channel.id);
      }
    }
  }
  assert.equal(creatorOutlookEntries('songteamjang')[0].reviewedStance, undefined);
  const jeonInterview = creatorOutlookEntries('jeoningu').find(entry => /신환종 고문 발언/.test(entry.headline[0]));
  assert.ok(jeonInterview);
  assert.equal(jeonInterview.reviewedStance, undefined);
});

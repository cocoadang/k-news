import assert from 'node:assert/strict';
import test from 'node:test';
import { investingChannelEpisodes } from '../../../../server/wallstreet/reviewedInvestingChannelEpisodes.mjs';
import { creatorProfiles, creatorOutlookEntries } from './creatorVideoOutlooks.mjs';
import { assessStatementStance } from './statementStance.mjs';

test('creator outlooks cite reviewed video passages and preserve host attribution', () => {
  const dateInSeoul = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short' });
  assert.deepEqual(new Set([...creatorProfiles.values()].map(channel => channel.id)), new Set(investingChannelEpisodes.map(video => video.programme)));
  for (const channel of creatorProfiles.values()) {
    const entries = creatorOutlookEntries(channel.id);
    assert.ok(entries.length, channel.id);
    for (const entry of entries) {
      const url = new URL(entry.url);
      const episode = investingChannelEpisodes.find(video => video.id === url.searchParams.get('v') && video.programme === channel.id);
      assert.ok(episode, channel.id);
      assert.equal(entry.date, dateInSeoul.format(episode.publishedAt));
      assert.ok(episode.topics.some(([seconds]) => url.searchParams.get('t') === `${seconds}s`));
      if (entry.reviewedStance) {
        assert.equal(assessStatementStance({ original: entry.text[1], translation: entry.text[0],
          scope: entry.reviewedStance.scope, reviewedLevel: entry.reviewedStance.level }).level, entry.reviewedStance.level, channel.id);
      }
    }
  }
  assert.equal(creatorOutlookEntries('songteamjang')[0].reviewedStance, undefined);
  assert.equal(creatorOutlookEntries('jeoningu')[0].reviewedStance, undefined);
  assert.match(creatorOutlookEntries('jeoningu')[0].headline[0], /신환종 고문 발언/);
});

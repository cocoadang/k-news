import {createYouTubeDataReader} from './adapters.mjs';
import {INVESTING_CHANNELS} from './programmes.mjs';

const channelId = INVESTING_CHANNELS.find(channel => channel.id === 'migwajang').channelId;
const freshMs = 6 * 60 * 60_000;
const retryMs = 15 * 60_000;
const officialHosts = new Set(['yt3.googleusercontent.com', 'yt3.ggpht.com']);

function approvedUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && officialHosts.has(url.hostname) && !url.port && !url.username && !url.password
      ? url.href : null;
  } catch { return null; }
}

// One allowlisted public channel, one unit per refresh and no background work.
export function createMigwajangChannelPortrait({apiKey, fetcher=fetch, now=Date.now}) {
  const get = createYouTubeDataReader({apiKey, approved: Boolean(apiKey?.trim()), fetcher, timeoutMs: 2_500});
  let cached = null;
  let validUntil = 0;
  let pending;
  return async () => {
    if (!apiKey?.trim()) return null;
    if (now() < validUntil) return cached;
    if (pending) return pending;
    cached = null;
    pending = (async () => {
      try {
        const body = await get('channels', {part: 'snippet', id: channelId, fields: 'items(id,snippet(thumbnails))'});
        const row = Array.isArray(body.items) && body.items.length === 1 && body.items[0];
        const images = row?.id === channelId ? row.snippet?.thumbnails : null;
        const thumbnailUrl = [images?.medium?.url, images?.default?.url, images?.high?.url].map(approvedUrl).find(Boolean);
        if (thumbnailUrl) {
          validUntil = now() + freshMs;
          return cached = {thumbnailUrl, expiresAt: validUntil};
        }
      } catch { /* Fail closed. Never expose an upstream error or any part of the request URL. */ }
      validUntil = now() + retryMs;
      return null;
    })().finally(() => { pending = undefined; });
    return pending;
  };
}

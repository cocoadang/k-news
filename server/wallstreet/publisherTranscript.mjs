// The publisher lists each episode's YouTube and transcript links together.
// Never infer a slug from a guest's name or trust a caller-provided URL.
import { decodeEntities } from '../ceo/htmlText.ts';

const INDEX = 'https://lexfridman.com/podcast/';
const CHANNEL_ID = 'UCSHZKyawb77ixDdsGog4iWA';
const MIB = 1024 * 1024;

export function isPublisherVideo(video) {
  return typeof video?.id === 'string' && /^[\w-]{11}$/.test(video.id)
    && (video.channelId === CHANNEL_ID || video.channelId === '@lexfridman');
}

async function htmlPage(url, fetchImpl, signal, limit) {
  const response = await fetchImpl(url, { signal, redirect: 'error', credentials: 'omit',
    headers: { Accept: 'text/html' } });
  if (response.status !== 200 || response.redirected || (response.url && response.url !== url)
    || !/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') || '')
    || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    return null;
  }
  const chunks = [];
  let size = 0;
  // Check the decoded body as well. Compressed lengths are not a safe bound.
  for await (const bytes of response.body) {
    size += bytes.byteLength;
    if (size > limit) return null;
    chunks.push(bytes);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function transcriptLink(index, id) {
  const links = new Set();
  for (const row of index.matchAll(/<span class="ep-links">([\s\S]*?)<\/span>/g)) {
    const urls = Array.from(row[1].matchAll(/<a href="([^"]+)"/g), m => decodeEntities(m[1]));
    if (!urls.includes('https://www.youtube.com/watch?v=' + id)) continue;
    // Only allow the publisher's same-origin, single-slug, canonical pages.
    for (const url of urls) {
      if (/^https:\/\/lexfridman\.com\/[a-z0-9-]{1,120}-transcript\/?$/.test(url)) {
        links.add(url.replace(/\/?$/, '/'));
      }
    }
  }
  return links.size === 1 ? links.values().next().value : null;
}

function timedSegments(page, video) {
  const segments = [];
  let speaker = '';
  let latest = 0;
  // A blank name continues the preceding turn. Reject broken rows so that
  // skipping a speaker change can never attribute a guest's words to the host.
  for (const row of page.split('<div class="ts-segment">').slice(1)) {
    const end = row.indexOf('</div>');
    if (end < 0) return null;
    const block = row.slice(0, end).trim();
    const match = block.match(/^<span class="ts-name">([^<]*)<\/span>\s*<span class="ts-timestamp">\s*<a href="([^"]+)">\((\d{2}):([0-5]\d):([0-5]\d)\)<\/a>\s*<\/span>\s*<span class="ts-text">([\s\S]*?)<\/span>$/);
    if (!match) return null;
    const [, name, href, hours, minutes, seconds, words] = match;
    const start = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
    const link = decodeEntities(href).match(/^https:\/\/(?:www\.)?youtube\.com\/watch\?v=([\w-]{11})&t=(\d+)s?$/);
    // The Bezos and Altman interviews include short interjections stamped
    // 2–3 seconds earlier than the preceding turn. Never invent a timestamp.
    if (!link || link[1] !== video.id || Number(link[2]) !== start
      || start < latest - 5 || start >= (video.durationSeconds ?? 21600)) return null;
    latest = Math.max(start, latest);
    speaker = decodeEntities(name).trim() || speaker;
    const text = decodeEntities(words.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!speaker || !text) return null;
    segments.push({ start, text, speaker });
  }
  // Establish speaker continuations in publisher order before sorting.
  return segments.length ? segments.sort((a, b) => a.start - b.start) : null;
}

/** Public publisher pages only. No retries, paid fallback, or persistent transcript storage. */
export async function publisherTranscript(video, fetchImpl = fetch) {
  if (!isPublisherVideo(video)) return null;
  try {
    const signal = AbortSignal.timeout(12000);
    const index = await htmlPage(INDEX, fetchImpl, signal, 2 * MIB);
    const sourceUrl = index && transcriptLink(index, video.id);
    if (!sourceUrl) return null;
    const page = await htmlPage(sourceUrl, fetchImpl, signal, 4 * MIB);
    const segments = page && timedSegments(page, video);
    if (!segments) return null;
    return { text: segments.map(s => s.text).join(' '), segments, sourceUrl };
  } catch {
    return null;
  }
}

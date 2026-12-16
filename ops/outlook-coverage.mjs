// Offline accounting only. This command does not fetch captions, call a model or publish content.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { INVESTING_CHANNELS } from '../server/wallstreet/programmes.mjs';
import { creatorOutlookEntries } from '../src/components/ceo/timeline/creatorVideoOutlooks.mjs';

const START = '2020-01-01';
const ID = /^[\w-]{11}$/;
const live = new Set(['is_live', 'was_live', 'is_upcoming', 'post_live']);
const formats = new Set(['regular', 'short', 'live', 'unknown']);
const reviews = new Set(['outlook', 'no_outlook', 'captions_unavailable']);

function calendarDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.parse(s);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s;
}

export function channelCoverage(channel, inventory, reviewRows, through) {
  if (!calendarDate(through) || through < START) throw new Error('Invalid through date');
  const entries = creatorOutlookEntries(channel.id).filter(e => e.date >= START && e.date <= through);
  const cardIds = new Set(entries.map(e => new URL(e.url).searchParams.get('v')));
  const byId = new Map();
  for (const row of inventory?.rows ?? []) {
    if (!ID.test(row.id ?? '') || !formats.has(row.format) || (row.date != null && !calendarDate(row.date))) {
      throw new Error(`Invalid inventory row: ${channel.id}/${row.id}`);
    }
    if (byId.has(row.id)) throw new Error(`Duplicate inventory row: ${channel.id}/${row.id}`);
    byId.set(row.id, row);
  }
  const reviewed = new Map();
  for (const row of reviewRows) {
    if (!ID.test(row.id ?? '') || !reviews.has(row.status) || reviewed.has(row.id) ||
        !byId.has(row.id) ||
        (row.status !== 'captions_unavailable' && (row.fullVideo !== true ||
          !calendarDate(row.reviewedOn) || row.reviewedOn > through)) ||
        (row.status === 'outlook' && (!Number.isInteger(row.seconds) || row.seconds < 0)) ||
        (row.status === 'no_outlook' && cardIds.has(row.id))) {
      throw new Error(`Invalid or contradictory review: ${channel.id}/${row.id}`);
    }
    reviewed.set(row.id, row);
  }
  let eligible = 0, metadataPending = 0, fullReview = 0, reviewedOutlook = 0;
  let reviewedNoOutlook = 0, captionsUnavailable = 0, excerptOnly = 0, notReviewed = 0;
  for (const row of byId.values()) {
    if (row.format === 'short' || row.format === 'live' || (row.date && (row.date < START || row.date > through))) continue;
    if (row.format !== 'regular' || !row.date) {
      metadataPending++;
      continue;
    }
    eligible++;
    const status = reviewed.get(row.id)?.status;
    if (status === 'outlook') { fullReview++; reviewedOutlook++; }
    else if (status === 'no_outlook') { fullReview++; reviewedNoOutlook++; }
    else if (status === 'captions_unavailable') captionsUnavailable++;
    else if (cardIds.has(row.id)) excerptOnly++;
    else notReviewed++;
  }
  const denominator = inventory?.complete === true && inventory.through === through && metadataPending === 0
    ? eligible : null;
  return { channel: channel.id, name: channel.name, cards: entries.length, cardVideos: cardIds.size,
    eligibleConfirmed: eligible, metadataPending, denominator, fullReview, reviewedOutlook,
    reviewedNoOutlook, captionsUnavailable, excerptOnly, notReviewed };
}

// A flat /videos listing is discovery only. Relative-age timestamps are not upload dates.
// Only a later per-video metadata check can establish a regular upload and its date.
export function ytDlpCandidate(channel, video) {
  if (!ID.test(video?.id ?? '') || video.channel_id !== channel.channelId ||
      video.availability !== 'public' || video._type === 'url') {
    throw new Error('Expected public per-video metadata for the right channel');
  }
  const ymd = String(video.upload_date ?? '');
  const date = /^\d{8}$/.test(ymd) ? ymd.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') : null;
  return {
    id: video.id,
    date: calendarDate(date) ? date : null,
    format: live.has(video.live_status) ? 'live'
      : video.live_status === 'not_live' && video.regularTabConfirmed === true && video.shortOrLiveTabMatch === false
        ? 'regular' : 'unknown',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [through, inventoryFile, reviewsFile] = process.argv.slice(2);
  const read = file => file ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const inventory = read(inventoryFile);
  const decisions = read(reviewsFile);
  const known = new Set(INVESTING_CHANNELS.map(c => c.id));
  for (const id of [...Object.keys(inventory), ...Object.keys(decisions)]) {
    if (!known.has(id)) throw new Error(`Unknown channel: ${id}`);
  }
  console.log(JSON.stringify(INVESTING_CHANNELS.map(c =>
    channelCoverage(c, inventory[c.id], decisions[c.id] ?? [], through)), null, 2));
}

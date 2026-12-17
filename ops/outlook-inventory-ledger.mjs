// Normalize recorded evidence from YouTube's official public Videos tab.
// Offline only: no HTTP, credentials, quota, transcript requests, or publishing.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { INVESTING_CHANNELS } from '../server/wallstreet/programmes.mjs';

const firstDay = '2020-01-01';
const exactId = /^[\w-]{11}$/u;
const exactChannel = /^UC[\w-]{22}$/u;
const offsetTime = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/u;
const kstOffsetMs = 9 * 60 * 60 * 1000;
const captureStates = new Set(['more', 'end', 'unknown']);
const nullableFlag = value => value === true || value === false || value == null;

function strictDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

function kstDay(timestamp) {
  if (typeof timestamp !== 'string' || !offsetTime.test(timestamp) || !strictDay(timestamp.slice(0, 10))) return null;
  const ms = Date.parse(timestamp);
  return Number.isFinite(ms) ? new Date(ms + kstOffsetMs).toISOString().slice(0, 10) : null;
}

function videoEvidence(row, id, channelId, observedAt) {
  if (!row) return { id, format: 'unknown', date: null };
  if (row.channelId !== channelId || row.watchUrl !== 'https://www.youtube.com/watch?v=' + id ||
      ![true, false, null].includes(row.isPublic) ||
      ![true, false, null].includes(row.wasOrIsLive) ||
      !nullableFlag(row.inShortsTab) || !nullableFlag(row.inStreamsTab)) {
    throw new Error('Invalid official watch evidence for ' + id);
  }
  if (row.inShortsTab === true && (row.inStreamsTab === true || row.wasOrIsLive === true)) {
    throw new Error('Conflicting Shorts and live evidence for ' + id);
  }
  const date = kstDay(row.publishedAt);
  if (row.publishedAt != null && !date) throw new Error('Invalid timestamp for ' + id);
  if (row.isPublic === true && date && Date.parse(row.publishedAt) > Date.parse(observedAt)) {
    throw new Error('Public video timestamp is after observed capture for ' + id);
  }
  if (row.isPublic !== true) return { id, format: 'unknown', date };
  const format = row.inShortsTab === true ? 'short'
    : row.inStreamsTab === true || row.wasOrIsLive === true ? 'live'
      : row.inShortsTab === false && row.inStreamsTab === false && row.wasOrIsLive === false ? 'regular' : 'unknown';
  return { id, date, format };
}

export function verifyInventoryLedger(channel, ledger, through) {
  if (!strictDay(through) || through < firstDay) throw new Error('Invalid inventory report date');
  if (!channel || !exactChannel.test(channel.channelId) ||
      ledger?.version !== 1 || ledger?.channelId !== channel.channelId ||
      ledger?.videosTabUrl !== 'https://www.youtube.com/channel/' + channel.channelId + '/videos' ||
      ledger?.selectedTab !== 'videos' || ledger?.sort !== 'latest' ||
      !Array.isArray(ledger?.pages) || !Array.isArray(ledger?.watch)) {
    throw new Error('Invalid or non-official public Videos-tab evidence');
  }
  const captureDay = kstDay(ledger.observedAt);
  if (!captureDay || captureDay !== through) {
    throw new Error('Timestamped capture must match the requested Korean reporting date');
  }
  const ids = new Set();
  let terminalObserved = false;
  for (const [index, page] of ledger.pages.entries()) {
    if (!page || page.index !== index + 1 || !captureStates.has(page.after) ||
        !Array.isArray(page.ids) || (!page.ids.length && !(index === 0 && page.after === 'end' && ledger.emptyTabConfirmed === true)) ||
        (page.after !== 'more' && index !== ledger.pages.length - 1)) {
      throw new Error('Broken Videos-tab page sequence at batch ' + (index + 1));
    }
    for (const id of page.ids) {
      if (typeof id !== 'string' || !exactId.test(id) || ids.has(id)) throw new Error('Invalid or repeated video ID: ' + id);
      ids.add(id);
    }
    terminalObserved = page.after === 'end';
  }
  const watch = new Map();
  for (const row of ledger.watch) {
    if (!ids.has(row?.id) || watch.has(row.id)) throw new Error('Unlisted or repeated watch evidence: ' + row?.id);
    watch.set(row.id, row);
  }
  const rows = [...ids].map(id => videoEvidence(watch.get(id), id, channel.channelId, ledger.observedAt));
  const pending = rows.filter(row =>
    row.format !== 'short' && row.format !== 'live' &&
    (!row.date || row.date >= firstDay && row.date <= through) &&
    (row.format !== 'regular' || !row.date)).length;
  // Denominator is unavailable for a partial tab traversal or unresolved in-range metadata.
  return { through, complete: terminalObserved && pending === 0, rows,
    witness: { observedAt: ledger.observedAt, batches: ledger.pages.length, terminalObserved, missingOrUnresolved: pending } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [through, witnessFile] = process.argv.slice(2);
  if (!through || !witnessFile) throw new Error('Usage: outlook-inventory-ledger.mjs YYYY-MM-DD witness.json');
  const source = JSON.parse(readFileSync(witnessFile, 'utf8'));
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('Expected a channel-keyed witness');
  const channels = new Map(INVESTING_CHANNELS.map(channel => [channel.id, channel]));
  const normalized = Object.fromEntries(Object.entries(source).map(([key, ledger]) => {
    const channel = channels.get(key);
    if (!channel) throw new Error('Unknown investing channel: ' + key);
    return [key, verifyInventoryLedger(channel, ledger, through)];
  }));
  console.log(JSON.stringify(normalized, null, 2));
}

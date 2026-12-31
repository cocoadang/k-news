import { landingRead } from '../../../landingRead';
import { useEffect, useState } from 'react';
import { videoSpeakers } from '../../../../shared/videoSpeakers.mjs';
import { creatorOutlookEntries, creatorProfiles } from './creatorVideoOutlooks.mjs';
import type { InvestorEntry, ReviewedStance } from './investorArchive';

type VideoRow = ReviewedStance & {
  videoId: string; speakerId: string; date: string; topicIndex: number; title: string; text: string; url: string;
};
export type VideoFeed = { rows: VideoRow[]; times: Record<string, number> };
export type VideoEntry = InvestorEntry & { videoId: string; topicIndex?: number; publishedAt?: string };

function videoEntry(row: VideoRow): VideoEntry {
  return {
    videoId: row.videoId, topicIndex: row.topicIndex, date: row.date, url: row.url, source: 'YouTube',
    headline: [row.title, row.scope[1]], text: [row.text, row.text],
    reviewedStance: { level: row.level, scope: row.scope },
  };
}

// Keep older timestamped passages, including entries whose full video isn't
// in the public library anymore. A reviewed exclusion also wins over automation.
export function creatorTimelines(feed?: VideoFeed) {
  const channels = new Map<string, { name: string; nameEn: string; entries: VideoEntry[] }>();
  const seen = new Set<string>();
  for (const speaker of videoSpeakers) {
    const id = 'youtube-' + speaker.id;
    const entries: VideoEntry[] = creatorOutlookEntries(speaker.id).map(entry => ({ ...entry, source: 'YouTube' }));
    for (const entry of entries) seen.add(entry.videoId);
    for (const row of feed?.rows ?? []) {
      if (row.speakerId !== speaker.id || seen.has(row.videoId)) continue;
      seen.add(row.videoId);
      entries.push(videoEntry(row));
    }
    for (const entry of entries) {
      const time = feed?.times?.[entry.videoId];
      if (time && Number.isFinite(time) && time < 8.64e15) entry.publishedAt = new Date(time).toISOString();
    }
    if (creatorProfiles.has(id) || entries.length) channels.set(id, { ...speaker, entries });
  }
  return channels;
}

let lastFeed: { data: VideoFeed; at: number } | undefined;
let loading: Promise<VideoFeed> | undefined;

function requestFeed() {
  if (lastFeed && Date.now() - lastFeed.at < 60_000) return Promise.resolve(lastFeed.data);
  if (loading) return loading;
  loading = landingRead('/api/youtube/outlooks').then(async response => {
    if (!response.ok) throw Error('Video outlooks unavailable');
    const data: VideoFeed = await response.json();
    if (!Array.isArray(data?.rows)) throw Error('Invalid video outlooks');
    data.rows = data.rows.filter(row => row && /^[\w-]{11}$/.test(row.videoId) && /^[0-9]{4}-\d\d-\d\d$/.test(row.date)
      && typeof row.title === 'string' && typeof row.text === 'string' && typeof row.url === 'string'
      && Array.isArray(row.scope) && row.scope.length === 2 && [-1, 0, 1].includes(row.level)
      && Number.isInteger(row.topicIndex) && row.topicIndex >= 0);
    lastFeed = { data, at: Date.now() };
    return data;
  }).finally(() => { loading = undefined; });
  return loading;
}

// Keep CEO data and the original reviewed passages usable during a video outage.
export function useVideoOutlooks() {
  const [feed, setFeed] = useState(() => lastFeed?.data);
  useEffect(() => {
    let active = true;
    void requestFeed().then(value => { if (active) setFeed(value); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return feed;
}

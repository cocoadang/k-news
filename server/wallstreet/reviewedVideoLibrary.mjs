import {
  renderReviewedEpisode,
  reviewedVideoIds as recentVideoIds,
  reviewedVideoSummaries as recentVideoSummaries,
} from './reviewedCryptoSummaries.mjs';
import { songTeamjangArchive } from './reviewedSongTeamjangArchive.mjs';

// The archive is served by the API. The web bundle still uses the recent catalogue for its initial view.
export const reviewedVideoIds = Object.freeze([...recentVideoIds, ...songTeamjangArchive.map(episode => episode.id)]);

export function reviewedVideoSummaries() {
  return [...recentVideoSummaries(), ...songTeamjangArchive.map(renderReviewedEpisode)];
}

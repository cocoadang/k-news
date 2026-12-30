import { reviewedDecember30Recovery } from './reviewedDecember30Recovery.mjs';
import {
  renderReviewedEpisode,
  reviewedVideoIds as recentVideoIds,
  reviewedVideoSummaries as recentVideoSummaries,
} from './reviewedCryptoSummaries.mjs';
import { reviewedDecember29Recovery } from './reviewedDecember29Recovery.mjs';
import { reviewedDecember25Recovery } from './reviewedDecember25Recovery.mjs';
import { reviewedDecember24Candidates } from './reviewedDecember24Candidates.mjs';
import { reviewedDecember22Recovery } from './reviewedDecember22Recovery.mjs';
import { december22Episodes } from './reviewedDecember22Episodes.mjs';
import { december21Episodes } from './reviewedDecember21Episodes.mjs';
import { songTeamjangArchive } from './reviewedSongTeamjangArchive.mjs';
import { reviewedCreatorArchive } from './reviewedCreatorArchive.mjs';

// The archive is served by the API. The web bundle still uses the recent catalogue for its initial view.
const archive = [...reviewedDecember30Recovery, ...reviewedDecember29Recovery, ...reviewedDecember25Recovery, ...reviewedDecember24Candidates, ...reviewedDecember22Recovery, ...december22Episodes, ...december21Episodes, ...songTeamjangArchive, ...reviewedCreatorArchive];
export const reviewedVideoIds = Object.freeze([...recentVideoIds, ...archive.map(episode => episode.id)]);

export function reviewedVideoSummaries() {
  return [...recentVideoSummaries(), ...archive.map(renderReviewedEpisode)];
}

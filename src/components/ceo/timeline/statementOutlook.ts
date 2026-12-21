import type { CeoStatement } from '../../../ceo/types';
import { isComparableClaim } from './companyQuestions.mjs';
import { isSupersededCollectedOutlook, reviewedCollectedOutlook } from './collectedOutlookReviews';
import { reviewedFounderOutlook, hasFounderReview } from './founderOutlookReviews';
import { assessStatementStance } from './statementStance.mjs';
import { autoCeoOutlook } from './ceoAutoOutlook.mjs';

// Both the timeline and global search must use the same eligibility and evidence.
// NewsEvent importance, company impact and a model-generated translation are not a speaker's stance.
export function statementOutlook(s: CeoStatement) {
  if (s.isExample || s.kind === 'disclosure' || isSupersededCollectedOutlook(s)
    || !s.evidence?.some(e => /^https?:\/\//i.test(e.url))) return;
  const founder = s.sourceType === 'founder_archive';
  if (founder && hasFounderReview(s)) return reviewedFounderOutlook(s);
  if (!founder && !isComparableClaim(s)) return;
  const reviewed = reviewedCollectedOutlook(s);
  if (reviewed) return reviewed;
  const translation = s.translationKo?.status === 'reviewed' ? s.translationKo.text : founder ? s.summaryKo : '';
  const assessment = assessStatementStance({ original: s.quoteText || '', translation });
  if (assessment.level !== null && assessment.scope) return assessment;
  return autoCeoOutlook(s);
}

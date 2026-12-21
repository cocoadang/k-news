import { createHash } from 'node:crypto';
import { CEO_SCHEMA_VERSION, type CeoStatement } from '../../src/ceo/types';

// Seconds point to the beginning of each answer in the YouTube edition.
// OMR's podcast feed has a different intro. Its transcript timestamps do not
// apply to the video. Both dates below are publication dates.
const interviews = [
  {
    videoId: '7mbi2VObQqg', start: 668, published: '2026-12-13',
    source: 'OMR Podcast · John Ternus · 11:08',
    transcript: 'https://omr.podigee.io/1053-verschlaft-apple-den-ki-trend-john-ternus-966',
    personId: 'john-ternus', companyId: 'aapl', role: 'CEO', roleStatus: 'current',
    quote: "And so Siri AI is our approach to that, we're super excited about it.",
    summary: '터너스는 사용자의 개인정보와 보안을 지키면서 AI 기능을 제공하는 애플의 방식이 시리 AI라며 기대를 나타냈습니다.',
    scope: ['애플의 시리 AI 기능', 'Apple’s Siri AI features'], level: 1,
  },
  {
    videoId: 'RuSoCiYpYUI', start: 2176, published: '2026-12-11',
    source: 'CNBC Squawk Box · Bill Gates · 36:16',
    transcript: 'https://pressroom.versantmedia.com/cnbc/press-releases/cnbc-exclusive-excerpts-microsoft-founder-former-ceo-bill-gates-speaks-cnbcs',
    personId: 'bill-gates', companyId: 'msft', role: '공동창업자', roleStatus: 'unknown',
    quote: 'in the next year, the amount of cyberattacks will be at a heightened level.',
    summary: '게이츠는 AI와 관련해 현실적으로 우려하는 상황을 묻는 질문에 앞으로 1년간 사이버 공격이 늘어날 것으로 예상했습니다.',
    scope: ['향후 1년간 사이버 공격 위험', 'Cyberattack risk over the next year'], level: -1,
  },
] as const;

export const verifiedVideoInterviews = interviews.map(row => {
  const { videoId, start, published, source, transcript, quote, summary, scope, level } = row;
  const url = `https://www.youtube.com/watch?v=${videoId}&t=${start}s`;
  const articleContentHash = createHash('sha256').update(quote).digest('hex');
  return {
    statementId: 'executive_video_' + videoId, personId: row.personId, companyId: row.companyId,
    roleTitleAtTime: row.role, roleStatusAtTime: row.roleStatus, topicId: scope[0],
    kind: 'direct_quote', quoteText: quote, quoteLanguage: 'en',
    summaryKo: summary, curatedSummaryKo: summary, sourceType: 'interview_transcript',
    executiveReview: { level, scope },
    referenceDate: { value: published, precision: 'day', basis: 'video' },
    spokenAt: { value: null, precision: 'unknown', basisType: 'none', basis: '영상 공개일과 실제 발언일을 구분합니다.' },
    evidence: [
      { articleId: 'youtube_' + videoId, articleContentHash, sourceName: source,
        url, excerpt: quote, articlePublishedAt: published },
      { articleId: 'transcript_' + videoId, articleContentHash, sourceName: source.split(' · ')[0] + ' · 인터뷰 발췌록',
        url: transcript, excerpt: quote, articlePublishedAt: published },
    ],
    extractor: { name: 'verifiedExecutiveUpdates', version: '1', schemaVersion: CEO_SCHEMA_VERSION },
    isExample: false,
  } satisfies CeoStatement & { curatedSummaryKo: string; executiveReview: { level: number; scope: readonly [string, string] } };
});

import { CEO_SCHEMA_VERSION, type CeoSourceReport, type CeoStatement } from '../../src/ceo/types';
import { ceoUrlHash } from './urlHash';

// Tesla's own DEFA14A transcripts on EDGAR. These are read-time excerpts, not
// successful rechecks of Tesla's website. Keep the speaking and filing dates separate.
const filings = [
  {
    spoken: '2025-10-31', filed: '2025-11-03', dateText: 'October 31, 2025', speaker: 'Elon Musk:',
    source: 'Tesla · SEC DEFA14A · Exhibit 1 · All-In 인터뷰',
    url: 'https://www.sec.gov/Archives/edgar/data/1318605/000110465925105632/tm252289d47_defa14a.htm',
    sha256: '0724c4777ec9077e852f7d20feb2105f9018681a1633b95583084be58ae2c516',
    quote: 'I’m not going to build a robot army if I can be easily kicked out by activist investors.',
    summary: '행동주의 투자자들이 자신을 쉽게 해임할 수 있는 상황에서는 로봇을 대규모로 개발하지 않겠다고 밝혔습니다.',
    scope: ['테슬라 로봇 사업 추진 조건', 'Conditions for Tesla’s robotics programme'], level: 0,
  },
  {
    spoken: '2024-04-23', filed: '2024-04-25', dateText: 'April 23, 2024', speaker: 'Answer by Elon Musk:',
    source: 'Tesla · SEC DEFA14A · 2024년 1분기 실적 발표 질의응답',
    url: 'https://www.sec.gov/Archives/edgar/data/1318605/000110465924051405/tm2326076d20_defa14a.htm',
    sha256: '55d5fdbb6b084567618dfd2689333c7d3ecbf4d79884687d133e20c51f6ab543',
    quote: "there's enough momentum for Tesla to solve autonomy even if I disappeared, for vehicles.",
    summary: '자신이 자리를 비우더라도 테슬라가 차량 자율주행을 구현할 역량을 갖췄다고 봤습니다.',
    scope: ['테슬라 차량 자율주행 개발', 'Tesla vehicle autonomy'], level: 1,
  },
] as const;

export const teslaFilings = filings.map(row => {
  const { spoken, filed, dateText, speaker, source, url, sha256, quote, summary, scope, level } = row;
  return {
    statementId: 'executive_tsla_' + filed, personId: 'elon-musk', companyId: 'tsla',
    roleTitleAtTime: 'CEO', roleStatusAtTime: 'current', roleDateBasis: 'spoken',
    topicId: scope[0], kind: 'direct_quote', quoteText: quote, quoteLanguage: 'en',
    summaryKo: summary, curatedSummaryKo: summary, sourceType: 'filed_transcript',
    executiveReview: { level, scope },
    referenceDate: { value: spoken, basis: 'spoken', precision: 'day' },
    spokenAt: { value: spoken, precision: 'day', basisType: 'explicit_in_text',
      basis: '테슬라 제출 문서에 명시된 행사 날짜', basisExcerpt: dateText },
    evidence: [{ articleId: ceoUrlHash(url), articleContentHash: sha256, sourceName: source,
      url, excerpt: quote, articlePublishedAt: filed }],
    provenance: [{ label: '공시 원문 화자 표기', excerpt: speaker }],
    extractor: { name: 'verifiedExecutiveUpdates', version: '1', schemaVersion: CEO_SCHEMA_VERSION },
    isExample: false,
  } satisfies CeoStatement & { curatedSummaryKo: string; executiveReview: { level: number; scope: readonly [string, string] } };
});

// Do not conflate access denials with missing articles, or obscure other failures.
export function teslaAccessMessage(sources: CeoSourceReport[]) {
  const failed = sources.filter(s => !s.ok);
  if (!failed.length || !failed.every(s => s.error === 'HTTP 403' &&
    /^https:\/\/(?:www|ir)\.tesla\.com\//.test(s.feedUrl))) return;
  const indexes = failed.filter(s => s.kind === 'discovery').length;
  const affected = [failed.length - indexes && `원문 ${failed.length - indexes}건`, indexes && `자료 목록 ${indexes}건`].filter(Boolean).join(', ');
  return `테슬라 사이트가 접근을 거부했습니다(HTTP 403). 이번에 확인하지 못한 자료는 ${affected}입니다. 이전에 확인한 발언은 계속 표시합니다.`;
}

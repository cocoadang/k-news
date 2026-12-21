import { marketCapLeaders } from '../../shared/marketCapLeaders';
import type { CeoDataset, CeoRole } from '../../src/ceo/types';

// Read-time additions for leaders without an official feed in the stored
// snapshot. Each quote is one contiguous excerpt from the linked release.
const releases = [
  {
    companyId: 'aapl', companyName: 'Apple', start: '2026-09-01', date: '2026-11-02',
    url: 'https://www.apple.com/newsroom/2026/11/apple-reports-fourth-quarter-results/',
    quote: 'Today, Apple is proud to report a September quarter revenue record of $114.5 billion, up 12 percent from a year ago',
    summary: '애플은 9월 분기 매출이 전년 동기보다 12% 늘어난 1,145억 달러로, 역대 9월 분기 중 가장 높았다고 밝혔습니다.',
  },
  {
    companyId: 'amzn', companyName: 'Amazon', start: '2021-07', date: '2026-10-29',
    url: 'https://ir.aboutamazon.com/news-release/news-release-details/2026/Amazon-com-Announces-Third-Quarter-Results/default.aspx',
    quote: 'Our AWS investment in functionality and infrastructure is working, with over 39% year-over-year revenue growth in Q3',
    summary: '앤디 재시는 AWS의 기능과 인프라에 투자한 결과 3분기 매출이 전년 동기보다 39% 넘게 늘었다고 설명했습니다.',
  },
  {
    companyId: 'meta', companyName: 'Meta', start: '2004-07', date: '2026-10-21',
    url: 'https://investor.atmeta.com/investor-news/press-release-details/2026/Meta-Reports-Third-Quarter-2026-Results/',
    quote: 'We hit major milestones this quarter toward delivering personal superintelligence for everyone - including launching Muse and Muse Wonder, our first frontier model',
    summary: '마크 저커버그는 누구나 개인용 초지능을 쓸 수 있도록 하는 과정에서 뮤즈와 뮤즈 원더 출시를 주요 성과로 꼽았습니다.',
  },
  {
    companyId: 'avgo', companyName: 'Broadcom', start: '2006-03', date: '2026-12-09',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-fourth-quarter-and-fiscal-year-2026-financial-results-and-quarterly-dividend-302962491.html',
    quote: 'The robust growth continues in Q1 2027, and we expect AI semiconductor revenue of $26.0 billion.',
    summary: '혹 탄은 2027회계연도 1분기에도 성장세가 이어져 AI 반도체 매출이 260억 달러에 이를 것으로 예상했습니다.',
  },
] as const;

export function marketCapReleases(dataset: CeoDataset) {
  const persons = [...dataset.persons];
  const roles: CeoRole[] = [...dataset.roles];
  const statements = [];
  for (const release of releases) {
    const { companyId, companyName, start, quote, date, url, summary } = release;
    const { id: personId, ko, en } = marketCapLeaders[companyId];
    if (!persons.some(p => p.personId === personId)) {
      persons.push({ personId, displayName: ko, nameVariants: [en], isExample: false });
    }
    if (!roles.some(r => r.personId === personId && r.companyId === companyId && r.roleType === 'ceo')) {
      roles.push({ personId, companyId, companyName, start, end: null, roleType: 'ceo', title: 'CEO' });
    }
    if (dataset.statements.some(s => s.personId === personId &&
      s.evidence?.some(e => e.url === url) && s.quoteText?.includes(quote))) continue;
    const statementId = `release_${companyId}_${date}`;
    statements.push({
      statementId, personId, companyId, roleTitleAtTime: 'CEO', roleStatusAtTime: 'current',
      topicId: '실적 / 재무', kind: 'direct_quote', quoteText: quote, quoteLanguage: 'en',
      summaryKo: summary, curatedSummaryKo: summary, sourceType: 'press_release',
      referenceDate: { value: date, basis: 'released', precision: 'day' },
      evidence: [{ articleId: statementId, sourceName: companyName, url, excerpt: quote, articlePublishedAt: date }],
      isExample: false,
    });
  }
  return { persons, roles, statements };
}

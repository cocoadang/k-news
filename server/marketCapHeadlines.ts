import type { CompanyProfile, NewsCategory, NewsEvent } from './types';
import { computeNormalizedTitle } from './firestoreValues';
import { isCompanyNews } from '../shared/marketCapCompanies';

const launchHeadlines: {
  companyId: string;
  companyName: string;
  date: string;
  category: NewsCategory;
  source: string;
  url: string;
  title: string;
  originalTitle: string;
  summary: string;
  issuerRelease?: boolean;
}[] = [
  {
    companyId: 'aapl', companyName: 'Apple', date: '2026-12-16',
    category: '공급망 / CAPEX', source: 'Apple Newsroom', issuerRelease: true,
    url: 'https://www.apple.com/newsroom/2026/12/micron-and-apple-expand-partnership-with-american-made-memory/',
    title: '애플·마이크론, 미국산 메모리 공급 협력 확대',
    originalTitle: 'Micron and Apple expand partnership with American-made memory',
    summary: '애플과 마이크론이 애플의 5G 모뎀용 메모리를 공동 개발합니다. 협약에는 버지니아 공장에서 생산할 메모리 구매 등을 위한 약 85억 달러의 직접 금융 약정이 포함됩니다.',
  },
  {
    companyId: 'amzn', companyName: 'Amazon', date: '2026-12-17',
    category: '규제 / 반독점', source: 'Reuters',
    url: 'https://www.reuters.com/world/us-appeals-court-overturns-525-million-patent-verdict-against-amazon-2026-12-17/',
    title: '미 항소법원, AWS 특허소송 5억 2,500만 달러 배상 판결 파기',
    originalTitle: 'US appeals court overturns $525 million patent verdict against Amazon',
    summary: '미 연방순회항소법원이 AWS의 데이터 저장 기술 관련 사건을 하급심으로 돌려보냈습니다. 특허 유효성을 재검토하고 손해배상액을 다시 심리하도록 했습니다.',
  },
  {
    companyId: 'ant', companyName: 'Anthropic', date: '2026-12-16',
    category: '기업가치 / 자금조달', source: 'Reuters',
    url: 'https://www.reuters.com/legal/transactional/goldman-apollo-talks-anthropics-17-billion-chip-financing-bloomberg-news-reports-2026-12-16/',
    title: '골드만삭스·아폴로, 앤트로픽의 170억 달러 규모 반도체 자금 조달 협의',
    originalTitle: 'Goldman and Apollo in talks on Anthropic’s $17 billion chip financing',
    summary: '로이터는 블룸버그를 인용해 골드만삭스와 아폴로가 앤트로픽의 반도체 조달 관련 금융 협의에 참여하고 있다고 전했습니다.',
  },
  {
    companyId: 'avgo', companyName: 'Broadcom', date: '2026-12-09',
    category: '실적 / 재무', source: 'Broadcom Investor Relations', issuerRelease: true,
    url: 'https://investors.broadcom.com/news-releases/news-release-details/broadcom-inc-announces-fourth-quarter-and-fiscal-year-2026',
    title: '브로드컴, 2026 회계연도 4분기·연간 실적 발표',
    originalTitle: 'Broadcom announces fourth-quarter and fiscal year 2026 financial results',
    summary: '브로드컴은 4분기와 연간 실적을 공개하면서 반도체와 인프라 소프트웨어 사업 성과 및 다음 분기 가이던스를 발표했습니다.',
  },
  {
    companyId: 'meta', companyName: 'Meta', date: '2026-12-15',
    category: 'AI 모델 / Agent', source: 'Meta Newsroom', issuerRelease: true,
    url: 'https://about.fb.com/news/2026/12/muse-is-now-available-in-india-the-worlds-first-personal-ai-agent-built-for-everyone/',
    title: '메타, 개인 AI 에이전트 뮤즈를 인도에 출시',
    originalTitle: 'Muse is now available in India',
    summary: '메타가 일정 관리, 자료 조사, 콘텐츠 제작 등을 돕는 개인 AI 에이전트 뮤즈의 인도 출시를 발표했습니다.',
  },
];

const seedEvents: ReadonlyMap<string, NewsEvent> = new Map(launchHeadlines.map(headline => {
  const publishedAt = `${headline.date}T00:00:00.000Z`;
  const sourceType = headline.issuerRelease ? 'official_announcement' : 'news_aggregator';
  const event: NewsEvent = {
    id: `market-cap-${headline.companyId}-${headline.date}`,
    title: headline.title,
    originalTitle: headline.originalTitle,
    category: headline.category,
    importance: 0,
    isImportant: false,
    impact: 'neutral',
    impactRationale: '',
    relatedCompanies: [headline.companyName],
    companyImpacts: [],
    factualPoints: [headline.summary],
    summaryBulletPoints: [headline.summary],
    investmentImplications: '',
    whyItMatters: '',
    keyCheckpointsToWatch: [],
    investmentImpactExplanation: '',
    relatedBusinesses: [],
    primarySource: {
      name: headline.source, url: headline.url, title: headline.originalTitle, publishedAt,
      snippet: headline.summary, sourceType, sourceTier: 'tier1', sourceReliability: 10,
    },
    relatedSources: [],
    articleCount: 1,
    sourceTier: 'tier1',
    sourceReliability: 10,
    hasTrustedSource: true,
    isSentToTelegram: false,
    firstSeenAt: publishedAt,
    updatedAt: publishedAt,
    analyzedByGemini: false,
    analysisStatus: 'skipped',
    contentType: headline.issuerRelease ? 'official_announcement' : 'new_fact',
  };
  return [headline.companyId, event];
}));

const storyUrl = (url: string) => url.split(/[?#]/, 1)[0].replace(/\/$/, '');

export function withMarketCapHeadlines(events: NewsEvent[], companies: CompanyProfile[]): NewsEvent[] {
  const enabled = new Set(companies.filter(company => company.enabled).map(company => company.id));
  const collectedUrls = new Set(events.flatMap(event =>
    [event.primarySource, ...(event.relatedSources || [])].map(source => storyUrl(source.url))
  ));
  const collectedTitles = new Set(events.flatMap(event =>
    [event.originalTitle, event.primarySource.title].filter(Boolean).map(computeNormalizedTitle)
  ));
  const missing = [...seedEvents].filter(([id, event]) => enabled.has(id) &&
    !collectedUrls.has(storyUrl(event.primarySource.url)) &&
    !collectedTitles.has(computeNormalizedTitle(event.originalTitle)) &&
    !events.some(collected => (collected.hasTrustedSource || collected.sourceTier === 'tier1') &&
      Date.parse(collected.primarySource.publishedAt) >= Date.parse(event.primarySource.publishedAt) &&
      isCompanyNews(collected, id)));
  return [...events, ...missing.map(([, event]) => event)];
}

export function getMarketCapHeadline(id: string, companies: CompanyProfile[]): NewsEvent | undefined {
  const company = companies.find(profile => profile.enabled && seedEvents.get(profile.id)?.id === id);
  return company && seedEvents.get(company.id);
}

import { createHash } from 'node:crypto';
import { marketCapLeaders } from '../../shared/marketCapLeaders';
import { CEO_SCHEMA_VERSION, type CeoDataset, type CeoStatement } from '../../src/ceo/types';
import { teslaFilings } from './teslaFilings';
import { verifiedVideoInterviews } from './verifiedVideoInterviews';
import { normalizeQuote } from '../../src/ceo/text';

interface Update {
  company: 'aapl' | 'amzn' | 'avgo';
  published: string;
  source: string;
  url: string;
  type: 'press_release' | 'authored_post' | 'call_remarks' | 'interview_transcript';
  callDate?: string;
  quote: string;
  summary: string;
  level: -1 | 0 | 1;
  scope: readonly [string, string];
}

const aiChips = ['브로드컴 AI 반도체 매출', 'Broadcom AI semiconductor revenue'] as const;
const revenue = ['브로드컴 매출', 'Broadcom revenue'] as const;

// Publication is distinct from speaking. The two call dates are confirmed by the issuers'
// earnings webcast announcements. For interviews we have only the publication date.
const updates: Update[] = [
  {
    company: 'aapl', published: '2026-12-15', source: 'Vogue', type: 'interview_transcript',
    url: 'https://www.vogue.com/article/apple-ceo-john-ternus-talks-luxury-creativity-and-cultural-relevance',
    quote: 'keep design as a fundamental part of how we build products, we’re going to be in good shape.',
    summary: '사용자를 중심에 두고 디자인을 제품 개발의 핵심으로 유지한다면 애플의 앞날이 밝다고 봤습니다.',
    level: 1, scope: ['애플의 제품 디자인 전략', 'Apple product design strategy'],
  },
  {
    company: 'aapl', published: '2026-12-14', source: 'The Verge · OMR Podcast', type: 'interview_transcript',
    url: 'https://www.theverge.com/tech/1055800/john-ternus-omr-podcast-apple-ai-interview',
    quote: 'I tend to be more on the optimistic side',
    summary: 'AI의 보안 위험에 관한 질문에 낙관적인 편이라고 답하면서, 제품을 안전하고 책임감 있게 개발해야 한다고 강조했습니다.',
    level: 1, scope: ['AI의 가능성과 안전성', 'AI potential and safety'],
  },
  {
    company: 'aapl', published: '2026-11-02', callDate: '2026-11-02', source: 'Apple · Investing.com', type: 'call_remarks',
    url: 'https://www.investing.com/news/transcripts/earnings-call-transcript-apple-tops-q4-2026-estimates-but-shares-fall-after-hours-93CH-4993172',
    quote: 'For the December quarter, we expect even higher memory costs, partly offset by a few factors.',
    summary: '12월에 끝나는 분기에 메모리 비용이 더 오르고, 기존 재고와 제품 가격 인상으로 부담을 일부 덜 수 있을 것으로 봤습니다.',
    level: -1, scope: ['애플의 메모리 비용 부담', 'Apple memory cost pressure'],
  },
  {
    company: 'amzn', published: '2026-10-30', callDate: '2026-10-29', source: 'Amazon', type: 'call_remarks',
    url: 'https://www.aboutamazon.com/news/company-news/aws-growth-ai-demand-q3-2026-earnings',
    quote: 'the investment we’re making in AWS will yield a much larger revenue and free-cash-flow generating business',
    summary: 'AWS 투자로 앞으로 창출할 매출과 잉여현금흐름이 몇 년 전 예상보다 훨씬 커질 것으로 봤습니다.',
    level: 1, scope: ['AWS 투자와 현금흐름', 'AWS investment and cash flow'],
  },
  {
    company: 'amzn', published: '2026-04-09', source: 'Amazon', type: 'authored_post',
    url: 'https://www.aboutamazon.com/news/company-news/amazon-ceo-andy-jassy-2025-letter-to-shareholders',
    quote: 'There’s so much demand for our chips that it’s quite possible we’ll sell racks of them to third parties in the future.',
    summary: '자체 설계한 칩의 수요가 높아 앞으로 외부 고객에게 랙 단위로 판매할 가능성이 있다고 밝혔습니다.',
    level: 1, scope: ['아마존 자체 칩의 외부 판매', 'External sales of Amazon chips'],
  },
  {
    company: 'amzn', published: '2025-06-17', source: 'Amazon', type: 'authored_post',
    url: 'https://www.aboutamazon.com/news/company-news/amazon-ceo-andy-jassy-on-generative-ai',
    quote: 'in the next few years, we expect that this will reduce our total corporate workforce',
    summary: 'AI 활용으로 업무 효율이 높아지면서 향후 몇 년간 아마존의 전체 사무직 인원이 줄어들 것으로 예상했습니다.',
    level: -1, scope: ['아마존 사무직 고용 규모', 'Amazon corporate headcount'],
  },
  {
    company: 'amzn', published: '2025-04-10', source: 'Amazon', type: 'authored_post',
    url: 'https://www.aboutamazon.com/news/company-news/amazon-ceo-andy-jassy-2024-letter-to-shareholders',
    quote: 'While capital-intensive to launch, we believe Kuiper will be a meaningful operating income and ROIC business for us.',
    summary: '위성 인터넷 사업 카이퍼가 초기 투자 부담에도 영업이익과 투자자본수익률에 의미 있게 기여할 것으로 전망했습니다.',
    level: 1, scope: ['카이퍼의 수익성', 'Kuiper profitability'],
  },
  {
    company: 'amzn', published: '2024-04-11', source: 'Amazon', type: 'authored_post',
    url: 'https://www.aboutamazon.com/news/company-news/amazon-ceo-andy-jassy-2023-letter-to-shareholders',
    quote: 'we believe we can lower costs even further while also delivering faster for customers.',
    summary: '물류망과 재고 배치를 개선해 비용을 더 낮추면서 배송 속도도 높일 수 있다고 봤습니다.',
    level: 1, scope: ['물류 비용과 배송 속도', 'Fulfillment costs and delivery speed'],
  },
  {
    company: 'amzn', published: '2023-04-13', source: 'Amazon', type: 'authored_post',
    url: 'https://www.aboutamazon.com/news/company-news/amazon-ceo-andy-jassy-2022-letter-to-shareholders',
    quote: 'allow us to help more customers across the world, as well as build a larger free cash flow-generating consumer business.',
    summary: '해외 시장에 투자해 고객층을 넓히면 소비자 사업에서 더 큰 잉여현금흐름을 낼 수 있을 것으로 기대했습니다.',
    level: 1, scope: ['해외 시장 확장과 현금흐름', 'International expansion and cash flow'],
  },
  {
    company: 'amzn', published: '2022-04-14', source: 'Amazon', type: 'authored_post',
    url: 'https://www.aboutamazon.com/news/company-news/2021-letter-to-shareholders',
    quote: 'we believe our over 200 million Prime customers, who will tell you very clearly that faster is almost always better, will love this.',
    summary: '하루 안에 배송할 수 있는 상품을 늘리면 2억 명이 넘는 프라임 회원들이 반길 것으로 내다봤습니다.',
    level: 1, scope: ['프라임 익일 배송 수요', 'Prime one-day delivery demand'],
  },
  {
    company: 'amzn', published: '2021-10-28', source: 'Amazon', type: 'press_release',
    url: 'https://ir.aboutamazon.com/news-release/news-release-details/2021/Amazon.com-Announces-Third-Quarter-Results/',
    quote: 'In the fourth quarter, we expect to incur several billion dollars of additional costs in our Consumer business',
    summary: '인력 부족과 임금·운송비 상승 등으로 4분기 소비자 사업에서 수십억 달러 규모의 추가 비용이 발생할 것으로 예상했습니다.',
    level: -1, scope: ['소비자 사업의 비용 부담', 'Consumer business cost pressure'],
  },
  {
    company: 'avgo', published: '2026-09-02', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-third-quarter-fiscal-year-2026-financial-results-and-quarterly-dividend-302868129.html',
    quote: 'In Q4 the momentum continues, and we expect AI semiconductor revenue to accelerate to $21.7 billion, up 236% year-over-year.',
    summary: '2026회계연도 4분기 AI 반도체 매출이 전년 동기보다 236% 늘어난 217억 달러에 이를 것으로 예상했습니다.',
    level: 1, scope: aiChips,
  },
  {
    company: 'avgo', published: '2026-06-03', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-second-quarter-fiscal-year-2026-financial-results-and-quarterly-dividend-302790698.html',
    quote: 'The momentum continues and in Q3 we expect semiconductor revenue from AI to grow over 200 percent year-over-year to $16.0 billion.',
    summary: '2026회계연도 3분기 AI 반도체 매출이 전년 동기보다 200% 넘게 증가해 160억 달러에 도달할 것으로 봤습니다.',
    level: 1, scope: aiChips,
  },
  {
    company: 'avgo', published: '2026-03-04', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-first-quarter-fiscal-year-2026-financial-results-and-quarterly-dividend-302704490.html',
    quote: 'Our AI revenue growth is accelerating, and we expect AI semiconductor revenue to be $10.7 billion in Q2.',
    summary: 'AI 매출 성장세가 빨라지면서 2026회계연도 2분기 AI 반도체 매출이 107억 달러에 이를 것으로 예상했습니다.',
    level: 1, scope: aiChips,
  },
  {
    company: 'avgo', published: '2025-12-11', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-fourth-quarter-and-fiscal-year-2025-financial-results-and-quarterly-dividend-302639606.html',
    quote: 'We see the momentum continuing in Q1 and expect AI semiconductor revenue to double year-over-year to $8.2 billion',
    summary: '2026회계연도 1분기 AI 반도체 매출이 전년 동기의 두 배인 82억 달러가 될 것으로 예상했습니다.',
    level: 1, scope: aiChips,
  },
  {
    company: 'avgo', published: '2025-09-04', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-third-quarter-fiscal-year-2025-financial-results-and-quarterly-dividend-302547062.html',
    quote: 'We expect growth in AI semiconductor revenue to accelerate to $6.2 billion in Q4, delivering eleven consecutive quarters of growth',
    summary: '2025회계연도 4분기 AI 반도체 매출이 62억 달러로 늘어 11분기 연속 성장할 것으로 내다봤습니다.',
    level: 1, scope: aiChips,
  },
  {
    company: 'avgo', published: '2024-09-05', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-third-quarter-fiscal-year-2024-financial-results-and-quarterly-dividend-302239930.html',
    quote: 'We expect revenue from AI to be $12 billion for fiscal year 2024',
    summary: '데이터센터용 맞춤형 가속기와 이더넷 장비에 힘입어 2024회계연도 AI 매출이 120억 달러에 이를 것으로 예상했습니다.',
    level: 1, scope: ['브로드컴 AI 매출', 'Broadcom AI revenue'],
  },
  {
    company: 'avgo', published: '2023-12-07', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-fourth-quarter-and-fiscal-year-2023-financial-results-and-quarterly-dividend-302009464.html',
    quote: 'with the contribution of VMware driving consolidated revenue to $50 billion, and adjusted EBITDA to $30 billion.',
    summary: 'VMware 인수 효과로 2024회계연도 연결 매출이 500억 달러, 조정 EBITDA가 300억 달러에 이를 것으로 전망했습니다.',
    level: 1, scope: ['VMware 인수와 연결 실적', 'VMware acquisition and consolidated results'],
  },
  {
    company: 'avgo', published: '2022-12-08', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-fourth-quarter-and-fiscal-year-2022-financial-results-and-quarterly-dividend-301698763.html',
    quote: 'our increased R&D investments during the preceding years position us to extend our leadership in next generation products',
    summary: '지난 몇 년간 늘려 온 연구개발 투자 덕분에 2023회계연도에는 차세대 제품에서 경쟁 우위를 더 넓힐 수 있다고 봤습니다.',
    level: 1, scope: ['차세대 제품 경쟁력', 'Next-generation product competitiveness'],
  },
  {
    company: 'avgo', published: '2021-09-02', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-third-quarter-fiscal-year-2021-financial-results-and-quarterly-dividends-301368766.html',
    quote: 'We are projecting the momentum to continue in the fourth quarter.',
    summary: '클라우드·5G 등에서 거둔 3분기 최대 매출의 성장세가 2021회계연도 4분기에도 이어질 것으로 전망했습니다.',
    level: 1, scope: revenue,
  },
  {
    company: 'avgo', published: '2020-12-10', source: 'Broadcom', type: 'press_release',
    url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-fourth-quarter-and-fiscal-year-2020-financial-results-and-quarterly-dividends-301190822.html',
    quote: 'Our first quarter revenue outlook, which projects continued overall strength, is expected to show 13 percent year over year growth, all organic.',
    summary: '인수 효과를 제외하고 기존 사업만으로 2021회계연도 1분기 매출이 전년 동기보다 13% 증가할 것으로 예상했습니다.',
    level: 1, scope: revenue,
  },
];

type ReviewedStatement = CeoStatement & {
  curatedSummaryKo: string;
  executiveReview: Pick<Update, 'level' | 'scope'>;
};

const records = updates.map((row): ReviewedStatement => {
  const { company, published, quote, summary, source, url, type, callDate, level, scope } = row;
  const statementId = `executive_${company}_${published}`;
  const basis = callDate ? 'spoken' : type === 'press_release' ? 'released'
    : type === 'authored_post' ? 'written' : 'posted';
  return {
    statementId, personId: marketCapLeaders[company].id, companyId: company,
    roleTitleAtTime: 'CEO', roleStatusAtTime: 'current', topicId: scope[0],
    kind: 'direct_quote', quoteText: quote, quoteLanguage: 'en',
    summaryKo: summary, curatedSummaryKo: summary, sourceType: type, executiveReview: { level, scope },
    referenceDate: { value: callDate ?? published, basis, precision: 'day' },
    spokenAt: callDate ? { value: callDate, precision: 'day', basisType: 'explicit_in_text', basis: '공식 실적 발표 통화 일정' }
      : { value: null, precision: 'unknown', basisType: 'none' },
    evidence: [{
      articleId: statementId, sourceName: source, url, excerpt: quote, articlePublishedAt: published,
      articleContentHash: createHash('sha256').update(quote).digest('hex'),
    }],
    extractor: { name: 'verifiedExecutiveUpdates', version: '1', schemaVersion: CEO_SCHEMA_VERSION },
    isExample: false,
  };
});

records.push(...teslaFilings, ...verifiedVideoInterviews);

// Publisher and video captions may differ in punctuation or line breaks.
const captionWords = (text: string) => normalizeQuote(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Read-time supplement only. Keep the live collector's longer transcript when it arrives.
export function withVerifiedExecutiveUpdates(dataset: CeoDataset): CeoDataset {
  if (dataset.isExample) return dataset;
  const ids = new Set(dataset.statements.map(s => s.statementId));
  const additions = records.filter(row => {
    if (ids.has(row.statementId) || !dataset.persons.some(p => p.personId === row.personId)) return false;
    if (row.referenceDate?.basis === 'video') {
      const words = captionWords(row.quoteText);
      return !dataset.statements.some(s => s.personId === row.personId && s.quoteText
        && captionWords(s.quoteText).includes(words));
    }
    if (row.companyId === 'tsla') {
      if (!dataset.roles.some(role =>
        role.personId === row.personId && role.companyId === 'tsla' && role.roleType === 'ceo')) return false;
      const excerpt = normalizeQuote(row.quoteText);
      return !dataset.statements.some(s => s.personId === row.personId && s.companyId === row.companyId
        && s.quoteText && normalizeQuote(s.quoteText).includes(excerpt));
    }
    return !dataset.statements.some(s => s.personId === row.personId && s.quoteText?.includes(row.quoteText));
  });
  return additions.length ? { ...dataset, statements: [...dataset.statements, ...additions] } : dataset;
}

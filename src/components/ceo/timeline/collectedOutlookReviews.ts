import type { CeoStatement } from '../../../ceo/types';
import type { ReviewedStance } from './investorArchive';

type Review = readonly [id: string, personId: string, evidence: string, level: ReviewedStance['level'], scope: ReviewedStance['scope'], summary: string];

// These reviews apply only while the collected statement still contains the supporting phrase.
const reviews: readonly Review[] = [
  ["release_avgo_2026-12-09", "hock-tan", "we expect AI semiconductor revenue of $26.0 billion", 1, ["브로드컴 AI 반도체 매출", "Broadcom AI semiconductor revenue"],
    "혹 탄은 2027회계연도 1분기에도 성장세가 이어져 AI 반도체 매출이 260억 달러에 이를 것으로 예상했습니다."],
  ["rh_20d688cea10459be", "elon-musk", "Grok 4.9 “Will Be Strong", 1, ["그록 4.9 성능", "Grok 4.9 performance"],
    "머스크는 그록 4.9의 성능이 뛰어날 것으로 기대한다고 보도됐습니다."],
  ["rh_a432a9f265b16333", "mark-zuckerberg", "Zuckerberg Sees Per-User Economics Beating Facebook", 1, ["메타 뮤즈의 이용자당 수익성", "Muse unit economics"],
    "저커버그는 뮤즈의 이용자당 수익성이 페이스북을 넘어설 것으로 봤다고 보도됐습니다."],
  ["rh_dafc812d9c3e2105", "elon-musk", "Musk Sees “Little Hope” for Junk-Rated AI Builders.", -1, ["AI 인프라 자금 조달", "AI infrastructure financing"],
    "머스크는 투기등급을 받은 AI 인프라 기업의 전망을 비관한 것으로 보도됐습니다."],
  ["xp_656fb5975c99956b", "bill-ackman", "We remain bullish on Microsoft and believe the stock remains undervalued.", 1, ["마이크로소프트 주가", "Microsoft valuation"],
    "마이크로소프트 주식이 여전히 저평가돼 있다며 주가 전망을 긍정적으로 봤습니다."],
  ["xp_c949c873b3bb37dc", "dario-amodei", "Yesterday, several bills were announced in California, including the ASSURE Act, the Keep Human Control of AI Act, and others. It’s too early for us to take a position on them", 0, ["캘리포니아 AI 안전 법안", "California AI safety bills"],
    "캘리포니아에서 공개된 AI 안전 법안들을 두고 아직 찬반 입장을 정하기는 이르다고 밝혔습니다."],
  ["st_71ce63f826da96b7", "sam-altman", "eliminating poverty will increase productivity", 1, ["빈곤 해소와 생산성", "Poverty reduction and productivity"],
    "빈곤을 해소하면 생산성도 높아질 것으로 봤습니다."],
  ["st_8bae78865680b3fd", "sundar-pichai", "why I’m so optimistic about AI and its applications — and the opportunity we have to benefit everyone, everywhere", 1, ["AI 활용과 사회적 혜택", "Social benefits of AI"],
    "AI를 다양한 분야에 활용하면 전 세계 사람들이 혜택을 받을 수 있다고 전망했습니다."],
  ["xp_f8b986aea795ba6f", "bill-ackman", "Why individual and corporate flight is a real risk to NY.", -1, ["뉴욕의 인구·기업 유출", "Residents and companies leaving New York"],
    "개인과 기업이 뉴욕을 떠나는 현상이 뉴욕에 실질적인 위험이 된다고 봤습니다."],
  ["xp_68e9e3e63f5c9c31", "elon-musk", "will be substantially higher than NASA’s entire annual budget", 1, ["스페이스X 매출", "SpaceX revenue"],
    "스페이스X의 해당 분기 매출이 NASA의 연간 예산보다 상당히 높을 것으로 예상했습니다."],
  ["rh_d25ed06ece2228ee", "elon-musk", "Digital Intelligence Will Be “Quadrillions More Than Human.”", 1, ["디지털 지능의 발전", "Digital intelligence progress"],
    "디지털 지능의 역량이 인간의 역량을 크게 뛰어넘을 수 있다고 전망한 것으로 보도됐습니다."],
  ["xp_4ff9b418d544e21f", "elon-musk", "everyone can live a better life than any billionaire can today", 1, ["AI·로봇의 생활수준 개선", "AI and robotics impact on living standards"],
    "초지능과 로봇 기술이 생활수준을 크게 높일 가능성을 제시했습니다. 이를 그록과 옵티머스 개발의 목표로 설명했습니다."],
  ["st_79b9e91805e04d2b", "jensen-huang", "Vera Rubin will extend that leadership even further", 1, ["AI 연산 수요와 플랫폼 경쟁력", "AI computing demand and platform competitiveness"],
    "에이전트 AI로 연산 수요가 빠르게 늘고 있으며, 베라 루빈 플랫폼에서 추론 경쟁력을 더 높일 것으로 봤습니다."],
  ["st_f758869776121a98", "satya-nadella", "like AI drive step changes in productivity and GDP growth", 1, ["AI 생산성과 경제성장", "AI productivity and GDP growth"],
    "AI 같은 범용 기술이 생산성과 국내총생산 성장에 큰 변화를 가져올 것으로 봤습니다."],
  ["xp_d01aad22e561e4c9", "satya-nadella", "the opportunity is to expand human agency and redesign how work gets done", 1, ["AI 에이전트의 업무 생산성", "AI agents and workplace productivity"],
    "AI 에이전트가 실행 업무를 더 많이 맡으면서 기업이 업무 방식을 재설계하고 사람의 판단 역할을 확대할 기회가 생긴다고 봤습니다."],
  ["xp_9e3469aa2c25e2f5", "satya-nadella", "while also ensuring commercial innovation and competition can thrive", 0, ["AI 확산과 안전 규제", "AI adoption and safety regulation"],
    "고위험 모델에 안전 기준을 적용하면서 상업용 모델의 확산과 경쟁은 이어갈 수 있다고 설명했습니다."],
  ["st_f575f112f1f80ac9", "sundar-pichai", "we expect that to continue as we scale", 1, ["구글 TPU 수요", "Google TPU demand"],
    "고객군 전반에서 TPU 수요가 강하며 공급을 확대하는 과정에서도 그 수요가 지속될 것으로 봤습니다."],
  ["xp_59ac66a596e29e08", "sundar-pichai", "part of our multi-year investment strategy to meet the AI opportunity ahead", 1, ["알파벳의 AI 투자·수요", "Alphabet AI investment and demand"],
    "기업과 소비자의 AI 수요에 대응하기 위해 알파벳이 여러 해에 걸쳐 투자를 확대한다는 계획을 설명했습니다."],
  ["st_ed2011c0dd358a43", "sundar-pichai", "AI is poised to accelerate progress at unprecedented scale", 1, ["AI 기술의 사회적 파급력", "Societal impact of AI"],
    "AI가 인터넷과 모바일에 이어 전례 없는 규모로 사회의 발전을 앞당길 잠재력이 있다고 봤습니다."],
  ["xp_024e5e5b0c5b9179", "sam-altman", "the limiters on progress will be around monitorability and alignment", 0, ["초지능 개발과 안전", "Superintelligence development and safety"],
    "단기적으로 AI 발전 속도는 모델을 감시하고 사람의 의도에 맞게 작동시키는 능력에 제약받을 것으로 봤습니다."],
  ["xp_d07c3b534688efaf", "sam-altman", "Stronger privacy protections will make frontier AI useful for a lot more work", 1, ["기업의 AI 활용", "Enterprise AI adoption"],
    "개인정보 보호가 강화되면 고성능 AI를 더 많은 기업 업무에 적용할 수 있을 것으로 예상했습니다."],
  ["st_4bb00384415917b3", "sam-altman", "we expect it to be even more astonishing going forward", 1, ["AI 서비스 이용 증가", "AI service adoption"],
    "AI 서비스 이용이 이미 빠르게 늘었고 앞으로도 성장세가 더 커질 것으로 예상했습니다."],
  ["st_6025f387d462e1dc", "sam-altman", "access to AI will be a fundamental driver of the economy", 1, ["AI 활용과 경제 파급효과", "AI adoption and economic impact"],
    "AI 성능이 높아질수록 AI에 접근할 수 있는지가 경제에 중요한 영향을 줄 것으로 봤습니다."],
  ["st_11fb859826ec1263", "dario-amodei", "greatly accelerate economic growth rates", 1, ["AI의 경제성장 효과", "Economic impact of AI"],
    "AI가 경제성장 속도를 크게 높일 잠재력이 있다고 봤습니다."],
  ["xp_8fb9edcb5900b172", "dario-amodei", "we don’t expect it to be safe for Claude to build successive frontier models fully autonomously", 0, ["AI 자율 개발과 안전", "Safety of autonomous AI development"],
    "사람이 이해하고 감독하지 않는 상태에서 AI가 후속 모델을 전적으로 자율 개발하는 일은 안전하다고 보기 어렵다고 밝혔습니다."],
  ["st_2e76b52736f99260", "dario-amodei", "the biggest sources of risk weren’t anticipated in our list at all", 0, ["AI 안전 규제의 한계", "Limits of fixed AI safety rules"],
    "고정된 규제 목록은 대응 비용을 늘리면서 새롭게 나타나는 큰 위험을 놓칠 수 있다고 지적했습니다."],
  ["xp_ce7fd416ad1d1df6", "ray-dalio", "you have to recognize the amount of concentration risk", -1, ["AI 투자 집중 위험", "AI investment concentration risk"],
    "AI가 거품인지와 별개로 경제와 시장의 기대가 한 분야에 몰려 있어 분산이 필요하다고 봤습니다."],
  ["xp_3dccc6a2f6b14a92", "ray-dalio", "translating into broader stock market pressure", -1, ["장기금리와 주식시장", "Long-term rates and equity markets"],
    "장기금리가 오르면 채권 대비 주식의 기대수익률 매력이 낮아져 증시 전반에 부담이 된다고 봤습니다."],
  ["xp_caa8a371f9d240c0", "ray-dalio", "when there is too much debt, the currency eventually has to go down", -1, ["과도한 부채와 통화 가치", "Excess debt and currency value"],
    "과도한 부채를 감당하지 못하는 경우 정책 당국이 통화 가치 하락을 선택하는 경향이 있다고 설명했습니다."],
  ["xp_47aff0bb545d3b5a", "bill-ackman", "will put the U.S. and world in recession if it continues to raise rates", -1, ["연준 금리와 경기침체 위험", "Fed policy and recession risk"],
    "연준이 물가 목표를 맞추기 위해 금리를 계속 인상하면 미국과 세계 경제가 침체에 빠질 위험이 있다고 봤습니다."],
  ["xp_42cc7ed764473abd", "bill-ackman", "we are positioned for a bull run as we finish 2026", 1, ["2026년 말 미국 증시", "US equities through year-end 2026"],
    "기업 실적과 주가 수준, 펀드 포지션을 근거로 2026년 말 증시가 강세를 보일 여지가 있다고 봤습니다."],
  ["st_f477541e4e794cc9", "bill-ackman", "will grow their EPS at an annual rate of 15% or more", 1, ["퍼싱스퀘어 보유 기업 실적", "Earnings of Pershing Square holdings"],
    "보유 기업들의 주당순이익이 향후 3~5년간 연 15% 이상 성장할 것으로 기대한다고 밝혔습니다."],
];

const byId = new Map(reviews.map(review => [review[0], review]));
const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();

// December reporting does not establish a new date for the August earnings-call figures.
export function isSupersededCollectedOutlook(statement: Pick<CeoStatement, 'statementId' | 'personId' | 'quoteText'> & { kind?: string }) {
  return statement.statementId === 'rh_e53ea80ee53383b3' &&
    statement.personId === 'jensen-huang' && statement.kind === 'reported_headline' &&
    /will generate \$40 billion in revenue per gigawatt, up from \$25 billion for grace blackwell/i.test(statement.quoteText ?? '');
}

export function reviewedCollectedOutlook(statement: CeoStatement & { executiveReview?: ReviewedStance }) {
  const { executiveReview, quoteText, summaryKo } = statement;
  if (executiveReview && statement.statementId.startsWith('executive_')
    && statement.extractor?.name === 'verifiedExecutiveUpdates' && quoteText && summaryKo
    && statement.evidence.some(e => e.excerpt === quoteText)) {
    return { ...executiveReview, basis: { original: quoteText, translation: summaryKo } };
  }
  const review = byId.get(statement.statementId);
  if (!review) return undefined;
  const [, personId, evidence, level, scope, summary] = review;
  if (personId !== statement.personId || !normalize(statement.quoteText || '').includes(evidence)) return undefined;
  return { level, scope, basis: { original: evidence, translation: summary } };
}

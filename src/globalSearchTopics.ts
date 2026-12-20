import { marketSchedule } from './marketCalendar';

interface SearchTopic {
  id: string;
  title: string;
  titleEn: string;
  keywords: readonly string[];
  summary: string;
  summaryEn: string;
}

export const strategySearchTopics: readonly SearchTopic[] = [
  {
    id: 'strategy-drawdown', title: '나스닥100 하락폭', titleEn: 'Nasdaq-100 drawdown',
    keywords: ['나스닥 100', 'NDX', '전고점', '고점 대비 하락률', 'drawdown from peak'],
    summary: '전고점 대비 하락폭과 구간별 발생 횟수 및 빈도를 확인합니다.',
    summaryEn: 'Current drawdown from the peak and historical entry frequencies by threshold.',
  },
  {
    id: 'strategy-vix', title: 'VIX 변동성 지수', titleEn: 'VIX volatility index',
    keywords: ['시카고옵션거래소', 'CBOE', '공포 지수'],
    summary: '현재 변동성 지수와 과거 구간별 발생 통계를 확인합니다.',
    summaryEn: 'Current volatility and historical threshold statistics.',
  },
  {
    id: 'strategy-fear', title: '공포·탐욕 지수', titleEn: 'Fear & Greed Index',
    keywords: ['CNN', '극단적공포', '극단적탐욕', '투자 심리', 'market sentiment'],
    summary: '현재 투자 심리와 공포·탐욕 구간별 발생 통계를 확인합니다.',
    summaryEn: 'Current sentiment and historical entries into fear and greed categories.',
  },
  {
    id: 'strategy-rsi', title: 'QQQ RSI(14)', titleEn: 'QQQ RSI (14)',
    keywords: ['상대강도지수', '과매수', '과매도', 'relative strength index', 'overbought', 'oversold'],
    summary: 'QQQ의 상대강도지수와 과거 구간별 발생 통계를 확인합니다.',
    summaryEn: 'Relative strength for QQQ and historical threshold statistics.',
  },
  {
    id: 'strategy-positions', title: '나스닥 100 E-mini 선물 순포지션', titleEn: 'Nasdaq-100 E-mini futures net positions',
    keywords: ['CFTC', 'COT', '자산운용사', '기관', '레버리지 펀드', '롱숏', 'net long', 'net short'],
    summary: '최근 1년간 자산운용사·기관과 레버리지 펀드의 선물 포지션을 비교합니다.',
    summaryEn: 'One year of futures positioning for asset managers and leveraged funds.',
  },
  {
    id: 'strategy-calendar', title: '주요 발표 달력', titleEn: 'Major releases calendar',
    keywords: ['경제 일정', '경제지표', '실적 발표', 'CEO 행사', ...marketSchedule.flatMap(event => event.names)],
    summary: '경제지표 발표, 기업 실적, 주요 기업 행사를 한국 시간으로 확인합니다.',
    summaryEn: 'Economic releases, earnings and company events in Korea Standard Time.',
  },
  {
    id: 'strategy-live', title: '실전 추적', titleEn: 'Live tracking',
    keywords: ['가상 계좌', '전략 규칙', '수익률', '최대낙폭', 'MDD', '250일선', '5/10/20', '3/25', '무한매수 20분할', '라오어', 'QQQ 적립', '트라이팟', 'Tripod', 'Infinite Buying', 'QQQ DCA', 'SGOV', 'SCHD', 'TQQQ', 'QLD'],
    summary: '5/10/20, 3/25, 무한매수, QQQ 적립, 트라이팟의 규칙과 실적을 확인합니다.',
    summaryEn: 'Rules and performance for 5/10/20, 3/25, Infinite Buying, QQQ DCA and Tripod.',
  },
  {
    id: 'strategy-backtest', title: '백테스트', titleEn: 'Backtest',
    keywords: ['위기 저점', '금융위기', '미중 무역전쟁', '코로나', '금리 인상', '적립식', 'IRR', '세전', '세후', '자산 곡선', 'historical simulation'],
    summary: '위기 저점에서 적립을 시작한 전략별 수익률, 낙폭과 자산 변화를 비교합니다.',
    summaryEn: 'Compare returns, drawdown and equity curves when contributions begin at crisis lows.',
  },
  {
    id: 'strategy-start-years', title: '매년 1월 시작 결과', titleEn: 'Starting each January',
    keywords: ['백테스트', '시작연도', '최악 낙폭', '연도별 수익률'],
    summary: '시작 연도별 수익률과 최대낙폭을 비교합니다.',
    summaryEn: 'Returns and maximum drawdowns for different start years.',
  },
  {
    id: 'strategy-five-year', title: '5년 보유 구간별 결과', titleEn: '5-year holding windows',
    keywords: ['백테스트', '5년 평균', '5년 최저', 'QQQ 초과', 'beat QQQ'],
    summary: '5년 보유 기간별 전략 수익률과 최대낙폭을 확인합니다.',
    summaryEn: 'Returns and maximum drawdowns over five-year windows.',
  },
];

const countryTopics = [
  ['USA', '미국', 'United States', ['US', '미국 경제']],
  ['CHN', '중국', 'China', ['중국 경제']],
  ['EUU', '유럽연합', 'European Union', ['EU', '유럽']],
  ['JPN', '일본', 'Japan', ['일본 경제']],
  ['IND', '인도', 'India', ['인도 경제']],
  ['KOR', '한국', 'South Korea', ['대한민국', 'Korea', '한국 경제']],
] as const;

export const systemSearchTopics: readonly SearchTopic[] = [
  {
    id: 'system-growth', title: '미국 실질 GDP 성장률', titleEn: 'US real GDP growth',
    keywords: ['국내총생산', '연율', '전분기', 'BEA', 'FRED', 'A191RL1Q225SBEA'],
    summary: '미국의 전분기 대비 실질 GDP 성장률을 연율 기준으로 확인합니다.',
    summaryEn: 'US real GDP growth at an annualized quarterly rate.',
  },
  {
    id: 'system-profits', title: '미국 세후 기업 이익', titleEn: 'US corporate profits after tax',
    keywords: ['기업 이익', '법인 이익', 'BEA', 'FRED'],
    summary: '계절조정 연율로 집계한 미국 기업의 세후 이익입니다.',
    summaryEn: 'Seasonally adjusted US corporate profits after tax at an annual rate.',
  },
  {
    id: 'system-debt', title: '미국 중앙정부 부채 / GDP', titleEn: 'US central government debt / GDP',
    keywords: ['중앙정부 부채', '부채 비율', '재정', '세계은행', 'World Bank'],
    summary: '미국 중앙정부 부채가 GDP에서 차지하는 비율을 확인합니다.',
    summaryEn: 'US central government debt as a percentage of GDP.',
  },
  {
    id: 'system-nfci', title: '미국 금융여건 (NFCI)', titleEn: 'US National Financial Conditions Index (NFCI)',
    keywords: ['시카고 연은', 'Chicago Fed', 'FRED', '금융여건 지수'],
    summary: '금융여건이 평균과 비교해 얼마나 긴축적이거나 완화적인지 확인합니다.',
    summaryEn: 'US financial conditions relative to their historical average.',
  },
  {
    id: 'system-dollar', title: '광의 달러 지수', titleEn: 'Nominal broad US dollar index',
    keywords: ['환율', '달러 가치', '달러 인덱스', 'DTWEXBGS', 'FRED', 'exchange rate'],
    summary: '무역 상대국 통화 대비 미국 달러의 가치를 확인합니다.',
    summaryEn: 'US dollar value against trading partners’ currencies.',
  },
  {
    id: 'system-country-comparison', title: '국가 비교', titleEn: 'Country comparison',
    keywords: ['세계은행', 'World Bank', 'GDP', '명목 GDP', '실질 GDP 성장률', '세계 GDP 비중', '취업자 1인당 GDP', '노동생산성', 'FDI', '포트폴리오 주식 순유입'],
    summary: '국가별 성장률, 경제 규모, 취업자 1인당 GDP, 자본 유입을 비교합니다.',
    summaryEn: 'Compare growth, economic size, output per worker and capital flows across economies.',
  },
  ...countryTopics.map(([code, country, countryEn, alternativeNames]) => ({
    id: `system-country-${code}`, title: `${country} 경제 지표`, titleEn: `${countryEn} economic indicators`,
    keywords: [...alternativeNames, code, '명목 GDP', '실질 GDP 성장률', '취업자 1인당 GDP', 'FDI', '외국인 직접투자 순유입', '자본 유입', '포트폴리오 주식 순유입', 'portfolio equity'],
    summary: `${country}의 국내총생산과 경제 성장률, 자본 유입을 확인합니다.`,
    summaryEn: `GDP, economic growth and capital flows for ${countryEn}.`,
  })),
  {
    id: 'system-capital-rank', title: '자본 유입 순위', titleEn: 'Capital inflow rankings',
    keywords: ['외국인 직접투자 순유입', 'FDI', '포트폴리오 주식 순유입', '국가 순위', 'foreign direct investment', 'portfolio equity'],
    summary: '외국인 직접투자와 포트폴리오 주식 순유입 기준으로 국가 순위를 확인합니다.',
    summaryEn: 'Country rankings by net foreign direct investment and portfolio equity inflows.',
  },
  {
    id: 'system-domestic-sources', title: '미국 내부 시스템 건전성', titleEn: 'US domestic system health',
    keywords: ['BEA', 'SEC EDGAR', 'Fiscal Data', 'IMF COFER', 'OFR', '기업 이익·생산성', '주주환원', '자본시장', '재정·국채 신뢰', '달러·통화 신뢰', '금융시장 스트레스'],
    summary: '미국의 기업 이익, 주주환원, 국채, 외환보유액, 금융시장 스트레스 원문 자료를 찾습니다.',
    summaryEn: 'Original sources for corporate profits, shareholder returns, debt, reserves and financial stress.',
  },
  {
    id: 'system-competitiveness-sources', title: '국가별 상대 경쟁력', titleEn: 'Relative competitiveness by country',
    keywords: ['IMF WEO', 'OECD', '세계경제전망', '명목 GDP 점유율', '노동생산성', 'R&D', '국제수지', 'balance of payments'],
    summary: '경제 성장률, 노동생산성, 연구개발과 국제수지 자료의 출처를 확인합니다.',
    summaryEn: 'Sources for economic growth, labor productivity, research spending and balance of payments.',
  },
  {
    id: 'system-global-capital-sources', title: '글로벌 자본 이동', titleEn: 'Global capital flows',
    keywords: ['TIC', 'IMF PIP', 'ICI', 'MMF', '머니마켓펀드', '외국인 미국 주식 채권 거래', '국가 간 증권 보유잔액'],
    summary: '외국인의 미국 증권 거래, 국가 간 증권 보유, 미국 머니마켓펀드 자료의 출처를 확인합니다.',
    summaryEn: 'Sources for foreign holdings and trades in US securities and US money-market fund assets.',
  },
];

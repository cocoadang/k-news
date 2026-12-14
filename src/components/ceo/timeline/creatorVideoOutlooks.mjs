import { INVESTING_CHANNELS } from '../../../../server/wallstreet/programmes.mjs';

export const creatorProfiles = new Map(INVESTING_CHANNELS.map(channel => [`youtube-${channel.id}`, channel]));

/** @typedef {Omit<import('./investorArchive').InvestorEntry, 'source'|'url'> & {videoId:string, seconds:number}} ReviewedVideo */

// Reviewed passages from public captions. A guest or a historical example does not supply a host rating.
/** @type {Record<string, ReviewedVideo[]>} */
const reviewedVideos = {
  wisdomtooth: [{
    videoId: 'OG8pWEBaeGI', seconds: 865, date: '2026-12-14',
    headline: ['미국 증시 반등에 필요한 조건', 'Conditions for a US market rebound'],
    text: [
      '연준의 긴축 종료 신호가 반등의 조건이 될 수 있다고 봤습니다. 실적 기대가 높은 기업은 발표 내용이 기대에 못 미칠 때 낙폭이 커질 수 있다고 설명했습니다.',
      'The host said an end to Fed tightening could help a rebound, while companies with high earnings expectations could fall sharply if they disappoint.',
    ],
    reviewedStance: { level: 0, scope: ['미국 증시 반등', 'US equity rebound'] },
  }, {
    videoId: "Dja7kXQPbIo", seconds: 452, date: "2026-12-12",
    headline: ["내년 미국 증시 반등을 예상", "AI가 생산성을 높이면서 2027년 미국 증시에 더 큰 반등이 올 것으로 봤습니다. 당분간은 변동성이 큰 만큼 방향이 안정되는지 지켜봐야 한다고 덧붙였습니다."],
    text: [
      "Expects a US market rebound next year",
      "The host expects AI productivity gains to support a larger US stock-market rebound in 2027, while near-term volatility warrants caution.",
    ],
    reviewedStance: { level: 1, scope: ["미국 증시 반등", "US equity rebound"] },
  }, {
    videoId: "4IceFiVIbzw", seconds: 413, date: "2026-12-08",
    headline: ["AI가 신약 개발 시간을 줄일 가능성", "신약 후보 물질 탐색과 임상 설계 등에서 AI가 시간을 줄이고, 연구 생산성을 높일 수 있다고 전망했습니다."],
    text: [
      "AI could shorten drug development",
      "The host expects AI to shorten steps such as candidate discovery and trial design, improving research productivity.",
    ],
    reviewedStance: { level: 1, scope: ["AI 신약 개발", "AI in drug development"] },
  }],
  hsacademy: [{
    videoId: 'v8XD5CiixnM', seconds: 244, date: '2026-12-14',
    headline: ['AI 투자 확대가 물가에 미칠 영향', 'How growing AI investment could affect inflation'],
    text: [
      'AI 인프라 수요는 관련 기업의 성장 기회지만, 늘어난 비용이 판매 가격에 반영되면 물가 부담도 생길 수 있다고 봤습니다.',
      'The host said AI infrastructure demand could help suppliers grow while adding inflation pressure if firms pass higher costs on to customers.',
    ],
    reviewedStance: { level: 0, scope: ['AI 인프라와 물가', 'AI infrastructure and inflation'] },
  }, {
    videoId: "zL2sXzBw4Os", seconds: 619, date: "2026-12-13",
    headline: ["연준의 정책 전환 시점은 불확실", "주가 급락이나 채권시장 불안이 심해지면 연준이 결국 정책을 전환할 수 있다고 봤습니다. 전환 시점은 예단하기 어렵다고 설명했습니다."],
    text: [
      "Uncertain timing for a Fed pivot",
      "The host said the Fed could pivot after a severe sell-off or bond-market stress, but the timing was uncertain.",
    ],
    reviewedStance: { level: 0, scope: ["미국 통화정책", "US monetary policy"] },
  }],
  wsaj: [{
    videoId: 'N_Zd-B8hgWc', seconds: 1050, date: '2026-12-14',
    headline: ['2027년 말~2028년 주식과 금에 우호적인 시나리오', 'A favorable scenario for equities and gold in late 2027 into 2028'],
    text: [
      '2027년 말에서 2028년으로 넘어갈 때 주식과 금에 우호적인 여건이 나타날 수 있다는 시나리오를 제시했습니다. 정책·무역·금리 흐름에 따라 가설을 수정할 수 있다고 설명했습니다.',
      'The host outlined a scenario in which conditions could favor equities and gold in late 2027 into 2028, subject to policy, trade and rates.',
    ],
    reviewedStance: { level: 1, scope: ['주식·금 시장 전망', 'Equity and gold outlook'] },
  }, {
    videoId: "ecz4mMsHx04", seconds: 593, date: "2026-12-08",
    headline: ["2027년 하반기 국내 증시 반등 가능성", "상반기에는 금리 부담으로 지지부진하다가, 자사주 소각과 배당 등 제도 개선 효과가 2027년 하반기 공시에서 드러나면 상승 흐름이 나올 수 있다고 봤습니다."],
    text: [
      "Korean equities could rebound in the second half of 2027",
      "The host expects early rate pressure, with a potential rebound in the second half if reforms such as buyback cancellations and dividends show up in filings.",
    ],
    reviewedStance: { level: 1, scope: ["한국 증시 하반기 전망", "Korean equities in the second half"] },
  }],
  songteamjang: [{
    videoId: 'HjV-YjowYfk', seconds: 1099, date: '2026-12-12',
    headline: ['시장 지표를 이용한 레버리지 조절', 'Adjusting leverage using market indicators'],
    text: [
      '장기 추세, 변동성, 고점 대비 하락폭 등을 이용해 투자 비중을 조절하는 트라이팟 규칙을 설명했습니다. 과거 하락장 결과를 비교했습니다.',
      'The host explained the Tripod rules for setting exposure using trends, volatility and drawdowns, and compared historical bear markets.',
    ],
  }, {
    videoId: "TrO2Q8HLzJs", seconds: 31, date: "2026-12-07",
    headline: ["단기 변동성 속에서도 나스닥 장기 상승 전망", "당시 매매 규칙에 따라 현금을 보유하고 있었지만, AI 개발이 계속되고 변동성을 거쳐 나스닥은 장기적으로 상승할 것으로 봤습니다."],
    text: [
      "Positive on the Nasdaq over the long run",
      "The host expects the Nasdaq to advance over the long term as AI development continues, despite current volatility. His trading rules had him in cash.",
    ],
    reviewedStance: { level: 1, scope: ["나스닥 장기 전망", "Long-term Nasdaq outlook"] },
  }, {
    videoId: "iOgUc5_l1vA", seconds: 790, date: "2026-12-08",
    headline: ["대형 기술기업이 2027년 데이터센터 투자를 이어갈 전망", "독립 클라우드 업체의 자금 조달이 어려워져도 현금이 많거나 신용등급이 높은 대형 기술기업이 투자를 이어가며 일부 공백을 메울 것으로 봤습니다."],
    text: [
      "Big tech could sustain data-center investment",
      "The host expects cash-rich or investment-grade tech firms to keep building in 2027 even as independent cloud providers face funding constraints.",
    ],
    reviewedStance: { level: 1, scope: ["대형 기술기업 데이터센터 투자", "Big-tech data-center investment"] },
  }],
  kpunch: [{
    videoId: 'K1tGT9FFGlQ', seconds: 1038, date: '2026-12-12',
    headline: ['AI 성장주도 기업별 수익성이 달라질 수 있어', 'Profitability could diverge among AI growth stocks'],
    text: [
      'AI 산업이 성장해도 경쟁우위가 약한 기업은 가격 경쟁으로 이익을 남기기 어려울 수 있다고 봤습니다. 고객 기반과 현금 여력, 생태계를 살펴야 한다고 설명했습니다.',
      'The host said that even in a growing AI industry, price competition could make it difficult for firms without a lasting advantage to earn a profit.',
    ],
    reviewedStance: { level: 0, scope: ['AI 성장주 수익성', 'AI growth-stock profitability'] },
  }, {
    videoId: "6VNVFXXpGe8", seconds: 1651, date: "2026-12-05",
    headline: ["AI 주식 재진입은 금리와 이익 개선을 확인한 뒤", "AI 종목을 다시 검토하는 조건으로 금리 하락과 기업 이익 개선이 동시에 확인되는 시점을 꼽았습니다. 그전까지는 투자 여력을 남겨두겠다고 말했습니다."],
    text: [
      "Would look for lower rates and stronger earnings before returning to AI stocks",
      "The host would wait to see falling rates and improving earnings together before revisiting AI stocks, preserving cash in the meantime.",
    ],
    reviewedStance: { level: 0, scope: ["AI 종목 재진입 조건", "Conditions for re-entering AI stocks"] },
  }, {
    videoId: "TUmMu6NK7tg", seconds: 92, date: "2026-12-03",
    headline: ["코스피 반등을 추세 전환으로 판단하기 이르다고 평가", "급락 뒤 기술적 반등이 크게 나올 수 있지만, 최근 반등만으로 추세 전환을 판단하기 어렵다고 봤습니다. 증시 자금 유입과 실적을 확인해야 한다고 설명했습니다."],
    text: [
      "Too early to call the KOSPI rebound a trend reversal",
      "The host said a sharp bounce could be technical and that a durable reversal would need sustained inflows and earnings support.",
    ],
    reviewedStance: { level: 0, scope: ["코스피 반등", "KOSPI rebound"] },
  }],
  economyreader: [{
    videoId: '4OyrqLbHMy4', seconds: 738, date: '2026-12-14',
    headline: ['디지털 금융 확대에 따른 보안 투자 증가 전망', 'Expects security investment to rise as digital finance expands'],
    text: [
      '금융 거래와 자산 기록의 디지털화가 진행될수록 금융 인프라의 보안 투자가 늘어날 것으로 전망했습니다.',
      'The host expects financial firms to invest more in infrastructure security as transactions and asset records become increasingly digital.',
    ],
    reviewedStance: { level: 1, scope: ['금융 보안 투자', 'Financial security investment'] },
  }, {
    videoId: "gthwlOmSsog", seconds: 46, date: "2026-12-11",
    headline: ["한국은행은 2027년 1분기 추가 인상 후 동결을 예상", "김광석은 2027년 1분기에 한국은행이 기준금리를 한두 차례 더 올린 뒤 동결할 것으로 조심스럽게 전망했습니다. 이 가정이 주택시장에 미칠 영향은 출연자에게 별도로 물었습니다."],
    text: [
      "Expects additional Bank of Korea hikes followed by a pause",
      "Kim cautiously expects one or two more rate hikes in the first quarter of 2027 followed by a pause. He separately asked his guest about the housing impact.",
    ],
    reviewedStance: { level: 0, scope: ["한국 기준금리 경로", "Bank of Korea rate path"] },
  }],
  jeoningu: [{
    videoId: 'skHWj2b4_pg', seconds: 192, date: '2026-12-14',
    headline: ['신환종 고문 발언 · 장기 금리 경로의 불확실성', 'Guest Shin Hwan-jong on uncertainty around long-term rates'],
    text: [
      '출연자 신환종 고문은 AI 투자 사이클과 경기에 따라 장기 금리 경로가 달라질 수 있어 고점을 맞히기 어렵다고 설명했습니다.',
      'Guest Shin Hwan-jong said the path of long-term rates could vary with AI investment and the economy, making the peak difficult to time.',
    ],
  }, {
    videoId: "Jm6TTvIoFfE", seconds: 510, date: "2026-12-13",
    headline: ["독립 AI 클라우드 업체의 파산 위험을 경계", "자금력이 약한 독립 AI 클라우드 업체의 파산 가능성이 여전히 크다고 봤습니다. 반대로 기존 클라우드와 자금력을 갖춘 대형 기술기업은 점유율을 높일 수 있다고 설명했습니다."],
    text: [
      "Warns of insolvency risk for independent AI cloud firms",
      "The host sees continued insolvency risk among underfunded independent AI cloud providers, while well-financed incumbents could gain market share.",
    ],
    reviewedStance: { level: -1, scope: ["독립 AI 클라우드 업체", "Independent AI cloud providers"] },
  }],
  kimdante: [{
    videoId: '_YaMGXBa8HQ', seconds: 620, date: '2026-12-13',
    headline: ['영상 생성 AI가 신규 수익원이 될 가능성', 'Video generation could become a new revenue source'],
    text: [
      '영상 생성 AI가 숏드라마 제작비 구조를 바꾸고 오픈AI에도 신규 수익원이 될 가능성을 제시했습니다. 생성 비용과 실제 도입 속도가 변수입니다.',
      'The host said video generation could change short-drama production costs and open a new revenue stream for OpenAI, depending on cost and adoption.',
    ],
    reviewedStance: { level: 1, scope: ['생성형 영상 사업', 'Generative video business'] },
  }, {
    videoId: "HiAmrG6nek0", seconds: 1142, date: "2026-12-12",
    headline: ["오픈AI의 후속 자금 조달 위험을 경계", "경쟁 모델로 고객이 쉽게 이동하는 상황에서 오픈AI가 2027년 추가 자금을 확보해야 한다는 점을 위험으로 봤습니다. 현재 여건이 이어지면 경쟁 부담이 커질 수 있다고 설명했습니다."],
    text: [
      "Warns of OpenAI’s fundraising risk",
      "The host sees OpenAI's need to raise more money in 2027 as a risk, especially when customers can switch between competing models easily.",
    ],
    reviewedStance: { level: -1, scope: ["오픈AI 자금 조달", "OpenAI fundraising"] },
  }, {
    videoId: "hor31r4QTkw", seconds: 308, date: "2026-12-10",
    headline: ["비트코인 반등에 매도 포지션 청산이 영향을 줬다고 해석", "비트코인 가격 반등에 하락에 베팅했던 포지션의 청산이 영향을 줬다고 해석했습니다. 올해 남은 기간의 가격 방향은 이 대목에서 밝히지 않았습니다."],
    text: [
      "Attributes part of Bitcoin’s rebound to short liquidations",
      "The host attributed part of Bitcoin’s rebound to short liquidations. This passage did not give a forward price outlook.",
    ],
  }],
};

/** @param {string} programmeId */
export function creatorOutlookEntries(programmeId) {
  return (reviewedVideos[programmeId] ?? []).map(({ videoId, seconds, ...entry }) => ({
    ...entry, url: `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`,
  }));
}

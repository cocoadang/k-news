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
    headline: ["내년 미국 증시 반등을 예상", "Expects a US market rebound next year"],
    text: [
      "AI가 생산성을 높이면서 2027년 미국 증시에 더 큰 반등이 올 것으로 봤습니다. 당분간은 변동성이 큰 만큼 방향이 안정되는지 지켜봐야 한다고 덧붙였습니다.",
      "The host expects AI productivity gains to support a larger US stock-market rebound in 2027, while near-term volatility warrants caution.",
    ],
    reviewedStance: { level: 1, scope: ["미국 증시 반등", "US equity rebound"] },
  }, {
    videoId: "4IceFiVIbzw", seconds: 413, date: "2026-12-08",
    headline: ["AI가 신약 개발 시간을 줄일 가능성", "AI could shorten drug development"],
    text: [
      "신약 후보 물질 탐색과 임상 설계 등에서 AI가 시간을 줄이고, 연구 생산성을 높일 수 있다고 전망했습니다.",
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
    headline: ["연준의 정책 전환 시점은 불확실", "Uncertain timing for a Fed pivot"],
    text: [
      "주가 급락이나 채권시장 불안이 심해지면 연준이 결국 정책을 전환할 수 있다고 봤습니다. 전환 시점은 예단하기 어렵다고 설명했습니다.",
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
    headline: ["2027년 하반기 국내 증시 반등 가능성", "Korean equities could rebound in the second half of 2027"],
    text: [
      "상반기에는 금리 부담으로 지지부진하다가, 자사주 소각과 배당 등 제도 개선 효과가 2027년 하반기 공시에서 드러나면 상승 흐름이 나올 수 있다고 봤습니다.",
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
    headline: ["단기 변동성 속에서도 나스닥 장기 상승 전망", "Positive on the Nasdaq over the long run"],
    text: [
      "당시 매매 규칙에 따라 현금을 보유하고 있었지만, AI 개발이 계속되고 변동성을 거쳐 나스닥은 장기적으로 상승할 것으로 봤습니다.",
      "The host expects the Nasdaq to advance over the long term as AI development continues, despite current volatility. His trading rules had him in cash.",
    ],
    reviewedStance: { level: 1, scope: ["나스닥 장기 전망", "Long-term Nasdaq outlook"] },
  }, {
    videoId: "iOgUc5_l1vA", seconds: 790, date: "2026-12-08",
    headline: ["대형 기술기업이 2027년 데이터센터 투자를 이어갈 전망", "Big tech could sustain data-center investment"],
    text: [
      "독립 클라우드 업체의 자금 조달이 어려워져도 현금이 많거나 신용등급이 높은 대형 기술기업이 투자를 이어가며 일부 공백을 메울 것으로 봤습니다.",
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
    headline: ["AI 주식 재진입은 금리와 이익 개선을 확인한 뒤", "Would look for lower rates and stronger earnings before returning to AI stocks"],
    text: [
      "AI 종목을 다시 검토하는 조건으로 금리 하락과 기업 이익 개선이 동시에 확인되는 시점을 꼽았습니다. 그전까지는 투자 여력을 남겨두겠다고 말했습니다.",
      "The host said he could revisit AI stocks once rates fall and earnings improve together. Until then, he plans to preserve cash.",
    ],
    reviewedStance: { level: 0, scope: ["AI 종목 재진입 조건", "Conditions for re-entering AI stocks"] },
  }, {
    videoId: "TUmMu6NK7tg", seconds: 92, date: "2026-12-03",
    headline: ["코스피 반등을 추세 전환으로 판단하기 이르다고 평가", "Too early to call the KOSPI rebound a trend reversal"],
    text: [
      "급락 뒤 기술적 반등이 크게 나올 수 있지만, 최근 반등만으로 추세 전환을 판단하기 어렵다고 봤습니다. 증시 자금 유입과 실적을 확인해야 한다고 설명했습니다.",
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
    headline: ["한국은행은 2027년 1분기 추가 인상 후 동결을 예상", "Expects additional Bank of Korea hikes followed by a pause"],
    text: [
      "김광석은 2027년 1분기에 한국은행이 기준금리를 한두 차례 더 올린 뒤 동결할 것으로 조심스럽게 전망했습니다. 이 가정이 주택시장에 미칠 영향은 출연자에게 별도로 물었습니다.",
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
    headline: ["독립 AI 클라우드 업체의 파산 위험을 경계", "Warns of insolvency risk for independent AI cloud firms"],
    text: [
      "자금력이 약한 독립 AI 클라우드 업체의 파산 가능성이 여전히 크다고 봤습니다. 반대로 기존 클라우드와 자금력을 갖춘 대형 기술기업은 점유율을 높일 수 있다고 설명했습니다.",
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
    headline: ["오픈AI의 후속 자금 조달 위험을 경계", "Warns of OpenAI’s fundraising risk"],
    text: [
      "경쟁 모델로 고객이 쉽게 이동하는 상황에서 오픈AI가 2027년 추가 자금을 확보해야 한다는 점을 위험으로 봤습니다. 현재 여건이 이어지면 경쟁 부담이 커질 수 있다고 설명했습니다.",
      "The host said the ease of switching between competing models could make it harder for OpenAI as it seeks new funding in 2027.",
    ],
    reviewedStance: { level: -1, scope: ["오픈AI 자금 조달", "OpenAI fundraising"] },
  }, {
    videoId: "hor31r4QTkw", seconds: 308, date: "2026-12-10",
    headline: ["비트코인 반등에 매도 포지션 청산이 영향을 줬다고 해석", "Attributes part of Bitcoin’s rebound to short liquidations"],
    text: [
      "비트코인 가격 반등에 하락에 베팅했던 포지션의 청산이 영향을 줬다고 해석했습니다. 올해 남은 기간의 가격 방향은 이 대목에서 밝히지 않았습니다.",
      "The host attributed part of Bitcoin’s rebound to short liquidations. This passage did not give a forward price outlook.",
    ],
  }],
};

/** @type {Record<string, ReviewedVideo[]>} */
const historicalVideos = {
  wisdomtooth: [
    {
      videoId: 'qsTO_HSA5es', seconds: 895, date: '2024-09-08',
      headline: ["대출 규제에 서울 집값 하락 가능성","Lending restrictions could pull Seoul home prices down"],
      text: [
        "대출 문턱이 높아지면 매수 심리가 위축되고 거래량과 호가가 떨어져 서울 집값까지 하락할 수 있다고 봤습니다.",
        "The host said tighter lending could curb demand and reduce transactions and asking prices, putting downward pressure on Seoul home prices.",
      ],
      reviewedStance: { level: -1, scope: ["서울 주택시장","Seoul housing market"] },
    },
    {
      videoId: 'CIjeuLD8F-s', seconds: 1430, date: '2025-11-18',
      headline: ["미국 증시의 조정이 길어질 위험","Risk of a prolonged US equity correction"],
      text: [
        "연준의 12월 결정을 제외하면 뚜렷한 반등 재료가 적다며, 주가가 서서히 밀리거나 조정 기간이 길어질 위험에 대비해야 한다고 봤습니다.",
        "The host saw few rebound catalysts beyond the Fed’s December decision and warned that prices could drift lower or stay in a prolonged correction.",
      ],
      reviewedStance: { level: -1, scope: ["미국 증시 조정","US equity correction"] },
    },
  ],
  hsacademy: [
    {
      videoId: '8bNQLRJxod4', seconds: 259, date: '2024-12-09',
      headline: ["스테이블코인 경쟁에서 코인베이스 수혜 가능성","Coinbase could benefit from stablecoin competition"],
      text: [
        "미국의 테더 규제가 강화되면 USDC에 유리해질 수 있다며, 코인베이스를 트럼프 행정부의 장기 수혜 후보로 봤습니다.",
        "The host said tighter US scrutiny of Tether could benefit USDC and saw Coinbase as a potential long-term beneficiary under Trump.",
      ],
      reviewedStance: { level: 1, scope: ["코인베이스와 스테이블코인","Coinbase and stablecoins"] },
    },
    {
      videoId: '5A_f16FC9PY', seconds: 173, date: '2025-04-15',
      headline: ["미국 증시 반등을 제약할 실물지표","Economic readings could limit a US equity rebound"],
      text: [
        "관세 충격 이후 나오는 실물지표가 앞서 악화된 심리를 뒤늦게 반영하면, 2·3분기 주가의 하방 압력이 커져 빠른 반등이 어려울 수 있다고 봤습니다.",
        "The host said real-economy data could catch up with weak sentiment after the tariff shock and make a rapid US equity rebound harder in the second and third quarters.",
      ],
      reviewedStance: { level: -1, scope: ["미국 증시 반등","US equity rebound"] },
    },
    {
      videoId: 'jVppddqPhLk', seconds: 83, date: '2025-06-04',
      headline: ["새 정부 출범 이후 경기 부양책 기대","Expects stimulus after South Korea’s election"],
      text: [
        "환율이 안정되면서 한국은행의 금리 인하 여지가 생겼고, 새 정부 출범 이후 경기 부양책도 확대될 것으로 전망했습니다.",
        "The host said exchange-rate stability had opened room for rate cuts and expected the incoming South Korean government to introduce more stimulus.",
      ],
      reviewedStance: { level: 1, scope: ["한국 경기 부양","South Korean economic stimulus"] },
    },
  ],
  wsaj: [
    {
      videoId: 'TP48gtXs9SA', seconds: 216, date: '2024-07-17',
      headline: ["미 대선 이후 업종별 주가 차별화 가능성","US equity sectors could diverge after the election"],
      text: [
        "트럼프 당선을 가정하면 일부 산업은 정책 수혜를 받을 수 있지만, 물가와 금리 상승은 주가지수에 부담이 될 수 있다고 봤습니다.",
        "In a scenario where Trump won, the host said policy could favor some industries while higher inflation and yields could weigh on the broad index.",
      ],
      reviewedStance: { level: 0, scope: ["미 대선과 증시","US election and equities"] },
    },
    {
      videoId: 'SB4o466bpcw', seconds: 8, date: '2025-01-12',
      headline: ["미 대통령 취임과 FOMC 전후 변동성 확대 예상","Expects US market volatility around the inauguration and Fed meeting"],
      text: [
        "트럼프 대통령 취임과 1월 FOMC가 잇따라 열리면서 미국 증시의 변동성이 확대될 것으로 전망했습니다.",
        "The host expected US equity volatility to rise around Trump’s inauguration and the January Fed meeting.",
      ],
      reviewedStance: { level: -1, scope: ["미국 증시 변동성","US equity volatility"] },
    },
    {
      videoId: 'EdpM-PgR4No', seconds: 934, date: '2026-11-26',
      headline: ["2027년 상반기 조정 이후 코스닥 기회","A KOSDAQ opportunity could follow early-2027 weakness"],
      text: [
        "2027년 상반기 국내 증시가 약세를 보인다면 코스닥 매수 기회가 생길 수 있다고 봤습니다. 하반기 정부의 시장 제도 개선을 근거로 들었습니다.",
        "The host said early-2027 weakness could create a KOSDAQ buying opportunity, citing possible government-led market reforms in the second half.",
      ],
      reviewedStance: { level: 1, scope: ["코스닥 중기 전망","Medium-term KOSDAQ outlook"] },
    },
  ],
  songteamjang: [
    {
      videoId: 'XsWlEUYNGm4', seconds: 38, date: '2026-01-08',
      headline: ["엔비디아의 자율주행 기술이 테슬라 우위에 부담","Nvidia’s autonomous-driving technology could pressure Tesla’s lead"],
      text: [
        "CES에서 공개된 엔비디아의 자율주행 기술이 테슬라의 경쟁 우위를 약화할 수 있다고 봤습니다. 이를 반영해 테슬라 투자 비중 일부를 엔비디아로 옮길 계획을 밝혔습니다.",
        "The host said Nvidia’s CES autonomous-driving announcements could erode Tesla’s competitive advantage and planned to shift part of his Tesla exposure to Nvidia.",
      ],
      reviewedStance: { level: -1, scope: ["테슬라 자율주행 경쟁력","Tesla’s autonomous-driving lead"] },
    },
    {
      videoId: 'N1w6Wx9npp4', seconds: 1167, date: '2026-08-13',
      headline: ["중간선거 전 증시 부양과 장기금리 부담","Pre-election support and long-term rate pressure"],
      text: [
        "미국 중간선거를 앞두고 증시 부양 시도가 더 나올 수 있다고 봤습니다. 다만 선거까지 남은 기간에 국채 금리가 큰 폭으로 내려갈지는 불확실하다고 설명했습니다.",
        "The host expected further efforts to support equities before the US midterms, while doubting that Treasury yields would fall sharply in the time left.",
      ],
      reviewedStance: { level: 0, scope: ["미 중간선거와 증시","US midterms and equities"] },
    },
  ],
  kpunch: [
    {
      videoId: 'GJXD5vQtxA4', seconds: 1119, date: '2024-10-25',
      headline: ["수출의 성장 기여도 둔화 전망","Expects exports to contribute less to growth"],
      text: [
        "반도체 수출까지 둔화하면 한국의 성장률에서 수출이 차지하는 기여도가 낮아질 것으로 전망했습니다. 재정적자가 누적돼 정부 지출만으로 버티기 어렵다고 봤습니다.",
        "The host expected exports to contribute less to South Korean growth if semiconductors weakened, while accumulated deficits would limit fiscal support.",
      ],
      reviewedStance: { level: -1, scope: ["한국 성장률과 수출","South Korean growth and exports"] },
    },
    {
      videoId: 'eDElKtUzxic', seconds: 1065, date: '2025-05-25',
      headline: ["통화 신뢰가 약해지면 장기 금값 상승 가능성","Weaker currency confidence could lift gold over time"],
      text: [
        "각국의 재정적자와 통화 발행으로 화폐에 대한 신뢰가 약해지면 금값이 장기적으로 오를 수 있다고 봤습니다. 최근 급등 뒤 단기 조정 가능성도 언급했습니다.",
        "The host said gold could rise over the long term if deficits and monetary expansion eroded confidence in currencies, while a short-term pullback remained possible.",
      ],
      reviewedStance: { level: 1, scope: ["장기 금값","Long-term gold prices"] },
    },
  ],
  economyreader: [
    {
      videoId: 'k7SJBqpgAhs', seconds: 867, date: '2024-01-01',
      headline: ["주요국 통화정책의 인하 전환 전망","Expects major central banks to pivot to cuts"],
      text: [
        "물가를 다시 끌어올릴 변수가 없다면 미국의 추가 인상이 없을 것으로 봤습니다. 이미 금리를 인하하는 중앙은행이 늘어난 점을 들어 2024년에는 완화 흐름이 확산할 수 있다고 설명했습니다.",
        "The host expected no further US hikes absent a new inflation shock and pointed to more central banks cutting rates as evidence that easing could spread in 2024.",
      ],
      reviewedStance: { level: 1, scope: ["주요국 통화정책","Major central banks’ policy"] },
    },
    {
      videoId: 'stBhRwxUM8w', seconds: 497, date: '2024-05-17',
      headline: ["2024년 중반 이후 주택가격 강보합 전망","Expects housing to stabilize after mid-2024"],
      text: [
        "한국 주택가격이 연초의 약보합 흐름에서 2024년 중반 이후 강보합으로 바뀔 것으로 봤습니다. 상승폭은 제한적일 것으로 전망했습니다.",
        "The host expected South Korean home prices to turn modestly firmer after mid-2024 following early weakness, with limited upside.",
      ],
      reviewedStance: { level: 1, scope: ["한국 주택가격","South Korean home prices"] },
    },
    {
      videoId: '1W5qPxTt4-4', seconds: 740, date: '2026-01-01',
      headline: ["AI 인프라에서 활용 기업으로 주도주가 바뀔 가능성","AI market leadership could shift from infrastructure to applications"],
      text: [
        "AI 인프라에 집중됐던 주도주가 AI를 실제 사업에 활용하는 기업으로 옮겨갈 가능성을 제시했습니다. 기업별 차이가 커질 수 있다고 봤습니다.",
        "The host said market leadership could shift from AI infrastructure providers to businesses putting AI to practical use, with outcomes differing by company.",
      ],
      reviewedStance: { level: 0, scope: ["AI 주도주 변화","AI equity market leadership"] },
    },
  ],
  jeoningu: [
    {
      videoId: 'or2PCM-qxkc', seconds: 574, date: '2025-01-01',
      headline: ["미국산 LNG 판매 확대가 관련 기업에 호재","Expanded US LNG sales could benefit related businesses"],
      text: [
        "미국 정부가 자국산 LNG 구매 확대를 압박할 수 있다며, 그 수혜가 아직 주가에 충분히 반영되지 않은 LNG 관련 기업이 있다고 봤습니다.",
        "The host said Washington could pressure buyers to purchase more US LNG and saw potential benefits that some LNG-related stocks had yet to price in.",
      ],
      reviewedStance: { level: 1, scope: ["LNG 관련 기업","LNG-related businesses"] },
    },
    {
      videoId: '5CaW10qouQs', seconds: 252, date: '2025-12-23',
      headline: ["원·달러 환율 1,500원 접근 가능성","USD/KRW could approach 1,500"],
      text: [
        "1,480원대 방어선이 밀리면서 원·달러 환율이 1,500원에 접근할 수 있다고 봤습니다. 정부가 이르면 1월 초 추가 안정책을 내놓을 수 있다고 전망했습니다.",
        "The host said USD/KRW could approach 1,500 after breaching the 1,480 area, and expected possible additional government action in early January.",
      ],
      reviewedStance: { level: -1, scope: ["원화 환율","South Korean won"] },
    },
  ],
  kimdante: [
    {
      videoId: 'ZMEPzA-n1vg', seconds: 201, date: '2024-10-30',
      headline: ["향후 10년간 AI가 상당한 업무를 대체할 가능성","AI could automate a material share of work in a decade"],
      text: [
        "AI의 성능과 비용을 비교한 논의를 바탕으로 향후 10년 안에 AI가 경제적으로 의미 있는 규모의 업무를 대체할 수 있다고 봤습니다.",
        "After discussing AI performance and costs, the host said AI could automate an economically meaningful share of work within a decade.",
      ],
      reviewedStance: { level: 1, scope: ["AI 활용과 자동화","AI adoption and automation"] },
    },
    {
      videoId: 'zxGw9SpmpBU', seconds: 1171, date: '2025-05-21',
      headline: ["구글이 AI 경쟁에서 주요 사업자로 남을 전망","Expects Google to remain a leading AI contender"],
      text: [
        "구글 I/O에서 확인한 제품 기능을 근거로 구글이 AI 경쟁에서 상위권에 남을 것으로 전망했습니다. 챗GPT를 추월할지는 불확실하다고 봤습니다.",
        "The host expected Google to remain a top AI contender based on its I/O demonstrations, while leaving open whether it would overtake ChatGPT.",
      ],
      reviewedStance: { level: 1, scope: ["구글의 AI 경쟁력","Google’s AI competitiveness"] },
    },
    {
      videoId: 'QIFT4pFJyPQ', seconds: 1051, date: '2025-12-31',
      headline: ["2026년 증시의 핵심 변수는 AI 투자","AI investment could drive the 2026 equity cycle"],
      text: [
        "AI 관련 주식에 대한 비중을 유지했고, 2026년 증시가 AI에 대한 기대와 빅테크의 데이터센터 투자 의지에 크게 좌우될 것으로 봤습니다.",
        "The host remained invested in AI-related stocks and expected the 2026 equity cycle to hinge on confidence in AI and big technology companies’ willingness to fund data centers.",
      ],
      reviewedStance: { level: 1, scope: ["AI 투자와 미국 증시","AI investment and US equities"] },
    },
  ],
};

/** @param {string} programmeId */
export function creatorOutlookEntries(programmeId) {
  const recent = reviewedVideos[programmeId] ?? [];
  const historical = historicalVideos[programmeId] ?? [];
  return [...recent, ...historical].map(({ videoId, seconds, ...entry }) => ({
    ...entry, url: `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`,
  }));
}

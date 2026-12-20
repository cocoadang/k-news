import { INVESTING_CHANNELS } from '../../../../server/wallstreet/programmes.mjs';

export const creatorProfiles = new Map(INVESTING_CHANNELS.map(channel => [`youtube-${channel.id}`, channel]));

/** @typedef {Omit<import('./investorArchive').InvestorEntry, 'source'|'url'> & {videoId:string, seconds:number}} ReviewedVideo */

// Reviewed passages from public captions. A guest or a historical example does not supply a host rating.
/** @type {Record<string, ReviewedVideo[]>} */
const reviewedVideos = {
  migwajang: [{
    videoId: "rK7qAUtuuDU", seconds: 185, date: "2026-12-01",
    headline: ["유가와 반도체 가격 하락을 근거로 긴축이 길지 않을 것으로 전망","Saw oil and semiconductor price declines as reasons tightening could be short-lived"],
    text: ["미과장은 유가와 반도체 가격이 둔화하면 연준 긴축이 장기간 이어지지 않을 수 있다고 봤습니다.","The host expects easing oil and semiconductor prices to limit how long the Fed keeps tightening."],
    reviewedStance: {"level":0,"scope":["물가 둔화와 연준 긴축 기간","Easing prices and the length of Fed tightening"]},
  },{ videoId: 'QW1zCVFDtcM', seconds: 2, date: '2026-12-16',
    headline: ['물가가 안정되면 시장 상승 사이클이 이어질 수 있다', 'A cooling of inflation could extend the market cycle'],
    text: ['미과장은 큰 충격 없이 물가가 안정되면 연준의 정책 전환까지 시장이 버티고 상승 사이클이 이어질 수 있다고 봤습니다.', 'Migwajang argued that if inflation eases without a major shock, markets could hold up until a Fed pivot and the expansion could continue.'],
    reviewedStance: { level: 1, scope: ['물가 안정이 전제된 시장 사이클', 'Market cycle if inflation eases'] },
  }, { videoId: 'bcnEUQQQ4LI', seconds: 241, date: '2026-12-15',
    headline: ['빠른 반등보다 완만한 시장 회복을 전망', 'Expected a more gradual market recovery'],
    text: ['미과장은 연준의 점진적 긴축이 이어져 과거처럼 빠른 반등을 기대하기는 어렵다고 봤습니다. 다만 이를 대규모 신용위기로 보지는 않았고, 물가가 안정되면 시장이 다시 균형을 잡을 수 있다고 설명했습니다.', 'Migwajang expected gradual Fed tightening to make a fast rebound less likely. He did not see the adjustment as a broad credit crisis and said markets could regain balance if inflation cooled.'],
    reviewedStance: { level: -1, scope: ['단기 시장 반등 속도', 'Pace of the near-term market rebound'] },
  }],
  wisdomtooth: [{
    videoId: "HnIqj5-8l6w", seconds: 925, date: "2026-12-19",
    headline: ["CES가 로봇주 점검 시점이며, 추가 조달에 유의","CES is a checkpoint for robotics stocks, with funding risks to watch"],
    text: ["위즈덤투스는 CES 2027에서 상용화 진전을 살펴보되, 로봇 기업의 추가 자금 조달과 지분 희석 가능성에 유의해야 한다고 봤습니다.","Wisdom Tooth saw CES 2027 as a checkpoint for commercialization and flagged potential fundraising and shareholder dilution."],
    reviewedStance: {"level":0,"scope":["휴머노이드 로봇의 상용화와 투자 위험","Humanoid robotics commercialization and investment risk"]},
  },{
    videoId: '521isRnb1wU', seconds: 616, date: '2026-12-15',
    headline: ['2027년 AI 인프라 수요는 강할 전망', 'Expected strong AI infrastructure demand in 2027'],
    text: [
      '2027년에도 AI 인프라 수요가 견조하다고 봤습니다. 다만 데이터센터 공사 완료와 매출 인식 시점은 기업마다 다르고, 경기 둔화 우려로 증시가 추가 조정을 받을 수 있다고 덧붙였습니다.',
      'The host expected AI infrastructure demand to stay strong in 2027, but noted that construction completion and revenue timing would vary by company. Concerns about slower growth could still put pressure on equities.',
    ],
    reviewedStance: { level: 1, scope: ['2027년 AI 인프라 수요', '2027 AI infrastructure demand'] },
  }, {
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
    videoId: "6rKc6cHjZvI", seconds: 51, date: "2026-12-20",
    headline: ["가격과 위험을 감안하면 앤트로픽에 투자 매력이 있다","Anthropic could be attractive at the right price"],
    text: ["이효석은 앤트로픽에 투자 매력이 있지만, 기업가치와 감수할 위험을 함께 살펴야 한다고 봤습니다.","Lee Hyo-seok saw investment potential in Anthropic, subject to its valuation and the risks an investor would take on."],
    reviewedStance: {"level":1,"scope":["앤트로픽의 조건부 투자 매력","Anthropic's conditional investment appeal"]},
  },{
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
    videoId: 'N4mCisdU_nQ', seconds: 827, date: '2026-12-18',
    headline: ['나스닥 반등은 AI 투자비 회수와 신용 여건에 달려 있다', 'Nasdaq rebound depends on AI payback and credit conditions'],
    text: [
      '송팀장은 2018년과 비슷한 조정 뒤에도 AI 투자비 회수와 기업 신용 여건에 따라 반등 강도가 달라질 수 있다고 봤습니다.',
      'The host said a Nasdaq rebound after a 2018-like decline could depend on AI investment payback and corporate credit conditions.',
    ],
    reviewedStance: { level: 0, scope: ['나스닥 반등 조건', 'Conditions for a Nasdaq rebound'] },
  }, {
    videoId: 'NwSs4pGQwmw', seconds: 1041, date: '2026-12-17',
    headline: ['전력 확보가 2027년 AI 확장의 병목이 될 수 있다', 'Power access could constrain AI expansion in 2027'],
    text: [
      '송팀장은 2027년 AI 인프라 확장에서 데이터센터 전력 확보와 가동 시점이 새 병목이 될 수 있다고 전망했습니다.',
      'The host said access to power and data-center grid connection dates could constrain AI infrastructure growth in 2027.',
    ],
    reviewedStance: { level: 0, scope: ['AI 인프라와 전력 수급', 'AI infrastructure and power availability'] },
  }, {
    videoId: 'XGjwt92KahA', seconds: 940, date: '2026-12-15',
    headline: ['자금 조달이 계속 위축되면 AI 설비투자도 줄어들 수 있다', 'Tighter financing could curb AI infrastructure spending'],
    text: [
      '송팀장은 자금 조달의 어려움이 기업의 AI 설비투자 축소로 이어질 가능성을 경계했습니다.',
      'The host warned that persistent funding stress could lead companies to cut AI infrastructure spending.',
    ],
    reviewedStance: { level: -1, scope: ['AI 설비투자와 신용 위험', 'AI capital spending and credit risk'] },
  }, {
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
    videoId: "iOgUc5_l1vA", seconds: 671, date: "2026-12-08",
    headline: ["대형 기술기업이 2027년 데이터센터 투자를 이어갈 전망", "Big tech could sustain data-center investment"],
    text: [
      "독립 클라우드 업체의 자금 조달이 어려워져도 현금이 많거나 신용등급이 높은 대형 기술기업이 투자를 이어가며 일부 공백을 메울 것으로 봤습니다.",
      "The host expects cash-rich or investment-grade tech firms to keep building in 2027 even as independent cloud providers face funding constraints.",
    ],
    reviewedStance: { level: 1, scope: ["대형 기술기업 데이터센터 투자", "Big-tech data-center investment"] },
  }],
  kpunch: [{
    videoId: "nIhILz_x8Qc", seconds: 905, date: "2026-12-20",
    headline: ["연말 반등 여지는 미국 10년물 금리 흐름에 달렸다","A year-end rebound depends on the US 10-year yield"],
    text: ["박종훈은 미국 10년물 국채 금리 흐름에 따라 연말 증시 반등 폭이 제한될 수 있다고 봤습니다.","Park Jong-hoon said the US 10-year Treasury yield could limit the extent of a year-end equity rebound."],
    reviewedStance: {"level":0,"scope":["미국 증시 연말 반등","Year-end rebound in US equities"]},
  },{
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
    videoId: "TGoi2xeWG-o", seconds: 1112, date: "2026-12-20",
    headline: ["빅테크 AI 투자 확대가 실물 성장으로 이어질지는 불확실하다","Uncertain whether big tech's AI spending will support real growth"],
    text: ["김광석은 빅테크 투자 확대에도 잉여현금흐름이 줄고 있어 실물 성장 전망이 불확실하다고 봤습니다.","The host said rising big tech spending and falling free cash flow left the outlook for real growth uncertain."],
    reviewedStance: {"level":0,"scope":["AI 투자와 실물 성장","AI spending and real growth"]},
  },{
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
    videoId: "Kg44J4JJYvo", seconds: 338, date: "2026-12-20",
    headline: ["수도권 집중을 완화하려면 지역에 산업과 일자리를 모아야 한다","Regional industry clusters could ease concentration in Seoul"],
    text: ["전인구는 수도권 집중을 줄이려면 지역별 산업을 모아 키우고 민간 기업이 들어올 유인을 마련하는 편이 효과적이라고 봤습니다.","Jun In-gu argued that regional industry clusters and incentives for private businesses could be more effective at easing concentration around Seoul."],
    reviewedStance: {"level":0,"scope":["수도권 집중 완화 정책의 효과","Effectiveness of policies to ease concentration around Seoul"]},
  },{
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
    videoId: "CahdDumv2qc", seconds: 833, date: "2026-12-18",
    headline: ["마이크론 실적과 공급계약이 기대를 웃돌면 기술주에 도움이 될 수 있다","A stronger Micron report and supply commitments could support tech stocks"],
    text: ["김단테는 마이크론의 실적과 장기 공급계약 관련 내용이 시장 기대를 웃돌면 코스피와 나스닥에 도움이 될 수 있다고 봤습니다.","The host said stronger Micron earnings or long-term supply commitments could support Korean and US tech stocks."],
    reviewedStance: {"level":0,"scope":["마이크론 실적과 기술주 반등 조건","Micron earnings and conditions for a tech rebound"]},
  },{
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
      videoId: "S1vYt9bNMs4", seconds: 936, date: "2024-09-05",
      headline: ["브로드컴이 기술산업 전반의 성장에 힘입을 것으로 전망", "Expected Broadcom to benefit from broader tech-industry growth"],
      text: [
        "브로드컴이 여러 기기에 쓰이는 핵심 부품을 공급해 기술산업 전반의 성장에 수혜를 볼 수 있다고 봤습니다. 엔비디아와 비슷한 폭으로 하락한다면 브로드컴을 더 선호한다고 말했습니다.",
        "The host expected Broadcom to benefit from growth across the tech industry and said he would favor it over Nvidia after similarly sized price declines.",
      ],
      reviewedStance: { level: 1, scope: ["브로드컴의 성장 전망", "Broadcom growth outlook"] },
    },
    {
      videoId: 'ss2VW1sxBY8', seconds: 711, date: '2023-12-23',
      headline: ["유전자 편집 치료제 시장의 성장 가능성","Growth potential for gene-editing therapies"],
      text: [
        "첫 치료제 승인과 대형 제약사의 투자를 근거로 유전자 편집 치료제 시장이 성장할 여지가 있다고 봤습니다. 높은 치료 비용과 특허 분쟁은 사업화의 변수로 짚었습니다.",
        "The hosts said approvals and investment by major drugmakers could support market growth, with high treatment costs and patent disputes still affecting commercialization.",
      ],
      reviewedStance: { level: 1, scope: ["유전자 편집 치료제 시장","Gene-editing therapy market"] },
    },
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
      videoId: "Kjh-qI-aLeM", seconds: 548, date: "2023-01-08",
      headline: ["물가 둔화세가 끊길 시점에 유의", "Warned that easing inflation might stall"],
      text: [
        "이효석은 2023년 초 물가와 임금 상승세가 둔화되는 점을 긍정적으로 봤습니다. 둔화가 계속될 것이라고 단정하기보다 물가가 다시 오르는 시점에 유의할 필요가 있다고 판단했습니다.",
        "Lee Hyo-seok welcomed the slowdown in prices and wage growth but warned that disinflation could stall and said its timing mattered.",
      ],
      reviewedStance: { level: 0, scope: ["미국 인플레이션", "US inflation"] },
    },
    {
      videoId: 'cZ0XBDcFGGQ', seconds: 187, date: '2021-06-02',
      headline: ['기업 실적 개선에 코스피 중장기 전망 긍정', 'Earnings growth supported a positive KOSPI outlook'],
      text: [
        '기업 이익이 정점에 가까워졌을 위험을 인정하면서도, 실적 전망이 빠르게 개선되고 있어 코스피 목표 3,500을 유지한다고 밝혔습니다.',
        'Lee expected improving earnings to support the KOSPI over the medium to long term and kept a 3,500 target, while acknowledging a possible peak in profits.',
      ],
      reviewedStance: { level: 1, scope: ['코스피 중장기 전망', 'Medium-term KOSPI outlook'] },
    },
    {
      videoId: 'jy1E4d1oVHo', seconds: 771, date: '2020-09-17',
      headline: ["추가 경기 부양은 재정정책에 달렸다는 판단","Further stimulus could depend on fiscal policy"],
      text: [
        "연준이 추가 정책 수단을 남겨둔 가운데, 미국의 다음 경기 부양에는 통화정책보다 의회의 재정 부양책이 중요할 것으로 봤습니다.",
        "He said the Fed had policy tools in reserve but expected Congress and fiscal stimulus to matter more for the next round of US economic support.",
      ],
      reviewedStance: { level: 0, scope: ["미국 경기 부양","US economic stimulus"] },
    },
    {
      videoId: 'GIDRNoTMGAU', seconds: 53, date: '2020-11-12',
      headline: ["백신 기대와 실제 경기 회복의 시차","A lag between vaccine optimism and recovery"],
      text: [
        "코로나 백신 소식이 경기 회복 기대를 끌어올릴 수 있지만, 실제 회복 속도는 시장 기대에 못 미칠 수 있다고 봤습니다.",
        "He said vaccine news could raise expectations for recovery before real economic activity caught up.",
      ],
      reviewedStance: { level: 0, scope: ["미국 경기 회복","US economic recovery"] },
    },
    {
      videoId: 'DKYp6NMnWYg', seconds: 615, date: '2022-01-03',
      headline: ["물가 둔화가 연준의 인상 속도를 좌우할 전망","The pace of Fed hikes could depend on inflation easing"],
      text: [
        "2022년 초 물가 상승세가 완화되면 연준이 시장이 예상한 것보다 천천히 금리를 올릴 수 있다고 봤습니다.",
        "He said the Fed could raise rates more slowly than markets expected if inflation eased in early 2022.",
      ],
      reviewedStance: { level: 0, scope: ["연준의 금리 인상","Fed rate hikes"] },
    },
    {
      videoId: 'pG1jmSn2-cg', seconds: 674, date: '2022-12-25',
      headline: ["기업의 저비용 자금 조달 회복은 당분간 어려울 전망","Cheap corporate financing could remain scarce"],
      text: [
        "저금리 채권 발행이 어려워지고 기업공개도 줄었다며, 기업이 낮은 비용에 자금을 조달하던 여건은 당분간 회복되기 어렵다고 봤습니다.",
        "He expected cheap corporate financing to remain scarce, citing higher borrowing costs and fewer IPOs.",
      ],
      reviewedStance: { level: -1, scope: ["기업 자금 조달","Corporate financing"] },
    },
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
      videoId: "Kn-p3VHXVuQ", seconds: 191, date: "2022-01-23",
      headline: ["유동성이 줄면 투기성 종목과 장기 성장주가 더 흔들릴 전망", "Expected tightening liquidity to increase volatility in speculative stocks"],
      text: [
        "월가아재는 긴축으로 유동성이 회수되면 밈주와 먼 미래 이익에 의존하는 성장주의 변동성이 더 커질 수 있다고 봤습니다.",
        "The host expected meme stocks and growth shares whose valuations rely on distant earnings to become more volatile as monetary tightening drained liquidity.",
      ],
      reviewedStance: { level: -1, scope: ["미국 투기성·성장주 변동성", "Volatility in US speculative and growth shares"] },
    },
    {
      videoId: 'Gy0pdnibaSI', seconds: 63, date: '2021-09-14',
      headline: ["9월 FOMC 전까지 미국 증시 방향 탐색","US equities could lack direction ahead of the Fed"],
      text: [
        "미국 증시는 이례적인 물가 발표가 없으면 9월 FOMC까지 뚜렷한 추세를 만들기 어렵다고 전망했습니다.",
        "He expected US equities to lack a clear trend heading into the September Fed meeting unless inflation data surprised sharply.",
      ],
      reviewedStance: { level: 0, scope: ["미국 증시 단기 방향","Near-term US equities"] },
    },
    {
      videoId: 'oDfnMrrRfl8', seconds: 540, date: '2023-04-05',
      headline: ["엔비디아의 소프트웨어 비중 확대 전망","Expects a larger software contribution at Nvidia"],
      text: [
        "자율주행 등에서 매출이 늘면 기존에 하드웨어 판매를 지원하던 소프트웨어가 별도 수익원으로 커질 수 있다고 전망했습니다. 소프트웨어 사업의 높은 이익률에도 주목했습니다.",
        "He said growth in areas such as autonomous driving could turn software into a larger standalone revenue source for Nvidia, with potentially higher margins.",
      ],
      reviewedStance: { level: 1, scope: ["엔비디아 소프트웨어 사업","Nvidia’s software business"] },
    },
    {
      videoId: 'Bu6P1ese7b8', seconds: 703, date: '2023-11-06',
      headline: ["미국 증산만으로 산유국 감산을 상쇄하기 어려울 전망","US production could struggle to offset OPEC cuts"],
      text: [
        "미국이 원유 생산을 늘리고 있지만, OPEC 감산을 상쇄할 정도로 증산을 유지하기 어렵고 유가의 방향은 경기와 수요에 달려 있다고 봤습니다.",
        "He expected US producers to struggle to keep increasing output enough to offset OPEC cuts, with oil prices also dependent on the economy and demand.",
      ],
      reviewedStance: { level: 0, scope: ["원유 수급","Oil supply and demand"] },
    },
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
      videoId: '5EjaIUaypfo', seconds: 1002, date: '2026-09-06',
      headline: ['원·달러 환율 고공행진이 한국은행 인상 압력으로 이어질 가능성', 'Persistent won weakness could raise pressure for a rate hike'],
      text: [
        '원·달러 환율이 높은 수준에 오래 머물면 한국은행이 경기 부담에도 금리를 올리고, 정부도 외환 수급 안정책을 강화할 수 있다고 봤습니다.',
        'Park said persistently high USD/KRW could force the Bank of Korea to raise rates despite economic pressure, while prompting stronger government measures to balance foreign-exchange flows.',
      ],
      reviewedStance: { level: 0, scope: ['원·달러 환율과 정책 대응', 'USD/KRW and policy response'] },
    },
    {
      videoId: 'TUBTgARvTy0', seconds: 1259, date: '2024-04-04',
      headline: ["전기차 장기 성장 기대와 전환기 비용 부담","Long-term EV growth with near-term transition costs"],
      text: [
        "2030년대 이후 전기차와 재생에너지의 성장 가능성을 높게 봤습니다. 그 과정에서는 기존 에너지와 새 설비를 함께 유지하는 비용 부담이 이어질 수 있다고 전망했습니다.",
        "He saw favorable long-term prospects for EVs and renewables, while expecting costs from running old and new energy systems in parallel during the transition.",
      ],
      reviewedStance: { level: 1, scope: ["전기차·재생에너지 장기 성장","Long-term EV and renewable energy growth"] },
    },
    {
      videoId: 'S0CGCn7ou6A', seconds: 1199, date: '2025-01-10',
      headline: ["정부 부채가 장기금리를 높게 유지할 위험","Government debt could keep long-term yields elevated"],
      text: [
        "정부가 이자 비용을 충당하기 위해 계속 국채를 발행하면 시장 자금을 흡수해 장기금리가 쉽게 떨어지지 않을 것으로 봤습니다.",
        "He expected long-term yields to remain elevated if governments continued issuing debt to cover interest costs and drawing funding from financial markets.",
      ],
      reviewedStance: { level: -1, scope: ["정부 부채와 장기금리","Public debt and long-term yields"] },
    },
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
      videoId: "1rI-Thq0NTU", seconds: 29, date: "2025-02-13",
      headline: ["2025년 한국 성장률 2% 달성이 어렵다고 전망", "Expected South Korean growth to fall below 2% in 2025"],
      text: [
        "김광석은 KDI의 종전 전망치였던 2.0% 달성이 어렵다며 한국의 2025년 성장률을 1%대 중후반으로 봤다고 밝혔습니다.",
        "Kim Kwang-seok said he expected South Korea’s 2025 growth to be in the mid-to-high 1% range, below the KDI’s previous 2.0% forecast.",
      ],
      reviewedStance: { level: -1, scope: ["한국 경제 성장률", "South Korean economic growth"] },
    },
    {
      videoId: 'aGSsKpyZsxA', seconds: 519, date: '2021-11-23',
      headline: ["2022년 경기 회복 지속 전망","Expects recovery to continue in 2022"],
      text: [
        "한국 경기종합지수가 코로나 이전 수준을 회복했고, 방역 완화로 여행·숙박 같은 대면 서비스 소비가 살아날 것으로 전망했습니다. 경제 주체별 체감 회복은 다를 수 있다고 봤습니다.",
        "He expected the 2022 recovery to continue as reopening revived in-person services, citing Korea’s recovering composite indicators and noting uneven gains.",
      ],
      reviewedStance: { level: 1, scope: ["한국 경기와 대면 소비","Korean economy and in-person consumption"] },
    },
    {
      videoId: '8TIFOTenBq0', seconds: 584, date: '2022-06-13',
      headline: ["원유 공급 확대 지연에 고유가 지속 가능성","Limited supply could prolong high oil prices"],
      text: [
        "투자가 재개돼도 공급이 단기간에 늘기 어렵다며, 2023~2024년까지 높은 유가가 이어질 수 있다고 봤습니다.",
        "He said oil prices could remain high into 2023 and 2024 because new investment would take time to increase supply.",
      ],
      reviewedStance: { level: -1, scope: ["고유가와 비용 부담","High oil prices and cost pressures"] },
    },
    {
      videoId: 'nO3uv6Z3QQY', seconds: 1030, date: '2023-04-18',
      headline: ["금융 불안에 한국의 신용 위축이 이어질 위험","Financial stress could tighten Korean credit"],
      text: [
        "부동산 프로젝트파이낸싱 부실 우려가 오래가면 은행이 대출 기준을 더 강화해 한국 경기의 하방 압력이 이어질 수 있다고 전망했습니다.",
        "He expected persistent property project-finance distress to lead banks to tighten lending standards, weighing on the South Korean economy.",
      ],
      reviewedStance: { level: -1, scope: ["한국 경기와 대출 여건","Korean economy and credit conditions"] },
    },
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
      videoId: "xAGEkO8j9FI", seconds: 137, date: "2024-12-15",
      headline: ["한국 증시 반등은 국내 수급과 미국·일본 금리 결정이 관건", "Saw Korean stock-market direction depending on flows and rate decisions"],
      text: [
        "전인구는 탄핵 표결 이후 한국 증시가 얼마나 반등할지는 국내 개인 투자자의 매수 전환 여부에 달렸다고 봤습니다. 미국·일본의 금리 결정 전에는 강한 방향을 내다보기 어렵다고 설명했습니다.",
        "Jeon said Korea’s equity rebound could depend on local retail flows and expected it to be difficult to take a strong directional view before US and Japanese rate decisions.",
      ],
      reviewedStance: { level: 0, scope: ["한국 증시 단기 방향", "Short-term direction of Korean equities"] },
    },
    {
      videoId: 'A77IxhohPZs', seconds: 98, date: '2020-01-05',
      headline: ["경기 둔화 신호와 증시 강세가 엇갈려 신중","Cautious as stocks and economic signals diverged"],
      text: [
        "세계 경기 둔화 우려와 연말 증시 고점이 엇갈렸고 지정학적 변수도 많아, 2020년에는 한 가지 시장 방향을 전제로 투자하기 어렵다고 봤습니다.",
        "He expected 2020 to be hard to predict because slowdown warnings conflicted with record equity prices and geopolitical risks were unresolved.",
      ],
      reviewedStance: { level: 0, scope: ["2020년 세계 증시","Global equities in 2020"] },
    },
    {
      videoId: 'e1mftwxczvg', seconds: 855, date: '2020-09-07',
      headline: ["옵션 거래 이후 나스닥 단기 변동성 경계","Caution on near-term Nasdaq volatility after options activity"],
      text: [
        "대형 기술주의 옵션 거래가 주가 변동을 키운 상황에서 나스닥의 단기 하락 위험이 크다고 봤습니다. 변동성이 높은 동안 손실 방어가 필요하다고 설명했습니다.",
        "He warned that options activity in large technology stocks amplified short-term Nasdaq downside risk and saw a case for hedging while volatility was elevated.",
      ],
      reviewedStance: { level: -1, scope: ["나스닥 단기 위험","Near-term Nasdaq risk"] },
    },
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
      videoId: "tBpIJ9rJaa8", seconds: 862, date: "2021-11-24",
      headline: ["기술 혁신의 방향은 긍정적으로 보되 시점은 불확실", "Expected technological progress but saw the timing as uncertain"],
      text: [
        "김단테는 새로운 산업 혁명이 올 것으로 봤습니다. 닷컴 버블 때도 기술 확산에 오랜 시간이 걸린 만큼 이번에도 혁신이 실현될 시기는 확신하기 어렵다고 설명했습니다.",
        "Kim expected a new wave of technological transformation but was unsure when it would arrive, drawing on the long lag after the dot-com boom.",
      ],
      reviewedStance: { level: 0, scope: ["기술 혁신의 실현 시점", "Timing of technological transformation"] },
    },
    {
      videoId: 'o11rNsqQbPM', seconds: 449, date: '2020-03-14',
      headline: ["시장 충격기에는 분산 자산도 동반 하락 가능","Diversified assets could fall together in a crisis"],
      text: [
        "주식과 채권 등 평소 상관관계가 낮은 자산도 충격기에는 한 해 동안 동반 하락할 수 있다며, 분산 포트폴리오의 단기 손실 가능성을 경계했습니다.",
        "He cautioned that stocks, bonds and other assets with low normal correlations could fall together even over a full year during a market shock.",
      ],
      reviewedStance: { level: -1, scope: ["시장 충격과 자산배분 위험","Market shocks and asset-allocation risk"] },
    },
    {
      videoId: 'bjhWOAHy4tU', seconds: 650, date: '2022-12-18',
      headline: ["생성형 AI 활용이 업무 생산성 차이를 키울 전망","Generative AI could widen productivity differences"],
      text: [
        "생성형 AI를 개인 비서처럼 쓰면 생산성이 크게 높아지고, 앞으로 AI 활용 능력이 사람 간 업무 생산성의 차이로 이어질 수 있다고 전망했습니다.",
        "He said generative AI could boost productivity as a personal assistant and that AI literacy could increasingly shape differences in how people work.",
      ],
      reviewedStance: { level: 1, scope: ["생성형 AI 생산성","Generative AI productivity"] },
    },
    {
      videoId: 'QQ7YMmksj5o', seconds: 196, date: '2023-03-15',
      headline: ["GPT-4의 긴 입력 지원으로 문서 요약 활용 확대 전망","Longer GPT-4 inputs could expand document summarization"],
      text: [
        "GPT-4가 이전 모델보다 긴 문서를 입력받을 수 있어, 문서 요약에 생성형 AI를 쓰는 일이 더 늘어날 것으로 전망했습니다.",
        "He expected GPT-4’s longer inputs to expand the use of generative AI for document summarization.",
      ],
      reviewedStance: { level: 1, scope: ["생성형 AI 문서 활용","Generative AI for documents"] },
    },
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
    ...entry, videoId, url: `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`,
  }));
}

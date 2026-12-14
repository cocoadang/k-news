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
  }],
  hsacademy: [{
    videoId: 'v8XD5CiixnM', seconds: 244, date: '2026-12-14',
    headline: ['AI 투자 확대가 물가에 미칠 영향', 'How growing AI investment could affect inflation'],
    text: [
      'AI 인프라 수요는 관련 기업의 성장 기회지만, 늘어난 비용이 판매 가격에 반영되면 물가 부담도 생길 수 있다고 봤습니다.',
      'The host said AI infrastructure demand could help suppliers grow while adding inflation pressure if firms pass higher costs on to customers.',
    ],
    reviewedStance: { level: 0, scope: ['AI 인프라와 물가', 'AI infrastructure and inflation'] },
  }],
  wsaj: [{
    videoId: 'N_Zd-B8hgWc', seconds: 1050, date: '2026-12-14',
    headline: ['2027년 말~2028년 주식과 금에 우호적인 시나리오', 'A favorable scenario for equities and gold in late 2027 into 2028'],
    text: [
      '2027년 말에서 2028년으로 넘어갈 때 주식과 금에 우호적인 여건이 나타날 수 있다는 시나리오를 제시했습니다. 정책·무역·금리 흐름에 따라 가설을 수정할 수 있다고 설명했습니다.',
      'The host outlined a scenario in which conditions could favor equities and gold in late 2027 into 2028, subject to policy, trade and rates.',
    ],
    reviewedStance: { level: 1, scope: ['주식·금 시장 전망', 'Equity and gold outlook'] },
  }],
  songteamjang: [{
    videoId: 'HjV-YjowYfk', seconds: 1099, date: '2026-12-12',
    headline: ['시장 지표를 이용한 레버리지 조절', 'Adjusting leverage using market indicators'],
    text: [
      '장기 추세, 변동성, 고점 대비 하락폭 등을 이용해 투자 비중을 조절하는 트라이팟 규칙을 설명했습니다. 과거 하락장 결과를 비교했습니다.',
      'The host explained the Tripod rules for setting exposure using trends, volatility and drawdowns, and compared historical bear markets.',
    ],
  }],
  kpunch: [{
    videoId: 'K1tGT9FFGlQ', seconds: 1038, date: '2026-12-12',
    headline: ['AI 성장주도 기업별 수익성이 달라질 수 있어', 'Profitability could diverge among AI growth stocks'],
    text: [
      'AI 산업이 성장해도 경쟁우위가 약한 기업은 가격 경쟁으로 이익을 남기기 어려울 수 있다고 봤습니다. 고객 기반과 현금 여력, 생태계를 살펴야 한다고 설명했습니다.',
      'The host said that even in a growing AI industry, price competition could make it difficult for firms without a lasting advantage to earn a profit.',
    ],
    reviewedStance: { level: 0, scope: ['AI 성장주 수익성', 'AI growth-stock profitability'] },
  }],
  economyreader: [{
    videoId: '4OyrqLbHMy4', seconds: 738, date: '2026-12-14',
    headline: ['디지털 금융 확대에 따른 보안 투자 증가 전망', 'Expects security investment to rise as digital finance expands'],
    text: [
      '금융 거래와 자산 기록의 디지털화가 진행될수록 금융 인프라의 보안 투자가 늘어날 것으로 전망했습니다.',
      'The host expects financial firms to invest more in infrastructure security as transactions and asset records become increasingly digital.',
    ],
    reviewedStance: { level: 1, scope: ['금융 보안 투자', 'Financial security investment'] },
  }],
  jeoningu: [{
    videoId: 'skHWj2b4_pg', seconds: 192, date: '2026-12-14',
    headline: ['신환종 고문 발언 · 장기 금리 경로의 불확실성', 'Guest Shin Hwan-jong on uncertainty around long-term rates'],
    text: [
      '출연자 신환종 고문은 AI 투자 사이클과 경기에 따라 장기 금리 경로가 달라질 수 있어 고점을 맞히기 어렵다고 설명했습니다.',
      'Guest Shin Hwan-jong said the path of long-term rates could vary with AI investment and the economy, making the peak difficult to time.',
    ],
  }],
  kimdante: [{
    videoId: '_YaMGXBa8HQ', seconds: 620, date: '2026-12-13',
    headline: ['영상 생성 AI가 신규 수익원이 될 가능성', 'Video generation could become a new revenue source'],
    text: [
      '영상 생성 AI가 숏드라마 제작비 구조를 바꾸고 오픈AI에도 신규 수익원이 될 가능성을 제시했습니다. 생성 비용과 실제 도입 속도가 변수입니다.',
      'The host said video generation could change short-drama production costs and open a new revenue stream for OpenAI, depending on cost and adoption.',
    ],
    reviewedStance: { level: 1, scope: ['생성형 영상 사업', 'Generative video business'] },
  }],
};

/** @param {string} programmeId */
export function creatorOutlookEntries(programmeId) {
  return (reviewedVideos[programmeId] ?? []).map(({ videoId, seconds, ...entry }) => ({
    ...entry, url: `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`,
  }));
}

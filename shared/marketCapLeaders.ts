import type { US_MARKET_CAP_SNAPSHOT } from './marketCapCompanies';

type CompanyId = (typeof US_MARKET_CAP_SNAPSHOT.companyIds)[number];
type Leader = { id: string; ko: string; en: string };
const musk = { id: 'elon-musk', ko: '일론 머스크', en: 'Elon Musk' };

// Keep the news roster in sync with the companies on the site. A person can
// represent more than one company, and a quiet week must not hide a profile.
export const marketCapLeaders = {
  aapl: { id: 'john-ternus', ko: '존 터너스', en: 'John Ternus' },
  googl: { id: 'sundar-pichai', ko: '순다르 피차이', en: 'Sundar Pichai' },
  nvda: { id: 'jensen-huang', ko: '젠슨 황', en: 'Jensen Huang' },
  msft: { id: 'satya-nadella', ko: '사티아 나델라', en: 'Satya Nadella' },
  amzn: { id: 'andy-jassy', ko: '앤디 재시', en: 'Andy Jassy' },
  spacex: musk,
  ant: { id: 'dario-amodei', ko: '다리오 아모데이', en: 'Dario Amodei' },
  avgo: { id: 'hock-tan', ko: '혹 탄', en: 'Hock Tan' },
  meta: { id: 'mark-zuckerberg', ko: '마크 저커버그', en: 'Mark Zuckerberg' },
  tsla: musk,
} satisfies Record<CompanyId, Leader>;

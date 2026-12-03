type MarketScheduleEvent = {
  names: readonly [string, string];
  at: string;
} & (
  | {category: 'macro'; source?: string}
  | {category: 'earnings' | 'activity'; source: string}
);

// Confirmed local times with the original UTC offset.
export const marketSchedule: readonly MarketScheduleEvent[] = [
  {names: ['미국 PCE 물가', 'US PCE inflation'], at: '2026-11-25T08:30:00-05:00', category: 'macro'},
  {names: ['미국 고용보고서', 'US jobs report'], at: '2026-12-04T08:30:00-05:00', category: 'macro'},
  {names: ['FOMC 금리 결정', 'FOMC decision'], at: '2026-12-09T14:00:00-05:00', category: 'macro'},
  {names: ['미국 CPI', 'US CPI'], at: '2026-12-10T08:30:00-05:00', category: 'macro'},
  {names: ['미국 PCE 물가', 'US PCE inflation'], at: '2026-12-23T08:30:00-05:00', category: 'macro'},
  {names: ['미국 고용보고서', 'US jobs report'], at: '2027-01-08T08:30:00-05:00', category: 'macro'},
  {names: ['미국 CPI', 'US CPI'], at: '2027-01-13T08:30:00-05:00', category: 'macro'},
  {
    names: ['젠슨 황 미 상원 공개 청문회', 'Jensen Huang public Senate hearing'],
    at: '2026-12-03T10:00:00-05:00',
    category: 'activity',
    source: 'https://www.banking.senate.gov/hearings/protecting-americas-ai-advantage-oversight-of-us-export-controls',
  },
  {
    names: ['테슬라 연례 주주총회', 'Tesla annual shareholder meeting'],
    at: '2026-12-03T15:00:00-06:00',
    category: 'activity',
    source: 'https://ir.tesla.com/_flysystem/s3/sec/000110465926116700/tm267596-1_def14a-gen.pdf#page=7',
  },
  {
    names: ['브로드컴(AVGO) 4분기 실적 콜', 'Broadcom (AVGO) Q4 earnings call'],
    at: '2026-12-09T17:00:00-05:00',
    category: 'earnings',
    source: 'https://investors.broadcom.com/news-releases/news-release-details/broadcom-inc-announce-fourth-quarter-and-fiscal-year-2026',
  },
  {
    names: ['마이크론(MU) 1분기 실적 콜', 'Micron (MU) Q1 earnings call'],
    at: '2026-12-17T14:30:00-07:00',
    category: 'earnings',
    source: 'https://investors.micron.com/news/press-release/2026/Micron-Technology-to-Report-Fiscal-First-Quarter-Results-on-December-17-2026/default.aspx',
  },
];

const seoul = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

export function koreanMarketDateTime(at: number | string) {
  const [date, time] = seoul.format(new Date(at)).split(' ');
  return {date, time};
}

export const koreanMarketSchedule = marketSchedule
  .map(event => ({...event, ...koreanMarketDateTime(event.at), timestamp: Date.parse(event.at)}))
  .sort((a, b) => a.timestamp - b.timestamp);

export function calendarMonth(month: string) {
  const [year, number] = month.split('-').map(Number);
  return {
    firstWeekday: new Date(Date.UTC(year, number - 1, 1)).getUTCDay(),
    days: new Date(Date.UTC(year, number, 0)).getUTCDate(),
  };
}

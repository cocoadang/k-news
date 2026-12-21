// Dated observations checked on 2026-12-21. These are never retimestamped on a refresh.
export const verifiedOn = '2026-12-21';
export const seriesPages = {
  BEA: 'https://www.bea.gov/data/gdp/gross-domestic-product',
  Fed: 'https://www.federalreserve.gov/releases/h10/summary/jrxwtfb_nb.htm',
  ICI: 'https://www.ici.org/research/stats/mmf',
};
const points = (...rows: [string, number][]) => rows.map(([date, value]) => ({date, value}));
export const verifiedSeries = {
  growth: points(
    ['2024-10-01', 2.4], ['2025-01-01', 0.1], ['2025-04-01', 4], ['2025-07-01', 3.9],
    ['2025-10-01', 0.2], ['2026-01-01', 2.5], ['2026-04-01', 2.2], ['2026-07-01', 4.3],
  ),
  dollar: points(
    ['2026-12-02', 124.4114], ['2026-12-03', 124.6154], ['2026-12-04', 124.5892], ['2026-12-07', 124.5827],
    ['2026-12-08', 124.7366], ['2026-12-09', 124.5577], ['2026-12-10', 125.2032], ['2026-12-11', 125.1602],
  ),
  mmf: points(['2026-12-02', 8075.61], ['2026-12-09', 8090.79], ['2026-12-16', 8067.57]),
};

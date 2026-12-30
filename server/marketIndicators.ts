import {fetchStrategySentiment} from './strategySentiment';
import { fetchQqqRsi, fetchYahooChart, readRegularQuote } from './qqqRsi';

type DrawdownAverage = { mean: number; start: string; end: string; peak: number };
type TimedValue = { value: number; asOf: string };
export type MarketIndicators = {
  ndx: (TimedValue & { recentClosingPeak: number; drawdownAverage?: DrawdownAverage }) | null;
  vix: TimedValue | null;
  fearGreed: (TimedValue & { label: string; stored?: boolean; provider?: 'CNN' | 'KS Wealth' }) | null;
  rsi: Awaited<ReturnType<typeof fetchQqqRsi>> | null;
};

type IndexChart = Awaited<ReturnType<typeof fetchYahooChart>>;

export function summarizeDrawdown(chart: IndexChart, minimum: number, cutoff: number): DrawdownAverage | undefined {
  const prices = chart.indicators?.quote?.[0]?.close ?? [];
  const sessions = new Map<string, number>();
  chart.timestamp?.forEach((stamp, index) => {
    const price = prices[index];
    if (!Number.isFinite(stamp) || stamp <= 0 || stamp >= cutoff || !Number.isFinite(price) || price <= 0) return;
    sessions.set(new Date(stamp * 1000).toISOString().slice(0, 10), price);
  });
  const closes = [...sessions].sort(([a], [b]) => a.localeCompare(b));
  if (closes.length < minimum) return;
  let peak = 0, total = 0;
  for (const [, value] of closes) {
    peak = Math.max(peak, value);
    total += (1 - value / peak) * 100;
  }
  return { mean: total / closes.length, start: closes[0][0], end: closes[closes.length - 1][0], peak };
}

// The daily archive feeds the comparison when available; keep provider retries infrequent.
let savedDrawdown: { data?: DrawdownAverage; expiresAt: number } | undefined;
let pendingDrawdown: Promise<DrawdownAverage | undefined> | undefined;

function fetchDrawdownAverage() {
  if (savedDrawdown && savedDrawdown.expiresAt > Date.now()) return Promise.resolve(savedDrawdown.data);
  return pendingDrawdown ??= fetchYahooChart('^NDX', 'max').then(chart => {
    const beforeToday = Date.parse(new Date().toISOString().slice(0, 10)) / 1000;
    const data = summarizeDrawdown(chart, 252, beforeToday);
    if (!data) throw new Error('Insufficient drawdown history');
    savedDrawdown = { data, expiresAt: Date.now() + 24 * 60 * 60_000 };
    return data;
  }).catch(() => {
    const data = savedDrawdown?.data;
    savedDrawdown = { data, expiresAt: Date.now() + 60 * 60_000 };
    return data;
  }).finally(() => { pendingDrawdown = undefined; });
}

async function fetchNasdaq(): Promise<NonNullable<MarketIndicators['ndx']>> {
  const [chart, drawdownAverage] = await Promise.all([fetchYahooChart('^NDX', '1y'), fetchDrawdownAverage()]);
  const quote = readRegularQuote(chart);
  const closingPrices = chart.indicators?.quote?.[0]?.close;
  if (!Array.isArray(chart.timestamp) || !Array.isArray(closingPrices)) throw new Error('NDX history unavailable');
  const tradingPeriod = chart.meta?.currentTradingPeriod?.regular;
  const cutoff = tradingPeriod && Date.now() < tradingPeriod.end * 1000
    ? Math.min(tradingPeriod.start, Date.parse(quote.asOf) / 1000)
    : Date.parse(quote.asOf) / 1000;
  const peak = Math.max(0, ...closingPrices.filter((price, i) =>
    Number.isFinite(price) && Number.isFinite(chart.timestamp![i]) && chart.timestamp![i] < cutoff));
  if (!peak) throw new Error('No NDX closing peak');
  return { ...quote, recentClosingPeak: peak, drawdownAverage: drawdownAverage ?? summarizeDrawdown(chart, 20, cutoff) };
}

async function requestFearGreed(): Promise<NonNullable<MarketIndicators['fearGreed']>> {
  const response = await fetch('https://production.dataviz.cnn.io/index/fearandgreed/graphdata', {
    headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('CNN index unavailable');
  const index = (await response.json()).fear_and_greed;
  const score = index?.score;
  const time = typeof index?.timestamp === 'string' ? Date.parse(index.timestamp) : NaN;
  if (!Number.isFinite(score) || score < 0 || score > 100 || !Number.isFinite(time) || time > Date.now()
      || typeof index?.rating !== 'string' || !index.rating.trim()) {
    throw new Error('Invalid CNN index reading');
  }
  return { value: score, asOf: new Date(time).toISOString(), label: index.rating };
}

// Keep the original timestamp through transient failures, including a long weekend.
const cnnMaxAge = 4 * 86400000;
let cnn: { reading: MarketIndicators['fearGreed']; expiresAt: number } | undefined;
let cnnPending: Promise<MarketIndicators['fearGreed']> | undefined;

export function fetchFearGreed(): Promise<MarketIndicators['fearGreed']> {
  if (cnn && Date.now() < cnn.expiresAt) return Promise.resolve(cnn.reading);
  return cnnPending ??= requestFearGreed().catch(() => null).then(result => {
    const now = Date.now(), prior = cnn?.reading;
    const fresh = result && now - Date.parse(result.asOf) <= cnnMaxAge &&
      (!prior || result.asOf >= prior.asOf);
    const reading = fresh ? result : prior && now - Date.parse(prior.asOf) <= cnnMaxAge
      ? { ...prior, stored: true } : null;
    const retryAt = now + (fresh ? 15 : 60) * 60_000;
    cnn = { reading, expiresAt: reading ? Math.min(retryAt, Date.parse(reading.asOf) + cnnMaxAge) : retryAt };
    return reading;
  }).finally(() => { cnnPending = undefined; });
}

export async function fetchMarketIndicators(): Promise<MarketIndicators> {
  const [ndx, vix, fearGreed, rsi] = await Promise.all([
    fetchNasdaq().catch(() => null),
    fetchYahooChart('^VIX', '5d').then(readRegularQuote).catch(() => null),
    fetchFearGreed().then(async cnn => {
      if (cnn && !cnn.stored) return cnn;
      const other = await fetchStrategySentiment().catch(() => null);
      if (!cnn || !other) return cnn ?? other;
      const day = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/New_York'}).format(Date.parse(cnn.asOf));
      return other.asOf > day ? other : cnn;
    }),
    fetchQqqRsi(true).catch(() => null),
  ]);
  return { ndx, vix, fearGreed, rsi };
}

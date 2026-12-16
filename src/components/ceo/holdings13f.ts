import data from './holdings13f.json';
import tickerData from './holdings13fTickers.json';

export type HoldingKind = 'share' | 'call' | 'put' | 'principal';
export type Holding = readonly [
  cusip: string, kind: HoldingKind, issuer: string, shareClass: string,
  priorQuantity: number, latestQuantity: number, priorValue: number, latestValue: number,
];
export type HoldingSort = {
  column: 'quantity' | 'change';
  direction: 'ascending' | 'descending';
};
type Source = {filed: string; url: string};
export type Portfolio = {
  id: string;
  labels: readonly [string, string];
  manager: string;
  periods: readonly [string, string];
  sources: readonly [readonly Source[], readonly Source[]];
  holdings: readonly Holding[];
};

// SEC EDGAR 2026 Q2/Q3 information tables. Quantities and source values are
// aggregated by CUSIP and security type. Q2 Pershing Square includes its amendment.
export const portfolios = data as unknown as readonly Portfolio[];

// Exact CUSIP matches from OpenFIGI's U.S. composite data and issuer filings.
const tickers: Partial<Record<string, string>> = tickerData;

const displayNames: Partial<Record<string, string>> = {
  '02079K107': 'Alphabet', '02079K305': 'Alphabet', '023135106': 'Amazon', '037833100': 'Apple',
  '084670702': 'Berkshire Hathaway', '594918104': 'Microsoft', '632307104': 'Natera',
  '67066G104': 'NVIDIA', '88160R101': 'Tesla', '874039100': 'TSMC', 'G7997R103': 'Seagate Technology',
  '91332U101': 'Unity Software', '958102105': 'Western Digital', '778920306': 'Sharon AI',
};

export const holdingKey = ([cusip, kind]: Holding) => `${cusip}:${kind}`;
export const holdingSymbol = ([cusip, kind]: Holding) => kind === 'principal' ? undefined : tickers[cusip];
export const holdingName = ([cusip, , issuer]: Holding) => displayNames[cusip] ?? issuer;

export function latestHoldings(portfolio: Portfolio) {
  return portfolio.holdings.filter(row => row[5] > 0).sort((a, b) => b[7] - a[7]);
}

type HoldingQuantities = {prior: number; latest: number};

export function holdingQuantityChange({prior, latest}: HoldingQuantities) {
  const amount = latest - prior;
  return {amount, rate: prior > 0 ? amount / prior : null};
}

export function sortHoldings<T extends HoldingQuantities>(holdings: readonly T[], {column, direction}: HoldingSort) {
  const value = column === 'quantity'
    ? (row: T) => row.latest
    : (row: T) => holdingQuantityChange(row).amount;
  const sign = direction === 'ascending' ? 1 : -1;
  return [...holdings].sort((a, b) => sign * (value(a) - value(b)));
}

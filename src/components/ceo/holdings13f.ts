import data from './holdings13f.json';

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

const tickers: Partial<Record<string, string>> = {
  '02079K107': 'GOOG', '02079K305': 'GOOGL', '023135106': 'AMZN', '037833100': 'AAPL',
  '084670702': 'BRK.B', '594918104': 'MSFT', '632307104': 'NTRA', '67066G104': 'NVDA',
  '88160R101': 'TSLA', '874039100': 'TSM', 'G7997R103': 'STX', '91332U101': 'U',
  '958102105': 'WDC', '778920306': 'SHAZ',
};

const displayNames: Partial<Record<string, string>> = {
  '02079K107': 'Alphabet', '02079K305': 'Alphabet', '023135106': 'Amazon', '037833100': 'Apple',
  '084670702': 'Berkshire Hathaway', '594918104': 'Microsoft', '632307104': 'Natera',
  '67066G104': 'NVIDIA', '88160R101': 'Tesla', '874039100': 'TSMC', 'G7997R103': 'Seagate Technology',
  '91332U101': 'Unity Software', '958102105': 'Western Digital', '778920306': 'Sharon AI',
};

export const holdingKey = ([cusip, kind]: Holding) => `${cusip}:${kind}`;
export const holdingSymbol = ([cusip]: Holding) => tickers[cusip];
export const holdingName = ([cusip, , issuer]: Holding) => displayNames[cusip] ?? issuer;

export function latestHoldings(portfolio: Portfolio) {
  return portfolio.holdings.filter(row => row[5] > 0).sort((a, b) => b[7] - a[7]);
}

export function holdingQuantityChange([, , , , priorQuantity, latestQuantity]: Holding) {
  const amount = latestQuantity - priorQuantity;
  return {amount, rate: priorQuantity > 0 ? amount / priorQuantity : null};
}

export function sortHoldings(holdings: readonly Holding[], {column, direction}: HoldingSort) {
  const value = column === 'quantity'
    ? (row: Holding) => row[5]
    : (row: Holding) => holdingQuantityChange(row).amount;
  const sign = direction === 'ascending' ? 1 : -1;
  return [...holdings].sort((a, b) => sign * (value(a) - value(b)));
}

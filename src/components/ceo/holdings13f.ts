import data from './holdings13f.json';

export type HoldingKind = 'share' | 'call' | 'put' | 'principal';
export type Holding = readonly [
  cusip: string, kind: HoldingKind, issuer: string, shareClass: string,
  priorQuantity: number, latestQuantity: number, priorValue: number, latestValue: number,
];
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

export function matchesHolding(holding: Holding, query: string) {
  const normalized = query.trim().toLowerCase();
  return [
    holding[0], holding[2], holdingName(holding), holdingSymbol(holding),
  ].some(value => value?.toLowerCase().includes(normalized));
}

export function portfolioTotal(portfolio: Portfolio) {
  return portfolio.holdings.reduce((sum, row) => sum + (row[1] === 'share' ? row[7] : 0), 0);
}

export function weightInShares(row: Holding, total: number) {
  return row[1] === 'share' && total > 0 ? row[7] / total : null;
}

export function holdingChange(prior: number, latest: number) {
  if (prior === 0) return {status: 'new', rate: null} as const;
  if (latest === 0) return {status: 'removed', rate: -1} as const;
  if (prior === latest) return {status: 'unchanged', rate: 0} as const;
  return {status: latest > prior ? 'increased' : 'reduced', rate: (latest - prior) / prior} as const;
}

export const allSecurities = [...new Map(portfolios.flatMap(p =>
  p.holdings.map(row => [holdingKey(row), row] as const),
)).values()].sort((a, b) => holdingName(a).localeCompare(holdingName(b)));

export function compareHolding(security: Holding) {
  const key = holdingKey(security);
  return portfolios.flatMap(portfolio => {
    const row = portfolio.holdings.find(holding => holdingKey(holding) === key);
    return row ? [{portfolio, row}] : [];
  });
}

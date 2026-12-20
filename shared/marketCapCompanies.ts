export const US_MARKET_CAP_SNAPSHOT = {
  date: '2026-12-18',
  url: 'https://companiesmarketcap.com/usa/largest-companies-in-the-usa-by-market-cap/',
  companyIds: ['aapl', 'googl', 'nvda', 'msft', 'amzn', 'spacex', 'ant', 'avgo', 'meta', 'tsla'],
} as const;

const companyAliases: ReadonlyMap<string, RegExp> = new Map([
  ['aapl', /\b(?:aapl|apple)\b|애플/iu],
  ['googl', /\b(?:googl?|alphabet|google)\b|구글|알파벳/iu],
  ['nvda', /\b(?:nvda|nvidia)\b|엔비디아/iu],
  ['msft', /\b(?:msft|microsoft)\b|마이크로소프트/iu],
  ['amzn', /\b(?:amzn|amazon|aws)\b|아마존/iu],
  ['spacex', /\b(?:spcx|space\s*x)\b|스페이스\s*엑스/iu],
  ['ant', /\banthropic\b|앤트로픽|엔트로픽/iu],
  ['avgo', /\b(?:avgo|broadcom)\b|브로드컴/iu],
  ['meta', /\b(?:meta|facebook)\b|메타\s*플랫폼스|페이스북/iu],
  ['tsla', /\b(?:tsla|tesla)\b|테슬라/iu],
]);

export function newsCompanyMatchesText(companyId: string, text: string): boolean {
  const id = companyId.toLowerCase();
  const value = text.trim();
  if (value.toLowerCase() === id) return true;
  if (id === 'ant' && /(?:NASDAQ:\s*ANT\b|\(ANT\))/u.test(value)) return true;
  const aliases = companyAliases.get(id);
  return aliases ? aliases.test(value) : value.toLowerCase().includes(id);
}

export function isCompanyNews(
  event: {
    relatedCompanies?: readonly string[];
    companyImpacts?: readonly { companyId: string; companyName: string; ticker?: string }[];
  },
  companyId: string,
): boolean {
  const id = companyId.toLowerCase();
  return Boolean(event.relatedCompanies?.some(company => newsCompanyMatchesText(id, company)) ||
    event.companyImpacts?.some(impact => impact.companyId.toLowerCase() === id ||
      impact.ticker?.toLowerCase() === id || newsCompanyMatchesText(id, impact.companyName)));
}

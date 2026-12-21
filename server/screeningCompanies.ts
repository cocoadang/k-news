import { newsCompanyMatchesText } from '../shared/marketCapCompanies';
import { INITIAL_COMPANIES } from './companyProfiles';
import type { CompanyImpactItem, CompanyProfile, NewsEvent, RawArticle } from './types';

type Target = Pick<CompanyImpactItem, 'companyId' | 'companyName' | 'ticker'>;

// Use distinctive product names, not broad search terms such as "AI" or
// "earnings". Word boundaries keep "output" from matching Google's TPU.
const productNames = new Map<string, RegExp>([
  ['aapl', /\b(?:iphone|ipad|macbook|airpods|icloud|ios|vision pro)\b|아이폰|아이패드|맥북|에어팟/iu],
  ['amzn', /\b(?:trainium|prime day|kindle)\b/iu],
  ['ant', /\bclaude\b|클로드/iu],
  ['avgo', /\bvmware\b/iu],
  ['googl', /\b(?:gemini|deepmind|waymo|tpus?|youtube)\b|제미나이|딥마인드|웨이모|유튜브/iu],
  ['meta', /\b(?:instagram|whatsapp|oculus)\b|인스타그램|왓츠앱/iu],
  ['msft', /\b(?:azure|copilot|m365|windows 11|xbox)\b|애저|코파일럿/iu],
  ['nvda', /\b(?:blackwell|g?b[23]00|h100|rubin|cuda|nvlink|geforce)\b|블랙웰|지포스/iu],
  ['spacex', /\b(?:starship|starlink|starshield|falcon (?:9|heavy))\b|스타십|스타쉽|스타링크|스타실드|팰컨\s*(?:9|헤비)/iu],
  ['tsla', /\b(?:cybercab|cybertruck|optimus|fsd|megapack|gigafactory)\b|사이버캡|사이버트럭|옵티머스|메가팩/iu],
]);

function target({ id, name, ticker }: CompanyProfile): Target {
  return { companyId: id, companyName: name, ...(ticker && { ticker }) };
}
const defaults = INITIAL_COMPANIES.map(target);

function resolve(text: string, ids: string[] = [], stored: Target[] = []): Target[] {
  const selected = new Map<string, Target>();
  for (const company of defaults) {
    const id = company.companyId;
    if (ids.includes(id) || newsCompanyMatchesText(id, text) || productNames.get(id)?.test(text)) {
      selected.set(id, company);
    }
  }
  // Only collector-confirmed profiles can supplement the text. Old events
  // used SpaceX as a placeholder even when the article named no company.
  for (const { companyId, companyName, ticker } of stored) {
    if (ids.includes(companyId) && companyName?.trim()) {
      selected.set(companyId, { companyId, companyName, ...(ticker && { ticker }) });
    }
  }
  return [...selected.keys()].sort().map(id => selected.get(id)!);
}

export function articleCompanies(article: RawArticle, profiles: CompanyProfile[]): Target[] {
  return resolve([article.title, article.snippet].join(' '), article.matchedCompanyIds, profiles.map(target));
}

export function screeningCompanies(event: NewsEvent): Target[] {
  const text = [event.originalTitle || event.primarySource?.title || event.title, event.primarySource?.snippet].join(' ');
  return resolve(text, event.matchedCompanyIds, event.companyImpacts);
}

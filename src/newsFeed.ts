import { isFingerprintSpecific, spaceDataCenterApprovalFingerprint } from '../shared/eventFingerprint';
import type { CompanyProfile, NewsEvent } from './types';

const windowMs = 72 * 60 * 60 * 1000;
const newsTime = (event: NewsEvent) =>
  Date.parse(event.primarySource?.publishedAt || event.firstSeenAt) || Date.parse(event.updatedAt || '') || 0;

export function newsCompanyDisplayName(name: string): string {
  return /^Alphabet\s*\/\s*Google$/i.test(name.trim()) ? 'Google' : name;
}

const newsCompanyAliases = new Map([
  ['googl', 'google'],
  ['tsla', 'tesla'],
  ['msft', 'microsoft'],
  ['nvda', 'nvidia'],
]);

export function isNewsForCompany(event: NewsEvent, companyId: string): boolean {
  const target = companyId.toLowerCase();
  const alias = newsCompanyAliases.get(target);
  return Boolean(
    event.relatedCompanies?.some(company => {
      const name = company.toLowerCase();
      return name.includes(target) || (alias !== undefined && name.includes(alias));
    }) || event.companyImpacts?.some(impact =>
      impact.companyId.toLowerCase() === target || impact.companyName.toLowerCase().includes(target)
    )
  );
}

export function orderNewsCompanies(companies: CompanyProfile[], newsFeed: NewsEvent[]): CompanyProfile[] {
  return companies.map(company => {
    // The grouped feed is already newest first.
    const latest = newsFeed.find(event => isNewsForCompany(event, company.id));
    return { company, latestAt: latest ? newsTime(latest) : 0 };
  }).sort((a, b) => b.latestAt - a.latestAt).map(({ company }) => company);
}

export function groupNewsFeed(events: NewsEvent[]): NewsEvent[] {
  const sorted = [...events].sort((a, b) => newsTime(b) - newsTime(a));
  const groups = new Map<string, NewsEvent>();
  const feed: NewsEvent[] = [];
  for (const event of sorted) {
    const fingerprint = spaceDataCenterApprovalFingerprint(event.originalTitle || event.primarySource?.title || event.title)
      || event.eventFingerprint;
    if (!isFingerprintSpecific(fingerprint)) {
      feed.push(event);
      continue;
    }
    const key = fingerprint!;
    const first = groups.get(key);
    if (!first || !newsTime(event) || newsTime(first) - newsTime(event) > windowMs) {
      const group = { ...event };
      groups.set(key, group);
      feed.push(group);
      continue;
    }
    const sources = new Map([first.primarySource, ...(first.relatedSources || []), event.primarySource, ...(event.relatedSources || [])]
      .map(source => [source.url, source]));
    sources.delete(first.primarySource.url);
    first.relatedSources = [...sources.values()];
    first.articleCount = Math.max(first.articleCount, event.articleCount, 1 + sources.size);
    first.relatedCompanies = [...new Set([...(first.relatedCompanies || []), ...(event.relatedCompanies || [])])];
    const knownCompanies = new Set(first.companyImpacts?.map(impact => impact.companyId));
    first.companyImpacts = [...(first.companyImpacts || []), ...(event.companyImpacts || []).filter(impact => !knownCompanies.has(impact.companyId))];
  }
  return feed;
}

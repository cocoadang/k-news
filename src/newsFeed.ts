import { isFingerprintSpecific, spaceDataCenterApprovalFingerprint } from '../shared/eventFingerprint';
import { isCompanyNews } from '../shared/marketCapCompanies';
import { safeHttpUrl } from './ceo/text';
import type { Lang } from './i18n';
import type { ArticleSource, CompanyProfile, NewsEvent } from './types';

const windowMs = 72 * 60 * 60 * 1000;
export const newsTime = (event: NewsEvent) =>
  Date.parse(event.primarySource?.publishedAt || event.firstSeenAt) || Date.parse(event.updatedAt || '') || 0;

export function newsCompanyDisplayName(name: string): string {
  return /^Alphabet\s*\/\s*Google$/i.test(name.trim()) ? 'Google' : name;
}

export const isNewsForCompany = isCompanyNews;

// Verified originals for syndicated stories. Match both the headline and release
// day, never just a company or a topic fingerprint shared by different stories.
const wireOriginals: ArticleSource[] = [{
  title: 'Congress rushes to tighten AI export controls in aftermath of Nvidia investigations',
  name: 'Associated Press',
  publishedAt: '2026-12-20T19:46:39Z',
  url: 'https://apnews.com/article/nvidia-lutnick-huang-export-controls-ai-chips-154d0d0aa1d72b540fdd49ca5e1e7cac',
  sourceTier: 'tier1',
}];

function articleKey(source: ArticleSource) {
  const title = (source.title || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const suffix = title.match(/ [-–—] ([^-–—]{2,60})$/);
  if (suffix && (suffix[1] === source.name?.trim().toLowerCase() ||
    /^(?:the )?herald bulletin$|^[a-z0-9.-]+\.[a-z]{2,}$/i.test(suffix[1]))) {
    return title.slice(0, -suffix[0].length);
  }
  return title;
}

function viableSource(source: ArticleSource) {
  const url = safeHttpUrl(source.url);
  return url && !/(^|\.)heraldbulletin\.com$/i.test(new URL(url).hostname)
    && !/^(?:the )?herald bulletin$/i.test(source.name?.trim()) && !/ - (?:the )?herald bulletin$/i.test(source.title);
}

export function newsArticle(event: NewsEvent, lang: Lang) {
  const primary = event.primarySource;
  const key = articleKey(primary);
  const original = wireOriginals.find(article => key === articleKey(article)
    && primary.publishedAt?.slice(0, 10) === article.publishedAt.slice(0, 10));
  // A group can contain several different stories. Only use an alternate when
  // the headline matches, without issuing third-party requests on every click.
  const fallback = !original && key && event.relatedSources?.length && !viableSource(primary)
    ? event.relatedSources.find(item => articleKey(item) === key && viableSource(item))
    : undefined;
  const source = original ?? fallback ?? primary;
  const headline = source !== primary ? source.title : event.originalTitle || event.title;
  const title = lang === 'en' ? headline : event.titleKo || (source !== primary ? source.title : event.title);
  return { title, source, tier: source === primary ? event.sourceTier ?? source.sourceTier : source.sourceTier };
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

// Unanalysed feed items may contain only the headline, publisher and a generated source line.
export function newsSummaryPoints(event: NewsEvent) {
  const normalize = (text: string) => text.replace(/\s+[-–—]\s+/g, ' ').replace(/\s+/g, ' ').trim();
  const publisher = normalize(event.primarySource.name || '');
  const titles = [event.title, event.originalTitle, event.titleKo, event.primarySource.title]
    .filter(Boolean).map(normalize);
  const distinct = (text: string) => {
    const value = normalize(text);
    return value && !/^출처:\s*.+\[TIER[123]\]\s*\(/i.test(value)
      && !titles.some(title => value === title || value === title + ' ' + publisher);
  };
  for (const candidates of [event.summaryBulletPoints, event.factualPoints, [event.primarySource.snippet]]) {
    const points = (candidates ?? []).filter(text => typeof text === 'string' && distinct(text));
    if (points.length) return points;
  }
  return [];
}

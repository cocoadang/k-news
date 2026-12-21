import { INVESTING_CHANNELS } from '../server/wallstreet/programmes.mjs';
import { statementOutlook } from './components/ceo/timeline/statementOutlook';
import { statementReferenceDate } from './ceo/dates';
import { founderLabel, marketCapFounders } from '../shared/marketCapFounders';
import { safeHttpUrl } from './ceo/text';
import { newsArticle, newsSummaryPoints } from './newsFeed';
import { archivedOutlookKey } from './ceo/timelineKeys';
import type { CeoDataset } from './ceo/types';
import { parseSummary } from './components/youtubeSummary.mjs';
import { druckenmillerEntries, druckenmillerPersonId } from './components/ceo/timeline/DruckenmillerHistory';
import { investorProfiles, reviewedStanceForEntry, stanceHistoryEntry } from './components/ceo/timeline/InvestorHistory';
import { trumpPolicyEntries } from './components/ceo/timeline/TrumpPolicyHistory';
import { creatorTimelines, type VideoFeed } from './components/ceo/timeline/videoOutlookFeed';
import { leopoldProfile } from './components/ceo/timeline/filingProfiles';
import { investorArchive, type InvestorEntry } from './components/ceo/timeline/investorArchive';
import { assessStatementStance } from './components/ceo/timeline/statementStance.mjs';
import { isSupersededCollectedOutlook } from './components/ceo/timeline/collectedOutlookReviews';
import { strategySearchTopics, systemSearchTopics } from './globalSearchTopics';
import { categoryLabel, type Lang } from './i18n';
import type { NewsEvent } from './types';

export const searchMenuLabels = {
  ceo: ['전망', 'Outlook'],
  youtube: ['유튜브 요약', 'YouTube'],
  news: ['뉴스 피드', 'News'],
  strategy: ['전략', 'Strategy'],
  system: ['미국 시스템', 'US System'],
} as const;

export type SearchMenu = keyof typeof searchMenuLabels;
export const searchMenus = Object.keys(searchMenuLabels) as SearchMenu[];

type ResultContent = { id: string; title: string; summary: string; label?: string };
export type GlobalSearchResult = ResultContent & (
  | { menu: 'ceo'; personId: string; statementId?: string; outlookKey?: string }
  | { menu: 'youtube'; videoId: string }
  | { menu: 'news'; event: NewsEvent }
  | { menu: 'news'; personId: string; statementId?: string }
  | { menu: 'strategy' | 'system' }
);

export interface SearchVideo {
  id: string;
  title: string;
  summary: string;
  programmes: string[];
  publishedAt: number | null;
  status: 'ready';
}

type Bilingual = readonly [string, string];
type Fields = readonly (string | undefined | null)[];
interface SearchDocument {
  result: GlobalSearchResult;
  titles: string[];
  supportingText: string;
  date: number;
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const compact = (value: string) => value.replace(/ /g, '');
const localeText = (parts: Bilingual, lang: Lang) => parts[lang === 'ko' ? 0 : 1];
const dateValue = (value?: string | null) => value ? Date.parse(value) || 0 : 0;
const descriptor = (values: Fields) => values.filter(Boolean).join(' · ');
const excerpt = (text: string) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 170 ? `${clean.slice(0, 169)}…` : clean;
};

function document(result: GlobalSearchResult, titles: Fields, support: Fields, date = 0): SearchDocument {
  return {
    result: { ...result, title: excerpt(result.title), summary: excerpt(result.summary) },
    titles: [...new Set(titles.flatMap(title => title ? [normalize(title)] : []).filter(Boolean))],
    supportingText: normalize(support.filter(Boolean).join(' ')),
    date,
  };
}

export function searchDocuments(documents: readonly SearchDocument[], query: string) {
  const phrase = normalize(query);
  if (!phrase) return [];
  const packedPhrase = compact(phrase);
  const terms = [...new Set(phrase.split(' '))].map(word => ({
    word,
    shortWord: /^[a-z0-9]{1,3}$/.test(word) ? new RegExp(`(?:^|[^a-z0-9])${word}(?:[^a-z0-9]|$)`) : null,
  }));
  return documents.flatMap(row => {
    let score = 0;
    for (const { word, shortWord } of terms) {
      const matches = shortWord ? (field: string) => shortWord.test(field) : (field: string) => field.includes(word);
      if (row.titles.some(matches)) score += 8;
      else if (matches(row.supportingText)) score += 2;
      else if (/\p{Script=Hangul}/u.test(word) && row.titles.some(title => compact(title).includes(word))) score += 6;
      else if (/\p{Script=Hangul}/u.test(word) && compact(row.supportingText).includes(word)) score++;
      else return [];
    }
    if (row.titles.includes(phrase) ||
        (/\p{Script=Hangul}/u.test(phrase) && row.titles.some(title => compact(title) === packedPhrase))) {
      score += 30;
      if ('personId' in row.result && row.result.id === row.result.personId) score += 15;
    }
    else if (row.titles.some(title => title.includes(phrase) || compact(title).includes(packedPhrase))) score += 8;
    else if (row.supportingText.includes(phrase)) score += 2;
    return [{ ...row, score }];
  }).sort((a, b) => b.score - a.score || b.date - a.date).map(row => row.result);
}

export function newsSearchDocuments(events: readonly NewsEvent[], lang: Lang): SearchDocument[] {
  return events.map(event => {
    const { title, source } = newsArticle(event, lang);
    const companies = event.relatedCompanies ?? [];
    const label = descriptor([companies[0], source?.name]);
    const summary = newsSummaryPoints(event)[0] || '';
    return document({ menu: 'news', id: event.id, title, summary, label, event },
      [title, event.title, event.titleKo, event.originalTitle, source?.title],
      [...companies, event.category, categoryLabel(event.category, 'en'), event.whyItMatters, source?.name, source?.snippet,
        ...(event.summaryBulletPoints ?? []), ...(event.factualPoints ?? []), ...(event.relatedBusinesses ?? []),
        ...(event.companyImpacts ?? []).flatMap(impact => [impact.companyName, impact.ticker, impact.rationale]),
        ...(event.relatedSources ?? []).flatMap(item => [item.name, item.title])],
      dateValue(source?.publishedAt || event.firstSeenAt || event.updatedAt));
  });
}

const programmes = new Map<string, Bilingual>([
  ['wallstreet', ['월가 뉴스레터', 'Wall Street Newsletter']],
  ['bullbear', ['홍장원의 불앤베어', 'Hong Jang-won Bull & Bear']],
  ['crypto', ['크립토 PLUS', 'Crypto PLUS']],
  ...INVESTING_CHANNELS.map(channel => [channel.id, [channel.name, channel.nameEn]] as const),
]);

export function isSearchVideo(value: unknown): value is SearchVideo {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<SearchVideo>;
  return row.status === 'ready' && typeof row.id === 'string' && /^[\w-]{11}$/.test(row.id) &&
    typeof row.title === 'string' && typeof row.summary === 'string' && Boolean(row.summary.trim()) &&
    Array.isArray(row.programmes) && row.programmes.every(programme => typeof programme === 'string');
}

export function videoSearchDocuments(videos: readonly SearchVideo[], lang: Lang): SearchDocument[] {
  return videos.map(video => {
    const names = video.programmes.flatMap(id => {
      const display = programmes.get(id);
      return display ? [display] : [];
    });
    const blocks = parseSummary(video.summary, video.id);
    const headings = blocks.filter(block => block.kind === 'heading').map(block => block.text);
    const content = blocks.filter(block => block.kind !== 'link').map(block => block.text);
    const firstPoint = blocks.findIndex(block => block.kind === 'heading');
    const summary = blocks.slice(firstPoint + 1).find(block => block.kind === 'paragraph')?.text ?? '';
    return document({ menu: 'youtube', id: video.id, videoId: video.id, title: video.title, summary,
      label: descriptor(names.map(name => localeText(name, lang))) },
    [video.title, ...headings], [...names.flat(), ...content], Number.isFinite(video.publishedAt) ? video.publishedAt! : 0);
  });
}

type SearchPerson = { labels: Bilingual; aliases: string[]; companies: string[] };

export function ceoSearchDocuments(dataset: CeoDataset | null, lang: Lang, videoFeed?: VideoFeed): SearchDocument[] {
  const people = new Map<string, SearchPerson>();
  if (dataset && !dataset.isExample) {
    const companies = new Map<string, Set<string>>();
    for (const role of dataset.roles ?? []) {
      const names = companies.get(role.personId) ?? new Set<string>();
      names.add(role.companyName);
      companies.set(role.personId, names);
    }
    for (const person of dataset.persons ?? []) {
      const employment = companies.get(person.personId);
      if (person.isExample || !employment) continue;
      people.set(person.personId, { labels: [person.displayName, person.nameVariants?.[0] || person.displayName],
        aliases: person.nameVariants ?? [], companies: [...employment] });
    }
  }

  const addProfile = (id: string, labels: Bilingual, company: string) => {
    const profile = people.get(id);
    if (profile) profile.companies = [...new Set([...profile.companies, company])];
    else people.set(id, { labels, aliases: [], companies: [company] });
  };
  addProfile(druckenmillerPersonId, ['스탠리 드러켄밀러', 'Stanley Druckenmiller'], 'Duquesne Family Office');
  for (const [id, profile] of Object.entries(investorProfiles)) addProfile(id, profile.name, profile.company);
  addProfile(leopoldProfile.id, leopoldProfile.name, leopoldProfile.company);
  const creators = creatorTimelines(videoFeed);
  for (const [id, channel] of creators) addProfile(id, [channel.name, channel.nameEn], 'YouTube');
  const assessments = new Map((dataset?.statements ?? []).map(s => [s.statementId, statementOutlook(s)]));
  const withOutlook = new Set(dataset?.statements.filter(s => assessments.get(s.statementId)).map(s => s.personId));

  const documents: SearchDocument[] = [];
  for (const [personId, person] of people) {
    const title = localeText(person.labels, lang);
    const companies = descriptor(person.companies);
    const founder = marketCapFounders.get(personId);
    if (founder) {
      documents.push(document({ menu: 'news', id: personId, personId, title, summary: founderLabel(personId, lang),
        label: lang === 'ko' ? '인물' : 'Profile' }, [...person.labels, ...person.aliases],
      [founderLabel(personId, 'ko'), founderLabel(personId, 'en'), ...person.companies, personId]));
      if (!withOutlook.has(personId) && !dataset?.roles?.some(role => role.personId === personId && role.roleType === 'ceo')) continue;
    }
    documents.push(document({ menu: 'ceo', id: personId, personId, title, summary: companies,
      label: lang === 'ko' ? '인물' : 'Profile' }, [...person.labels, ...person.aliases], [...person.companies, personId]));
  }

  if (dataset && !dataset.isExample) for (const entry of dataset.statements ?? []) {
    const person = people.get(entry.personId);
    if (!person || entry.isExample || isSupersededCollectedOutlook(entry)) continue;
    const source = entry.evidence?.find(candidate => safeHttpUrl(candidate.url));
    if (!source) continue;
    const assessment = assessments.get(entry.statementId);
    const human = entry.translationKo?.status === 'reviewed' ? entry.translationKo.text : '';
    const machine = entry.koSummary?.status === 'ready' ? entry.koSummary : null;
    const local = assessment?.basis?.translation || human || machine?.summary || entry.summaryKo;
    const summary = (lang === 'ko' && local) || entry.quoteText || local || source.excerpt;
    if (typeof summary !== 'string' || !summary.trim()) continue;
    const personName = localeText(person.labels, lang);
    const title = entry.kind === 'disclosure' ? (lang === 'ko' ? '지분 공시' : 'Ownership filing')
      : (lang === 'ko' && machine?.title) || (lang === 'ko' ? '발언' : 'Statement');
    const target = assessment
      ? { menu: 'ceo' as const, personId: entry.personId, statementId: entry.statementId }
      : { menu: 'news' as const, personId: entry.personId, statementId: entry.statementId };
    documents.push(document({ ...target, id: entry.statementId, title: `${personName} · ${title}`, summary,
      label: descriptor([person.companies[0], source.sourceName]) },
    [title, ...person.labels, ...person.aliases],
    [entry.quoteText, entry.topicId, entry.roleTitleAtTime, ...person.companies, source.sourceName, local, source.excerpt,
      entry.referenceDate?.value, ...(assessment?.scope ?? []), founderLabel(entry.personId, lang)],
    dateValue(statementReferenceDate(entry)?.value || source.articlePublishedAt)));
  }

  const archives = new Map<string, InvestorEntry[]>();
  for (const [id, entries] of Object.entries(investorArchive)) archives.set(id, [...entries]);
  const extend = (id: string, entries: readonly InvestorEntry[]) => {
    archives.set(id, [...(archives.get(id) ?? []), ...entries]);
  };
  for (const personId of people.keys()) {
    const statement = stanceHistoryEntry(personId);
    if (statement) extend(personId, [statement]);
  }
  extend(druckenmillerPersonId, druckenmillerEntries);
  for (const [id, profile] of Object.entries(investorProfiles)) extend(id, profile.topics.flatMap(topic => topic.entries));
  extend('donald-trump', trumpPolicyEntries.map(entry => ({ ...entry, source: localeText(entry.source, lang) })));
  for (const [id, channel] of creators) extend(id, channel.entries);

  const archiveKeys = new Set<string>();
  for (const [personId, entries] of archives) {
    const person = people.get(personId);
    if (!person) continue;
    for (const entry of entries) {
      const key = archivedOutlookKey(personId, entry);
      if (archiveKeys.has(key)) continue;
      archiveKeys.add(key);
      const reviewed = reviewedStanceForEntry(personId, entry);
      const assessment = personId.startsWith('youtube-') ? reviewed : assessStatementStance({
        original: entry.text[1], translation: entry.text[0], scope: reviewed?.scope, reviewedLevel: reviewed?.level,
      });
      if (!assessment || assessment.level === null || !assessment.scope) continue;
      documents.push(document({ menu: 'ceo', id: key, personId, outlookKey: key,
        title: localeText(entry.headline, lang), summary: localeText(entry.text, lang),
        label: descriptor([localeText(person.labels, lang), entry.source]) },
      [...entry.headline, ...person.labels, ...person.aliases], [...entry.text, ...assessment.scope, ...person.companies, entry.source],
      dateValue(entry.date)));
    }
  }
  return documents;
}

export function topicSearchDocuments(menu: 'strategy' | 'system', lang: Lang): SearchDocument[] {
  const topics = menu === 'strategy' ? strategySearchTopics : systemSearchTopics;
  return topics.map(topic => document({ menu, id: topic.id,
    title: lang === 'ko' ? topic.title : topic.titleEn, summary: lang === 'ko' ? topic.summary : topic.summaryEn },
  [topic.title, topic.titleEn], [topic.summary, topic.summaryEn, ...topic.keywords, ...searchMenuLabels[menu]]));
}

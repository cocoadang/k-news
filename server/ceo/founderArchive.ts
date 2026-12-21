import { createHash } from 'node:crypto';
import { filterFounderProfiles, marketCapFounders } from '../../shared/marketCapFounders';
import type { CeoDataset } from '../../src/ceo/types';
import archive from './founderArchive.json';

export type FounderRecord = {
  personId: string;
  companyId?: string;
  date: string;
  source: string;
  url: string;
  summaryKo: string;
  quote?: string;
  disclosure?: boolean;
};

// Some publishers link to the same release with and without a trailing slash.
const sourceKey = (id: string, url: string) => id + '|' + url.replace(/\/+$/, '');

// These are published sources. A publication date is not the day the person spoke.
// A paraphrase never becomes a verbatim excerpt or a market forecast.
function archivedStatement(record: FounderRecord) {
  const { personId, date, source, url, summaryKo, disclosure } = record;
  const companies = marketCapFounders.get(personId)?.companies;
  if (!companies || date < '2020-01-01') return;
  // Amodei's departure statement predates Anthropic. Keep his then employer off the founder roster.
  const priorRole = personId === 'dario-amodei' && record.companyId === 'openai' && date.startsWith('2020-');
  const company = priorRole ? { id: 'openai', year: '2020' }
    : record.companyId ? companies.find(c => c.id === record.companyId) : companies[0];
  if (!company || date.slice(0, 4) < company.year) return;
  const quote = disclosure ? undefined : record.quote;
  const statementId = 'founder_' + createHash('sha256').update(personId + '|' + url).digest('hex').slice(0, 20);
  return {
    statementId, personId, companyId: company.id, roleStatusAtTime: 'unknown',
    roleTitleAtTime: priorRole ? '오픈AI 연구 담당 부사장' : '창업자',
    topicId: disclosure ? '지분 공시' : '창업자 발언', sourceType: 'founder_archive',
    kind: disclosure ? 'disclosure' : quote ? 'direct_quote' : 'paraphrase',
    ...(quote ? {quoteText: quote, quoteLanguage: 'en'} : {}),
    summaryKo, curatedSummaryKo: summaryKo,
    referenceDate: { value: date, basis: 'reported', precision: 'day' },
    evidence: [{ articleId: statementId, sourceName: source, url, excerpt: quote ?? '', articlePublishedAt: date }],
    isExample: false,
  };
}
const records = archive.map(archivedStatement).filter(Boolean);

export function withFounderArchive(input: CeoDataset) {
  const dataset = filterFounderProfiles(input);
  const persons = [...dataset.persons];
  const roles = [...dataset.roles];
  for (const { id, ko, en, companies } of marketCapFounders.values()) {
    if (!persons.some(p => p.personId === id)) {
      persons.push({ personId: id, displayName: ko, nameVariants: [en], isExample: false });
    }
    for (const company of companies) {
      if (roles.some(r => r.personId === id && r.companyName === company.name)) continue;
      roles.push({
        personId: id, companyId: company.id, companyName: company.name, title: '창업자',
        roleType: 'other', start: company.year, end: null,
      });
    }
  }
  // Prefer already collected statements, including full transcripts, over a short archive entry.
  const seen = new Set(dataset.statements.flatMap(s => (s.evidence ?? []).map(e => sourceKey(s.personId, e.url ?? ''))));
  const additions = records.filter(s => {
    const key = sourceKey(s.personId, s.evidence[0].url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { ...dataset, persons, roles, statements: [...dataset.statements, ...additions] };
}

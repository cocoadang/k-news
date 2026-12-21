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
};

// These are published sources. A publication date is not the day the person spoke.
// A paraphrase never becomes a verbatim excerpt or a market forecast.
function archivedStatement(record: FounderRecord) {
  const { personId, date, source, url, summaryKo, quote } = record;
  const companies = marketCapFounders.get(personId)?.companies;
  const company = record.companyId ? companies?.find(c => c.id === record.companyId) : companies?.[0];
  if (!company || date < '2020-01-01' || date.slice(0, 4) < company.year) return;
  const statementId = 'founder_' + createHash('sha256').update(personId + '|' + url).digest('hex').slice(0, 20);
  return {
    statementId, personId, companyId: company.id, roleTitleAtTime: '창업자', roleStatusAtTime: 'unknown',
    topicId: '창업자 발언', sourceType: 'founder_archive',
    kind: quote ? 'direct_quote' : 'paraphrase',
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
  const seen = new Set(dataset.statements.flatMap(s => (s.evidence ?? []).map(e => s.personId + '|' + e.url)));
  const additions = records.filter(s => {
    const key = s.personId + '|' + s.evidence[0].url;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { ...dataset, persons, roles, statements: [...dataset.statements, ...additions] };
}

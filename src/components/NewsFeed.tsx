import { useEffect, useMemo, useState } from 'react';
import { marketCapLeaders } from '../../shared/marketCapLeaders';
import { founderLabel, marketCapFounders } from '../../shared/marketCapFounders';
import { useLang } from '../i18n';
import { isNewsForCompany, newsTime } from '../newsFeed';
import type { CompanyProfile, NewsEvent } from '../types';
import { companyProfileOptions } from './CompanyTabs';
import { EventCard, FeedCard } from './EventCard';
import { useCeoPublicView } from './ceo/CeoMenu';
import { CeoNewsStatement, findCeoNewsStatement, statementPreview, useCeoTimeline, type NewsStatementEntry } from './ceo/timeline/CeoTimelineCandidate';
import portraits from './ceo/timeline/portraits.json';
import { ProfileFilters } from './ui';

export type NewsSelection = { kind: 'all' } | { kind: 'company'; id: string } |
  { kind: 'person'; id: string; statementId?: string; outlookKey?: string; openDetail?: boolean; year?: string };

const PAGE_SIZE = 40;
const portraitIds = new Set(portraits);
const leaders = new Map(Object.values(marketCapLeaders).map(leader => [leader.id, leader]));
const statementTime = (row: NewsStatementEntry) =>
  Date.parse(row.entry.publishedAt || '') || Date.parse(row.entry.date || '') || 0;

type FeedItem = { date: number } & (
  { kind: 'event'; event: NewsEvent } | { kind: 'statement'; row: NewsStatementEntry; personName: string }
);

export function NewsFeed({ events, companies, selection, onSelect, onOpenEvent }: {
  events: NewsEvent[];
  companies: CompanyProfile[];
  selection: NewsSelection;
  onSelect: (selection: NewsSelection) => void;
  onOpenEvent: (event: NewsEvent) => void;
}) {
  const { t, lang } = useLang();
  const [detailKey, setDetailKey] = useState<string>();
  const { view, failed, load } = useCeoPublicView();
  const dataset = view?.dataset ?? null;
  const { people, newsByPerson } = useCeoTimeline(dataset);
  const filter = selection.kind === 'all' ? 'all' : `${selection.kind}:${selection.id}`;
  const personId = selection.kind === 'person' ? selection.id : undefined;
  const founder = personId && marketCapFounders.get(personId);
  const year = selection.kind === 'person' ? selection.year : undefined;
  const companyId = selection.kind === 'company' ? selection.id : undefined;
  const statementId = selection.kind === 'person' ? selection.statementId : undefined;
  const statementKey = personId && statementId ? `${personId}:${statementId}`
    : selection.kind === 'person' ? selection.outlookKey : undefined;
  const [pagination, setPagination] = useState({ filter, limit: PAGE_SIZE });
  const pageKey = year ? filter + ':' + year : filter;
  const limit = pagination.filter === pageKey ? pagination.limit : PAGE_SIZE;

  const options = useMemo(() => {
    const companyOptions = companyProfileOptions(companies).map(option => {
      const latest = events.find(event => isNewsForCompany(event, option.id));
      return { ...option, id: `company:${option.id}`, latestAt: latest ? newsTime(latest) : 0 };
    });
    const names = new Map([...leaders].map(([id, leader]) => [id, t(leader.ko, leader.en)]));
    for (const [id, founder] of marketCapFounders) names.set(id, t(founder.ko, founder.en));
    for (const person of people) {
      if ((person.isBusinessLeader && newsByPerson.has(person.id)) || person.id === personId) {
        names.set(person.id, person.name);
      }
    }
    const affiliations = new Map<string, string[]>();
    for (const [companyId, leader] of Object.entries(marketCapLeaders)) {
      const company = companyOptions.find(c => c.id === 'company:' + companyId);
      if (company) affiliations.set(leader.id, [...(affiliations.get(leader.id) ?? []), company.label]);
    }
    const personOptions = [...names].map(([id, label]) => ({
      id: `person:${id}`, label,
      description: affiliations.has(id) ? affiliations.get(id).join(' · ') + ' CEO'
        + (marketCapFounders.has(id) ? t(' · 창업자', ' · Founder') : '') : founderLabel(id, lang),
      image: portraitIds.has(id) ? `/ceo-portraits/${id}.webp` : undefined,
      latestAt: (newsByPerson.get(id) ?? []).reduce((latest, row) => Math.max(latest, statementTime(row)), 0),
    }));
    return [{ id: 'all', label: t('전체', 'All') }, ...[...companyOptions, ...personOptions].sort((a, b) => b.latestAt - a.latestAt)];
  }, [companies, events, newsByPerson, people, personId, t, lang]);

  const allItems = useMemo(() => {
    const list: FeedItem[] = [];
    if (personId === undefined) {
      for (const event of events) {
        if (!companyId || isNewsForCompany(event, companyId)) list.push({ kind: 'event', event, date: newsTime(event) });
      }
    }
    if (companyId === undefined) {
      for (const person of people) {
        if (personId ? person.id !== personId : !person.isBusinessLeader) continue;
        const rows = newsByPerson.get(person.id) ?? [];
        for (const row of rows) {
          list.push({ kind: 'statement', row, personName: person.name, date: statementTime(row) });
        }
        if (person.id === personId && statementId && !rows.some(row => row.entry.key === statementKey)) {
          const exact = findCeoNewsStatement(dataset, personId, statementId);
          if (exact) list.push({ kind: 'statement', row: exact, personName: person.name, date: statementTime(exact) });
        }
      }
    }
    return list.sort((a, b) => b.date - a.date);
  }, [companyId, dataset, events, newsByPerson, people, personId, statementId, statementKey]);

  const years = founder ? [...new Set(allItems.flatMap(item =>
    item.kind === 'statement' && item.row.entry.date ? [item.row.entry.date.slice(0, 4)] : []))].sort().reverse() : [];
  const items = year && years.includes(year) ? allItems.filter(item =>
    item.kind === 'statement' && item.row.entry.date?.startsWith(year)) : allItems;
  const matchIndex = statementKey ? items.findIndex(item => item.kind === 'statement' && item.row.entry.key === statementKey) : -1;
  const focusId = statementKey && matchIndex >= 0 ? `news-statement-${encodeURIComponent(statementKey)}` : undefined;
  const detail = detailKey && items.find(item => item.kind === 'statement' && item.row.entry.key === detailKey);
  const visibleItems = items.slice(0, limit);
  if (matchIndex >= limit) visibleItems.unshift(items[matchIndex]);

  useEffect(() => {
    if (!focusId || selection.kind !== 'person' || !selection.openDetail) return;
    const frame = requestAnimationFrame(() => {
      const item = document.getElementById(focusId);
      item?.scrollIntoView({ block: 'center' });
      item?.querySelector('button')?.focus({ preventScroll: true });
      setDetailKey(statementKey);
      // Consume the navigation request once, keeping the focused story in the list.
      onSelect({ ...selection, openDetail: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusId, statementKey, selection, onSelect]);

  const chooseFilter = (id: string) => {
    const next = id === filter ? 'all' : id;
    setPagination({ filter: next, limit: PAGE_SIZE });
    if (next.startsWith('company:')) onSelect({ kind: 'company', id: next.slice('company:'.length) });
    else if (next.startsWith('person:')) onSelect({ kind: 'person', id: next.slice('person:'.length) });
    else onSelect({ kind: 'all' });
  };

  return <section className="space-y-3 sm:space-y-4" aria-label={t('뉴스 피드', 'News feed')}>
    <ProfileFilters label={t('기업·인물 선택', 'Select company or person')} options={options} selected={filter} onSelect={chooseFilter}/>
    {founder && <div className="flex items-center justify-between gap-2 text-sm">
      <div className="min-w-0">
        <h2 className="font-semibold text-slate-200">{t(founder.ko, founder.en)}
          <span className="ml-2 font-normal text-slate-400">{founderLabel(founder.id, lang)}</span>
        </h2>
        {portraitIds.has(founder.id) && !leaders.has(founder.id) &&
          <a className="text-xs text-slate-400 hover:underline" href="/ceo-portraits/CREDITS.txt" target="_blank" rel="noopener noreferrer">
            {t('사진 출처', 'Photo credits')}
          </a>}
      </div>
      {years.length > 1 && <select aria-label={t('자료 연도 선택', 'Filter by year')}
        className="min-h-11 rounded-lg border border-slate-700 bg-slate-900 px-3 text-slate-200"
        value={years.includes(year) ? year : ''}
        onChange={event => {
          setPagination({ filter, limit: PAGE_SIZE });
          onSelect({ kind: 'person', id: founder.id, year: event.target.value || undefined });
        }}>
        <option value="">{t('전체 연도', 'All years')}</option>
        {years.map(value => <option key={value} value={value}>{value}{t('년', '')}</option>)}
      </select>}
    </div>}
    {visibleItems.length ? <ul className="space-y-3 sm:space-y-4">
      {visibleItems.map(item => item.kind === 'event'
        ? <li key={`event:${item.event.id}`}><EventCard event={item.event} onOpenDetail={onOpenEvent}/></li>
        : <li key={`statement:${item.row.entry.key}`} id={item.row.entry.key === statementKey ? focusId : undefined} className="scroll-mt-24">
          <FeedCard label={[item.personName, item.row.entry.date?.replace(/-/g, '.'),
            'statement' in item.row.entry && item.row.entry.statement.kind === 'disclosure'
              ? t('지분 공시', 'Ownership filing') : undefined,
            'statement' in item.row.entry && item.row.entry.statement.sourceType === 'founder_archive'
              ? item.row.entry.statement.evidence[0]?.sourceName : undefined].filter(Boolean).join(' · ')}
            {...statementPreview(item.row, lang === 'en')} onClick={() => setDetailKey(item.row.entry.key)} />
        </li>)}
    </ul> : <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-300">
      <p role="status">{personId && !view && !failed ? t('발언을 불러오는 중…', 'Loading statements…')
        : personId && failed ? t('발언을 불러오지 못했습니다.', 'Could not load statements.')
        : founder ? t('2020년 이후 출처가 확인된 자료가 없습니다.', 'No sourced records since 2020.')
        : personId ? t('선택한 인물의 발언이 없습니다.', 'No statements for the selected person.')
        : companyId ? t('선택한 기업의 뉴스가 없습니다.', 'No news for the selected company.')
        : t('표시할 뉴스가 없습니다.', 'There is no news to show.')}</p>
      {personId && failed && <button type="button" onClick={() => void load()}
        className="mt-2 min-h-11 rounded-lg border border-slate-700 px-3 text-cyan-200 hover:bg-slate-800">
        {t('다시 시도', 'Retry')}
      </button>}
    </div>}
    {detail && detail.kind === 'statement' && <CeoNewsStatement key={detail.row.entry.key}
      row={detail.row} personName={detail.personName} onClose={() => setDetailKey(undefined)} />}
    {items.length > limit && <button type="button" onClick={() => setPagination({ filter: pageKey, limit: limit + PAGE_SIZE })}
      className="min-h-11 rounded-lg border border-slate-700 px-3 text-sm text-cyan-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-cyan-400">
      {t('더 보기', 'Show more')}
    </button>}
  </section>;
}

import { CeoProfileDialog } from './CeoProfileDialog';
import { CeoOutlookHistory, type OutlookSeries } from './CeoOutlookHistory';
import { MarketStance, SourcedInvestorEntry, investorProfiles, reviewedStanceForEntry, stanceHistoryEntry } from './InvestorHistory';
import { useEffect, useMemo, useRef, useState } from 'react';
import { druckenmillerEntries, druckenmillerPersonId } from './DruckenmillerHistory';
import { trumpPolicyEntries } from './TrumpPolicyHistory';
import { HistoryPanel, HistoryEntry } from './HistoryPanel';
import { effectiveDate, isComparableClaim, displayText, displaySummary, matchesSourcedEntry } from './companyQuestions.mjs';
import { CeoPersonPicker } from './CeoPersonPicker';
import { investorArchive, type InvestorEntry } from './investorArchive';
import type { CeoDataset, CeoStatement } from '../../../ceo/types';
import { leopoldProfile } from './filingProfiles';
import { useLang, tr, getLang } from '../../../i18n';
import { latestStatementOutlook, sortStatementTimeline, statementOutlookHistory } from './statementStance.mjs';
import { creatorProfiles, creatorOutlookEntries } from './creatorVideoOutlooks.mjs';

type TimelineEntry = { key: string; personId: string; date: string | null; publishedAt?: string | null } & (
  | { statement: CeoStatement; dateBasis: ReturnType<typeof effectiveDate> }
  | { sourced: InvestorEntry & { hideHeadline?: boolean }; creatorVideo?: true }
);

const fmt = (d: string | null) => (d ? d.replace(/-/g, '.') : tr('날짜 미확인', 'Date unconfirmed'));
const DATE_BASIS_EN: Record<string, string> = { posted: 'Interview published · recording date unknown', spoken: 'Spoken', released: 'Press release', written: 'Posted', reported: 'Reported', video: 'Video posted', unknown: 'Date unconfirmed' };

function statementSource(s: any) {
  return s?.evidence?.find((item: { url?: string }) => item?.url);
}

function stanceEvidenceFor(entry: TimelineEntry) {
  if ('sourced' in entry) {
    const reviewed = reviewedStanceForEntry(entry.personId, entry.sourced);
    if (entry.creatorVideo && !reviewed) return { original: '' };
    return { original: entry.sourced.text[1], translation: entry.sourced.text[0], scope: reviewed?.scope, reviewedLevel: reviewed?.level };
  }
  const { quoteText, translationKo } = entry.statement;
  return { original: quoteText || '', translation: translationKo?.status === 'reviewed' ? translationKo.text : '' };
}

function Source({ s }: { s: any }) {
  const e = statementSource(s);
  if (!e?.url) return null;
  const sourceName = e.sourceName || tr('출처', 'Source');
  const action = s.kind === 'video_quote' ? tr('영상 보기', 'Watch video') : tr('원문 보기', 'View original');
  const label = `${action} · ${sourceName}`;
  return <a className="tl-source" href={e.url} target="_blank" rel="noreferrer">{label} ↗</a>;
}

const reviewedPostSummaries = [
  {
    personId: 'dario-amodei',
    sourceUrl: 'https://x.com/DarioAmodei/status/2125656399392690605',
    ko: '아모데이는 인간의 판단권을 AI에 넘긴다는 해석을 반박하며, AI는 민주적 절차를 통해 통제해야 한다고 강조했습니다. 개별 업무의 자동화는 별개로 보고, 고용 충격과 AI가 스스로 더 강력한 시스템을 개발할 위험을 고려해야 한다고 설명했습니다.',
    en: 'Amodei rejected handing human decision-making power to AI and called for legitimate democratic oversight. He treated task automation separately, pointing to job disruption and the risks of AI autonomously developing more powerful systems.',
  },
  {
    personId: 'sundar-pichai', matches: /(?:500\s*billion|오천억|5[,.]?000억)[\s\S]*25\s*%[\s\S]*103\s*%/i,
    ko: '피차이는 알파벳 3분기 매출이 25%, 구글 클라우드 매출이 103% 성장했다고 밝혔습니다. AI 투자가 검색 이용을 늘리고, AI 인프라와 솔루션 수요가 클라우드 성장을 이끌었다고 설명했습니다.',
    en: 'Pichai said Alphabet revenue grew 25% and Google Cloud revenue rose 103%. He credited AI investment with driving search usage and AI infrastructure and solutions demand with boosting Cloud.',
  },
  {
    personId: 'satya-nadella', matches: /MAI Base 2[\s\S]*Rocket/i,
    ko: '나델라는 달러당 AI 성능을 높이는 데 주력한다고 밝혔습니다. 사전학습·강화학습·토큰 효율을 개선하고 모델과 제품을 함께 개발해 고객의 비용 대비 성과를 높이겠다는 설명입니다.',
    en: 'Nadella emphasized improving AI performance per dollar through more efficient training and models. He said building models and products together can deliver better economics for customers.',
  },
  {
    personId: 'bill-ackman', matches: /@nvidia[\s\S]*(?:fiduciary|수탁자)/i,
    ko: '애크먼은 엔비디아 이사회가 젠슨 황의 거취를 결정하기 전에 사실관계와 이해관계자에게 미칠 영향을 충분히 검토하지 않았다고 비판했습니다.',
    en: 'Ackman criticized Nvidia’s board for what he saw as insufficient fact-finding and consideration of stakeholders before its decision on Jensen Huang.',
  },
  {
    personId: 'ray-dalio', matches: /(?:Thanksgiving|추수감사절)[\s\S]*(?:meaningful|의미 있는)/i,
    ko: '달리오는 추수감사절을 맞아 가족, 친구, 공동체에 감사를 전했습니다. 갈등이 있더라도 서로를 대하는 방식이 중요하다고 강조했습니다.',
    en: 'In a Thanksgiving message, Dalio expressed gratitude for family, friends, and community. He emphasized the importance of how people treat one another amid conflict.',
  },
];

function shortExcerpt(text: string) {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= 155) return normalized;
  const opening = normalized.slice(0, 155);
  const sentenceEnd = opening.search(/[.!?。！？](?=\s|$)/u);
  if (sentenceEnd >= 55) return opening.slice(0, sentenceEnd + 1);
  const wordEnd = opening.lastIndexOf(' ');
  return `${opening.slice(0, wordEnd >= 110 ? wordEnd : opening.length)}…`;
}

function Body({ s }: { s: any }) {
  const english = getLang() === 'en';
  const original = String(s.quoteText || '');
  const display = displayText(s);
  const sourceUrl = statementSource(s)?.url;
  const curatedPost = s.kind === 'social_post' && reviewedPostSummaries.find(item => {
    if (item.personId !== s.personId) return false;
    if (item.sourceUrl) return item.sourceUrl === sourceUrl;
    return item.matches?.test(original) || item.matches?.test(display.text);
  });
  const saved = s.koSummary?.status === 'ready' && typeof s.koSummary.summary === 'string' ? s.koSummary.summary.trim() : '';
  const editorial = curatedPost ? (english ? curatedPost.en : curatedPost.ko) : '';
  const summary = editorial || (!english ? s.curatedSummaryKo?.trim() || displaySummary(s)?.summary || saved : '');
  const body = english ? original : display.text;
  const excerpt = shortExcerpt(body);
  const text = summary || excerpt;
  const showExcerpt = !summary && excerpt !== body.trim();
  const noSource = !statementSource(s);
  const showStoredText = noSource && original && (original.trim() !== text || showExcerpt);
  const lang = english || (!summary && display.kind === 'original') ? (s.quoteLanguage || 'en') : 'ko';
  return <>
    {text && <p className="tl-text" lang={lang}>{text}</p>}
    {s.kind === 'reported_excerpt' && <span className="tl-tag tl-warn">{tr('기사 요약 속 인용 · 공식 원문 아님', 'Quote inside an article summary · not an official source')}{s.context ? ` · ${tr('기사', 'Article')}: ${s.context}` : ''}</span>}
    {showStoredText && <details className="tl-original">
      <summary>{tr('원문 발췌 보기', 'View original excerpt')}</summary>
      <blockquote lang={s.quoteLanguage || 'en'}>{original}</blockquote>
    </details>}
    {s.kind === 'reported_headline' && Array.isArray(s.relatedHeadlines) && s.relatedHeadlines.length > 0 &&
      <details className="tl-original">
        <summary>{tr(`같은 내용의 다른 헤드라인 ${s.relatedHeadlines.length}건`, `${s.relatedHeadlines.length} other headlines on this`)}</summary>
        <ul className="tl-related">{s.relatedHeadlines.map((headline: string) => <li key={headline} lang="en">{headline}</li>)}</ul>
      </details>}
  </>;
}

const financePeople = new Set(['bill-ackman', 'ray-dalio', druckenmillerPersonId, ...Object.keys(investorProfiles), leopoldProfile.id]);
const PAGE_SIZE = 40;

function TimelineList({ entries }: { entries: TimelineEntry[] }) {
  const { t, lang } = useLang();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!more.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        setLimit(previous => previous + PAGE_SIZE);
      }
    }, {rootMargin: '300px'});
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [limit, entries.length]);

  if (!entries.length) return <p className="tl-empty">{t('표시할 발언이 없습니다.', 'No statements are available.')}</p>;
  return <>
    <HistoryPanel title={t('발언 이력', 'Statement history')}>
      {entries.slice(0, limit).map(entry => {
        if ('sourced' in entry) return <SourcedInvestorEntry key={entry.key} entry={entry.sourced}/>;
        const { statement, date, dateBasis } = entry;
        return <HistoryEntry key={entry.key} date={date} dateLabel={fmt(date)}
          dateBasis={lang === 'en' ? DATE_BASIS_EN[dateBasis.basis] || dateBasis.label : dateBasis.label}
          source={<Source s={statement}/>}>
          <Body s={statement}/>
        </HistoryEntry>;
      })}
    </HistoryPanel>
    {limit < entries.length && <button ref={more} type="button" className="tl-more tl-pick"
      onClick={() => setLimit(previous => previous + PAGE_SIZE)}>
      {t('이전 발언 더 보기', 'Show older statements')}
    </button>}
  </>;
}

export function CeoTimeline({ dataset }: { dataset: CeoDataset }) {
  const { t, lang } = useLang();
  const [selectedId, setSelectedId] = useState('');
  const [profilePersonId, setProfilePersonId] = useState('');
  const { people, timeline } = useMemo(() => {
    const profiles = new Map((dataset.persons || []).map(person => [person.personId, person]));
    const peopleById = new Map<string, { name: string; companies: Set<string> }>();
    for (const role of dataset.roles || []) {
      const profile = profiles.get(role.personId);
      const person = peopleById.get(role.personId) ?? {
        name: (lang === 'en' ? profile?.nameVariants?.[0] : null) || profile?.displayName || role.personId,
        companies: new Set<string>(),
      };
      person.companies.add(role.companyName);
      peopleById.set(role.personId, person);
    }
    peopleById.set(druckenmillerPersonId, {
      name: t('스탠리 드러켄밀러', 'Stanley Druckenmiller'), companies: new Set(['Duquesne Family Office']),
    });
    for (const [personId, profile] of Object.entries(investorProfiles)) {
      peopleById.set(personId, { name: t(profile.name[0], profile.name[1]), companies: new Set([profile.company]) });
    }

    if (!peopleById.has(leopoldProfile.id)) {
      peopleById.set(leopoldProfile.id, {
        name: t(...leopoldProfile.name), companies: new Set([leopoldProfile.company]),
      });
    }
    for (const [personId, channel] of creatorProfiles) {
      peopleById.set(personId, { name: t(channel.name, channel.nameEn), companies: new Set(['YouTube']) });
    }

    const entries = new Map<string, TimelineEntry>();
    const sourcedByPerson = new Map<string, (InvestorEntry & { hideHeadline?: boolean })[]>();
    const counts = new Map<string, number>();
    const add = (entry: TimelineEntry) => {
      if (entries.has(entry.key)) return;
      entries.set(entry.key, entry);
      counts.set(entry.personId, (counts.get(entry.personId) ?? 0) + 1);
    };
    for (const personId of peopleById.keys()) {
      const creator = creatorProfiles.get(personId);
      if (creator) {
        for (const entry of creatorOutlookEntries(creator.id)) {
          add({ key: `${personId}:${entry.url}`, personId, date: entry.date, creatorVideo: true,
            sourced: { ...entry, source: t('유튜브 영상', 'YouTube video') } });
        }
        continue;
      }
      const sourced: (InvestorEntry & { hideHeadline?: boolean })[] = [...(investorArchive[personId] ?? [])];
      const stance = stanceHistoryEntry(personId);
      if (stance) sourced.push(stance);
      const investor = investorProfiles[personId as keyof typeof investorProfiles];
      if (investor) sourced.push(...investor.topics.flatMap(topic => topic.entries));
      if (personId === druckenmillerPersonId) sourced.push(...druckenmillerEntries);
      if (personId === 'donald-trump') {
        sourced.push(...trumpPolicyEntries.map(entry => ({ ...entry, source: t(...entry.source) })));
      }
      sourcedByPerson.set(personId, sourced);
      for (const entry of sourced) {
        add({ key: `${personId}:${entry.date}:${entry.url}:${entry.headline[1]}`, personId, date: entry.date, sourced: entry });
      }
    }
    for (const statement of dataset.statements || []) {
      const { personId } = statement;
      if (!peopleById.has(personId) || !isComparableClaim(statement)) continue;
      if (sourcedByPerson.get(personId)?.some(entry => matchesSourcedEntry(statement, entry))) continue;
      const dateBasis = effectiveDate(statement);
      const publishedAt = dateBasis.basis === 'spoken' ? null : statementSource(statement)?.articlePublishedAt;
      add({ key: `${personId}:${statement.statementId}`, personId, date: dateBasis.value, publishedAt, statement, dateBasis });
    }
    const rank = (personId: string) => creatorProfiles.has(personId) ? 3 : personId === 'donald-trump' ? 2 : financePeople.has(personId) ? 1 : 0;
    return {
      people: [...peopleById].map(([id, person]) => ({
        id, name: person.name, company: [...person.companies].join('·'), hasStatements: counts.has(id),
      })).sort((a, b) => rank(a.id) - rank(b.id) || (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)),
      timeline: sortStatementTimeline([...entries.values()]),
    };
  }, [dataset, lang, t]);
  const selected = people.find(person => person.id === selectedId)
    ?? people.find(person => person.hasStatements)
    ?? people[0];
  const profilePerson = people.find(person => person.id === profilePersonId);
  const scopeKey = selected?.id ?? '';
  const isCreator = creatorProfiles.has(scopeKey);
  const profileChannel = creatorProfiles.get(profilePersonId);
  const entries = useMemo(() => timeline.filter(entry => entry.personId === scopeKey), [timeline, scopeKey]);
  const outlook = useMemo(() => latestStatementOutlook(entries, stanceEvidenceFor), [entries]);
  const profileHistory = useMemo<OutlookSeries[]>(() => {
    if (!profilePersonId) return [];
    const profileEntries = timeline.filter(entry => entry.personId === profilePersonId);
    const groups = statementOutlookHistory(profileEntries, stanceEvidenceFor, entry => {
      if ('sourced' in entry) return {};
      return { publishedAt: statementSource(entry.statement)?.articlePublishedAt, companyId: entry.statement.companyId };
    });
    return groups.map(group => ({
      key: group.key,
      scope: group.scope,
      company: groups.some(other => other.key !== group.key && other.scope[1] === group.scope[1])
        ? dataset.roles.find(role => role.companyId === group.companyId)?.companyName : undefined,
      points: group.points.map(({ entry, date, level }) => {
        if ('sourced' in entry) return { date, level, statementDate: entry.date || date, text: t(...entry.sourced.text), sourceUrl: entry.sourced.url };
        const { statement } = entry;
        const text = lang === 'en' ? statement.quoteText : displaySummary(statement)?.summary || displayText(statement).text;
        return { date, level, statementDate: entry.date || date, text: shortExcerpt(text || ''), sourceUrl: statementSource(statement)?.url };
      }),
    }));
  }, [profilePersonId, timeline, dataset.roles, lang, t]);
  const outlookEntry = outlook?.entry;
  const dateBasis = outlookEntry && 'statement' in outlookEntry ? outlookEntry.dateBasis : null;
  const basis = isCreator ? t('영상 공개일', 'Video publication date')
    : dateBasis && (lang === 'en' ? DATE_BASIS_EN[dateBasis.basis] || dateBasis.label : dateBasis.label);
  const outlookSource = outlookEntry && ('sourced' in outlookEntry ? outlookEntry.sourced.url : statementSource(outlookEntry.statement)?.url);

  return <section className="ceo-tl">
    <CeoPersonPicker people={people} selected={scopeKey} onSelect={setSelectedId} onOpenProfile={setProfilePersonId}/>
    {selected && outlook && <MarketStance stance={outlook.stance} date={outlook.date} dateBasis={basis || undefined}
      personName={selected.name} sourceUrl={outlookSource}/>}
    {isCreator && !outlook && <p className="tl-card tl-stance tl-muted">{t('진행자의 전망이 확인된 발언이 없습니다.', 'No verified host outlook is available.')}</p>}
    {profilePerson && <CeoProfileDialog person={profilePerson}
      channelUrl={profileChannel && `https://www.youtube.com/channel/${profileChannel.channelId}`}
      outlookHistory={<CeoOutlookHistory series={profileHistory} isCreator={Boolean(profileChannel)}/>}
      onClose={() => setProfilePersonId('')}/>}
    <TimelineList key={scopeKey} entries={entries}/>
  </section>;
}

import { CeoProfileDialog } from './CeoProfileDialog';
import { SourcedInvestorEntry, investorProfiles, reviewedStanceForEntry, stanceHistoryEntry } from './InvestorHistory';
import { useEffect, useMemo, useRef, useState, type MouseEventHandler } from 'react';
import { druckenmillerEntries, druckenmillerPersonId } from './DruckenmillerHistory';
import { trumpPolicyEntries } from './TrumpPolicyHistory';
import { HistoryPanel, HistoryEntry } from './HistoryPanel';
import { effectiveDate, isComparableClaim, displayText, displaySummary, matchesSourcedEntry } from './companyQuestions.mjs';
import { CeoPersonPicker } from './CeoPersonPicker';
import { investorArchive, type InvestorEntry } from './investorArchive';
import type { CeoDataset, CeoStatement } from '../../../ceo/types';
import { archivedOutlookKey } from '../../../ceo/timelineKeys';
import { leopoldProfile } from './filingProfiles';
import { useLang, tr, getLang } from '../../../i18n';
import { assessStatementStance, sortStatementTimeline, sortPeopleByLatestOutlookUpdate } from './statementStance.mjs';
import { creatorProfiles, creatorOutlookEntries } from './creatorVideoOutlooks.mjs';
import { reviewedCollectedOutlook, isSupersededCollectedOutlook } from './collectedOutlookReviews';

type TimelineEntry = { key: string; personId: string; date: string | null; publishedAt?: string | null } & (
  | { statement: CeoStatement; dateBasis: ReturnType<typeof effectiveDate> }
  | { sourced: InvestorEntry & { hideHeadline?: boolean }; creatorVideoId?: string }
);
type Assessment = ReturnType<typeof assessStatementStance>;
type ConfirmedOutlook = Assessment & { level: NonNullable<Assessment['level']>; scope: NonNullable<Assessment['scope']> };
type OutlookEntry = { entry: TimelineEntry; assessment: ConfirmedOutlook };

const fmt = (d: string | null) => (d ? d.replace(/-/g, '.') : tr('날짜 미확인', 'Date unconfirmed'));
const DATE_BASIS_EN: Record<string, string> = { posted: 'Interview published · recording date unknown', spoken: 'Spoken', released: 'Press release', written: 'Posted', reported: 'Reported', video: 'Video posted', unknown: 'Date unconfirmed' };

function statementSource(s: any) {
  return s?.evidence?.find((item: { url?: string }) => /^https?:\/\//i.test(item?.url ?? ''));
}

function stanceEvidenceFor(entry: TimelineEntry) {
  if ('sourced' in entry) {
    const reviewed = reviewedStanceForEntry(entry.personId, entry.sourced);
    if (entry.creatorVideoId && !reviewed) return { original: '' };
    return { original: entry.sourced.text[1], translation: entry.sourced.text[0], scope: reviewed?.scope, reviewedLevel: reviewed?.level };
  }
  const { quoteText, translationKo } = entry.statement;
  return { original: quoteText || '', translation: translationKo?.status === 'reviewed' ? translationKo.text : '' };
}

function Source({ s }: { s: any }) {
  const e = statementSource(s);
  if (!e?.url) return null;
  const sourceName = e.sourceName || tr('출처', 'Source');
  const action = s.kind === 'video_quote' ? tr('영상 보기', 'Watch video')
    : s.kind === 'reported_headline' ? tr('보도 보기', 'View report') : tr('원문 보기', 'View original');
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

function Body({ s, basis }: { s: any; basis?: Assessment['basis'] }) {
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
  const reviewed = !english ? reviewedCollectedOutlook(s) : undefined;
  const editorial = reviewed?.basis.translation || (curatedPost ? (english ? curatedPost.en : curatedPost.ko) : '');
  const summary = editorial || (!english ? s.curatedSummaryKo?.trim() || displaySummary(s)?.summary || saved : '');
  const body = english ? original : display.text;
  const excerpt = shortExcerpt(body);
  const useEvidenceTranslation = Boolean(basis?.translation && (!english || !basis.original));
  const evidence = useEvidenceTranslation ? basis?.translation : basis?.original;
  const fallbackSummary = !evidence && !summary && !excerpt ? String(s.summaryKo || '').trim() : '';
  const text = evidence || summary || excerpt || fallbackSummary;
  const showExcerpt = !summary && excerpt !== body.trim();
  const noSource = !statementSource(s);
  const showStoredText = noSource && original && (original.trim() !== text || showExcerpt);
  const lang = evidence ? (useEvidenceTranslation ? 'ko' : s.quoteLanguage || 'en')
    : fallbackSummary ? 'ko' : english || (!summary && display.kind === 'original') ? (s.quoteLanguage || 'en') : 'ko';
  return <>
    {text && <p className="tl-text" lang={lang}>
      {evidence && <span className="tl-muted">{s.kind === 'reported_headline'
        ? tr('판단 근거 · 보도 제목', 'Assessment basis · Reported headline') : tr('판단 근거', 'Assessment basis')} </span>}{text}
    </p>}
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
const outlookDirections = [['부정', 'Negative'], ['중립·신중', 'Neutral / cautious'], ['긍정', 'Positive']] as const;

function StatementHistoryEntry({ statement, dateBasis, assessment, showBasis, focusId }: {
  statement: CeoStatement;
  dateBasis: ReturnType<typeof effectiveDate>;
  assessment?: ConfirmedOutlook;
  showBasis?: boolean;
  focusId?: string;
}) {
  const { lang } = useLang();
  return <HistoryEntry date={dateBasis.value} dateLabel={fmt(dateBasis.value)} focusId={focusId}
    dateBasis={lang === 'en' ? DATE_BASIS_EN[dateBasis.basis] || dateBasis.label : dateBasis.label}
    source={<Source s={statement}/>}>
    {assessment && <StatementAssessment assessment={assessment}/>}
    <Body s={statement} basis={showBasis ? assessment?.basis : undefined}/>
  </HistoryEntry>;
}

function OutlookHistoryEntry({ row, latest, onVideoClick, focusId }: {
  row: OutlookEntry;
  latest?: OutlookEntry;
  onVideoClick?: MouseEventHandler<HTMLAnchorElement>;
  focusId?: string;
}) {
  const { entry, assessment } = row;
  if ('sourced' in entry) return <SourcedInvestorEntry entry={entry.sourced} focusId={focusId}
    assessment={<StatementAssessment assessment={assessment}/>} videoId={entry.creatorVideoId} onVideoClick={onVideoClick}/>;
  return <StatementHistoryEntry statement={entry.statement} dateBasis={entry.dateBasis} focusId={focusId}
    assessment={assessment} showBasis={row === latest}/>;
}

function TimelineList({ entries, latest, onVideoClick, target }: {
  entries: OutlookEntry[];
  latest?: OutlookEntry;
  onVideoClick?: MouseEventHandler<HTMLAnchorElement>;
  target?: { key: string; focusId: string };
}) {
  const { t } = useLang();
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

  if (!entries.length) return null;
  return <>
    <HistoryPanel title={t('전망 발언', 'Outlook statements')}>
      {entries.slice(0, limit).map(row => <OutlookHistoryEntry key={row.entry.key} row={row} latest={latest}
        onVideoClick={onVideoClick} focusId={row.entry.key === target?.key ? target.focusId : undefined}/>)}
    </HistoryPanel>
    {limit < entries.length && <button ref={more} type="button" className="tl-more tl-pick"
      onClick={() => setLimit(previous => previous + PAGE_SIZE)}>
      {t('이전 전망 더 보기', 'Show older outlooks')}
    </button>}
  </>;
}

function StatementAssessment({ assessment }: { assessment: ConfirmedOutlook }) {
  const { t } = useLang();
  const { level, scope } = assessment;
  const [ko, en] = outlookDirections[Math.sign(level) + 1];
  return <div className="tl-assessment">
    <strong data-direction={Math.sign(level)}>{t(ko, en)}</strong>
    <span>{t(...scope)}</span>
  </div>;
}

function LatestOutlook({ row }: { row?: OutlookEntry }) {
  const { t } = useLang();
  const title = t('최근 전망', 'Latest outlook');
  if (!row) return <section aria-label={title} className="tl-card tl-latest">
    <h2>{title}</h2>
    <p className="tl-muted">{t('날짜가 확인된 전망이 없습니다.', 'No dated outlook is available.')}</p>
  </section>;

  const { level, scope } = row.assessment;
  const [directionKo, directionEn] = outlookDirections[Math.sign(level) + 1];
  return <section aria-label={title} className="tl-card tl-latest">
    <h2>{title}</h2>
    <div className="tl-outlook-meter">
      <div className="tl-outlook-track" role="meter" aria-label={t(...scope)} aria-valuemin={-2} aria-valuemax={2}
        aria-valuenow={level} aria-valuetext={t(directionKo, directionEn)}>
        <span className="tl-outlook-marker" aria-hidden="true" style={{ left: `${(level + 2) * 25}%` }}/>
      </div>
      <div className="tl-outlook-scale" aria-hidden="true">
        {outlookDirections.map(([ko, en]) => <span key={en}>{t(ko, en)}</span>)}
      </div>
    </div>
  </section>;
}

export function CeoTimeline({
  dataset, onVideoClick, selectedId, onSelect, businessLeadersOnly = false, preferredStatementId, preferredOutlookKey,
}: {
  dataset: CeoDataset;
  onVideoClick?: MouseEventHandler<HTMLAnchorElement>;
  selectedId?: string;
  onSelect?: (personId: string) => void;
  businessLeadersOnly?: boolean;
  preferredStatementId?: string;
  preferredOutlookKey?: string;
}) {
  const { t, lang } = useLang();
  const [localSelectedId, setLocalSelectedId] = useState('');
  const [profilePersonId, setProfilePersonId] = useState('');
  const { people, outlookByPerson } = useMemo(() => {
    const profiles = new Map((dataset.persons || []).map(person => [person.personId, person]));
    const peopleById = new Map<string, { name: string; companies: Set<string> }>();
    for (const role of dataset.roles || []) {
      const profile = profiles.get(role.personId);
      if (businessLeadersOnly && (role.personId === 'donald-trump' || profile?.isExample)) continue;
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
    if (!businessLeadersOnly) {
      for (const [personId, channel] of creatorProfiles) {
        peopleById.set(personId, { name: t(channel.name, channel.nameEn), companies: new Set(['YouTube']) });
      }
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
          add({ key: archivedOutlookKey(personId, entry), personId, date: entry.date, creatorVideoId: entry.videoId,
            sourced: { ...entry, source: 'YouTube' } });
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
        add({ key: archivedOutlookKey(personId, entry), personId, date: entry.date, sourced: entry });
      }
    }
    for (const statement of dataset.statements || []) {
      const { personId } = statement;
      if (!peopleById.has(personId) || !isComparableClaim(statement) || isSupersededCollectedOutlook(statement)) continue;
      if (sourcedByPerson.get(personId)?.some(entry => matchesSourcedEntry(statement, entry))) continue;
      const dateBasis = effectiveDate(statement);
      const publishedAt = dateBasis.basis === 'spoken' ? null : statementSource(statement)?.articlePublishedAt;
      add({ key: `${personId}:${statement.statementId}`, personId, date: dateBasis.value, publishedAt, statement, dateBasis });
    }
    const rank = (personId: string) => creatorProfiles.has(personId) ? 3 : personId === 'donald-trump' ? 2 : financePeople.has(personId) ? 1 : 0;
    const outlookByPerson = new Map<string, OutlookEntry[]>();
    const visibleUpdates: Parameters<typeof sortPeopleByLatestOutlookUpdate>[1] = [];
    for (const entry of sortStatementTimeline([...entries.values()])) {
      const reviewed = 'statement' in entry ? reviewedCollectedOutlook(entry.statement) : undefined;
      const assessment = reviewed ?? assessStatementStance(stanceEvidenceFor(entry));
      if (assessment.level === null || !assessment.scope) continue;
      const personOutlooks = outlookByPerson.get(entry.personId) ?? [];
      personOutlooks.push({entry, assessment: {...assessment, level: assessment.level, scope: assessment.scope}});
      outlookByPerson.set(entry.personId, personOutlooks);
      visibleUpdates.push({personId: entry.personId, date: entry.date, publishedAt: entry.publishedAt,
        firstVerifiedAt: 'statement' in entry ? entry.statement.verification?.firstVerifiedAt : undefined});
    }
    const fallbackOrder = [...peopleById].map(([id, person]) => ({
        id, name: person.name, company: [...person.companies].join('·'), hasStatements: outlookByPerson.has(id),
        hasProfile: !creatorProfiles.has(id),
      })).sort((a, b) => rank(a.id) - rank(b.id) || (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
    return { people: sortPeopleByLatestOutlookUpdate(fallbackOrder, visibleUpdates), outlookByPerson };
  }, [dataset, lang, t, businessLeadersOnly]);
  const selected = people.find(person => person.id === (selectedId ?? localSelectedId))
    ?? people.find(person => person.hasStatements)
    ?? people[0];
  const scopeKey = selected?.id ?? '';
  const profilePerson = people.find(person => person.id === profilePersonId && person.hasProfile);
  const entries = outlookByPerson.get(scopeKey) ?? [];
  const latest = entries.find(({ entry }) => entry.date);
  const preferredStatement = preferredStatementId ? dataset.statements.find(statement =>
    statement.personId === scopeKey && statement.statementId === preferredStatementId && !statement.isExample && statementSource(statement)
  ) : undefined;
  const preferredKey = preferredStatement ? `${scopeKey}:${preferredStatement.statementId}` : preferredOutlookKey;
  const featuredIndex = preferredKey ? entries.findIndex(({ entry }) => entry.key === preferredKey) : -1;
  const matchedOutlook = entries[featuredIndex];
  const showMatchedResult = featuredIndex >= PAGE_SIZE || (!!preferredStatement && !matchedOutlook);
  const targetId = preferredStatement ? `ceo-statement-${preferredStatement.statementId}`
    : matchedOutlook ? `ceo-outlook-${encodeURIComponent(matchedOutlook.entry.key)}` : undefined;

  useEffect(() => {
    if (!targetId) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      target?.scrollIntoView({block: 'center'});
      target?.focus({preventScroll: true});
    });
    return () => cancelAnimationFrame(frame);
  }, [targetId, showMatchedResult]);

  return <section className="ceo-tl">
    <CeoPersonPicker people={people} selected={scopeKey} onSelect={onSelect ?? setLocalSelectedId} onOpenProfile={setProfilePersonId}/>
    <LatestOutlook row={latest}/>
    {profilePerson && <CeoProfileDialog person={profilePerson} onClose={() => setProfilePersonId('')}/>}
    {showMatchedResult && <HistoryPanel title={t('검색한 발언', 'Matched statement')}>
      {matchedOutlook ? <OutlookHistoryEntry row={matchedOutlook} latest={latest} onVideoClick={onVideoClick} focusId={targetId}/>
        : preferredStatement && <StatementHistoryEntry statement={preferredStatement}
          dateBasis={effectiveDate(preferredStatement)} focusId={targetId}/>}
    </HistoryPanel>}
    <TimelineList key={scopeKey}
      entries={showMatchedResult && matchedOutlook ? entries.filter(row => row !== matchedOutlook) : entries}
      latest={latest} onVideoClick={onVideoClick}
      target={!showMatchedResult && matchedOutlook && targetId ? {key: matchedOutlook.entry.key, focusId: targetId} : undefined}/>
  </section>;
}

import { DetailDialog } from '../../DetailDialog';
import { CeoProfileDialog } from './CeoProfileDialog';
import { investorProfiles, reviewedStanceForEntry, stanceHistoryEntry } from './InvestorHistory';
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
import { useLang, tr } from '../../../i18n';
import { assessStatementStance, sortStatementTimeline, sortPeopleByLatestOutlookUpdate } from './statementStance.mjs';
import { creatorTimelines, type VideoFeed } from './videoOutlookFeed';
import { statementOutlook } from './statementOutlook';
import { reviewedCollectedOutlook, isSupersededCollectedOutlook } from './collectedOutlookReviews';

type TimelineEntry = { key: string; personId: string; date: string | null; publishedAt?: string | null } & (
  | { statement: CeoStatement; dateBasis: ReturnType<typeof effectiveDate> }
  | { sourced: InvestorEntry & { hideHeadline?: boolean }; creatorVideoId?: string; topicIndex?: number }
);
type Assessment = ReturnType<typeof assessStatementStance>;
type ConfirmedOutlook = Assessment & { level: NonNullable<Assessment['level']>; scope: NonNullable<Assessment['scope']> };
type OutlookEntry = { entry: TimelineEntry; assessment: ConfirmedOutlook };
export type NewsStatementEntry = { entry: TimelineEntry; assessment?: ConfirmedOutlook };
type OpenNewsStatement = (personId: string, statementId?: string, outlookKey?: string) => void;
type PublishedStatement = CeoStatement & { curatedSummaryKo?: string; relatedHeadlines?: string[] };

const fmt = (d: string | null) => (d ? d.replace(/-/g, '.') : tr('날짜 미확인', 'Date unconfirmed'));
const DATE_BASIS_EN: Record<string, string> = { posted: 'Interview published · recording date unknown', spoken: 'Spoken', released: 'Press release', written: 'Posted', reported: 'Reported', video: 'Video posted', unknown: 'Date unconfirmed' };

function statementSource(s: any) {
  return s?.evidence?.find((item: { url?: string }) => /^https?:\/\//i.test(item?.url ?? ''));
}

function stanceEvidenceFor(entry: Extract<TimelineEntry, { sourced: InvestorEntry }>) {
  const reviewed = reviewedStanceForEntry(entry.personId, entry.sourced);
  return { original: entry.sourced.text[1], translation: entry.sourced.text[0], scope: reviewed?.scope, reviewedLevel: reviewed?.level };
}

// The feed and the outlook timeline share the verdict for this exact entry.
// Never carry a person's latest outlook over to an unrelated statement.
function entryOutlook(entry: TimelineEntry): ConfirmedOutlook | undefined {
  const assessment = 'statement' in entry ? statementOutlook(entry.statement)
    : entry.creatorVideoId ? entry.sourced.reviewedStance : assessStatementStance(stanceEvidenceFor(entry));
  if (!assessment || assessment.level == null || !assessment.scope) return;
  return { ...assessment, level: assessment.level, scope: assessment.scope };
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
    personId: 'bill-ackman', sourceUrl: 'https://x.com/BillAckman/status/2132179476377129026',
    ko: '빌 애크먼은 개인과 기업이 뉴욕을 떠나는 현상이 뉴욕에 실질적인 위험이 된다고 봤습니다.',
    en: 'Ackman warned that people and businesses leaving New York pose a real risk there.',
  },
  {
    personId: 'ray-dalio', matches: /(?:Thanksgiving|추수감사절)[\s\S]*(?:meaningful|의미 있는)/i,
    ko: '달리오는 추수감사절을 맞아 가족, 친구, 공동체에 감사를 전했습니다. 갈등이 있더라도 서로를 대하는 방식이 중요하다고 강조했습니다.',
    en: 'In a Thanksgiving message, Dalio expressed gratitude for family, friends, and community. He emphasized the importance of how people treat one another amid conflict.',
  },
];

function shortExcerpt(text: string) {
  const normalized = text.replace(/https?:\/\/\S+/gu, '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= 155) return normalized;
  const opening = normalized.slice(0, 155);
  const sentenceEnd = opening.search(/[.!?。！？](?=\s|$)/u);
  if (sentenceEnd >= 55) return opening.slice(0, sentenceEnd + 1);
  const wordEnd = opening.lastIndexOf(' ');
  return `${opening.slice(0, wordEnd >= 110 ? wordEnd : opening.length)}…`;
}

function statementCopy(s: PublishedStatement, english: boolean) {
  const original = String(s.quoteText || '');
  const display = displayText(s);
  const sourceUrl = statementSource(s)?.url;
  const curatedPost = String(s.kind) === 'social_post' && reviewedPostSummaries.find(item => {
    if (item.personId !== s.personId) return false;
    if (item.sourceUrl) return item.sourceUrl === sourceUrl;
    return item.matches?.test(original) || item.matches?.test(display.text);
  });
  const saved = s.koSummary?.status === 'ready' && typeof s.koSummary.summary === 'string' ? s.koSummary.summary.trim() : '';
  const reviewed = !english ? reviewedCollectedOutlook(s) : undefined;
  const editorial = reviewed?.basis.translation || (curatedPost ? (english ? curatedPost.en : curatedPost.ko) : '');
  const summary = editorial || (!english ? s.curatedSummaryKo?.trim() || displaySummary(s)?.summary || saved : '');
  const body = (english ? original : display.text).trim();
  const originalLanguage = s.quoteLanguage || 'en';
  const bodyLanguage = english || display.kind === 'original' ? originalLanguage : 'ko';
  const fallback = String(s.summaryKo || '').trim();
  const preferOriginal = editorial && display.kind === 'ai_translation' && original.trim();
  const detail = preferOriginal || (display.kind !== 'ai_title' ? body : '');
  return {
    original: original.trim(), originalLanguage,
    savedSummary: summary,
    summary: summary || body || fallback, summaryLanguage: summary ? (english ? 'en' : 'ko') : body ? bodyLanguage : 'ko',
    detail: detail || summary || body || fallback,
    detailLanguage: preferOriginal ? originalLanguage : detail ? bodyLanguage : summary ? (english ? 'en' : 'ko') : body ? bodyLanguage : 'ko',
  };
}

const financePeople = new Set(['bill-ackman', 'ray-dalio', druckenmillerPersonId, ...Object.keys(investorProfiles), leopoldProfile.id]);
const PAGE_SIZE = 40;
const outlookDirections = [['부정', 'Negative'], ['중립', 'Neutral'], ['긍정', 'Positive']] as const;

function StatementHistoryEntry({ statement, dateBasis, assessment, focusId, onOpen }: {
  statement: CeoStatement;
  dateBasis: ReturnType<typeof effectiveDate>;
  assessment?: ConfirmedOutlook;
  focusId?: string;
  onOpen?: () => void;
}) {
  const { lang, t } = useLang();
  const copy = statementCopy(statement, lang === 'en');
  const useTranslatedBasis = Boolean(assessment?.basis?.translation && (lang === 'ko' || !assessment?.basis?.original));
  const excerpt = useTranslatedBasis ? assessment?.basis?.translation : assessment?.basis?.original;
  const text = excerpt || copy.savedSummary || copy.summary;
  const textLanguage = excerpt ? (useTranslatedBasis ? 'ko' : copy.originalLanguage) : copy.summaryLanguage;
  return <HistoryEntry date={dateBasis.value} dateLabel={fmt(dateBasis.value)} focusId={focusId}
    publicationLabel={dateBasis.basis === 'video' ? t('영상 공개일', 'Video published') : undefined}
    dateBasis={lang === 'en' ? DATE_BASIS_EN[dateBasis.basis] || dateBasis.label : dateBasis.label}
    openDetails={onOpen && {label: t('뉴스피드에서 발언 보기', 'View statement in news feed'), onClick: onOpen}}>
    {assessment && <StatementAssessment assessment={assessment} destination={onOpen && t('뉴스 피드', 'News')}/>}
    {text && <p className="tl-text" lang={textLanguage}>{shortExcerpt(text)}</p>}
  </HistoryEntry>;
}

function OutlookHistoryEntry({ row, onVideoClick, onOpenNewsStatement, focusId }: {
  row: OutlookEntry;
  onVideoClick?: MouseEventHandler<HTMLAnchorElement>;
  onOpenNewsStatement?: OpenNewsStatement;
  focusId?: string;
}) {
  const { t } = useLang();
  const { entry, assessment } = row;
  if ('sourced' in entry) {
    const video = entry.creatorVideoId;
    const topicHash = entry.topicIndex === undefined ? '' : `#topic-${video}-${entry.topicIndex}`;
    const news = !video && onOpenNewsStatement && /^https?:\/\//i.test(entry.sourced.url);
    return <HistoryEntry date={entry.date} dateLabel={fmt(entry.date)} focusId={focusId}
      summaryLink={video ? { href: `/?video=${video}${topicHash}`, onClick: onVideoClick } : undefined}
      openDetails={news ? {
        label: t('뉴스피드에서 발언 보기', 'View statement in news feed'),
        onClick: () => onOpenNewsStatement(entry.personId, undefined, entry.key),
      } : undefined}>
      <StatementAssessment assessment={assessment}
        destination={video ? t('유튜브 요약', 'YouTube') : news ? t('뉴스 피드', 'News') : undefined}/>
      <p className="tl-text">{entry.topicIndex !== undefined ? t(...entry.sourced.text) : shortExcerpt(t(...entry.sourced.text))}</p>
    </HistoryEntry>;
  }
  return <StatementHistoryEntry statement={entry.statement} dateBasis={entry.dateBasis} focusId={focusId}
    assessment={assessment} onOpen={onOpenNewsStatement && statementSource(entry.statement)
      ? () => onOpenNewsStatement(entry.personId, entry.statement.statementId)
      : undefined}/>;
}

function TimelineList({ entries, onVideoClick, onOpenNewsStatement, target }: {
  entries: OutlookEntry[];
  onVideoClick?: MouseEventHandler<HTMLAnchorElement>;
  onOpenNewsStatement?: OpenNewsStatement;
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
      {entries.slice(0, limit).map(row => <OutlookHistoryEntry key={row.entry.key} row={row}
        onVideoClick={onVideoClick} onOpenNewsStatement={onOpenNewsStatement}
        focusId={row.entry.key === target?.key ? target.focusId : undefined}/>)}
    </HistoryPanel>
    {limit < entries.length && <button ref={more} type="button" className="tl-more tl-pick"
      onClick={() => setLimit(previous => previous + PAGE_SIZE)}>
      {t('이전 전망 더 보기', 'Show older outlooks')}
    </button>}
  </>;
}

function StatementAssessment({ assessment, destination }: { assessment: ConfirmedOutlook; destination?: string }) {
  const { t } = useLang();
  const { level, scope } = assessment;
  const [ko, en] = outlookDirections[Math.sign(level) + 1];
  return <div className="tl-assessment">
    <strong data-direction={Math.sign(level)}>{t(ko, en)}</strong>
    <span className="min-w-0 flex-1">{t(...scope)}</span>
    {destination && <span className="whitespace-nowrap text-cyan-300">{destination} <span aria-hidden="true">›</span></span>}
  </div>;
}

function LatestOutlook({ row, newsCount, onOpenNews }: {
  row?: OutlookEntry;
  newsCount: number;
  onOpenNews?: () => void;
}) {
  const { t } = useLang();
  const title = t('최근 전망', 'Latest outlook');
  if (!row) return <section aria-label={title} className="tl-card tl-latest">
    <h2>{title}</h2>
    <p className="tl-muted">{t('날짜가 확인된 전망이 없습니다.', 'No dated outlook is available.')}</p>
    {newsCount > 0 && onOpenNews && <button type="button" className="min-h-11 text-sm text-cyan-300 hover:underline" onClick={onOpenNews}>
      {t(`뉴스 피드에서 자료 ${newsCount}건 보기`, `View ${newsCount} ${newsCount === 1 ? 'record' : 'records'} in News feed`)} <span aria-hidden="true">›</span>
    </button>}
  </section>;

  const { level, scope } = row.assessment;
  const [directionKo, directionEn] = outlookDirections[Math.sign(level) + 1];
  return <section aria-label={title} className="tl-card tl-latest">
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2>{title}</h2>
      <span className="text-sm text-slate-300">{t(...scope)}</span>
      <span className="ml-auto text-xs tabular-nums text-slate-400">{'dateBasis' in row.entry && row.entry.dateBasis?.basis === 'video' && t('영상 공개일 ', 'Video published ')}{fmt(row.entry.date)}</span>
    </div>
    <div className="tl-outlook-meter">
      <div className="tl-outlook-track" role="meter" aria-label={t(...scope)} aria-valuemin={-2} aria-valuemax={2}
        aria-valuenow={level} aria-valuetext={t(directionKo, directionEn)}>
        <span className="tl-outlook-marker" aria-hidden="true" style={{ left: `${(level + 2) * 25}%` }}/>
      </div>
      <div className="tl-outlook-scale" aria-hidden="true">
        {outlookDirections.map(([ko, en]) => <span key={en} className={en === directionEn ? 'font-semibold text-white' : undefined}>{t(ko, en)}</span>)}
      </div>
    </div>
  </section>;
}

export function useCeoTimeline(dataset: CeoDataset | null, videoFeed?: VideoFeed) {
  const { t, lang } = useLang();
  return useMemo(() => {
    const profiles = new Map((dataset?.persons ?? []).map(person => [person.personId, person]));
    const peopleById = new Map<string, { name: string; companies: Set<string> }>();
    for (const role of dataset?.roles ?? []) {
      const profile = profiles.get(role.personId);
      if (profile?.isExample) continue;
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
    const creatorProfiles = creatorTimelines(videoFeed);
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
        for (const entry of creator.entries) {
          add({ key: archivedOutlookKey(personId, entry), personId, date: entry.date, creatorVideoId: entry.videoId,
            publishedAt: entry.publishedAt, topicIndex: entry.topicIndex, sourced: entry });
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
    for (const statement of dataset?.statements ?? []) {
      const { personId } = statement;
      if (!peopleById.has(personId) || statement.isExample || isSupersededCollectedOutlook(statement)) continue;
      if (statement.sourceType !== 'founder_archive' && !isComparableClaim(statement)) continue;
      if (sourcedByPerson.get(personId)?.some(entry => matchesSourcedEntry(statement, entry))) continue;
      const dateBasis = effectiveDate(statement);
      const publishedAt = dateBasis.basis === 'spoken' ? null : statementSource(statement)?.articlePublishedAt;
      add({ key: `${personId}:${statement.statementId}`, personId, date: dateBasis.value, publishedAt, statement, dateBasis });
    }
    const rank = (personId: string) => creatorProfiles.has(personId) ? 3 : personId === 'donald-trump' ? 2 : financePeople.has(personId) ? 1 : 0;
    const outlookByPerson = new Map<string, OutlookEntry[]>();
    const newsByPerson = new Map<string, NewsStatementEntry[]>();
    const visibleUpdates: Parameters<typeof sortPeopleByLatestOutlookUpdate>[1] = [];
    for (const entry of sortStatementTimeline([...entries.values()])) {
      const assessment = entryOutlook(entry);
      if ('sourced' in entry ? /^https?:\/\//i.test(entry.sourced.url) : statementSource(entry.statement)) {
        const personNews = newsByPerson.get(entry.personId) ?? [];
        personNews.push({entry, assessment});
        newsByPerson.set(entry.personId, personNews);
      }
      if (!assessment) continue;
      const personOutlooks = outlookByPerson.get(entry.personId) ?? [];
      personOutlooks.push({entry, assessment});
      outlookByPerson.set(entry.personId, personOutlooks);
      visibleUpdates.push({personId: entry.personId, date: entry.date, publishedAt: entry.publishedAt,
        firstVerifiedAt: 'statement' in entry ? entry.statement.verification?.firstVerifiedAt : undefined});
    }
    const fallbackOrder = [...peopleById].map(([id, person]) => ({
        id, name: person.name, company: [...person.companies].join('·'), hasStatements: outlookByPerson.has(id),
        hasProfile: !creatorProfiles.has(id),
        isBusinessLeader: rank(id) <= 1 && !profiles.get(id)?.isExample,
      })).sort((a, b) => rank(a.id) - rank(b.id) || (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
    return { people: sortPeopleByLatestOutlookUpdate(fallbackOrder, visibleUpdates), outlookByPerson, newsByPerson };
  }, [dataset, lang, t, videoFeed]);
}

export function findCeoNewsStatement(dataset: CeoDataset | null, personId: string, statementId: string): NewsStatementEntry | undefined {
  const statement = dataset?.statements.find(item =>
    item.personId === personId && item.statementId === statementId && !item.isExample && statementSource(item));
  if (!statement) return undefined;
  const dateBasis = effectiveDate(statement);
  const entry = {key: `${personId}:${statementId}`, personId, date: dateBasis.value, dateBasis, statement,
    publishedAt: dateBasis.basis === 'spoken' ? null : statementSource(statement)?.articlePublishedAt};
  return {entry, assessment: entryOutlook(entry)};
}

export function statementPreview({ entry, assessment }: NewsStatementEntry, english: boolean) {
  const direction = assessment && Math.sign(assessment.level);
  const badge = assessment && {
    label: outlookDirections[direction + 1][english ? 1 : 0],
    direction, scope: assessment.scope[english ? 1 : 0],
  };
  if ('sourced' in entry) {
    const body = tr(...entry.sourced.text);
    return entry.sourced.hideHeadline ? { badge, title: shortExcerpt(body) }
      : { badge, title: tr(...entry.sourced.headline), summary: body };
  }
  const copy = statementCopy(entry.statement, english);
  return { badge, title: shortExcerpt(copy.summary) || tr('발언 보기', 'View statement') };
}

export function CeoNewsStatement({ row, personName, onClose }: {
  row: NewsStatementEntry;
  personName: string;
  onClose: () => void;
}) {
  const { t, lang } = useLang();
  const { entry } = row;
  const assessment = row.assessment && <StatementAssessment assessment={row.assessment}/>;
  if ('sourced' in entry) {
    const { sourced } = entry;
    return <DetailDialog source={personName} date={entry.date} onClose={onClose}
      title={sourced.hideHeadline ? t('발언 내용', 'Statement') : t(...sourced.headline)}
      href={sourced.url}>
      {assessment}
      <p className="whitespace-pre-wrap">{t(...sourced.text)}</p>
    </DetailDialog>;
  }

  const statement: PublishedStatement = entry.statement;
  const copy = statementCopy(statement, lang === 'en');
  const showOriginal = copy.original && copy.original !== copy.summary;
  const kind = String(statement.kind);
  const heading = kind === 'reported_headline' ? t('보도 제목', 'Reported headline')
    : kind === 'reported_excerpt' ? t('기사에 인용된 발언', 'Excerpt reported in the article')
    : kind === 'social_post' ? t('게시글', 'Post')
    : kind === 'video_quote' ? t('영상 속 발언', 'Video excerpt') : t('발언 내용', 'Statement');
  const hasSummary = copy.summary && copy.summary !== copy.detail;
  const useSummaryTitle = hasSummary && copy.summary.length <= 100;
  const firstSentence = copy.detail.match(/^.{12,85}?[.!?。！？](?=\s)/u)?.[0];
  const archive = statement.sourceType === 'founder_archive';
  const splitTitle = !archive && copy.detailLanguage === 'ko' && !hasSummary && firstSentence && copy.detail.length > firstSentence.length + 12 ? firstSentence : '';
  const source = statementSource(statement);
  const title = useSummaryTitle ? copy.summary : splitTitle || [source?.sourceName, heading].filter(Boolean).join(' · ');
  const disclosure = kind === 'disclosure';
  const datePrefix = disclosure ? t('공시일 ', 'Filed ') : t('게시일 ', 'Published ');
  const posted = (entry.dateBasis ?? effectiveDate(statement)).basis === 'video' && entry.date
    ? t('영상 공개일 ', 'Video published ') + fmt(entry.date) + t(' · 발언일 미상', ' · Recording date unknown')
    : archive && entry.date ? datePrefix + entry.date.replace(/-/g, '.') : undefined;
  const archiveTitle = disclosure ? t('지분 공시', 'Ownership filing') : t('보도 요약', 'Report summary');
  return <DetailDialog source={personName} date={entry.date} dateLabel={posted} title={archive && !copy.original
    ? [source?.sourceName, archiveTitle].filter(Boolean).join(' · ') : title}
    onClose={onClose} href={source?.url}>
    {assessment}
    {hasSummary && !useSummaryTitle && <p lang={copy.summaryLanguage}>{copy.summary}</p>}
    {(!showOriginal || copy.detail !== copy.original) &&
      <p lang={copy.detailLanguage} className="whitespace-pre-wrap">{copy.detail.slice(splitTitle.length).trimStart()}</p>}
    {showOriginal && <section>
      <h3>{t('원문 발췌', 'Original excerpt')}</h3>
      <blockquote lang={copy.originalLanguage} className="whitespace-pre-wrap border-l-2 border-slate-700 pl-3">{copy.original}</blockquote>
    </section>}
    {Array.isArray(statement.relatedHeadlines) && statement.relatedHeadlines.length > 0 && <details>
      <summary>{t('함께 보도된 제목', 'Related headlines')}</summary>
      <ul className="list-disc space-y-1 pl-5">{statement.relatedHeadlines.map(headline => <li key={headline} lang="en">{headline}</li>)}</ul>
    </details>}
  </DetailDialog>;
}

export function CeoTimeline({
  dataset, videoFeed, onVideoClick, onOpenNewsStatement, selectedId, onSelect, preferredStatementId, preferredOutlookKey,
}: {
  dataset: CeoDataset;
  videoFeed?: VideoFeed;
  onVideoClick?: MouseEventHandler<HTMLAnchorElement>;
  onOpenNewsStatement?: OpenNewsStatement;
  selectedId?: string;
  onSelect?: (personId: string) => void;
  preferredStatementId?: string;
  preferredOutlookKey?: string;
}) {
  const { t } = useLang();
  const [localSelectedId, setLocalSelectedId] = useState('');
  const [profilePersonId, setProfilePersonId] = useState('');
  // The active roster is independent of whether a source supports a forecast.
  const { people, outlookByPerson, newsByPerson } = useCeoTimeline(dataset, videoFeed);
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
    <LatestOutlook row={latest} newsCount={newsByPerson.get(scopeKey)?.length ?? 0}
      onOpenNews={selected?.hasProfile && onOpenNewsStatement ? () => onOpenNewsStatement(scopeKey) : undefined}/>
    {profilePerson && <CeoProfileDialog person={profilePerson} onClose={() => setProfilePersonId('')}/>}
    {showMatchedResult && <HistoryPanel title={t('검색한 발언', 'Matched statement')}>
      {matchedOutlook ? <OutlookHistoryEntry row={matchedOutlook} onVideoClick={onVideoClick}
        onOpenNewsStatement={onOpenNewsStatement} focusId={targetId}/>
        : preferredStatement && <StatementHistoryEntry statement={preferredStatement}
          dateBasis={effectiveDate(preferredStatement)} focusId={targetId} onOpen={onOpenNewsStatement
            ? () => onOpenNewsStatement(scopeKey, preferredStatement.statementId)
            : undefined}/>}
    </HistoryPanel>}
    <TimelineList key={scopeKey}
      entries={showMatchedResult && matchedOutlook ? entries.filter(row => row !== matchedOutlook) : entries}
      onVideoClick={onVideoClick} onOpenNewsStatement={onOpenNewsStatement}
      target={!showMatchedResult && matchedOutlook && targetId ? {key: matchedOutlook.entry.key, focusId: targetId} : undefined}/>
  </section>;
}

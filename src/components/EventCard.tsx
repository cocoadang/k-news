import React from 'react';
import { ChevronRight } from 'lucide-react';
import { NewsEvent } from '../types';
import { useLang } from '../i18n';
import { newsArticle, newsCompanyDisplayName, newsSummaryPoints } from '../newsFeed';
import { groupImpactReasons, newsCompanyImpacts, newsEvaluationStatus } from '../newsImpact';
import { newsCompanyMatchesText } from '../../shared/marketCapCompanies';

interface EventCardProps {
  event: NewsEvent;
  onOpenDetail: (event: NewsEvent) => void;
}

export function getEventBadgeInfo(stars: number, status?: string): {
  type: 'failed' | 'skipped' | 'pending' | 'unrated' | 'rated';
  label: string;
  starsText?: string;
} {
  // Badges 상태 우선순위: failed -> 분석실패, skipped -> 분석제외, pending -> 분석대기
  if (status === 'failed') {
    return { type: 'failed', label: '분석 실패' };
  }
  if (status === 'skipped') {
    return { type: 'skipped', label: '분석 제외' };
  }
  if (status === 'pending') {
    return { type: 'pending', label: '분석 대기' };
  }
  // completed 0은 미평가/점수없음이지 pending 아님
  if (stars === 0) {
    return { type: 'unrated', label: '미평가 (0★)' };
  }
  if (stars === 5) {
    return { type: 'rated', label: '★★★★★', starsText: '★★★★★' };
  }
  if (stars === 4) {
    return { type: 'rated', label: '★★★★☆', starsText: '★★★★☆' };
  }
  if (stars === 3) {
    return { type: 'rated', label: '★★★☆☆', starsText: '★★★☆☆' };
  }
  if (stars === 2) {
    return { type: 'rated', label: '★★☆☆☆', starsText: '★★☆☆☆' };
  }
  return { type: 'rated', label: '★☆☆☆☆', starsText: '★☆☆☆☆' };
}

export const EventCard: React.FC<EventCardProps> = ({ event, onOpenDetail }) => {
  const { lang } = useLang();
  const { title } = newsArticle(event, lang);
  const impacts = newsCompanyImpacts(event, lang);
  const companies = (event.relatedCompanies?.length ? event.relatedCompanies : event.companyImpacts?.map(impact => impact.companyName) || [])
    .filter(name => !impacts.some(row => row.companyName === name || newsCompanyMatchesText(row.companyId, name)))
    .slice(0, 3)
    .map(newsCompanyDisplayName)
    .join(' · ');
  const reasons = groupImpactReasons(impacts);
  const summary = reasons.size
    ? [...reasons].map(([text, rows]) => reasons.size === 1 ? text : rows.map(row => row.name).join(' · ') + ' — ' + text).join(' · ')
    : newsSummaryPoints(event)[0] || (event.analysisStatus === 'completed' ? event.whyItMatters : undefined);
  const status = impacts.length ? undefined : newsEvaluationStatus(event, lang);
  return <FeedCard label={companies} impacts={impacts} badge={status ? { label: status } : undefined}
    date={event.primarySource?.publishedAt} title={title} summary={summary} onClick={() => onOpenDetail(event)} />;
};

export const outlookDirections = [['부정', 'Negative'], ['중립', 'Neutral'], ['긍정', 'Positive']] as const;

export function outlookBadge(assessment: {level: number}, english: boolean) {
  const direction = Math.sign(assessment.level);
  return { direction, label: outlookDirections[direction + 1][english ? 1 : 0] };
}

const kst = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function CardDate({ value, dayOnly, basis }: { value?: string | number | null; dayOnly?: boolean; basis?: string }) {
  if (value == null || value === '') return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const day = dayOnly || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value));
  const formatted = kst.format(date);
  return <time className="shrink-0 text-xs font-normal tabular-nums text-slate-400"
    dateTime={day ? formatted.slice(0, 10) : date.toISOString()} title={basis || (day ? undefined : 'KST')}>
    {(day ? formatted.slice(0, 10) : formatted).replaceAll('-', '.')}
  </time>;
}

function Signal({ direction, children }: { direction?: number; children: string }) {
  return <strong data-direction={direction} className="inline-block rounded-md bg-slate-800 px-1.5 py-0.5 font-semibold text-slate-300
    data-[direction=1]:bg-emerald-950 data-[direction=1]:text-emerald-200
    data-[direction=-1]:bg-rose-950 data-[direction=-1]:text-rose-200">{children}</strong>;
}

export function FeedCard({ label, impacts = [], badge, title, summary, onClick, date, dayOnly, basis, link, action, summaryLang }: {
  label: string;
  impacts?: ReturnType<typeof newsCompanyImpacts>;
  badge?: { label: string; direction?: number; scope?: string };
  title: string;
  summary?: string;
  summaryLang?: string;
  date?: string | number | null;
  dayOnly?: boolean;
  basis?: string;
  action?: string;
  link?: { href: string; onClick?: React.MouseEventHandler<HTMLAnchorElement> };
  onClick?: () => void;
}) {
  const { t } = useLang();
  const accessibleLabel = [...impacts.map(row => row.name + ' ' + row.label), label, badge?.label, badge?.scope, title, action || t('자세히', 'Details')]
    .filter(Boolean).join(' · ');
  const className = 'group block w-full min-w-0 rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-left hover:border-cyan-800 focus-visible:outline-2 focus-visible:outline-cyan-400 sm:p-4';
  const content = <>
    <div className="mb-1.5 flex flex-wrap items-start justify-between gap-x-2 gap-y-1 text-xs font-semibold leading-5 text-cyan-300">
      <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 [overflow-wrap:anywhere]">
        {impacts.map(row => <span key={row.companyId} className="min-w-0">
          {row.name}{'\u00a0'}<Signal direction={row.impact === 'positive' ? 1 : row.impact === 'negative' ? -1 : 0}>{row.label}</Signal>
        </span>)}
        {label}
        {badge && <Signal direction={badge.direction}>{badge.label}</Signal>}
        {badge?.scope && <span className="font-normal text-slate-300">{badge.scope}</span>}
      </p>
      <CardDate value={date} dayOnly={dayOnly} basis={basis}/>
    </div>
    <div className="flex items-start justify-between gap-2">
      <h2 className="min-w-0 line-clamp-3 break-keep [overflow-wrap:anywhere] text-pretty text-base font-bold leading-snug text-white group-hover:text-cyan-200">{title}</h2>
      {(onClick || link) && <ChevronRight className="mt-0.5 size-4 shrink-0 text-cyan-300" aria-hidden="true"/>}
    </div>
    {summary && <span lang={summaryLang} className={onClick || link ? 'mt-1 line-clamp-2 break-keep [overflow-wrap:anywhere] text-sm leading-relaxed text-slate-300' : 'mt-1 block break-words text-sm leading-relaxed text-slate-300'}>{summary}</span>}
  </>;
  return <article className="min-w-0">
    {link ? <a {...link} className={className} aria-label={accessibleLabel}>{content}</a>
      : onClick ? <button type="button" aria-haspopup={action ? undefined : 'dialog'} className={className} aria-label={action || accessibleLabel} aria-description={action ? title : undefined} onClick={onClick}>{content}</button>
      : <div className={className}>{content}</div>}
  </article>;
}

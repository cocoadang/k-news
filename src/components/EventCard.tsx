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
    title={title} summary={summary} onClick={() => onOpenDetail(event)} />;
};

export function FeedCard({ label, impacts = [], badge, title, summary, onClick }: {
  label: string;
  impacts?: ReturnType<typeof newsCompanyImpacts>;
  badge?: { label: string; direction?: number; scope?: string };
  title: string;
  summary?: string;
  onClick: () => void;
}) {
  const { t } = useLang();
  const accessibleLabel = [...impacts.map(row => row.name + ' ' + row.label), label, badge?.label, badge?.scope, title, t('자세히', 'Details')]
    .filter(Boolean).join(' · ');
  return <article>
    <button type="button" aria-haspopup="dialog" onClick={onClick}
      className="group block w-full rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-left hover:border-cyan-800 focus-visible:outline-2 focus-visible:outline-cyan-400 sm:p-4"
      aria-label={accessibleLabel}>
      {(label || badge || impacts.length > 0) && <p className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-cyan-300">
        {impacts.map(row => <span key={row.companyId} className="min-w-0 break-words">
          {row.name} <span className={row.color}>{row.label}</span>
        </span>)}
        {label}
        {badge && <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-slate-300">
          <strong data-direction={badge.direction} className="rounded-md bg-slate-800 px-1.5 py-0.5 font-semibold
            data-[direction=1]:bg-emerald-950 data-[direction=1]:text-emerald-200
            data-[direction=-1]:bg-rose-950 data-[direction=-1]:text-rose-200">{badge.label}</strong>
          {badge.scope && <span className="break-words font-normal">{badge.scope}</span>}
        </span>}
      </p>}
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 line-clamp-3 break-words text-base font-bold leading-snug text-white group-hover:text-cyan-200">{title}</h2>
        <ChevronRight className="size-4 shrink-0 text-cyan-300" aria-hidden="true"/>
      </div>
      {summary && <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-300 sm:line-clamp-1">{summary}</p>}
    </button>
  </article>;
}

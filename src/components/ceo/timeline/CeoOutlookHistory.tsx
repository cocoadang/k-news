import { Fragment, useId, useState } from 'react';
import { useLang } from '../../../i18n';
import { stanceLabels } from './InvestorHistory';
import type { ReviewedStance } from './investorArchive';

type OutlookPoint = {
  date: string;
  statementDate: string;
  level: ReviewedStance['level'];
  text: string;
  sourceUrl?: string;
};

export type OutlookSeries = {
  key: string;
  scope: ReviewedStance['scope'];
  company?: string;
  points: OutlookPoint[];
};

const dayMs = 86_400_000;
const dayNumber = (date: string) => Date.parse(date) / dayMs;
const isoDay = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);
const seoulDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
const graphY = (level: number) => (2 - level) * 20 + 10;

export function CeoOutlookHistory({ series }: { series: OutlookSeries[] }) {
  const { t, locale } = useLang();
  const topicId = useId();
  const [topicKey, setTopicKey] = useState('');
  const current = series.find(topic => topic.key === topicKey) ?? series[0];

  return <section aria-label={t('전망 변화', 'Outlook history')} className="tl-outlook">
    <div className="tl-outlook-heading">
      <h3>{t('전망 변화', 'Outlook history')}</h3>
      {series.length > 1 && <>
        <label className="sr-only" htmlFor={topicId}>{t('전망 주제', 'Outlook topic')}</label>
        <select id={topicId} className="tl-outlook-topic" value={current.key} onChange={event => setTopicKey(event.target.value)}>
          {series.map(topic => <option key={topic.key} value={topic.key}>
            {t(...topic.scope)}{topic.company ? ` · ${topic.company}` : ''}
          </option>)}
        </select>
      </>}
      {series.length === 1 && <span className="tl-muted">{t(...current.scope)}</span>}
    </div>
    {current ? <OutlookTrack key={current.key} series={current} locale={locale}/> :
      <p className="tl-muted">{t('날짜가 확인된 전망 발언이 없습니다.', 'No dated outlook statements are available.')}</p>}
  </section>;
}

function OutlookTrack({ series, locale }: { series: OutlookSeries; locale: string }) {
  const { t } = useLang();
  const rangeId = useId();
  const [picked, setPicked] = useState<number>();
  const dateFormat = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'medium' });
  const format = (day: string) => dateFormat.format(Date.parse(day));
  const points = series.points;
  const start = dayNumber(points[0].date);
  const end = Math.max(dayNumber(seoulDay.format(new Date())), dayNumber(points[points.length - 1].date));
  const selected = Math.max(start, Math.min(end, picked ?? end));
  const levelLabel = (level: number) => t(...stanceLabels[level + 2]);
  const firstLater = points.findIndex(point => dayNumber(point.date) > selected);
  const activeIndex = firstLater < 0 ? points.length - 1 : firstLater - 1;
  const active = points[activeIndex];
  const previous = points[activeIndex - 1];
  const x = (day: number) => end === start ? 50 : ((day - start) / (end - start)) * 100;

  return <>
    <div className="tl-outlook-graph" aria-label={t('날짜별 전망 변화 그래프', 'Outlook by date')}>
      <div className="tl-outlook-axis" aria-hidden="true">
        {[2, 1, 0, -1, -2].map(level => <span key={level}>{level === 0 ? t('중립', 'Neutral') : levelLabel(level)}</span>)}
      </div>
      <div className="tl-outlook-plot">
        <span className="tl-outlook-cursor" aria-hidden="true" style={{ left: `${x(selected)}%` }}/>
        {points.map((point, index) => {
          const next = points[index + 1];
          const day = dayNumber(point.date);
          const left = x(day);
          const y = graphY(point.level);
          const nextX = x(next ? dayNumber(next.date) : end);
          const nextY = next ? graphY(next.level) : y;
          return <Fragment key={point.date}>
            <span className="tl-outlook-segment" aria-hidden="true" data-level={Math.sign(point.level)}
              style={{ left: `${left}%`, width: `${nextX - left}%`, top: `${y}%` }}/>
            {nextY !== y && <span className="tl-outlook-step" aria-hidden="true"
              style={{ left: `${nextX}%`, top: `${Math.min(y, nextY)}%`, height: `${Math.abs(nextY - y)}%` }}/>}
          </Fragment>;
        })}
        {points.map((point, index) => <button key={point.date} type="button" className="tl-outlook-point"
          data-level={Math.sign(point.level)} aria-current={index === activeIndex ? 'date' : undefined}
          aria-label={`${format(point.date)} · ${levelLabel(point.level)}`}
          style={{ left: `${x(dayNumber(point.date))}%`, top: `${graphY(point.level)}%` }}
          onClick={() => setPicked(dayNumber(point.date))}/>)}
      </div>
    </div>
    <div className="tl-outlook-range">
      <div><label htmlFor={rangeId}>{t('기준일', 'As of')}</label> <output htmlFor={rangeId}>{format(isoDay(selected))}</output></div>
      <input id={rangeId} type="range" min={start} max={end} step={1} value={selected} disabled={start===end}
        aria-valuetext={format(isoDay(selected))} onChange={event => setPicked(event.currentTarget.valueAsNumber)}/>
      <div className="tl-outlook-range-ends" aria-hidden="true"><span>{format(isoDay(start))}</span><span>{format(isoDay(end))}</span></div>
    </div>
    <div className="tl-outlook-evidence" aria-live="polite">
      <div className="tl-outlook-result">
        <strong data-level={Math.sign(active.level)}>{levelLabel(active.level)}</strong>
        {previous && previous.level !== active.level && <span className="tl-muted">{levelLabel(previous.level)} → {levelLabel(active.level)}</span>}
        <span className="tl-muted">{t('근거 날짜', 'Evidence date')} {format(active.date)}
          {active.statementDate !== active.date && ` · ${t('발언 기준일', 'Statement date')} ${format(active.statementDate)}`}</span>
      </div>
      <p>{active.text}</p>
      {active.sourceUrl && <a href={active.sourceUrl} className="tl-source" target="_blank" rel="noreferrer">{t('전망 원문 보기', 'View source')} ↗</a>}
    </div>
  </>;
}

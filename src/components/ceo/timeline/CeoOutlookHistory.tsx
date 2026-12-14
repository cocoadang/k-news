import { useId, useState } from 'react';
import { useLang } from '../../../i18n';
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

const outlookLabels = [
  ['부정', 'Negative'], ['중립·신중', 'Neutral / cautious'], ['긍정', 'Positive'],
] as const;

export function CeoOutlookHistory({ series, isCreator = false }: { series: OutlookSeries[]; isCreator?: boolean }) {
  const { t } = useLang();
  const topicId = useId();
  const [topicKey, setTopicKey] = useState('');
  const current = series.find(topic => topic.key === topicKey) ?? series[0];
  const heading = current && current.points.length > 1
    ? t('전망 변화', 'Outlook history') : t('전망 평가', 'Outlook assessment');

  return <section aria-label={heading} className="tl-outlook">
    <div className="tl-outlook-heading">
      <h3>{heading}</h3>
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
    {current ? <OutlookTrack key={current.key} points={current.points}/> :
      <p className="tl-muted">{isCreator
        ? t('진행자의 전망이 확인된 발언이 없습니다.', 'No verified host outlook is available.')
        : t('날짜가 확인된 전망 발언이 없습니다.', 'No dated outlook statements are available.')}</p>}
  </section>;
}

function OutlookTrack({ points }: { points: OutlookPoint[] }) {
  const { t, locale } = useLang();
  const rangeId = useId();
  const [selectedDate, setSelectedDate] = useState<string>();
  const dateFormat = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'medium' });
  const format = (day: string) => dateFormat.format(Date.parse(day));
  const lastIndex = points.length - 1;
  const selectedIndex = points.findIndex(point => point.date === selectedDate);
  const activeIndex = selectedIndex < 0 ? lastIndex : selectedIndex;
  const active = points[activeIndex];
  const levelLabel = (level: number) => {
    const [ko, en] = outlookLabels[Math.sign(level) + 1];
    return t(ko, en);
  };
  const describe = (point: OutlookPoint) => `${format(point.statementDate)} · ${levelLabel(point.level)}`;

  return <>
    {lastIndex > 0 && <div role="group" className="tl-outlook-graph" aria-label={t('발언별 전망 그래프', 'Outlook by statement')}>
      <div className="tl-outlook-axis" aria-hidden="true">
        <span>{levelLabel(1)}</span><span>{t('중립', 'Neutral')}</span><span>{levelLabel(-1)}</span>
      </div>
      <div className="tl-outlook-plot">
        {points.map((point, index) => <button key={point.date} type="button" className="tl-outlook-point"
          data-level={Math.sign(point.level)} aria-current={index === activeIndex ? 'true' : undefined}
          aria-label={describe(point)}
          style={{ left: `${index / lastIndex * 100}%`, top: `${(1.5 - Math.sign(point.level)) / 3 * 100}%` }}
          onClick={() => setSelectedDate(point.date)}/>)}
      </div>
      <label className="sr-only" htmlFor={rangeId}>{t('전망 발언 선택', 'Select outlook statement')}</label>
      <input className="tl-outlook-range" id={rangeId} type="range" min={0} max={lastIndex} step={1} value={activeIndex}
        aria-valuetext={describe(active)} onChange={event => setSelectedDate(points[event.currentTarget.valueAsNumber].date)}/>
    </div>}
    <div className="tl-outlook-evidence" aria-live="polite">
      <div className="tl-outlook-result">
        <strong data-level={Math.sign(active.level)}>{levelLabel(active.level)}</strong>
        <time className="tl-muted" dateTime={active.statementDate}>{format(active.statementDate)}</time>
      </div>
      <p>{active.text}</p>
      {active.sourceUrl && <a href={active.sourceUrl} className="tl-source" target="_blank" rel="noreferrer">{t('전망 원문 보기', 'View source')} ↗</a>}
    </div>
  </>;
}

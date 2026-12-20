import {useEffect, useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {useLang} from '../i18n';
import {calendarMonth, koreanMarketDateTime, koreanMarketSchedule as schedule} from '../marketCalendar';

const scheduleMonths = [...new Set(schedule.map(event => event.date.slice(0, 7)))];
const categoryDots = {
  macro: 'bg-cyan-300',
  earnings: 'bg-violet-300',
  activity: 'bg-amber-300',
};
const buttonClass = 'inline-flex size-11 items-center justify-center rounded-lg border border-slate-700 text-slate-100 enabled:hover:bg-slate-800 disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-cyan-400';

export function MarketScheduleCalendar() {
  const {t, lang, locale} = useLang();
  const [today, setToday] = useState(() => koreanMarketDateTime(Date.now()).date);
  const todayMonth = today.slice(0, 7);
  const [date, setDate] = useState(() =>
    schedule.find(event => event.date.startsWith(todayMonth) && event.date >= today)?.date ??
    schedule.filter(event => event.date.startsWith(todayMonth)).at(-1)?.date ?? today);
  const [viewedMonth, setViewedMonth] = useState<string>();
  const month = viewedMonth ?? todayMonth;
  const months = [...new Set([...scheduleMonths, todayMonth, month])].sort();
  useEffect(() => {
    let timer: number;
    const syncToday = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      const currentDate = koreanMarketDateTime(now).date;
      setToday(currentDate);
      const nextMidnight = Date.parse(`${currentDate}T00:00:00+09:00`) + 86_400_000;
      timer = window.setTimeout(syncToday, nextMidnight - now);
    };
    syncToday();
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);
  const monthIndex = months.indexOf(month);
  const {firstWeekday, days} = calendarMonth(month);
  const nameIndex = lang === 'en' ? 1 : 0;
  const categories = [
    ['macro', t('경제지표', 'Macro')],
    ['earnings', t('실적', 'Earnings')],
    ['activity', t('CEO·기업 행사', 'CEO & company events')],
  ] as const;
  const weekdayLabels = lang === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['일', '월', '화', '수', '목', '금', '토'];
  const monthLabel = new Intl.DateTimeFormat(locale, {timeZone: 'UTC', year: 'numeric', month: 'long'}).format(new Date(`${month}-01T00:00:00Z`));

  const todayLabel = t('오늘', 'Today');
  const todayBadge = <span aria-hidden="true" className="text-[10px] leading-none text-amber-200">{todayLabel}</span>;

  function moveMonth(change: number) {
    const target = months[monthIndex + change];
    if (!target) return;
    setViewedMonth(target);
    setDate(schedule.find(event => event.date.startsWith(target))?.date ?? `${target}-01`);
  }

  return <section aria-label={t('주요 발표 달력', 'Major releases calendar')} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold text-white">{t('주요 발표 달력', 'Major releases calendar')} <span className="ml-1 text-xs font-normal text-slate-400">KST</span></h2>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={t('이전 달', 'Previous month')} className={buttonClass} disabled={monthIndex === 0} onClick={() => moveMonth(-1)}><ChevronLeft className="size-4" aria-hidden="true"/></button>
        <p aria-live="polite" className="min-w-24 text-center text-sm font-semibold tabular-nums">{monthLabel}</p>
        <button type="button" aria-label={t('다음 달', 'Next month')} className={buttonClass} disabled={monthIndex === months.length - 1} onClick={() => moveMonth(1)}><ChevronRight className="size-4" aria-hidden="true"/></button>
      </div>
    </div>
    <ul className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
      {categories.map(([category, label]) => <li key={category} className="flex items-center gap-1.5">
        <span className={`size-1.5 rounded-full ${categoryDots[category]}`} aria-hidden="true"/>{label}
      </li>)}
    </ul>
    <div className="mt-2 grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800 text-center">
      {weekdayLabels.map(label => <span key={label} className="bg-slate-900 py-1.5 text-xs text-slate-400">{label}</span>)}
      {Array.from({length: Math.ceil((firstWeekday + days) / 7) * 7}, (_, i) => {
        const day = i - firstWeekday + 1;
        if (day < 1 || day > days) return <span key={i} className="bg-slate-950/60" aria-hidden="true"/>;
        const candidate = `${month}-${String(day).padStart(2, '0')}`;
        const events = schedule.filter(event => event.date === candidate);
        const isToday = candidate === today;
        const todayRing = isToday ? 'ring-1 ring-inset ring-amber-300' : '';
        if (!events.length) return <span key={i} aria-current={isToday ? 'date' : undefined}
          className={`flex min-h-11 flex-col items-center justify-center gap-0.5 bg-slate-900/85 text-xs ${isToday ? 'font-semibold text-amber-100' : 'text-slate-400'} ${todayRing}`}>
          {day}{isToday && todayBadge}
        </span>;
        const label = events.map(event => event.names[nameIndex]).join(' · ');
        const dayCategories = categories.filter(([category]) => events.some(event => event.category === category));
        return <button type="button" key={i} aria-label={`${candidate} · ${label}`} aria-pressed={date === candidate} aria-current={isToday ? 'date' : undefined}
          className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1 text-xs font-semibold focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-cyan-400 ${date === candidate ? 'bg-cyan-950 text-cyan-100' : 'bg-slate-900 text-cyan-200 hover:bg-slate-800'} ${todayRing}`}
          onClick={() => setDate(candidate)}>
          {day}{isToday && todayBadge}
          <span className="flex gap-0.5" aria-hidden="true">
            {dayCategories.map(([category]) => <span key={category} className={`size-1 rounded-full ${categoryDots[category]}`}/>)}
          </span>
          <span className="hidden w-full truncate sm:block" aria-hidden="true">{label}</span>
        </button>;
      })}
    </div>
    <ul aria-live="polite" className="mt-2 divide-y divide-slate-800 text-sm text-slate-200">
      {schedule.filter(event => event.date === date).map(event => <li key={`${event.at}-${event.names[1]}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className={`size-1.5 shrink-0 rounded-full ${categoryDots[event.category]}`} aria-hidden="true"/>
          <span className="sr-only">{categories.find(([category]) => category === event.category)?.[1]}</span>
          <span>{event.names[nameIndex]}</span>
        </div>
        <div className="ml-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <time dateTime={event.at} className="whitespace-nowrap tabular-nums text-slate-300">{event.date} {event.time} KST</time>
          {event.source && <a className="text-cyan-300 underline-offset-2 hover:underline" href={event.source} target="_blank" rel="noopener noreferrer"
            aria-label={`${t('공식 일정', 'Official schedule')} · ${event.names[nameIndex]}`}>{t('공식 일정', 'Official schedule')} ↗</a>}
        </div>
      </li>)}
    </ul>
  </section>;
}

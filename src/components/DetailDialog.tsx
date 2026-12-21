import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react';
import { safeHttpUrl } from '../ceo/text';
import { ExternalLink, X } from 'lucide-react';
import { getLang, tr, useLang } from '../i18n';

export function detailDate(value: number | null, dateOnly = false) {
  if (value === null || !Number.isFinite(value)) return tr('날짜 정보 없음', 'Date unknown');
  const korean = getLang() === 'ko';
  return new Intl.DateTimeFormat(korean ? 'ko-KR' : 'en-US', {
    timeZone: 'Asia/Seoul', dateStyle: 'long', ...(dateOnly ? {} : { timeStyle: 'short' }),
  }).format(value) + (dateOnly || korean ? '' : ' KST');
}

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

export function DetailDialog({ source, date, dateOnly, dateLabel, title, children, href, onClose }: {
  source: string;
  date: string | number | null;
  dateOnly?: boolean;
  dateLabel?: string;
  title: string;
  children?: ReactNode;
  href?: string;
  onClose: () => void;
}) {
  const { t } = useLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const titleId = useId();
  const url = safeHttpUrl(href);
  const rawDate = typeof date === 'string' ? Date.parse(date) : date;
  const timestamp = rawDate !== null && Number.isFinite(rawDate) && Math.abs(rawDate) <= 8.64e15 ? rawDate : null;
  const day = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return <dialog ref={dialog} aria-labelledby={titleId} onClose={onClose}
    className="detail-dialog rounded-2xl border border-slate-700 bg-slate-900 text-slate-200 shadow-2xl"
    onPointerDown={event => { pressedBackdrop.current = isBackdrop(event); }}
    onClick={event => {
      if (pressedBackdrop.current && isBackdrop(event)) event.currentTarget.close();
      pressedBackdrop.current = false;
    }}>
    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/80 px-4 py-2 sm:px-6">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className="font-medium text-cyan-300">{source}</span>
        {dateLabel ? <span className="text-slate-400">{dateLabel}</span> : timestamp !== null
          ? <time className="text-slate-400" dateTime={day ? date : new Date(timestamp).toISOString()}>
              {detailDate(timestamp, dateOnly || day)}
            </time>
          : <span className="text-slate-400">{detailDate(null)}</span>}
      </div>
      <form method="dialog" className="shrink-0">
        <button type="submit" autoFocus aria-label={t('닫기', 'Close')}
          className="inline-flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:ring-2 focus-visible:ring-cyan-400">
          <X className="size-5" aria-hidden="true" />
        </button>
      </form>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
      <h2 id={titleId} aria-live="polite" className="text-lg font-bold leading-relaxed text-white sm:text-xl">
        {url ? <a className="detail-title" href={url} target="_blank" rel="noopener noreferrer">
          {title}<ExternalLink aria-hidden="true" className="ml-1.5 inline size-[0.86em] align-baseline text-cyan-300" />
        </a> : title}
      </h2>
      <div className="detail-body space-y-4 text-base text-slate-300">{children}</div>
    </div>
  </dialog>;
}

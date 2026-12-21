import type { MouseEventHandler, ReactNode } from 'react';
export function HistoryPanel({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="tl-history tl-card">
    <ol className="tl-list">{children}</ol>
  </section>;
}

export function HistoryEntry({ date, dateLabel, dateBasis, publicationLabel, source, summaryLink, children, focusId, openDetails }: {
  focusId?: string;
  date: string | null;
  dateLabel: string;
  dateBasis?: string;
  publicationLabel?: string;
  source?: ReactNode;
  summaryLink?: { href: string; onClick?: MouseEventHandler<HTMLAnchorElement> };
  openDetails?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  return <li id={focusId} tabIndex={focusId ? -1 : undefined}
    className={focusId ? 'rounded-md focus:outline-2 focus:outline-offset-2 focus:outline-cyan-400' : undefined}>
    <div className="tl-date">
      {publicationLabel && <span className="text-xs text-slate-400">{publicationLabel}</span>}
      <strong title={dateBasis}>{date ? <time dateTime={date}>{dateLabel}</time> : dateLabel}</strong>
    </div>
    {summaryLink ? <a className="tl-card tl-summary-card" href={summaryLink.href} onClick={summaryLink.onClick}>
      {children}
    </a> : <div className={openDetails ? 'tl-card relative hover:border-cyan-700' : 'tl-card'}>
      {children}
      {source && <div className="tl-foot">{source}</div>}
      {openDetails && <button type="button" className="absolute inset-0 cursor-pointer rounded-[inherit] focus-visible:ring-2 focus-visible:ring-cyan-400"
        aria-label={openDetails.label} onClick={openDetails.onClick}/>}
    </div>}
  </li>;
}

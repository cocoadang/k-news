import { type ReactNode } from 'react';
export function HistoryPanel({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="tl-history tl-card">
    <ol className="tl-list">{children}</ol>
  </section>;
}

export function HistoryEntry({ date, dateLabel, dateBasis, personName, source, children }: {
  date: string | null;
  dateLabel: string;
  dateBasis?: string;
  personName?: string;
  source?: ReactNode;
  children: ReactNode;
}) {
  return <li>
    <div className="tl-date">
      <strong title={dateBasis}>{date ? <time dateTime={date}>{dateLabel}</time> : dateLabel}</strong>
    </div>
    <div className="tl-card">
      {personName && <p className="tl-speaker">{personName}</p>}
      {children}
      {source && <div className="tl-foot">{source}</div>}
    </div>
  </li>;
}

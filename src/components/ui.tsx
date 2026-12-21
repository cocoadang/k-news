import React from 'react';
import { RefreshCw, Play, LayoutGrid } from 'lucide-react';
import { useLang } from '../i18n';

const base = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:cursor-not-allowed disabled:opacity-50';
export const buttonClass = {
  secondary: `${base} border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800`,
  primary: `${base} border border-cyan-600 bg-cyan-700 text-white hover:bg-cyan-600`,
};

/** 관리자 설정에서 저장된 결과를 다시 불러옵니다. */
export function RefreshButton({ onClick, busy = false }: { onClick: () => void; busy?: boolean }) {
  const { t } = useLang();
  return <button type="button" className={buttonClass.secondary} onClick={onClick} disabled={busy}>
    <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />{t('새로고침', 'Refresh')}
  </button>;
}

/** 모든 메뉴 공통: 관리자만 보이는 수집 실행 버튼. */
export function CollectButton({ onClick, busy = false, label }: { onClick: () => void; busy?: boolean; label?: string }) {
  const { t } = useLang();
  return <button type="button" className={buttonClass.primary} onClick={onClick} disabled={busy}>
    <Play className="h-4 w-4" aria-hidden="true" />{busy ? t('수집 중…', 'Collecting…') : label ?? t('지금 수집', 'Collect now')}
  </button>;
}

/** 필터·탭 칩 공통 모양. */
export const chipClass = (on: boolean) =>
  `inline-flex min-h-[44px] sm:min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
    on ? 'border-cyan-500 bg-cyan-950 text-white' : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'}`;
type ProfileFilter = { id: string; label: string; image?: string; contain?: boolean; description?: string };

export function useProfileStrip(options: readonly { id: string }[], selected: string) {
  const strip = React.useRef<HTMLUListElement>(null);
  const activeIndex = options.findIndex(option => option.id === selected);
  React.useEffect(() => {
    const list = strip.current;
    const active = list?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!active || list.scrollWidth <= list.clientWidth) return;
    const bounds = list.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right) {
      list.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2;
    }
  }, [selected, activeIndex]);
  return strip;
}

export function ProfileFilters({ label, options, selected, onSelect }: {
  label: string;
  options: ProfileFilter[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const strip = useProfileStrip(options, selected);
  return <div role="group" aria-label={label} className="profile-filters min-w-0 max-w-full">
    <ul ref={strip} className="tl-people">
      {options.map(option => <li key={option.id}>
        <button type="button" className="tl-person" title={option.description} aria-description={option.description}
          aria-pressed={selected === option.id} onClick={() => onSelect(option.id)}>
          <span className={`tl-person-avatar${option.contain ? ' profile-filter-logo' : ''}`} aria-hidden="true">
            {option.id === 'all' ? <LayoutGrid size={21} /> : <span>{option.label.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('')}</span>}
            {option.image && <img src={option.image} alt="" draggable={false} decoding="async"
              onError={event => { event.currentTarget.hidden = true; }} />}
          </span>
          <span className="tl-person-name">{option.label}</span>
        </button>
      </li>)}
    </ul>
  </div>;
}

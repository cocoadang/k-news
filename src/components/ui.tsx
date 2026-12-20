import React from 'react';
import { RefreshCw, Play } from 'lucide-react';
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
export function ChipRow({label, children}: {label: string; children: React.ReactNode}) {
  return <div role="group" aria-label={label} className="min-w-0 max-w-full overflow-x-auto scrollbar-none">
    <div className="flex w-max min-w-full flex-nowrap items-center gap-1.5 whitespace-nowrap p-0.5 sm:gap-2">
      {children}
    </div>
  </div>;
}

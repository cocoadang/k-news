import React from 'react';
import { Search, X } from 'lucide-react';
import { useLang } from '../i18n';

interface FilterBarProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({ searchQuery, setSearchQuery }) => {
  const { t } = useLang();
  return (
    <div role="search" className="relative min-w-0 max-w-md flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input
        type="text"
        enterKeyHint="search"
        aria-label={t('뉴스 검색', 'Search news')}
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder={t('뉴스 검색', 'Search news')}
        className={`h-11 w-full rounded-lg border border-slate-700/80 bg-slate-950/70 pl-8 text-base text-white placeholder-slate-400 transition-colors focus:border-cyan-500 focus:outline-none sm:h-10 sm:text-sm ${searchQuery ? 'pr-12' : 'pr-3'}`}
      />
      {searchQuery && (
        <button
          type="button"
          onClick={() => setSearchQuery('')}
          aria-label={t('검색어 지우기', 'Clear search')}
          className="absolute top-0 right-0 inline-flex size-11 items-center justify-center rounded-r-lg text-slate-400 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-400 sm:size-10"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

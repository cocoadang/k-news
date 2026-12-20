import React from 'react';
import { Search, X } from 'lucide-react';
import { useLang } from '../i18n';

interface FilterBarProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onSearch: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({ searchQuery, setSearchQuery, onSearch }) => {
  const { t } = useLang();
  return (
    <div role="search" className="relative min-w-0 max-w-md flex-1">
      <button
        type="button"
        onClick={onSearch}
        aria-label={t('검색 실행', 'Run search')}
        aria-haspopup="dialog"
        className="absolute top-0 left-0 inline-flex h-11 w-10 items-center justify-center rounded-l-lg text-slate-400 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-400 sm:h-10"
      >
        <Search className="size-3.5" aria-hidden="true" />
      </button>
      <input
        type="text"
        enterKeyHint="search"
        aria-label={t('검색', 'Search')}
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          onSearch();
        }}
        placeholder={t('검색', 'Search')}
        className={`h-11 w-full rounded-lg border border-slate-700/80 bg-slate-950/70 pl-10 text-base text-white placeholder-slate-400 transition-colors focus:border-cyan-500 focus:outline-none sm:h-10 sm:text-sm ${searchQuery ? 'pr-12' : 'pr-3'}`}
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

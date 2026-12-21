import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import { X } from 'lucide-react';
import { useVideoOutlooks } from './ceo/timeline/videoOutlookFeed';
import { fetchCeoDataset } from '../ceo/dataSource';
import { ceoSearchDocuments, isSearchVideo, newsSearchDocuments, searchDocuments, searchMenuLabels, searchMenus,
  topicSearchDocuments, videoSearchDocuments, type GlobalSearchResult, type SearchMenu, type SearchVideo } from '../globalSearch';
import { useLang } from '../i18n';
import { groupNewsFeed } from '../newsFeed';
import type { CeoDataset } from '../ceo/types';
import type { NewsEvent } from '../types';

export type { GlobalSearchResult } from '../globalSearch';

type SearchProps = {
  query: string;
  events?: readonly NewsEvent[];
  onClose: () => void;
  onResult: (result: GlobalSearchResult) => void;
};

type ReadResult<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error' };
const PAGE_SIZE = 6;
const READ_TIMEOUT = 15_000;

async function readPublicJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { credentials: 'omit', signal, headers: { Accept: 'application/json' } });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Search source unavailable');
  return response.json();
}

async function readPeople(signal: AbortSignal) {
  const response = await fetchCeoDataset(signal);
  if ((!response.dataset && response.status === 'error') || (response.dataset && !Array.isArray(response.dataset.statements))) {
    throw new Error('Statement search unavailable');
  }
  return response.dataset;
}

async function readVideos(signal: AbortSignal) {
  const body = await readPublicJson('/api/youtube/summaries', signal) as { videos?: unknown } | null;
  if (!Array.isArray(body?.videos)) throw new Error('Video search unavailable');
  const published = body.videos.filter(isSearchVideo);
  return [...new Map(published.map(video => [video.id, video])).values()];
}

async function readNews(signal: AbortSignal) {
  const body = await readPublicJson('/api/events', signal);
  if (!Array.isArray(body)) throw new Error('News search unavailable');
  const events: NewsEvent[] = body.filter(event => event && typeof event.id === 'string' && typeof event.title === 'string' && event.primarySource);
  return groupNewsFeed(events);
}

function useSearchSource<T>(read: (signal: AbortSignal) => Promise<T>): ReadResult<T> {
  const [state, setState] = useState<ReadResult<T>>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), READ_TIMEOUT);
    void read(controller.signal).then(data => {
      if (active) setState({ status: 'ready', data });
    }).catch(() => {
      if (active) setState({ status: 'error' });
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [read]);
  return state;
}

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

export function GlobalSearchDialog({ query, events, onClose, onResult }: SearchProps) {
  const { t, lang } = useLang();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const [shown, setShown] = useState<Partial<Record<SearchMenu, number>>>({});
  const ceo = useSearchSource<CeoDataset | null>(readPeople);
  const videos = useSearchSource<SearchVideo[]>(readVideos);
  const news = useSearchSource<NewsEvent[]>(readNews);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const videoFeed = useVideoOutlooks();
  const statements = useMemo(() => ceo.status === 'ready' && ceo.data ? ceoSearchDocuments(ceo.data, lang, videoFeed) : [], [ceo, lang, videoFeed]);
  const documents = useMemo(() => ({
    ceo: statements.filter(row => row.result.menu === 'ceo'),
    youtube: videoSearchDocuments(videos.status === 'ready' ? videos.data : [], lang),
    news: [...newsSearchDocuments(news.status === 'ready' ? news.data : events ?? [], lang), ...statements.filter(row => row.result.menu === 'news')],
    strategy: topicSearchDocuments('strategy', lang),
    system: topicSearchDocuments('system', lang),
  }), [statements, videos, news, events, lang]);
  const groups = useMemo(() => searchMenus.map(menu => ({ menu, matches: searchDocuments(documents[menu], query) })), [documents, query]);
  const statuses = { ceo: ceo.status, youtube: videos.status, news: news.status, strategy: 'ready', system: 'ready' };
  const loading = searchMenus.some(menu => statuses[menu] === 'loading');
  const total = groups.reduce((count, group) => count + group.matches.length, 0);

  return <dialog ref={dialog} aria-labelledby={titleId} onClose={onClose}
    className="m-auto max-h-[calc(100dvh_-_1.5rem)] w-[calc(100%_-_1.5rem)] max-w-3xl overflow-y-auto overscroll-contain rounded-2xl border border-slate-700 bg-slate-900 text-slate-200 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    onPointerDown={event => { pressedBackdrop.current = isBackdrop(event); }}
    onClick={event => {
      if (pressedBackdrop.current && isBackdrop(event)) event.currentTarget.close();
      pressedBackdrop.current = false;
    }}>
    <header className="sticky top-0 z-10 flex items-start justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2 sm:px-5">
      <div className="min-w-0 self-center">
        <h2 id={titleId} className="text-base font-semibold text-white">{t('검색 결과', 'Search results')}</h2>
        <p className="mt-0.5 truncate text-sm text-slate-300" title={query}>{query}</p>
      </div>
      <form method="dialog" className="shrink-0">
        <button autoFocus aria-label={t('닫기', 'Close')}
          className="inline-flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:ring-2 focus-visible:ring-cyan-400">
          <X className="size-5" aria-hidden="true" />
        </button>
      </form>
    </header>
    <div className="space-y-5 p-3 sm:p-5">
      <p role="status" className="text-sm text-slate-400">{loading
        ? t('다섯 메뉴에서 검색하는 중…', 'Searching all five menus…')
        : total ? t(`${total}건`, `${total} ${total === 1 ? 'result' : 'results'}`)
          : t('검색 결과가 없습니다.', 'No results found.')}</p>
      {groups.map(({ menu, matches }) => {
        const status = statuses[menu];
        if (!matches.length && status === 'ready') return null;
        const [labelKo, labelEn] = searchMenuLabels[menu];
        const label = t(labelKo, labelEn);
        const count = shown[menu] ?? PAGE_SIZE;
        return <section key={menu} aria-label={label} className="min-w-0 space-y-2">
          <h3 className="flex items-baseline gap-2 font-semibold text-cyan-300">
            {label}<span className="text-xs font-normal text-slate-400">{t(`${matches.length}건`, String(matches.length))}</span>
          </h3>
          {status === 'error' && <p className="text-sm text-slate-400">{t('일부 검색 자료를 불러오지 못했습니다.', 'Some search data could not be loaded.')}</p>}
          {status === 'loading' && !matches.length && <p className="text-sm text-slate-400">{t('불러오는 중…', 'Loading…')}</p>}
          {!!matches.length && <ul className="space-y-2">
            {matches.slice(0, count).map(result => <li key={result.id}>
              <button type="button" onClick={() => { dialog.current?.close(); onResult(result); }}
                className="block w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950/50 p-3 text-left hover:border-cyan-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400">
                {result.label && <span className="mb-1 block break-words text-xs text-slate-400">{result.label}</span>}
                <strong className="block break-words text-sm leading-6 text-slate-100">{result.title}</strong>
                {result.summary && <span className="mt-1 block break-words text-sm leading-5 text-slate-300">{result.summary}</span>}
              </button>
            </li>)}
          </ul>}
          {matches.length > count && <button type="button" onClick={() => setShown(current => ({ ...current, [menu]: count + PAGE_SIZE }))}
            aria-label={t(`${label} 결과 더 보기`, `Show more ${label} results`)}
            className="min-h-11 rounded-lg border border-slate-700 px-3 text-sm text-cyan-200 hover:border-cyan-600 focus-visible:ring-2 focus-visible:ring-cyan-400">
            {t('더 보기', 'Show more')}
          </button>}
        </section>;
      })}
    </div>
  </dialog>;
}

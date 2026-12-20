import { startVisiblePolling } from './screenPolling';
import React, { lazy, Suspense, useState, useEffect, useCallback, useMemo, useRef, type MouseEvent } from 'react';
import { Header } from './components/Header';
import { CompanyTabs } from './components/CompanyTabs';
import { FilterBar } from './components/FilterBar';
import { EventCard } from './components/EventCard';
import { groupNewsFeed, isNewsForCompany, orderNewsCompanies } from './newsFeed';
import { EventDetailModal } from './components/EventDetailModal';
import { CeoMenu } from './components/ceo/CeoMenu';
import { useLang } from './i18n';
import { NewsEvent, CompanyProfile } from './types';
import type { GlobalSearchResult } from './globalSearch';
import { Newspaper, PlaySquare, MessagesSquare, TrendingUp, Landmark } from 'lucide-react';

const YoutubeMenu = lazy(() => import('./components/YoutubeMenu').then(module => ({ default: module.YoutubeMenu })));
const StrategyMenu = lazy(() => import('./components/StrategyMenu').then(module => ({ default: module.StrategyMenu })));
const SystemHealthMenu = lazy(() => import('./components/SystemHealthMenu').then(module => ({ default: module.SystemHealthMenu })));
const NewsCeoFeed = lazy(() => import('./components/NewsCeoFeed').then(module => ({ default: module.NewsCeoFeed })));
const GlobalSearchDialog = lazy(() => import('./components/GlobalSearchDialog').then(module => ({ default: module.GlobalSearchDialog })));

type MainView = 'news' | 'ceo' | 'youtube' | 'strategy' | 'system';
const mainViews = new Set<MainView>(['news', 'ceo', 'youtube', 'strategy', 'system']);

function videoFromSearch(search: string) {
  const id = new URLSearchParams(search).get('video');
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export default function App() {
  const { t } = useLang();
  const [events, setEvents] = useState<NewsEvent[]>([]);
  const [companies, setCompanies] = useState<CompanyProfile[]>([]);

  // Multi-Company Tab State
  const [selectedCompany, setSelectedCompany] = useState<string>('all');

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [newsView, setNewsView] = useState<'companies' | 'people'>('companies');

  // Modals
  const [detailEvent, setDetailEvent] = useState<NewsEvent | null>(null);

  const [linkedVideoId, setLinkedVideoId] = useState(() => videoFromSearch(window.location.search));
  const [mainView, setMainView] = useState<MainView>(linkedVideoId ? 'youtube' : 'ceo');
  const [ceoSelection, setCeoSelection] = useState<{personId: string; statementId?: string; outlookKey?: string}>({personId: ''});
  const [searchAnchor, setSearchAnchor] = useState<string>();
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const restoreView = () => {
      const videoId = videoFromSearch(window.location.search);
      const view = videoId ? 'youtube' : window.history.state?.kNewsView;
      setLinkedVideoId(videoId);
      setSearchAnchor(undefined);
      if (mainViews.has(view)) setMainView(view);
    };
    window.addEventListener('popstate', restoreView);
    return () => window.removeEventListener('popstate', restoreView);
  }, []);

  const openVideo = (videoId: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('video', videoId);
    if (url.hash.startsWith('#topic-')) url.hash = '';
    window.history.replaceState({ ...window.history.state, kNewsView: mainView }, '');
    window.history.pushState({ kNewsView: 'youtube' }, '', url);
    setLinkedVideoId(videoId);
    setSearchAnchor(undefined);
    setMainView('youtube');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openCreatorSummary = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const videoId = videoFromSearch(new URL(event.currentTarget.href).search);
    if (!videoId) return;
    event.preventDefault();
    openVideo(videoId);
  };

  const closeLinkedVideo = () => {
    if (!linkedVideoId) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('video');
    if (url.hash.startsWith(`#topic-${linkedVideoId}-`)) url.hash = '';
    window.history.replaceState({ ...window.history.state, kNewsView: 'youtube' }, '', url);
    setLinkedVideoId(null);
  };

  const openView = (view: MainView) => {
    setSearchAnchor(undefined);
    if (view !== mainView) {
      closeLinkedVideo();
      setMainView(view);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openPerson = (personId: string, statementId?: string, outlookKey?: string) => {
    setCeoSelection({personId, statementId, outlookKey});
    openView('ceo');
  };

  const openSearchResult = (result: GlobalSearchResult) => {
    setSubmittedSearch('');
    switch (result.menu) {
      case 'ceo':
        openPerson(result.personId, result.statementId, result.outlookKey);
        break;
      case 'youtube':
        openVideo(result.videoId);
        break;
      case 'news':
        setNewsView('companies');
        if (selectedCompany !== 'all' && !isNewsForCompany(result.event, selectedCompany)) setSelectedCompany('all');
        setDetailEvent(result.event);
        openView('news');
        break;
      case 'strategy':
      case 'system':
        openView(result.menu);
        setSearchAnchor(result.id);
        break;
    }
  };

  useEffect(() => {
    const main = mainRef.current;
    if (!searchAnchor || !main) return;
    const reveal = () => {
      const target = document.getElementById(searchAnchor);
      if (!(target instanceof HTMLElement) || !main.contains(target)) return false;
      target.scrollIntoView({ block: 'start' });
      target.focus({ preventScroll: true });
      if (target.matches('button, summary')) {
        const expanded = target.getAttribute('aria-expanded') === 'true'
          || (target.matches('summary') && target.parentElement instanceof HTMLDetailsElement && target.parentElement.open);
        if (target.hasAttribute('data-open-from-search') && !expanded) target.click();
      }
      setSearchAnchor(undefined);
      return true;
    };
    if (reveal()) return;
    const observer = new MutationObserver(() => {
      if (reveal()) observer.disconnect();
    });
    observer.observe(main, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [mainView, searchAnchor]);

  const fetchEvents = useCallback(async () => {
    const data = await fetchPublicList<NewsEvent>('/api/events');
    if (data) setEvents(data);
  }, []);

  useEffect(() => {
    let mounted = true;
    void fetchPublicList<CompanyProfile>('/api/companies').then(companies => {
      if (mounted && companies) setCompanies(companies);
    });
    return () => { mounted = false; };
  }, []);

  // Only the company news screen needs the recurring news refresh.
  useEffect(() => {
    if (mainView !== 'news' || newsView !== 'companies') return;
    return startVisiblePolling(() => { void fetchEvents(); });
  }, [mainView, newsView, fetchEvents]);

  // Filtered Events
  const newsFeed = useMemo(() => groupNewsFeed(events), [events]);
  const orderedNewsCompanies = useMemo(() => orderNewsCompanies(companies, newsFeed), [companies, newsFeed]);
  const filteredEvents = selectedCompany === 'all'
    ? newsFeed
    : newsFeed.filter(event => isNewsForCompany(event, selectedCompany));


  return (
    <div className="app-shell flex min-h-screen flex-col bg-[#090d16] pb-[var(--main-nav-space)] font-sans text-slate-100 selection:bg-cyan-500 selection:text-white">
      
      <Header search={<FilterBar searchQuery={searchQuery} setSearchQuery={setSearchQuery} onSearch={() => setSubmittedSearch(searchQuery.trim())} />} />

      <nav className="app-navigation fixed inset-x-0 bottom-0 z-40 h-[var(--main-nav-space)] border-t border-slate-800 bg-[#0b1220]" aria-label={t('주 메뉴', 'Main menu')}>
        <div className="mx-auto grid h-full max-w-7xl grid-cols-5 gap-0.5 px-2 py-1 sm:gap-1 sm:px-6 lg:px-8">
          {([
            ['ceo', t('CEO 발언', 'CEO Quotes'), MessagesSquare],
            ['youtube', t('유튜브 요약', 'YouTube'), PlaySquare],
            ['news', t('뉴스 피드', 'News'), Newspaper],
            ['strategy', t('전략', 'Strategy'), TrendingUp],
            ['system', t('미국 시스템', 'US System'), Landmark],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              aria-current={mainView === key ? 'page' : undefined}
              onClick={() => { if (key !== mainView) openView(key); }}
              className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 text-center text-[11px] font-semibold leading-tight break-keep focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:text-xs ${
                mainView === key ? 'bg-cyan-950 text-cyan-200' : 'text-slate-300 hover:bg-slate-800'}`}
            >
              <Icon className="size-5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      <main ref={mainRef} className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-6">
        <ScreenBoundary key={mainView} message={t('화면을 불러오지 못했습니다. 새로고침해 주세요.', 'Could not load this screen. Please refresh.')}>
        <Suspense fallback={<p role="status" className="text-sm text-slate-400">{t('화면을 불러오는 중…', 'Loading…')}</p>}>
        {mainView === 'youtube' ? (<YoutubeMenu linkedVideoId={linkedVideoId} onCloseLinkedVideo={closeLinkedVideo} />) : mainView === 'ceo' ? (
          <CeoMenu onVideoClick={openCreatorSummary} selectedId={ceoSelection.personId}
            preferredStatementId={ceoSelection.statementId} preferredOutlookKey={ceoSelection.outlookKey}
            onSelect={personId => setCeoSelection({personId})} />
        ) : mainView === 'strategy' ? (
          <StrategyMenu />
        ) : mainView === 'system' ? (
          <SystemHealthMenu />
        ) : (<>
        <div role="group" aria-label={t('뉴스피드 보기', 'News feed views')} className="mb-4 flex flex-wrap gap-2">
          {([
            ['companies', t('기업 뉴스', 'Company news')],
            ['people', t('기술·금융 CEO 발언', 'Tech & finance CEO statements')],
          ] as const).map(([view, label]) => (
            <button key={view} type="button" aria-pressed={newsView === view} onClick={() => setNewsView(view)}
              className={`min-h-11 rounded-lg border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-cyan-400 ${
                newsView === view ? 'border-cyan-700 bg-cyan-950 text-cyan-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}>
              {label}
            </button>
          ))}
        </div>
        {newsView === 'people' ? <NewsCeoFeed onOpenPerson={openPerson} /> : <>
        <div className="news-filters mb-3 min-w-0 sm:mb-4">
          <CompanyTabs companies={orderedNewsCompanies} selectedCompany={selectedCompany} onSelectCompany={setSelectedCompany} />
        </div>

        {/* Events Feed */}
        {filteredEvents.length === 0 ? (
          <div className="py-12 text-center bg-slate-900/50 rounded-2xl border border-slate-800 p-6">
            <Newspaper className="w-8 h-8 text-slate-500 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-slate-300">
              {t('선택한 기업의 뉴스가 없습니다.', 'No news for the selected company.')}
            </h3>
          </div>
        ) : (
          <div className="space-y-3 sm:space-y-4">
            {filteredEvents.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                onOpenDetail={(evt) => setDetailEvent(evt)}
              />
            ))}
          </div>
        )}
        </>}
        </>)}
        </Suspense>
        </ScreenBoundary>
      </main>

      {/* Modals */}
      {detailEvent && (
        <EventDetailModal
          event={newsFeed.find(event => event.id === detailEvent.id) ?? detailEvent}
          onClose={() => setDetailEvent(null)}
        />
      )}
      {submittedSearch && (
        <Suspense fallback={<span role="status" className="sr-only">{t('검색 화면을 불러오는 중…', 'Loading search…')}</span>}>
          <GlobalSearchDialog query={submittedSearch} events={mainView === 'news' && newsView === 'companies' ? newsFeed : undefined}
            onClose={() => setSubmittedSearch('')} onResult={openSearchResult} />
        </Suspense>
      )}

    </div>
  );
}

async function fetchPublicList<T>(url: '/api/events' | '/api/companies'): Promise<T[] | null> {
  try {
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return null;
    const json: unknown = await res.json();
    return Array.isArray(json) ? json as T[] : null;
  } catch {
    return null;
  }
}

class ScreenBoundary extends React.Component<{message: string; children: React.ReactNode}, {failed: boolean}> {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  render() {
    return this.state.failed
      ? <p role="alert" className="px-3 py-2 text-sm text-amber-200">{this.props.message}</p>
      : this.props.children;
  }
}

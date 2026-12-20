import { startVisiblePolling } from './screenPolling';
import React, { lazy, Suspense, useState, useEffect, useCallback, useMemo, type MouseEvent } from 'react';
import { Header } from './components/Header';
import { CompanyTabs } from './components/CompanyTabs';
import { US_MARKET_CAP_SNAPSHOT } from '../shared/marketCapCompanies';
import { FilterBar } from './components/FilterBar';
import { EventCard } from './components/EventCard';
import { groupNewsFeed, isNewsForCompany, orderNewsCompanies } from './newsFeed';
import { EventDetailModal } from './components/EventDetailModal';
import { CeoMenu } from './components/ceo/CeoMenu';
import { useLang } from './i18n';
import { NewsEvent, CompanyProfile } from './types';
import { Newspaper, PlaySquare, MessagesSquare, TrendingUp, Landmark } from 'lucide-react';

const YoutubeMenu = lazy(() => import('./components/YoutubeMenu').then(module => ({ default: module.YoutubeMenu })));
const StrategyMenu = lazy(() => import('./components/StrategyMenu').then(module => ({ default: module.StrategyMenu })));
const SystemHealthMenu = lazy(() => import('./components/SystemHealthMenu').then(module => ({ default: module.SystemHealthMenu })));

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

  // Modals
  const [detailEvent, setDetailEvent] = useState<NewsEvent | null>(null);

  const [linkedVideoId, setLinkedVideoId] = useState(() => videoFromSearch(window.location.search));
  const [mainView, setMainView] = useState<'news' | 'ceo' | 'youtube' | 'strategy' | 'system'>(linkedVideoId ? 'youtube' : 'ceo');
  const [ceoPersonId, setCeoPersonId] = useState('');

  useEffect(() => {
    const restoreView = () => {
      const videoId = videoFromSearch(window.location.search);
      const view = videoId ? 'youtube' : window.history.state?.kNewsView;
      setLinkedVideoId(videoId);
      if (view === 'ceo' || view === 'youtube') setMainView(view);
    };
    window.addEventListener('popstate', restoreView);
    return () => window.removeEventListener('popstate', restoreView);
  }, []);

  const openCreatorSummary = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(event.currentTarget.href);
    const videoId = videoFromSearch(url.search);
    if (!videoId) return;
    event.preventDefault();
    window.history.replaceState({ ...window.history.state, kNewsView: 'ceo' }, '');
    window.history.pushState({ kNewsView: 'youtube' }, '', url);
    setLinkedVideoId(videoId);
    setMainView('youtube');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const closeLinkedVideo = () => {
    if (!linkedVideoId) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('video');
    if (url.hash.startsWith(`#topic-${linkedVideoId}-`)) url.hash = '';
    window.history.replaceState({ ...window.history.state, kNewsView: 'youtube' }, '', url);
    setLinkedVideoId(null);
  };

  const openView = (view: typeof mainView) => {
    if (view !== mainView) {
      closeLinkedVideo();
      setMainView(view);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const submitNewsSearch = () => {
    if (mainView !== 'news') setSelectedCompany('all');
    openView('news');
  };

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

  // Refresh only the public news view; hidden tabs do not poll.
  useEffect(() => {
    if (mainView !== 'news') return;
    return startVisiblePolling(() => { void fetchEvents(); });
  }, [mainView, fetchEvents]);

  // Filtered Events
  const newsFeed = useMemo(() => groupNewsFeed(events), [events]);
  const orderedNewsCompanies = useMemo(() => orderNewsCompanies(companies, newsFeed), [companies, newsFeed]);
  const filteredEvents = newsFeed.filter((e) => {
    if (selectedCompany !== 'all' && !isNewsForCompany(e, selectedCompany)) return false;

    // Search query
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase().trim();
      const matchTitle = e.title.toLowerCase().includes(q) || e.originalTitle?.toLowerCase().includes(q) || e.titleKo?.toLowerCase().includes(q);
      const matchBullets = e.summaryBulletPoints.some((b) => b.toLowerCase().includes(q));
      const matchCompanies = e.relatedCompanies?.some((c) => c.toLowerCase().includes(q));
      const matchImpacts = e.companyImpacts?.some((ci) => ci.companyName.toLowerCase().includes(q) || ci.rationale.toLowerCase().includes(q));
      const matchBiz = e.relatedBusinesses.some((b) => b.toLowerCase().includes(q));
      const matchSource = [e.primarySource, ...(e.relatedSources || [])].some(source =>
        source.name.toLowerCase().includes(q) || source.title?.toLowerCase().includes(q));
      if (!matchTitle && !matchBullets && !matchCompanies && !matchImpacts && !matchBiz && !matchSource) {
        return false;
      }
    }
    return true;
  });


  return (
    <div className="app-shell flex min-h-screen flex-col bg-[#090d16] pb-[var(--main-nav-space)] font-sans text-slate-100 selection:bg-cyan-500 selection:text-white">
      
      <Header search={<FilterBar searchQuery={searchQuery} setSearchQuery={setSearchQuery} onSearch={submitNewsSearch} />} />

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

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-6">
        <ScreenBoundary key={mainView} message={t('화면을 불러오지 못했습니다. 새로고침해 주세요.', 'Could not load this screen. Please refresh.')}>
        <Suspense fallback={<p role="status" className="text-sm text-slate-400">{t('화면을 불러오는 중…', 'Loading…')}</p>}>
        {mainView === 'youtube' ? (<YoutubeMenu linkedVideoId={linkedVideoId} onCloseLinkedVideo={closeLinkedVideo} />) : mainView === 'ceo' ? (
          <CeoMenu onVideoClick={openCreatorSummary} selectedId={ceoPersonId} onSelect={setCeoPersonId} />
        ) : mainView === 'strategy' ? (
          <StrategyMenu />
        ) : mainView === 'system' ? (
          <SystemHealthMenu />
        ) : (<>
        <a href={US_MARKET_CAP_SNAPSHOT.url} target="_blank" rel="noreferrer"
          className="mb-2 inline-block text-xs text-slate-400 hover:text-cyan-300 focus-visible:text-cyan-300">
          {t('미국 기업 시총 상위 10', 'Top 10 US companies by market cap')}
          {' · '}{US_MARKET_CAP_SNAPSHOT.date} {t('종가', 'close')} <span aria-hidden="true">↗</span>
        </a>
        <div className="news-filters mb-3 min-w-0 sm:mb-4">
          <CompanyTabs companies={orderedNewsCompanies} selectedCompany={selectedCompany} onSelectCompany={setSelectedCompany} />
        </div>

        {/* Events Feed */}
        {filteredEvents.length === 0 ? (
          <div className="py-12 text-center bg-slate-900/50 rounded-2xl border border-slate-800 p-6">
            <Newspaper className="w-8 h-8 text-slate-500 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-slate-300">
              {t('선택한 기업 및 조건에 맞는 뉴스가 없습니다.', 'No news matches the selected company and filters.')}
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              {t('다른 기업이나 검색 조건을 선택해 보세요.', 'Try another company or search filter.')}
            </p>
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

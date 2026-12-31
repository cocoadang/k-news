import React, { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import type { CeoApiResponse } from '../../ceo/types';
import { fetchCeoDataset } from '../../ceo/dataSource';
import { publicRead } from '../../publicRead';
import { CeoTimeline } from './timeline/CeoTimelineCandidate';
import { useVideoOutlooks } from './timeline/videoOutlookFeed';
import { useLang } from '../../i18n';

type PublicCeoView = Pick<CeoApiResponse, 'dataset' | 'status'>;
let lastPublicDataset: { view: PublicCeoView; fetchedAt: number } | undefined;
const readDataset = publicRead(async signal => {
  const { dataset, status } = await fetchCeoDataset(signal);
  const view = { dataset, status };
  lastPublicDataset = dataset && status !== 'not_loaded' ? { view, fetchedAt: Date.now() } : undefined;
  return view;
}, 30_000, view => !!view.dataset && view.status !== 'not_loaded');

export function useCeoPublicView() {
  const [view, setView] = useState<PublicCeoView | null>(() => lastPublicDataset
    && Date.now() - lastPublicDataset.fetchedAt < 120_000 ? lastPublicDataset.view : null);
  const [failed, setFailed] = useState(false);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const request = ++seq.current;
    setFailed(false);
    try {
      const publicView = await readDataset();
      if (request !== seq.current) return;
      setView(publicView);
    } catch {
      if (request === seq.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => { seq.current++; };
  }, [load]);

  return { view, failed, load };
}

/** The public CEO screen reads outlooks only. */
export function CeoMenu(props: Omit<ComponentProps<typeof CeoTimeline>, 'dataset'>) {
  const { t } = useLang();
  const { view, failed, load } = useCeoPublicView();
  const videoFeed = useVideoOutlooks();

  return (
    <div>
      {view?.dataset && view.status !== 'not_loaded' ? (
        <SectionBoundary label={t('전망', 'Outlook')}>
          <CeoTimeline dataset={view.dataset} videoFeed={videoFeed} {...props} />
        </SectionBoundary>
      ) : !view && !failed ? (
        <p role="status" className="py-2 text-sm text-slate-400">
          {t('발언 이력을 불러오는 중…', 'Loading outlooks…')}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-3 py-2 text-sm text-slate-300">
          <p role="status">{view?.status === 'not_loaded'
            ? t('아직 표시할 전망이 없습니다.', 'No outlooks are available yet.')
            : t('전망을 불러오지 못했습니다.', 'Could not load outlooks.')}</p>
          <button type="button" onClick={load} className="min-h-11 rounded-lg border border-slate-700 px-3 text-cyan-200 hover:bg-slate-800">
            {t('다시 시도', 'Retry')}
          </button>
        </div>
      )}
    </div>
  );
}

export function isLegacyStatement(s: any): boolean {
  return !!s && typeof s.spokenAt === 'object' && s.spokenAt !== null && Array.isArray(s.evidence) && !['reported_headline', 'reported_excerpt', 'video_quote'].includes(s.kind);
}

/** 한 영역에서 오류가 나도 페이지 전체가 하얗게 멈추지 않도록 그 영역만 안내문으로 바꿉니다. */
class SectionBoundary extends React.Component<{ label: string; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error('[CeoMenu]', this.props.label, e); }
  render() {
    return this.state.failed
      ? <p role="alert" className="rounded-lg border border-amber-700 bg-amber-950/30 p-4 text-amber-200">{this.props.label}을(를) 표시하지 못했습니다. 다른 영역은 계속 이용할 수 있습니다.</p>
      : this.props.children;
  }
}

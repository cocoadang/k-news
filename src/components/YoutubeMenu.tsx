import React, {useEffect,useId,useState,useRef,type MouseEvent} from 'react';
import {X} from 'lucide-react';
import {YoutubeSummaryBody} from './YoutubeSummaryBody';
import {programmesByLatestVideo} from './youtubeSummary.mjs';
import {ProfileFilters} from './ui';
import {useLang,tr,getLang} from '../i18n';
import {INVESTING_CHANNELS} from '../../server/wallstreet/programmes.mjs';
import {reviewedVideoSummaries} from '../../server/wallstreet/reviewedCryptoSummaries.mjs';

type Video={id:string;title:string;publishedAt:number|null;publishedDateOnly?:boolean;programmes:string[];status:string;source:string;url:string;summary:string|null};
// Only summaries already shipped as public editorial entries are bundled.
const reviewed: Video[] = reviewedVideoSummaries().sort((a,b)=>b.publishedAt-a.publishedAt);
const PUBLIC_RESPONSE_MAX_AGE_MS = 120000;
let lastPublished: { videos: Video[]; verifiedAt: number } | undefined;
const initialVideos = () => {
  if (!lastPublished) return reviewed;
  if (Date.now()-lastPublished.verifiedAt < PUBLIC_RESPONSE_MAX_AGE_MS) return lastPublished.videos;
  // Do not resurrect old bundled rows after a valid response has removed them.
  const liveIds = new Set(lastPublished.videos.map(v=>v.id));
  return reviewed.filter(v=>liveIds.has(v.id));
};
const isPublished = (value: unknown): value is Video => {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<Video>;
  return row.status === 'ready' && typeof row.id === 'string' && /^[\w-]{11}$/.test(row.id) &&
    typeof row.title === 'string' && (row.publishedAt === null || (typeof row.publishedAt === 'number' && Number.isFinite(row.publishedAt) && Math.abs(row.publishedAt) <= 8.64e15)) &&
    Array.isArray(row.programmes) && row.programmes.every(p => typeof p === 'string') &&
    typeof row.summary === 'string' && Boolean(row.summary.trim());
};
const programmesOf=():Record<string,string>=>({wallstreet:tr('월가 뉴스레터','Wall Street Newsletter'),bullbear:tr('홍장원의 불앤베어','Hong Jang-won Bull & Bear'),crypto:tr('크립토 PLUS','Crypto PLUS'),
  ...Object.fromEntries(INVESTING_CHANNELS.map(channel=>[channel.id,tr(channel.name,channel.nameEn)])),
});
const programmeProfiles: Readonly<Record<string, string>> = {
  wallstreet: 'sampro',
  bullbear: 'bullbear',
  crypto: 'sampro',
  ...Object.fromEntries(INVESTING_CHANNELS.map(channel => [channel.id, channel.id])),
};
const date=(value:number|null,dateOnly=false)=>value===null?tr('날짜 정보 없음','Date unknown'):new Intl.DateTimeFormat(getLang()==='ko'?'ko-KR':'en-US',{timeZone:'Asia/Seoul',dateStyle:'long',...(dateOnly?{}:{timeStyle:'short'})}).format(value)+(dateOnly||getLang()==='ko'?'':' KST');

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const {left, right, top, bottom} = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

export function YoutubeMenu({ linkedVideoId, onCloseLinkedVideo }: {
  linkedVideoId: string | null;
  onCloseLinkedVideo: () => void;
}) {
  const {t}=useLang();const programmes=programmesOf();
  const [videos,setVideos]=useState<Video[]>(initialVideos),[selected,setSelected]=useState<string|null>(null),[filter,setFilter]=useState('all');
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedBackdrop = useRef(false);
  const closeVideo = () => {
    setSelected(null);
    if (linkedVideoId) onCloseLinkedVideo();
  };
  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    const timeout=window.setTimeout(()=>controller.abort(),10000);
    fetch('/api/youtube/summaries',{credentials:'omit',signal:controller.signal}).then(async r=>{
      if(!r.ok)throw Error('read_failed');
      const body = await r.json();
      const rows: unknown = body?.videos;
      if(!Array.isArray(rows)||!rows.every(isPublished))throw Error('invalid_response');
      const published: Video[] = rows;
      if(new Set(published.map(v=>v.id)).size!==published.length)throw Error('invalid_response');
      if(!active || controller.signal.aborted)return;
      lastPublished={videos:published,verifiedAt:Date.now()};
      setVideos(published);
      setStatus('ready');
    }).catch(()=>{if(active)setStatus('error');}).finally(()=>window.clearTimeout(timeout));
    return ()=>{active=false;window.clearTimeout(timeout);controller.abort();};
  },[]);
  const activeVideoId = linkedVideoId ?? selected;
  const video = videos.find(row => row.id === activeVideoId);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, [activeVideoId]);

  return <section aria-label={t('유튜브 요약','YouTube summaries')} className="min-w-0 space-y-4 text-slate-200">
    {status==='loading' && <p role="status">{t('저장된 요약을 표시 중입니다. 최신 목록을 확인하고 있습니다.','Showing saved summaries. Checking for updates…')}</p>}
    {status==='error' && <p role="status">{t('최신 목록을 확인하지 못했습니다. 저장된 공개 요약을 표시합니다.','Could not check for updates. Showing saved public summaries.')}</p>}
    <>
       <ProfileFilters label={t('프로그램 필터','Programme filter')} selected={filter} onSelect={setFilter}
         options={[['all',t('전체','All')],...programmesByLatestVideo(programmes,videos)].map(([id,label]) => ({
           id, label, image: programmeProfiles[id] ? `/ceo-portraits/youtube-${programmeProfiles[id]}.webp` : undefined,
         }))} />
       <div className="grid min-w-0 gap-3 md:grid-cols-2">{videos.filter(v=>filter==='all'||v.programmes.includes(filter)).map(v=><button type="button" key={v.id} id={`video-${v.id}`} aria-haspopup="dialog" onClick={()=>setSelected(v.id)} className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-left hover:border-cyan-700 focus-visible:ring-2 focus-visible:ring-cyan-400">
         <span className="text-sm text-cyan-300">{v.programmes.map(p=>programmes[p]).join(' · ')||t('코너 정보 없음','No programme info')}</span><h2 className="my-2 break-words font-semibold leading-7 text-white">{v.title}</h2><p className="text-sm text-slate-400">{date(v.publishedAt,v.publishedDateOnly)}</p>
       </button>)}</div>
       {!videos.some(v=>filter==='all'||v.programmes.includes(filter)) && <p className="rounded-xl border border-dashed border-slate-700 p-6 text-slate-400">{status==='ready' ? t('이 코너에 저장된 영상이 없습니다. 새 결과가 저장되면 여기에 표시됩니다.','No saved videos for this programme yet.') : t('이 코너의 최신 요약 목록은 아직 확인하지 못했습니다.','The latest summary list for this programme has not been confirmed.')}</p>}
    </>
    {activeVideoId && <dialog ref={dialog} aria-labelledby={titleId} onClose={closeVideo}
      className="youtube-detail rounded-2xl border border-slate-700 bg-slate-900 text-slate-200 shadow-2xl"
      onPointerDown={event => { pressedBackdrop.current = isBackdrop(event); }}
      onClick={event => {
        if (pressedBackdrop.current && isBackdrop(event)) event.currentTarget.close();
        pressedBackdrop.current = false;
      }}>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/80 px-4 py-2 sm:px-6">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
          {video && <>
            <span className="break-words text-cyan-300">{video.programmes.map(p=>programmes[p]).join(' · ')||t('코너 정보 없음','No programme info')}</span>
            {video.publishedAt === null
              ? <span className="text-slate-400">{date(video.publishedAt)}</span>
              : <time className="text-slate-400" dateTime={new Date(video.publishedAt).toISOString()}>{date(video.publishedAt,video.publishedDateOnly)}</time>}
          </>}
        </div>
        <form method="dialog" className="shrink-0">
          <button autoFocus aria-label={t('닫기', 'Close')} className="inline-flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:ring-2 focus-visible:ring-cyan-400">
            <X className="size-5" aria-hidden="true" />
          </button>
        </form>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
        {video ? <>
          <h2 id={titleId} className="break-words text-lg font-bold leading-relaxed text-white sm:text-xl">{video.title}</h2>
          {video.summary && <YoutubeSummaryBody text={video.summary} videoId={video.id} />}
        </> : <>
          <h2 id={titleId} aria-live="polite" className="text-lg font-bold leading-relaxed text-white">{status === 'loading'
            ? t('이 영상의 공개 요약을 확인하고 있습니다.', 'Checking for this video’s public summary…')
            : status === 'error'
              ? t('이 영상의 공개 요약을 확인하지 못했습니다.', 'Could not check this video’s public summary.')
              : t('이 영상은 아직 공개 요약이 없습니다.', 'This video does not have a public summary yet.')}</h2>
          {status !== 'loading' && <a className="mt-3 inline-flex min-h-11 items-center text-cyan-300 hover:underline"
            href={`https://www.youtube.com/watch?v=${activeVideoId}`} target="_blank" rel="noreferrer">
            {t('유튜브 원본 보기', 'Watch on YouTube')} ↗
          </a>}
        </>}
      </div>
    </dialog>}
  </section>;
}

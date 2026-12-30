import { shortProfileName } from './shortProfileName';
import {useEffect,useMemo,useState} from 'react';
import {DetailDialog} from './DetailDialog';
import {useVideoOutlooks} from './ceo/timeline/videoOutlookFeed';
import {FeedCard,outlookBadge} from './EventCard';
import {YoutubeSummaryBody} from './YoutubeSummaryBody';
import {programmesByLatestVideo,summaryPreview} from './youtubeSummary.mjs';
import {ProfileFilters} from './ui';
import {useLang,tr} from '../i18n';
import {INVESTING_CHANNELS} from '../../server/wallstreet/programmes.mjs';
import {creatorOutlookEntries, creatorProfiles} from './ceo/timeline/creatorVideoOutlooks.mjs';
import {reviewedVideoSummaries} from '../../server/wallstreet/reviewedCryptoSummaries.mjs';

type Video={id:string;title:string;publishedAt:number|null;publishedDateOnly?:boolean;programmes:string[];status:string;source:string;url:string;summary:string|null};
// Only summaries already shipped as public editorial entries are bundled.
const reviewed: Video[] = reviewedVideoSummaries().sort((a,b)=>b.publishedAt-a.publishedAt);
// A reviewed passage is not a full episode summary. Only use it for an exact video deep link.
const passages = new Map([...creatorProfiles.values()].flatMap(channel =>
  creatorOutlookEntries(channel.id).map(entry => [entry.videoId, { ...entry, channel }] as const)));
const PAGE_SIZE = 40;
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
export function YoutubeMenu({ linkedVideoId, onCloseLinkedVideo }: {
  linkedVideoId: string | null;
  onCloseLinkedVideo: () => void;
}) {
  const {t,lang}=useLang();const programmes=programmesOf();
  const feed=useVideoOutlooks();
  const byVideo=useMemo(()=>new Map(feed?.rows.map(row=>[row.videoId,row])),[feed]);
  const [limit,setLimit]=useState(PAGE_SIZE);
  const [videos,setVideos]=useState<Video[]>(initialVideos),[selected,setSelected]=useState<string|null>(null),[filter,choose]=useState('all');
  const setFilter=(id:string)=>{choose(id);setLimit(PAGE_SIZE);};
  const filtered=videos.filter(v=>filter==='all'||v.programmes.includes(filter));
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const closeVideo = () => {
    setSelected(null);
    if (linkedVideoId) onCloseLinkedVideo();
    else if (selected && window.location.hash.startsWith(`#topic-${selected}-`)) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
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
  const passage = linkedVideoId ? passages.get(linkedVideoId) : undefined;
  return <section aria-label={t('유튜브 요약','YouTube summaries')} className="min-w-0 space-y-4 text-slate-200">
    {status==='loading' && <p role="status">{t('저장된 요약을 표시 중입니다. 최신 목록을 확인하고 있습니다.','Showing saved summaries. Checking for updates…')}</p>}
    {status==='error' && <p role="status">{t('최신 목록을 확인하지 못했습니다. 저장된 공개 요약을 표시합니다.','Could not check for updates. Showing saved public summaries.')}</p>}
    <>
       <ProfileFilters label={t('프로그램 필터','Programme filter')} selected={filter} onSelect={setFilter}
         options={[['all',t('전체','All')],...programmesByLatestVideo(programmes,videos)].map(([id,label]) => ({
           id, label: shortProfileName(label), image: programmeProfiles[id] ? `/ceo-portraits/youtube-${programmeProfiles[id]}.webp` : undefined,
         }))} />
       <ul className="space-y-3 sm:space-y-4">{filtered.slice(0,limit).map(v=>{
         // Only the exact episode's assessed passage can carry its badge.
         const reviewedEntry=passages.get(v.id);
         const live=byVideo.get(v.id);
         const assessment=reviewedEntry?.reviewedStance ?? live;
         const quote=reviewedEntry ? t(...reviewedEntry.text) : live?.text;
         return <li key={v.id} id={`video-${v.id}`} className="scroll-mt-24">
           <FeedCard label={v.programmes.map(p=>programmes[p]).filter(Boolean).join(' · ')||t('코너 정보 없음','No programme info')}
             date={v.publishedAt} dayOnly={v.publishedDateOnly} onClick={()=>setSelected(v.id)}
             badge={assessment && quote ? {...outlookBadge(assessment,lang==='en'),scope:assessment.scope[lang==='en'?1:0]} : undefined}
             title={v.title} summary={quote || summaryPreview(v.summary || '', v.id)}/>
         </li>;
       })}</ul>
       {filtered.length>limit && <button type="button" onClick={()=>setLimit(n=>n+PAGE_SIZE)}
         className="min-h-11 rounded-lg border border-slate-700 px-3 text-sm text-cyan-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-cyan-400">
         {t('더 보기','Show more')}
       </button>}
       {!filtered.length && <p className="rounded-xl border border-dashed border-slate-700 p-6 text-slate-400">{status==='ready' ? t('이 코너에 저장된 영상이 없습니다. 새 결과가 저장되면 여기에 표시됩니다.','No saved videos for this programme yet.') : t('이 코너의 최신 요약 목록은 아직 확인하지 못했습니다.','The latest summary list for this programme has not been confirmed.')}</p>}
    </>
    {activeVideoId && <DetailDialog key={activeVideoId} onClose={closeVideo}
      source={video?.programmes.map(p => programmes[p]).filter(Boolean).join(' · ') || (passage ? programmes[passage.channel.id] : t('유튜브 요약', 'YouTube'))}
      date={video?.publishedAt ?? passage?.date ?? null} dateOnly={video?.publishedDateOnly}
      title={video?.title || (passage && t(...passage.headline)) || (status === 'loading'
        ? t('이 영상의 공개 요약을 확인하고 있습니다.', 'Checking for this video’s public summary…')
        : status === 'error'
          ? t('이 영상의 공개 요약을 확인하지 못했습니다.', 'Could not check this video’s public summary.')
          : t('이 영상은 아직 공개 요약이 없습니다.', 'This video does not have a public summary yet.'))}
      href={passage?.url ?? `https://www.youtube.com/watch?v=${activeVideoId}`}>
      {video?.source==='gemini_video' && <p className="mb-3 text-sm text-slate-400">{t('Gemini 영상 음성인식 기반 · 발언과 시간은 원본 영상에서 확인해 주세요.', 'Gemini speech recognition · Verify wording and timestamps against the original video.')}</p>}
      {video?.summary ? <YoutubeSummaryBody text={video.summary} videoId={video.id} /> : passage && <section>
        <h3>{t('발언 요약', 'Statement summary')}</h3>
        <p>{t(...passage.text)}</p>
      </section>}
    </DetailDialog>}
  </section>;
}

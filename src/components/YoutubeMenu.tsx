import React, {useEffect,useId,useState,useRef,type MouseEvent} from 'react';
import {X} from 'lucide-react';
import {YoutubeSummaryBody} from './YoutubeSummaryBody';
import {chipClass} from './ui';
import {useLang,tr,getLang} from '../i18n';
import {INVESTING_CHANNELS} from '../../server/wallstreet/programmes.mjs';

type Video={id:string;title:string;publishedAt:number|null;publishedDateOnly?:boolean;programmes:string[];status:string;source:string;url:string;summary:string|null};
const programmesOf=():Record<string,string>=>({wallstreet:tr('월가 뉴스레터','Wall Street Newsletter'),bullbear:tr('홍장원의 불앤베어','Hong Jang-won Bull & Bear'),crypto:tr('크립토 PLUS','Crypto PLUS'),
  ...Object.fromEntries(INVESTING_CHANNELS.map(channel=>[channel.id,tr(channel.name,channel.nameEn)])),
});
const statusesOf=():Record<string,string>=>({ready:tr('요약 완료','Summary ready'),review_required:tr('검증 보류','Held for review'),unavailable:tr('처리 실패 / 이용 불가','Failed / unavailable'),processing:tr('처리 중','Processing'),not_generated:tr('요약 미생성','No summary yet')});
const date=(value:number|null,dateOnly=false)=>value===null?tr('날짜 정보 없음','Date unknown'):new Intl.DateTimeFormat(getLang()==='ko'?'ko-KR':'en-US',{timeZone:'Asia/Seoul',dateStyle:'long',...(dateOnly?{}:{timeStyle:'short'})}).format(value)+(dateOnly||getLang()==='ko'?'':' KST');

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const {left, right, top, bottom} = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

export function YoutubeMenu({isAdmin,onLogin}:{isAdmin:boolean;onLogin:()=>void}){
  const {t}=useLang();const programmes=programmesOf(),statuses=statusesOf();
  const [videos,setVideos]=useState<Video[]>([]),[selected,setSelected]=useState<string|null>(null),[filter,setFilter]=useState('all');
  const [status,setStatus]=useState<'loading'|'ready'|'error'|'auth'>('loading');
  const [version,setVersion]=useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const pressedBackdrop = useRef(false);
  const closeVideo = () => {
    setSelected(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has('video')) {
      url.searchParams.delete('video');
      window.history.replaceState(window.history.state, '', url);
    }
  };
  useEffect(()=>{
    setVideos([]);setSelected(null);
    const controller=new AbortController();setStatus('loading');
    fetch('/api/youtube/summaries',{credentials:'include',signal:controller.signal}).then(async r=>{
      if(r.status===401||r.status===403){setStatus('error');return;}
      if(!r.ok)throw Error('read_failed');
      const body=await r.json();if(!Array.isArray(body.videos))throw Error('invalid_response');
      setVideos(body.videos);const linked=new URLSearchParams(window.location.search).get('video');if(body.videos.some((v:Video)=>v.id===linked))setSelected(linked);setStatus('ready');
    }).catch(e=>{if(e.name!=='AbortError')setStatus('error');});
    return ()=>controller.abort();
  },[isAdmin,version]);
  const video=videos.find(v=>v.id===selected);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, [video]);

  return <section aria-label={t('유튜브 요약','YouTube summaries')} className="min-w-0 space-y-4 text-slate-200">
    {status==='loading'?<p role="status">{t('저장된 요약을 불러오는 중입니다.','Loading saved summaries…')}</p>:
     status==='error'?<p role="alert">{t('요약을 불러오지 못했습니다. 잠시 후 다시 접속해 주세요.','Could not load saved results. Please refresh in a moment.')}</p>:
     <>
       <div className="flex flex-wrap gap-2" aria-label={t('프로그램 필터','Programme filter')}>{Object.entries({all:t('전체','All'),...programmes}).map(([key,label])=><button key={key} className={chipClass(filter===key)} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>)}</div>
       <div className="grid min-w-0 gap-3 md:grid-cols-2">{videos.filter(v=>filter==='all'||v.programmes.includes(filter)).map(v=><button type="button" key={v.id} id={`video-${v.id}`} aria-haspopup="dialog" onClick={()=>setSelected(v.id)} className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-left hover:border-cyan-700 focus-visible:ring-2 focus-visible:ring-cyan-400">
         <span className="text-sm text-cyan-300">{v.programmes.map(p=>programmes[p]).join(' · ')||t('코너 정보 없음','No programme info')}</span><h2 className="my-2 break-words font-semibold leading-7 text-white">{v.title}</h2><p className="text-sm text-slate-400">{date(v.publishedAt,v.publishedDateOnly)}</p>{!(v.status==='ready'&&v.summary) &&
           <p className="mt-2 text-sm text-slate-400">{statuses[v.status]||t('상태 확인 필요','Status unknown')}</p>}
       </button>)}</div>
       {!videos.some(v=>filter==='all'||v.programmes.includes(filter))&&<p className="rounded-xl border border-dashed border-slate-700 p-6 text-slate-400">{t('이 코너에 저장된 영상이 없습니다. 새 결과가 저장되면 여기에 표시됩니다.','No saved videos for this programme yet.')}</p>}
     </>}
    {video && <dialog ref={dialog} aria-labelledby={titleId} onClose={closeVideo}
      className="youtube-detail rounded-2xl border border-slate-700 bg-slate-900 text-slate-200 shadow-2xl"
      onPointerDown={event => { pressedBackdrop.current = isBackdrop(event); }}
      onClick={event => {
        if (pressedBackdrop.current && isBackdrop(event)) event.currentTarget.close();
        pressedBackdrop.current = false;
      }}>
      <header className="flex shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950/80 px-4 py-2 sm:px-6">
        <span className="text-sm font-semibold">{t('유튜브 요약 상세', 'YouTube summary details')}</span>
        <form method="dialog">
          <button autoFocus aria-label={t('닫기', 'Close')} className="inline-flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:ring-2 focus-visible:ring-cyan-400">
            <X className="size-5" aria-hidden="true" />
          </button>
        </form>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
        <p className="text-sm text-cyan-300">{video.programmes.map(p=>programmes[p]).join(' · ')||t('코너 정보 없음','No programme info')}</p>
        <h2 id={titleId} className="mt-2 break-words text-lg font-bold leading-relaxed text-white sm:text-xl">{video.title}</h2>
        <p className="mt-2 text-sm text-slate-400">{date(video.publishedAt,video.publishedDateOnly)} · {statuses[video.status]||t('상태 확인 필요','Status unknown')}</p>
        {video.status==='ready'&&video.summary?<YoutubeSummaryBody text={video.summary} videoId={video.id}/>:<div className="mt-5 rounded-lg bg-amber-950/30 p-4 leading-7 text-amber-200">{t('아직 표시할 완료 요약이 없습니다. 검증 보류·미생성·처리 실패 결과를 완료 요약으로 표시하지 않습니다. 채팅에서 직접 검토해 전달한 요약은 이 저장소에 자동으로 등록되지 않습니다.','No finished summary to show yet. Held, missing or failed results are not shown as summaries.')}</div>}
      </div>
    </dialog>}
  </section>;
}

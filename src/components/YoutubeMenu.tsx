import React, {useEffect,useState,useRef} from 'react';
import {YoutubeSummaryBody} from './YoutubeSummaryBody';
import {summaryPreview} from './youtubeSummary.mjs';
import {chipClass,buttonClass} from './ui';
import {useLang,tr,getLang} from '../i18n';

type Video={id:string;title:string;publishedAt:number|null;programmes:string[];status:string;source:string;url:string;summary:string|null};
const programmesOf=():Record<string,string>=>({wallstreet:tr('월가 뉴스레터','Wall Street Newsletter'),bullbear:tr('홍장원의 불앤베어','Hong Jang-won Bull & Bear')});
const statusesOf=():Record<string,string>=>({ready:tr('요약 완료','Summary ready'),review_required:tr('검증 보류','Held for review'),unavailable:tr('처리 실패 / 이용 불가','Failed / unavailable'),processing:tr('처리 중','Processing'),not_generated:tr('요약 미생성','No summary yet')});
const date=(value:number|null)=>value===null?tr('날짜 정보 없음','Date unknown'):new Intl.DateTimeFormat(getLang()==='ko'?'ko-KR':'en-US',{timeZone:'Asia/Seoul',dateStyle:'long',timeStyle:'short'}).format(value)+(getLang()==='ko'?'':' KST');

export function YoutubeMenu({isAdmin,onLogin}:{isAdmin:boolean;onLogin:()=>void}){
  const {t}=useLang();const programmes=programmesOf(),statuses=statusesOf();
  const [videos,setVideos]=useState<Video[]>([]),[selected,setSelected]=useState<string|null>(null),[filter,setFilter]=useState('all');
  const [status,setStatus]=useState<'loading'|'ready'|'error'|'auth'>('loading');
  const [version,setVersion]=useState(0);
  const [running,setRunning]=useState(false);
  const [runMessage,setRunMessage]=useState('');
  async function runCollection() {
    setRunning(true);
    setRunMessage('');
    try {
      const response = await fetch('/api/admin/wallstreet/run', {
        method: 'POST',
        credentials: 'include',
        headers: {'X-Knews-Run-Id': crypto.randomUUID()},
      });
      const result = await response.json();
      if (!response.ok || result.status !== 'processed') {
        setRunMessage(result.status === 'manual_throttled'
          ? t('최근에 실행했습니다. 10분 뒤 다시 시도해 주세요.', 'Recently run. Try again in 10 minutes.')
          : t('수집 요청을 완료하지 못했습니다.', 'The collection request could not be completed.'));
        return;
      }
      setRunMessage(t('수집 실행을 마쳤습니다.', 'Collection run finished.'));
      setVersion(current => current + 1);
    } catch {
      setRunMessage(t('수집 결과를 확인하지 못했습니다.', 'Could not verify the collection result.'));
    } finally {
      setRunning(false);
    }
  }
  const listPosition=useRef(0);
  const openVideo=(id:string)=>{listPosition.current=window.scrollY;setSelected(id);window.scrollTo(0,0);};
  const closeVideo=()=>{setSelected(null);requestAnimationFrame(()=>{window.scrollTo(0,listPosition.current);document.getElementById(`video-${selected}`)?.focus({preventScroll:true});});};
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
  const button=buttonClass.secondary;
  return <section aria-label={t('유튜브 요약','YouTube summaries')} className="min-w-0 space-y-4 text-slate-200">
    {isAdmin && !video && <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={button} disabled={running} onClick={runCollection}>
        {running ? t('영상 수집 중…', 'Collecting videos…') : t('지금 영상 수집', 'Collect videos now')}
      </button>
      {runMessage && <span role="status" className="text-sm text-slate-300">{runMessage}</span>}
    </div>}
    {     status==='loading'?<p role="status">{t('저장된 요약을 불러오는 중입니다.','Loading saved summaries…')}</p>:
     status==='error'?<p role="alert">{t('요약을 불러오지 못했습니다. 잠시 후 다시 접속해 주세요.','Could not load saved results. Please refresh in a moment.')}</p>:
     video?<article className="youtube-detail min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-6">
       <div className="youtube-detail-header"><button type="button" className={`${button} youtube-list-back`} onClick={closeVideo}>← {t('영상 목록','Video list')}</button>
       <p className="mt-5 text-sm text-cyan-300">{video.programmes.map(p=>programmes[p]).join(' · ')||t('코너 정보 없음','No programme info')}</p>
       <h2 className="mt-3 break-words text-xl font-bold leading-relaxed text-white">{video.title}</h2>
       <p className="mt-2 text-sm text-slate-400">{date(video.publishedAt)} · {statuses[video.status]||t('상태 확인 필요','Status unknown')}</p>
       </div>{video.status==='ready'&&video.summary?<YoutubeSummaryBody text={video.summary} videoId={video.id}/>:<div className="mt-5 rounded-lg bg-amber-950/30 p-4 leading-7 text-amber-200">{t('아직 표시할 완료 요약이 없습니다. 검증 보류·미생성·처리 실패 결과를 완료 요약으로 표시하지 않습니다. 채팅에서 직접 검토해 전달한 요약은 이 저장소에 자동으로 등록되지 않습니다.','No finished summary to show yet. Held, missing or failed results are not shown as summaries.')}</div>}
     </article>:<>
       <div className="flex flex-wrap gap-2" aria-label={t('프로그램 필터','Programme filter')}>{Object.entries({all:t('전체','All'),...programmes}).map(([key,label])=><button key={key} className={chipClass(filter===key)} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>)}</div>
       <div className="grid min-w-0 gap-3 md:grid-cols-2">{videos.filter(v=>filter==='all'||v.programmes.includes(filter)).map(v=><button key={v.id} id={`video-${v.id}`} onClick={()=>openVideo(v.id)} className="min-w-0 rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-left hover:border-cyan-700 focus-visible:ring-2 focus-visible:ring-cyan-400">
         <span className="text-sm text-cyan-300">{v.programmes.map(p=>programmes[p]).join(' · ')||t('코너 정보 없음','No programme info')}</span><h2 className="my-2 break-words font-semibold leading-7 text-white">{v.title}</h2><p className="text-sm text-slate-400">{date(v.publishedAt)}</p>{v.status==='ready'&&v.summary
           ? <p className="mt-2 text-sm leading-relaxed text-slate-200">{summaryPreview(v.summary,v.id)}</p>
           : <p className="mt-2 text-sm text-slate-400">{statuses[v.status]||t('상태 확인 필요','Status unknown')}</p>}
       </button>)}</div>
       {!videos.some(v=>filter==='all'||v.programmes.includes(filter))&&<p className="rounded-xl border border-dashed border-slate-700 p-6 text-slate-400">{t('이 코너에 저장된 영상이 없습니다. 새 결과가 저장되면 여기에 표시됩니다.','No saved videos for this programme yet.')}</p>}
     </>}
  </section>;
}

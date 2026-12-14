import {useState} from 'react';
import {buttonClass} from './ui';
import {usesYouTubeUiCaptions} from '../../server/wallstreet/programmes.mjs';

type WaitingVideo = {id:string;title:string;url:string;programmes:string[];status:string};

function formatTranscript(videoId:string,input:string) {
  const text=input.trim().replace(/\r\n/g,'\n');
  if(text.startsWith('YouTube transcript')) return text;
  const lines=text.split('\n').map(line=>line.trim()).filter(Boolean);
  const timestamp=/^(?:\d+:)?\d+:\d{2}$/;
  const segments:string[]=[];
  let time='';
  let words:string[]=[];
  for(const line of lines){
    if(timestamp.test(line)){
      if(time&&words.length) segments.push(`[${time}] ${words.join(' ')}`);
      time=line;
      words=[];
    }else if(time){
      words.push(line);
    }
  }
  if(time&&words.length) segments.push(`[${time}] ${words.join(' ')}`);
  return ['YouTube transcript',`Video ID: ${videoId}`,...segments].join('\n');
}

export function CryptoTranscriptImport(){
  const [videos,setVideos]=useState<WaitingVideo[]>([]);
  const [selected,setSelected]=useState('');
  const [input,setInput]=useState('');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const video=videos.find(item=>item.id===selected);

  async function load(){
    setBusy(true);
    setStatus('영상 목록을 불러오는 중입니다.');
    try{
      const response=await fetch('/api/admin/wallstreet/library',{credentials:'include'});
      if(!response.ok) throw Error('load_failed');
      const body=await response.json();
      const waiting=(body.videos as WaitingVideo[]).filter(item=>item.programmes.some(usesYouTubeUiCaptions)&&
        ['not_generated','unavailable'].includes(item.status));
      setVideos(waiting);
      setSelected(value=>waiting.some(item=>item.id===value)?value:waiting[0]?.id||'');
      setStatus(waiting.length?'':'공개 자막을 기다리는 영상이 없습니다.');
    }catch{
      setStatus('영상 목록을 불러오지 못했습니다.');
    }finally{
      setBusy(false);
    }
  }

  async function save(){
    if(!video||!input.trim()||busy)return;
    setBusy(true);
    setStatus('자막을 확인하고 있습니다.');
    try{
      const response=await fetch('/api/admin/wallstreet/transcript',{
        method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          videoId:video.id,text:formatTranscript(video.id,input),
          provenance:{method:'youtube_ui',videoId:video.id},
        }),
      });
      const result=await response.json();
      if(result.status==='imported'){
        setStatus('자막을 등록했습니다. 다음 정기 실행에서 웹 요약을 처리합니다.');
        setInput('');
        setVideos(items=>items.filter(item=>item.id!==video.id));
        setSelected('');
      }else if(result.status==='already_recorded'||result.status==='previously_delivered_excluded'){
        setStatus('이미 등록된 영상입니다.');
      }else{
        setStatus('등록하지 못했습니다. 선택한 영상의 전체 자막과 타임스탬프를 확인해 주세요.');
      }
    }catch{
      setStatus('등록 응답을 확인하지 못했습니다. 목록을 새로고침해 상태를 확인해 주세요.');
    }finally{
      setBusy(false);
    }
  }

  return <details className="mt-4">
    <summary className="cursor-pointer text-sm text-slate-400">유튜브 공개 자막 등록</summary>
    <div className="mt-3 space-y-3">
      <button type="button" className={buttonClass.secondary} disabled={busy} onClick={load}>자막 대기 영상 조회</button>
      {videos.length>0&&<>
        <label className="block text-sm">영상
          <select className="admin-input mt-2" value={selected} onChange={event=>{setSelected(event.target.value);setInput('');}}>
            <option value="">영상 선택</option>
            {videos.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        {video&&<a className="block text-sm text-cyan-300" href={video.url} target="_blank" rel="noreferrer">유튜브에서 스크립트 열기 ↗</a>}
        <label className="block text-sm">타임스탬프가 포함된 전체 스크립트
          <textarea className="admin-input mt-2" value={input} onChange={event=>setInput(event.target.value)} rows={6} maxLength={250000}/>
        </label>
        <button type="button" className={buttonClass.secondary} disabled={busy||!video||!input.trim()} onClick={save}>자막 등록</button>
      </>}
      {status&&<p role="status" className="text-sm text-cyan-300">{status}</p>}
    </div>
  </details>;
}

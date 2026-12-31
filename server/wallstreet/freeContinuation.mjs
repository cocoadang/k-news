import {verifiedCaptionSource,acceptCaption,queueOrder} from './captionPipeline.mjs';
import {splitMessage} from './core.mjs';
import {createHash} from 'node:crypto';
import {reviewedVideoIds} from './reviewedVideoLibrary.mjs';
import {matchProgrammes} from './programmes.mjs';

const WEEK=7*86400000;
const step=180000;
export function extraSlot(raw,now){
  if(typeof raw!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(raw))return;
  const stamp=Date.parse(raw),slot=Math.floor(stamp/step)*step;
  if(Number.isSafeInteger(slot)&&slot%1800000!==0&&stamp-slot<=10000&&stamp<=now&&now-slot<step)return slot;
}
function work(r){
  return r.video?.durationSeconds>720 && !r.parts && !r.publication && !r.telegramParts &&
    ((r.stage==='text_waiting' && r.capture?.geminiProgress && !r.capture.geminiAt && !r.capture.jobId &&
      !r.transcript && !r.source && r.speech?.status!=='pending' && r.hold!=='metadata_not_verified') ||
     (r.stage==='text_summary' && r.source?.method==='gemini_video' && !!r.transcript));
}
// Stored on the small head in the same transaction as the verified state.
// An idle three-minute tick reads no caption data and never takes the lock.
export function wakeAt(s){
  const jobs=Object.values(s.videos||{}).filter(work);
  if(!jobs.length)return null;
  const b=s.freeVideoBudget;
  return Math.max(1,b?.pauseUntil||0,(b?.calls?.at(-1)?.at||0)+90000,
    Math.min(...jobs.map(r=>r.capture?.geminiNextAt||0)));
}

export async function advanceBrief({s,r,now,save,geminiVideo}){
  if(now-r.firstSeen>WEEK){
    delete r.freeBrief;r.stage='text_review_required';r.hold='gemini_summary_expired';await save();return;
  }
  const result=await geminiVideo.summarize({s,r,now,save});
  if(result.status==='pending'){
    r.hold='gemini_summary_pending';await save();return;
  }
  delete r.freeBrief;
  if(result.status!=='ok'){
    r.stage='text_review_required';r.hold='gemini_summary_review';await save();return;
  }
  r.webOnly=true;
  r.parts=splitMessage(result.message).map(text=>({text,hash:createHash('sha256').update(text).digest('hex'),status:'sent',webOnly:true}));
  r.stage='sent';delete r.hold;
  await save();return true;
}

export async function continueFree({store,c,clock,slot,geminiVideo}){
  const idle={status:'free_idle'};
  if(!c.enabled||!c.captionPipeline||!c.summaryApproved||c.combinedTokenCapVerified!==true||
     !geminiVideo?.summarize||!geminiVideo.run||!Number.isSafeInteger(slot)||slot%step||!(slot%1800000)||
     clock()<slot||clock()-slot>=step||!await store.freeDue(clock()))return idle;
  return store.exclusive(async(s,save)=>{
    const now=clock(),due=wakeAt(s);
    if(now<slot||now-slot>=step||!due||due>now||s.text?.lastFreeSlot>=slot)return idle;
    const r=Object.values(s.videos).filter(x=>work(x)&&x.recipient===c.recipient&&
      Number.isFinite(x.firstSeen)&&x.firstSeen<=now&&now-x.firstSeen<=WEEK&&
      !(x.capture?.geminiNextAt>now)&&!c.excludedVideoIds?.includes(x.video.id)&&!reviewedVideoIds.includes(x.video.id)&&
      x.programmes?.length===1&&!c.disabledProgrammes?.includes(x.programmes[0])&&
      (x.stage==='text_summary'?verifiedCaptionSource(x):
        x.video.discoveryMethod==='youtube_uploads_api'&&matchProgrammes(x.video,{activatedAt:c.activatedAt,now,maxAgeMs:WEEK,cryptoEpisodeOnly:true}).includes(x.programmes[0])))
      .sort((a,b)=>queueOrder(a,b,now))[0];
    if(!r)return idle;
    (s.text??={}).lastFreeSlot=slot;
    if(r.stage==='text_summary'){
      const done=await advanceBrief({s,r,now,save,geminiVideo});
      return {status:'free_summary',published:done?1:0};
    }
    const result=await geminiVideo.run({s,r,now,save});
    if(!acceptCaption(r,r.video,now,'gemini_video',result)){
      r.capture.lastAt=now;
      r.hold=result?.status==='pending'?'gemini_clip_pending':'gemini_video_unavailable';
      r.capture.nextAt=Math.max((Math.floor(now/1800000)+1)*1800000,r.capture.geminiNextAt||0);
    }
    await save();
    return {status:'free_clip',published:0};
  });
}

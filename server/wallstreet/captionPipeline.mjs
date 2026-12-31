import {captionMethods, trialBudget, tryTranscriptApi, tryGemini} from './extraCaptions.mjs';
import {createHash} from 'node:crypto';
import {matchProgrammes} from './programmes.mjs';
import {validateTranscript} from './core.mjs';
import {reserveSupadata,refundSupadata,programmeCapacity,programmeReserve} from './supadata.mjs';
import {reserveVidiq,refundVidiq} from './vidiqBudget.mjs';

const H=3600000, WINDOW=168*H, SLOT=H/2;
const delays=[.5,1,3,6,12,24,48,72,96,120,144,168].map(h=>h*H);
const methods=new Set(captionMethods);
const digest=segments=>createHash('sha256').update(JSON.stringify(segments)).digest('hex');
// Store only local outcome codes. Never persist watch URLs or provider messages.
const publicReasons=new Set(['watch_unverified','watch_restricted','watch_player_missing','watch_invalid_response','watch_metadata_mismatch','public_forbidden','track_unavailable','script_unavailable',
  'incomplete_korean_captions','public_timeout','invalid_video','public_unavailable',
  'script_rejected','script_forbidden','script_format','track_format','empty_track','public_rate_limited']);
export const safeCaptionReason=reason=>publicReasons.has(reason)?reason:'public_unavailable';
const kstDay=ms=>new Date(ms+9*H).toISOString().slice(0,10);

function isRegular(v,programmes,now,activatedAt=0){
  return programmes?.length===1 && v?.discoveryMethod==='youtube_uploads_api' &&
    matchProgrammes(v,{activatedAt,now,maxAgeMs:WINDOW,cryptoEpisodeOnly:true}).includes(programmes[0]);
}

export function verifiedCaptionSource(r){
  const p=r.source,v=r.video;
  return p?.pipeline===1 && methods.has(p.method) && Number.isFinite(p.verifiedAt) &&
    v?.id===p.videoId && v.channelId===p.channelId && v.durationSeconds===p.durationSeconds &&
    isRegular(v,r.programmes,p.verifiedAt) && /^[a-f0-9]{64}$/.test(p.sha256||'') &&
    (!r.transcript || digest(r.transcript)===p.sha256);
}

// Delays start at discovery, but eligibility ends seven days after publication.
// Give a late discovery one check in the last 12 hours if its ordinary retry
// would be too late. Read persisted schedules this way as well as new ones.
export function effectiveCaptionNextAt(r){
  const a=r.capture, next=a?.nextAt, published=r.video?.publishedAt;
  if(!Number.isFinite(next))return null;
  if(!Number.isFinite(published)||next<=published+WINDOW)return next;
  if(a.jobId||r.speech?.status==='pending'||!Number.isFinite(a.lastAt))return null;
  const finalSlot=Math.ceil((published+WINDOW-12*H)/SLOT)*SLOT;
  return a.lastAt+60000<finalSlot?finalSlot:null;
}

// Explicitly requested Dec 30 archive. Do not relax regular discovery.
const requestedArchive=r=>r.video?.id==='CpeLKIy3dPA'&&r.programmes?.length===1&&r.programmes[0]==='jeoningu';

export function captionDue(r,now,backfill=false){
  if(r.stage!=='text_waiting'||r.parts||r.publication||r.transcript||r.source||r.telegramParts||
    !Number.isFinite(r.firstSeen)||r.firstSeen>now||!Number.isFinite(r.video?.publishedAt)||
    r.video.publishedAt>now||now-r.video.publishedAt>WINDOW)return false;
  if(backfill==='gemini_video')return now-r.firstSeen>=SLOT && !r.capture?.geminiAt &&
    !r.capture?.jobId && r.speech?.status!=='pending' &&
    r.capture?.scriptFailure==='watch_restricted' && r.capture?.directFailure==='watch_restricted';
  if(backfill)return now-r.firstSeen>=SLOT &&
    (!r.capture?.backfillAt || (requestedArchive(r)&&r.hold==='metadata_not_verified'&&!r.capture?.archiveCheckedAt)) &&
    !r.capture?.transcriptAt && !r.capture?.jobId && r.speech?.status!=='pending';
  if(!r.capture?.nextAt)return true;
  const next=effectiveCaptionNextAt(r);
  return next!==null&&now+60000>=next;
}

export function acceptCaption(r,v,now,method,result){
    const a=r.capture;
    if(result?.status!=='ok')return false;
    const t=result.segments;
    try{ validateTranscript(t,v); }catch{return false;}
    if(t.length<20 || t[0].start>90 || t.at(-1).start<v.durationSeconds-90 ||
       t.some((x,i)=>i>0&&x.start-t[i-1].start>180))return false;
    r.transcript=t;
    r.source={method,pipeline:1,verifiedAt:now,videoId:v.id,channelId:v.channelId,
      durationSeconds:v.durationSeconds,sha256:digest(t)};
    r.stage='text_summary';a.lastAt=now;
    delete a.geminiNextAt;delete a.geminiProgress;delete r.hold;delete a.nextAt;delete a.jobId;delete r.captionFailure;
    return true;
}

export function queueOrder(a,b,now=0){
  const rank=r=>r.speech?.status==='pending'||r.capture?.jobId?0:r.stage==='text_summary'||r.capture?.geminiProgress?1:
    Number.isFinite(r.firstSeen)&&now-r.firstSeen>=6*H?2:3;
  return rank(a)-rank(b) || (a.capture?.lastAt||0)-(b.capture?.lastAt||0) ||
    (b.video?.publishedAt||0)-(a.video?.publishedAt||0);
}

// The slot's actual start time varies by a few seconds. Anchor retries to first detection.
// A provider can run at most once per video unless non-billing was positively verified.
export async function collectCaptions({r,s,c,now,clock,save,backfill=false,verifyDiscoveredVideo,publicCaptions,transcriptApi,supadata,captions,geminiVideo,speech,deadlineAt}){
  if(!captionDue(r,now,backfill)||c.excludedVideoIds?.includes(r.video.id)||
     r.programmes?.some(id=>c.disabledProgrammes?.includes(id)))return;
  const a=r.capture??={};
  const videoOnly=backfill==='gemini_video';
  if(videoOnly){
    if(!geminiVideo?.run || c.captionBackfill?.mode!=='gemini_video' ||
       !(c.captionBackfill.until>now) || !c.captionBackfill.ids?.includes(r.video.id))return;
  }else if(backfill){
    if(!transcriptApi||s.transcriptApi?.pauseUntil>now||s.transcriptApi?.ids?.length>=transcriptApi.limit)return;
    // One early check only. Preserve pending jobs and the normal retry schedule.
    a.backfillAt=now;
    if(requestedArchive(r))a.archiveCheckedAt=now;
    await save();
  }
  const age=now-r.firstSeen+60000;
  const room=ms=>deadlineAt-clock()>ms;
  let dailyHold=false;
  const retry=async(reason,soon=false)=>{
    a.lastAt=now;
    if(backfill){ r.hold=reason; await save(); return; }
    const next=delays.find(d=>d>age);
    // Poll accepted jobs in the following slot even if the previous clock arrived late.
    a.nextAt=soon?(Math.floor(now/SLOT)+1)*SLOT:next?r.firstSeen+next:now+24*H;
    if(reason==='gemini_clip_pending' && a.geminiNextAt>now)a.nextAt=a.geminiNextAt;
    // A 12/24-hour backoff should not miss the next available daily quota.
    // Use an existing scheduler tick, and never pull a pending job forward.
    if(dailyHold&&!soon&&!a.jobId&&r.speech?.status!=='pending'){
      const midnight=Date.parse(kstDay(now)+'T00:00:00+09:00')+24*H;
      if(midnight<=v.publishedAt+WINDOW)a.nextAt=Math.min(a.nextAt,midnight);
    }
    // Keep the original out-of-window timestamp when there is no retry left.
    // Removing nextAt would requeue the row as if it had never been tried.
    a.nextAt=effectiveCaptionNextAt(r)??a.nextAt;
    r.hold=reason;
    await save();
  };
  let v;
  try { v=await verifyDiscoveredVideo(r.video,now,false,true,backfill&&requestedArchive(r)); } catch { /* no charge */ }
  if(!isRegular(v,r.programmes,now,c.activatedAt)||v.id!==r.video.id||v.channelId!==r.video.channelId)
    return retry('metadata_not_verified');
  r.video=v;
  const accept=(method,result)=>acceptCaption(r,v,now,method,result);

  // Signed, time-limited recovery. Preserve the scheduled slot and all other
  // provider reservations. Only a validated capture enters the normal budget.
  if(videoOnly){
    if(!room(72000))return;
    const result=await tryGemini({s,r,now,save,geminiVideo});
    if(accept('gemini_video',result)||result?.status==='pending')r.webOnly=true;
    return save();
  }
  if(a.jobId){
    let answer;
    try{answer=await supadata?.poll(a.jobId);}catch{/* No repeat submission. */}
    if(accept('supadata_native',answer))return save();
    if((!answer||answer.status==='pending')&&now-a.submittedAt<2*H)return retry('native_job_pending',true);
    delete a.jobId;
  }
  if(r.speech?.status==='pending' && now-r.speech.at>=6*H){
    r.speech.status='closed';delete r.speech.jobId;
  }
  if(r.speech?.status!=='pending'){
    // Both paths share a verified watch page. Only back off repeated access
    // denials, never ordinary missing captions, pending jobs or other providers.
    if(!(a.watchRetryAt>now) || now+6*H>=v.publishedAt+WINDOW){
      delete a.watchRetryAt;
      for(const [method,fn] of [['public_script','script'],['direct_caption','direct']]){
        let result;
        try{result=await publicCaptions?.[fn](v);}catch{/* transient free source failure */}
        if(accept(method,result))return save();
        a[fn+'Failure']=result?.status==='ok'?'incomplete_korean_captions':safeCaptionReason(result?.reason);
      }
      a.freeChecks=(a.freeChecks||0)+1;
      if(a.scriptFailure==='watch_restricted' && a.directFailure==='watch_restricted'){
        a.watchDenials=(a.watchDenials||0)+1;
        if(a.watchDenials>=2)a.watchRetryAt=now+3*H;
      }else delete a.watchDenials;
    }
    // Manual recovery is restricted to the existing explicit ID allowlist.
    if(backfill){
      if(!room(23000))return retry('caption_worker_deadline',true);
      const result=await tryTranscriptApi({s,r,now,save,transcriptApi});
      if(accept('transcript_api',result))return save();
      return retry('free_caption_wait');
    }
    // Continue a validated series after public checks without spending other
    // credits on the same work. If the free service is blocked, preserve the
    // normal fallback schedule. Never start two clips in one worker.
    const continuing=!!a.geminiProgress && !!geminiVideo?.run;
    if(continuing){
      if(!room(72000))return retry('caption_worker_deadline',true);
      const result=await tryGemini({s,r,now,save,geminiVideo});
      if(accept('gemini_video',result))return save();
      if(result?.status==='pending')return retry('gemini_clip_pending',true);
      if(a.geminiProgress && s.freeVideoBudget?.calls?.some(x=>now-x.at<90000))
        return retry('gemini_clip_pending',true);
    }
    const trial=trialBudget(s.transcriptApi,transcriptApi?.limit);
    // At the first retry give renewable quotas first refusal. Keep the original
    // delays on installations without the trial provider.
    const early=!!trial && age>=SLOT;
    // A late scheduled retry must not turn a single 429 into a 24-hour wait.
    // Retry only the free paths more frequently, closing the loop after two checks.
    if(!early && a.directFailure==='public_rate_limited' && age>=H && (a.rateRetries||0)<2 && now+SLOT<v.publishedAt+WINDOW){
      a.rateRetries=(a.rateRetries||0)+1;
      return retry('public_rate_limited',true);
    }
    if(!early && age<H)return retry('free_caption_wait');

    let reason='caption_retry_scheduled';
    const today=kstDay(now);
    const nativeEligible=!a.nativeClosed&&!r.danteClosed&&!r.supadataAttempts&&c.supadataApproved&&supadata;
    const rolling=c.supadataRollingBudget===true;
    const capacity=rolling?programmeCapacity(s.supadata,c,now):null;
    // Prefer the unbilled end-to-end path for long videos under pressure.
    // Keep public checks first and let a blocked project fall through.
    const preferFree=rolling && capacity && (capacity.used>=c.supadataCycleLimit*.8 || !capacity.programmeAvailable)
      && !continuing && !a.geminiAt && geminiVideo?.run && geminiVideo?.summarize
      && v.durationSeconds>720 && v.durationSeconds<=5400 && room(72000);
    if(preferFree){
      const result=await tryGemini({s,r,now,save,geminiVideo});
      if(accept('gemini_video',result))return save();
      if(result?.status==='pending')return retry('gemini_clip_pending',true);
    }
    if(nativeEligible && rolling && !capacity?.programmeAvailable){
      dailyHold=!!capacity?.nextProgrammeAt && Date.parse(capacity.nextProgrammeAt)<=now+24*H;
      reason='supadata_quota_or_account';
    }else if(nativeEligible){
      if(!room(40000))return retry('caption_worker_deadline',true);
      let before,reserved=false;
      try{
        before=await supadata.balance();
        // Keep seven credits for the shared CEO and publisher queue.
        reserved=before.remaining>programmeReserve+(capacity?.today||0) && reserveSupadata(s,before,now,{...c,supadataCycleLimit:c.supadataCycleLimit-programmeReserve});
      }catch{/* unverified account must never consume credits */}
      if(!reserved)reason='supadata_quota_or_account';
      else{
        a.nativeClosed=true;a.nativeCount=(a.nativeCount||0)+1;a.submittedAt=now;
        r.stage='supadata_inflight';await save();
        let answer;
        try{answer=await supadata.get(v.id,{lang:'ko'});}catch{/* keep charge reservation */}
        if(accept('supadata_native',answer))return save();
        r.stage='text_waiting';
        if(answer?.status==='pending'&&answer.jobId){
          a.jobId=answer.jobId;return retry('native_job_pending',true);
        }
        // HTTP 206 and timeouts may be billable. Never infer non-billing from
        // an unchanged balance alone when the provider accepted the request.
        if(answer?.status==='unavailable' && (answer.billed===0 || (answer.billed==null&&answer.httpStatus>=500))){
          refundSupadata(s,now);
          if(a.nativeCount<3)delete a.nativeClosed;
        }
        reason='native_caption_unavailable';
        await save();
      }
    }
    if(!early && age<3*H)return retry(reason);
    const vidiqEligible=!a.vidiqClosed&&!r.vidiqAttempts&&c.vidiqApproved&&captions;
    if(vidiqEligible && Date.parse(s.vidiq?.cycle)>now && s.vidiq?.days?.[today]>=5){
      dailyHold=true;
      reason='vidiq_quota_or_account';
    }else if(vidiqEligible){
      if(!room(55000))return retry('caption_worker_deadline',true);
      let before,reserved=false;
      try{
        before=await captions.balance();
        reserved=reserveVidiq(s,before,now);
      }catch{/* keep free recovery available */}
      if(!reserved)reason='vidiq_quota_or_account';
      else{
        a.vidiqClosed=true;a.vidiqCount=(a.vidiqCount||0)+1;
        r.stage='vidiq_inflight';await save();
        let answer;
        try{answer=await captions.get(v.id);}catch{/* retain the full reservation */}
        if(accept('vidiq',answer))return save();
        r.stage='text_waiting';
        if(answer?.status==='processing'&&answer.billed===0){
          refundVidiq(s,now);
          if(a.vidiqCount<2)delete a.vidiqClosed;
        }
        if(answer?.status==='processing'&&age<6*H)return retry('vidiq_caption_processing');
        reason='vidiq_caption_unavailable';
        await save();
      }
    }
    // Hold the final credits for videos still missing after several free checks.
    const minimumAge=trial?.mode==='critical'?6*H:trial?.mode==='low'?3*H:SLOT;
    if(trial?.remaining>0 && age>=minimumAge && !a.transcriptAt && !(s.transcriptApi?.pauseUntil>now)){
      if(!room(23000))return retry('caption_worker_deadline',true);
      const result=await tryTranscriptApi({s,r,now,save,transcriptApi});
      if(accept('transcript_api',result))return save();
    }
    const earlyLong=early && geminiVideo?.summarize && v.durationSeconds>720 && v.durationSeconds<=5400;
    if(age<3*H && !earlyLong)return retry(reason);
    if(!preferFree && !continuing && geminiVideo && !a.geminiAt && room(72000)){
      const result=await tryGemini({s,r,now,save,geminiVideo});
      if(accept('gemini_video',result))return save();
      if(result?.status==='pending')return retry('gemini_clip_pending',true);
      if(result)reason='gemini_video_unavailable';
    }
    if(age<6*H||!speech||!c.speech?.enabled||r.speech)return retry(reason);
  }
  if(!speech || !c.speech?.enabled)return retry('speech_unavailable');
  // The speech provider persists its own pre-call reservation. Storage errors
  // must propagate, never continue after losing the Firestore ownership lock.
  const result=await speech.run({s,r,c,now,save,deadlineAt});
  if(accept('speech',result))return save();
  return retry(result.status==='pending'?'speech_job_pending':result.status==='held'?'speech_budget_or_limit':'speech_unavailable',
    result.status==='pending'||result.reason==='speech_deadline');
}

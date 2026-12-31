import {extraSlot} from './freeContinuation.mjs';
import { youtubeScheduleDecision } from './schedule.mjs';
import { wallstreetConfig } from './config.mjs';
import { tick } from './core.mjs';
import { FirestoreWallstreetStore } from './firestoreStore.mjs';

export function createWallstreetRuntime({getFirestore,config={enabled:false},providers=null}) {
  return {
    status:()=>({status:config.enabled===true ? 'requires_provider_readiness' : 'disabled',intervalMs:600000}),
    async run() {
      if(config.enabled!==true) return {status:'disabled'};
      if(!providers?.discovery || !providers?.captions || !providers?.summarizer || !providers?.telegram) throw Error('wallstreet_providers_not_configured');
      const db=getFirestore();
      if(!db) throw Error('wallstreet_firestore_unavailable');
      const store=new FirestoreWallstreetStore(db);
      // Enforce scheduler cadence in the same distributed lock as budget and outbox.
      const throttledStore={exclusive:fn=>store.exclusive(async(state,save)=>{
        const now=Date.now();
        if(state.lastStartedAt && now-state.lastStartedAt<600000) return {status:'throttled'};
        state.lastStartedAt=now; await save();
        return fn(state,save);
      })};
      return tick({...providers,store:throttledStore,config});
    }
  };
}
// Register against the existing Express app without importing its startup side effects.
const SCHEDULE_OUTCOMES=new Map([
  ['ignored_schedule_time','ignored'],['scheduled_slot_already_processed_or_not_due','duplicate_or_not_due'],
  ['caption_retry_duplicate','duplicate_or_not_due'],['scheduled_slot_expired','ignored'],
  ['processed','processed'],['caption_retry_processed','processed'],['caption_retry_idle','idle'],
  ['disabled','disabled'],['caption_retry_disabled','disabled'],['unavailable','failed'],['wallstreet_locked','failed'],
]);
function logScheduleOutcome(decision,status,startedAt,result){
  const outcome=SCHEDULE_OUTCOMES.get(status)||'other';
  const receipt={severity:outcome==='failed'?'ERROR':outcome==='ignored'||outcome==='disabled'?'WARNING':'INFO',
    event:'youtube_schedule_outcome',mode:decision.mode,source:decision.source,
    status:SCHEDULE_OUTCOMES.has(status)?status:'other',outcome,
    elapsedMs:Math.max(0,Date.now()-startedAt)};
  if(decision.reason)receipt.reason=decision.reason;
  if(Number.isFinite(decision.slotAt))receipt.slotAt=new Date(decision.slotAt).toISOString();
  if(Number.isFinite(decision.jitterMs))receipt.jitterMs=decision.jitterMs;
  const collection=result?.collection;
  if(collection&&['channels','completeChannels','discovered'].every(key=>Number.isSafeInteger(collection[key])&&collection[key]>=0)){
    receipt.collection={ran:collection.ran===true,channels:collection.channels,
      completeChannels:collection.completeChannels,discovered:collection.discovered};
  }
  const recon=result?.reconciliation;
  // Log only aggregate counts and allowlisted outcomes. Never log the request,
  // headers, exception, metadata, tokens, raw result, or video-level stages.
  if(recon&&typeof recon==='object'){
    const channels=Object.values(recon.channels||{});
    receipt.reconciliation={channels:channels.length,
      completeChannels:channels.filter(x=>x?.manifestComplete===true&&x.at===recon.at).length,
      complete:recon.complete===true,inProgress:recon.inProgress===true};
    if(Number.isSafeInteger(recon.ledger?.candidates))receipt.reconciliation.candidates=recon.ledger.candidates;
    if(Number.isSafeInteger(recon.ledger?.eligiblePending))receipt.reconciliation.eligiblePending=recon.ledger.eligiblePending;
  }
  console.info(JSON.stringify(receipt));
}
export function registerWallstreetRoutes(app,{runtime,verifyAdmin,verifyJob,publicSummaries,onRunFinished}) {
  app.post('/api/admin/wallstreet/channel-test',verifyAdmin,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{const result=await runtime.sendChannelTest(req.body?.videoId);res.status(['sent','already_sent'].includes(result.status)?200:409).json(result);}
    catch{res.status(503).json({status:'review_required'});}
  });
  // publicSummaries: 서버가 넘겨주는 캐시·압축 응답기(없으면 매번 저장 상태를 읽음)
  app.get('/api/youtube/summaries',async(req,res)=>{
    try{if(publicSummaries)return await publicSummaries(req,res);res.setHeader('Cache-Control','no-store');res.json(await runtime.publicLibrary());}
    catch{res.setHeader('Cache-Control','no-store');res.status(503).json({status:'unavailable'});}
  });
  app.get('/api/admin/wallstreet/library',verifyAdmin,async(_req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try{res.json(await runtime.library());}catch{res.status(503).json({status:'unavailable'});}
  });
  // Dedicated authenticated job, independent of existing news polling and admin endpoints.
  if(verifyJob)app.post('/api/jobs/youtube-summaries',verifyJob,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    const startedAt=Date.now();
    const decision=youtubeScheduleDecision(req.get?.('X-CloudScheduler-ScheduleTime'),wallstreetConfig.dailyCheckTimes,startedAt);
    const {mode,slotAt}=decision;
    if(mode==='skip'&&decision.reason==='outside_schedule_jitter'){
      const slot=extraSlot(req.get?.('X-CloudScheduler-ScheduleTime'),startedAt);
      if(slot!==undefined){
        try{
          const result=await runtime.run({freeSlot:slot});
          if(result?.published>0)onRunFinished?.();
          return res.json(result);
        }catch{return res.status(503).json({status:'free_continuation_unavailable'});}
      }
    }
    if(mode==='skip'){
      logScheduleOutcome(decision,'ignored_schedule_time',startedAt);
      return res.json({status:'ignored_schedule_time'});
    }
    let invalidate=mode==='regular';
    try{
      const result=await runtime.run({scheduledSlotAt:slotAt,...(mode==='retry'?{retryOnly:true}:{})});
      if(result?.published>0)invalidate=true;
      logScheduleOutcome(decision,result?.status,startedAt,result);
      res.json(result);
    }catch(error){
      logScheduleOutcome(decision,error?.message==='wallstreet_locked'?'wallstreet_locked':'unavailable',startedAt);
      res.status(503).json({status:'unavailable',message:'Review durable state before retry.'});
    }finally{
      if(invalidate)onRunFinished?.();
    }
  });
  if(verifyJob)app.post('/api/jobs/youtube-fast',verifyJob,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.get?.('X-Knews-Fast-Probe')==='1')return res.json({status:runtime.fastLaneReady?.()===true?'ready_read_only':'not_ready'});
    if(runtime.fastLaneClockMatches?.(req.get?.('X-Knews-Fast-Clock-Ends-At-Ms'))!==true)return res.status(409).json({status:'fast_pilot_clock_mismatch'});
    try{const result=await runtime.run({fastLane:true});if(result.published>0)onRunFinished?.();res.json(result);}
    catch(error){const status=error?.message==='wallstreet_locked'?'wallstreet_locked':'unavailable';res.status(503).json({status});}
  });
  app.post('/api/admin/wallstreet/transcript',verifyAdmin,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try {res.json(await runtime.importTranscript(req.body));}
    catch {res.status(400).json({status:'import_rejected'});}
  });
  app.get('/api/admin/wallstreet/status',verifyAdmin,(_req,res)=>{
    res.setHeader('Cache-Control','no-store');res.json(runtime.status());
  });
  app.post('/api/admin/wallstreet/run',verifyAdmin,async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    const manualRunId=req.get('X-Knews-Run-Id');
    if(typeof manualRunId!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{15,79}$/.test(manualRunId))return res.status(400).json({status:'manual_run_id_required'});
    try {res.json(await runtime.run({manualRunId}));onRunFinished?.();}
    catch(error) {
      const status=error?.message==='wallstreet_locked'?'wallstreet_locked':'unavailable';
      res.status(503).json({status,message:'Wallstreet job unavailable; inspect durable state before retry.'});
    }
  });
}

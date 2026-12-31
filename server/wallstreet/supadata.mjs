import {setTimeout as delay} from 'node:timers/promises';
const ORIGIN='https://api.supadata.ai/v1/';
const validJob=id=>typeof id==='string' && /^[\w-]{1,120}$/.test(id);

// Share one instance across balance, native and STT calls for the same free account.
export function createSupadataFetch(fetcher=fetch,minSpacingMs=0){
  if(!Number.isSafeInteger(minSpacingMs)||minSpacingMs<0)throw Error('supadata_invalid_spacing');
  if(!minSpacingMs)return fetcher;
  let queue=Promise.resolve(),next=0;
  return (url,options)=>{
    const request=queue.then(async()=>{
      const wait=next-Date.now();
      if(wait>0)await delay(wait,undefined,{signal:options?.signal});
      options?.signal?.throwIfAborted();
      next=Date.now()+minSpacingMs;
      return fetcher(url,options);
    });
    queue=request.then(()=>{},()=>{});
    return request;
  };
}

function billable(response){
  const header=response.headers?.get?.('x-billable-requests');
  // Never coerce null, '', duplicated or fractional headers to a zero charge.
  // The 202 value is a precharge estimate. A poll's zero is for that GET only.
  const count=typeof header==='string' && /^(0|[1-9]\d*)$/.test(header) ? Number(header) : undefined;
  const billed=Number.isSafeInteger(count)?count:undefined;
  // YouTube native lookup is billable even when it returns Transcript Unavailable.
  return response.status===206 ? Math.max(1,billed??1) : billed;
}

function decode(b,lang){
  const language=value=>typeof value==='string' && value.toLowerCase().split(/[-_]/)[0]===lang;
  if(!language(b?.lang)||!Array.isArray(b.content)||!b.content.length||b.content.length>20000)throw Error('supadata_korean_required');
  let last=-1;
  return b.content.map(s=>{
    if(!Number.isFinite(s?.offset)||s.offset<last||s.offset<0||!Number.isFinite(s.duration)||s.duration<0||
       (s.lang!==undefined&&!language(s.lang))||typeof s.text!=='string'||!s.text.trim())throw Error('supadata_segment_invalid');
    last=s.offset;return {start:s.offset/1000,text:s.text};
  });
}

export function createSupadataProvider({apiKey,organizationId,approved=false,fetcher=fetch,minSpacingMs=0}){
  const send=createSupadataFetch(fetcher,minSpacingMs);
  async function request(path,query,timeoutMs){
    if(!approved||!apiKey||!organizationId)throw Error('supadata_not_configured');
    const url=new URL(path,ORIGIN);if(query)url.search=new URLSearchParams(query);
    let res;
    try{res=await send(url.toString(),{method:'GET',redirect:'error',headers:{'x-api-key':apiKey},signal:AbortSignal.timeout(timeoutMs)});}
    catch{throw Error('supadata_transport_uncertain');}
    const status=res.status,billed=billable(res);
    if(status!==200&&status!==202)return {status,billed};
    try{
      const text=await res.text();
      if(text.length>2_000_000)throw Error('supadata_response_too_large');
      return {status,billed,data:JSON.parse(text)};
    }catch{throw Object.assign(Error('supadata_response_invalid'),{billed});}
  }
  return {
    async balance(){
      const r=await request('me',null,5000),b=r.data;
      if(r.status!==200||b?.organizationId!==organizationId||!['free','free (100/mo)'].includes(b.plan?.trim().toLowerCase())||
         b.maxCredits!==100||!Number.isSafeInteger(b.usedCredits)||b.usedCredits<0||b.usedCredits>100)throw Error('supadata_free_balance_unverified');
      return {organizationId,maximum:100,remaining:100-b.usedCredits,used:b.usedCredits};
    },
    async get(videoId,{lang='ko'}={}){
      if(typeof videoId!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(videoId))throw Error('supadata_video_id');
      if(!['ko','en'].includes(lang))throw Error('supadata_lang');
      const {status,data,billed}=await request('transcript',{url:'https://www.youtube.com/watch?v='+videoId,mode:'native',lang,text:'false'},25000);
      if(status===202&&validJob(data?.jobId))return {status:'pending',jobId:data.jobId,billed};
      if(status!==200)return {status:'unavailable',reason:status===202?'supadata_job_invalid':'supadata_http_'+status,httpStatus:status,billed};
      try{return {status:'ok',segments:decode(data,lang),billed};}
      catch(error){throw Object.assign(error,{billed});}
    },
    async poll(jobId,{lang='ko'}={}){
      if(!validJob(jobId))throw Error('supadata_job_id');
      if(!['ko','en'].includes(lang))throw Error('supadata_lang');
      let result;
      try{result=await request('transcript/'+jobId,null,8000);}
      catch(error){
        if(error.message==='supadata_transport_uncertain')return {status:'pending',jobId,billed:undefined};
        return {status:'unavailable',reason:error.message,billed:error.billed};
      }
      const {status,data,billed}=result;
      if(status===202||status===429||status>=500||(status===200&&['queued','active'].includes(data?.status)))
        return {status:'pending',jobId,billed};
      if(status!==200||data?.status!=='completed'||(data.jobId!==undefined&&data.jobId!==jobId))
        return {status:'unavailable',reason:status===200?'supadata_job_failed':'supadata_http_'+status,httpStatus:status,billed};
      try{return {status:'ok',segments:decode(data,lang),billed};}
      catch(error){return {status:'unavailable',reason:error.message,billed};}
    }
  };
}

export const programmeReserve=7;
const dayMs=86400000;
const kstDay=ms=>new Date(ms+9*3600000).toISOString().slice(0,10);

// Use the same KST boundary on reads and writes. Local availability is an
// upper bound only: it can never replace a verified provider balance.
export function rollingWindow(b,now){
  const day=kstDay(now), first=kstDay(now-30*dayMs);
  if(b && (!b.days||typeof b.days!=='object'||Array.isArray(b.days)))return null;
  let used=0,total=0;
  const days={};
  for(const [date,n] of Object.entries(b?.days??{})){
    if(!/^\d{4}-\d\d-\d\d$/.test(date)||date>day||new Date(date).toJSON()?.slice(0,10)!==date||
        !Number.isSafeInteger(n)||n<0)return null;
    total+=n;
    if(date>=first){days[date]=n;used+=n;}
  }
  if(!Number.isSafeInteger(total)||(b?.used!=null && b.used!==total))return null;
  return {mode:'rolling',days,used};
}
export function programmeCapacity(b,c,now){
  const window=rollingWindow(b,now);
  const limit=c.supadataCycleLimit,daily=c.supadataDailyLimit;
  if(!window || !Number.isSafeInteger(limit)||limit<1||limit>98||
    !Number.isSafeInteger(daily)||daily<1||daily>limit)return null;
  const {days,used}=window, today=days[kstDay(now)]||0;
  const remaining=Math.max(0,limit-used), room=Math.max(0,remaining-programmeReserve);
  let projected=used, next=today>=daily?Date.parse(kstDay(now)+'T00:00:00+09:00')+dayMs:now;
  for(const date of Object.keys(days).sort()){
    if(projected<limit-programmeReserve)break;
    projected-=days[date];
    next=Math.max(next,Date.parse(date+'T00:00:00+09:00')+31*dayMs);
  }
  return {used,today,remaining,reserved:Math.min(remaining,programmeReserve),
    programmeAvailable:Math.min(room,Math.max(0,daily-today)),
    nextProgrammeAt:next>now && projected<limit-programmeReserve?new Date(next).toISOString():null};
}

// Must run under the runtime's durable Firestore ownership lock before the request.
// Billing-cycle dates are explicit verified settings; expiry holds instead of assuming a reset.
export function reserveSupadata(state,balance,now,c){
  if(balance?.organizationId!==c.supadataOrganizationId||balance.maximum!==100||!Number.isSafeInteger(balance.remaining)||balance.remaining<0||balance.remaining>100||
    !Number.isSafeInteger(c.supadataCycleLimit)||c.supadataCycleLimit<1||c.supadataCycleLimit>98||
    !Number.isSafeInteger(c.supadataDailyLimit)||c.supadataDailyLimit<1||c.supadataDailyLimit>c.supadataCycleLimit)throw Error('supadata_free_budget_unverified');
  const day=new Date(now+9*3600000).toISOString().slice(0,10);
  if(c.supadataRollingBudget===true){
    const current=rollingWindow(state.supadata,now);
    if(!current)return false;
    const {days,used}=current, today=days[day]||0;
    // Reserve against fresh provider credits, leaving room for same-day calls whose charges may not be visible yet.
    const budget=state.supadata={mode:'rolling',used,days};
    if(used>=c.supadataCycleLimit||today>=c.supadataDailyLimit||balance.remaining<=today)return false;
    budget.used++;days[day]=today+1;return true;
  }
  if(!Number.isFinite(c.supadataCycleStart)||!Number.isFinite(c.supadataCycleEnd)||now<c.supadataCycleStart||now>=c.supadataCycleEnd)
    throw Error('supadata_free_budget_unverified');
  const cycle=String(c.supadataCycleStart);
  state.supadata ||= {cycle,end:c.supadataCycleEnd,used:0,shadowRemaining:balance.remaining,days:{}};
  if(state.supadata.cycle!==cycle){if(state.supadata.end>now)throw Error('supadata_cycle_changed_early');state.supadata={cycle,end:c.supadataCycleEnd,used:0,shadowRemaining:balance.remaining,days:{}};}
  const budget=state.supadata;budget.shadowRemaining=Math.min(budget.shadowRemaining,balance.remaining);
  if(budget.used+1>c.supadataCycleLimit||(budget.days[day]||0)+1>c.supadataDailyLimit||budget.shadowRemaining<1)return false;
  budget.used++;budget.days[day]=(budget.days[day]||0)+1;budget.shadowRemaining--;return true;
}

// Undo one reservation when the provider balance proves the failed request was not charged.
export function refundSupadata(state,now){
  const b=state.supadata;if(!b)return;const day=new Date(now+9*3600000).toISOString().slice(0,10);
  if(b.used>0)b.used--;if((b.days?.[day]||0)>0)b.days[day]--;if(b.mode!=='rolling')b.shadowRemaining++;
}

export function dailyScheduleSlot(now,times){
  if(!Array.isArray(times)||times.length===0||times.some((time,index)=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||(index>0&&times[index-1]>=time)))throw Error('invalid_daily_schedule');
  const p=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
  const [date,time]=p.split(' ');const selected=times.filter(x=>x<=time).at(-1);
  return selected?`${date}T${selected}+09:00`:null;
}

// Cloud Scheduler preserves the original schedule time across delivery retries.
// Some Scheduler timestamps are a few seconds after the nominal cron boundary.
// Accept only bounded forward jitter; never round a late or future slot into a new one.
const HALF_HOUR_MS=30*60000;
const SCHEDULE_JITTER_MS=10000;
export function youtubeScheduleDecision(scheduledAt,times,now=Date.now()) {
  const source=scheduledAt===undefined?'clock_fallback':'scheduler_header';
  const skip=(reason,details={})=>({mode:'skip',source,reason,...details});
  let timestamp;
  if(source==='clock_fallback'){
    // Called only after job authentication; never trust req.body.
    timestamp=Math.floor(now/HALF_HOUR_MS)*HALF_HOUR_MS;
  }else{
    if(typeof scheduledAt!=='string')return skip('malformed_timestamp');
    const match=/^(\d{4})-(\d\d)-(\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(scheduledAt);
    if(!match||match[0]!==scheduledAt)return skip('malformed_timestamp');
    const [,year,month,day]=match;
    const y=Number(year),m=Number(month),d=Number(day);
    const leap=y%4===0&&(y%100!==0||y%400===0);
    if(m<1||m>12||d<1||d>[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1])return skip('malformed_timestamp');
    timestamp=Date.parse(scheduledAt);
  }
  if(!Number.isFinite(timestamp)||!Number.isFinite(now))return skip('malformed_timestamp');
  const slotAt=Math.floor(timestamp/HALF_HOUR_MS)*HALF_HOUR_MS;
  const jitterMs=timestamp-slotAt;
  // Date.parse truncates sub-millisecond precision. A 10.000x-second timestamp
  // remains within 10 seconds at the millisecond resolution used by the worker.
  if(jitterMs>SCHEDULE_JITTER_MS)return skip('outside_schedule_jitter',{slotAt,jitterMs});
  if(timestamp>now)return skip('future_schedule',{slotAt,jitterMs});
  // Measure freshness from the nominal boundary, not actual jittered timestamp:
  // a retry of 09:00 can never be reclassified as a 09:30 recovery.
  if(now-slotAt>=HALF_HOUR_MS)return skip('stale_schedule',{slotAt,jitterMs});
  const slot=dailyScheduleSlot(slotAt,times);
  return {mode:slot&&Date.parse(slot)===slotAt?'regular':'retry',source,slotAt,jitterMs};
}
export function youtubeScheduleMode(scheduledAt,times,now=Date.now()){
  return youtubeScheduleDecision(scheduledAt,times,now).mode;
}

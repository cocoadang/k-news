export function dailyScheduleSlot(now,times){
  if(!Array.isArray(times)||times.length===0||times.some((time,index)=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||(index>0&&times[index-1]>=time)))throw Error('invalid_daily_schedule');
  const p=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
  const [date,time]=p.split(' ');const selected=times.filter(x=>x<=time).at(-1);
  return selected?`${date}T${selected}+09:00`:null;
}

// Cloud Scheduler preserves the original schedule time across delivery retries.
// Never turn a delayed retry into a new regular discovery run, or vice versa.
export function youtubeScheduleMode(scheduledAt, times, now=Date.now()) {
  if (scheduledAt===undefined) {
    // Called only after job authentication. If a hosting proxy strips the
    // original header, use the current half-hour slot; never trust req.body.
    scheduledAt=new Date(now-now%(30*60000)).toISOString();
  }
  if (typeof scheduledAt!=='string' ||
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:00(?:\.0{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(scheduledAt)) return 'skip';
  const timestamp=Date.parse(scheduledAt);
  if (!Number.isFinite(timestamp) || timestamp % (30*60000)!==0 ||
      timestamp>now+60000 || now-timestamp>=30*60000) return 'skip';
  const slot=dailyScheduleSlot(timestamp,times);
  return slot && Date.parse(slot)===timestamp ? 'regular' : 'retry';
}

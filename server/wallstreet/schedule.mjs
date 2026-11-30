export function dailyScheduleSlot(now,times){
  if(!Array.isArray(times)||times.length===0||times.some((time,index)=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||(index>0&&times[index-1]>=time)))throw Error('invalid_daily_schedule');
  const p=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
  const [date,time]=p.split(' ');const selected=times.filter(x=>x<=time).at(-1);
  return selected?`${date}T${selected}+09:00`:null;
}

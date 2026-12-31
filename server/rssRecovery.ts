import type { CompanyProfile } from './types';

export function failureReason(error: unknown): string {
  const {code,message,status,statusCode} = (error ?? {}) as NodeJS.ErrnoException & {status?:number;statusCode?:number};
  const http = Number(statusCode ?? status ?? /^Status code (\d{3})\b/.exec(message || '')?.[1]);
  if (Number.isInteger(http) && http>=300 && http<=599) return 'http_'+http;
  if (['ECONNRESET','ETIMEDOUT','EAI_AGAIN','ENOTFOUND','ECONNREFUSED','ABORT_ERR','EPIPE','CERT_HAS_EXPIRED'].includes(code||'')) return code!;
  if (/^Request timed out/.test(message||'')) return 'timeout';
  if (/^Too many redirects/.test(message||'')) return 'redirects';
  if (/xml|not recognized|attribute|invalid character|unclosed|unexpected close|non-whitespace|invalid tag|invalid entity|unencoded/i.test(message||'')) return 'invalid_xml';
  return 'other';
}

// Never promote a search result to a first-party announcement.
export function backupFeed(company: CompanyProfile) {
  const term = company.id === 'googl' ? 'Google OR Alphabet' : company.name.split('/')[0].trim();
  return {name:'Bing News - '+company.name, url:'https://www.bing.com/news/search?format=rss&setlang=en-US&cc=US&q='+encodeURIComponent(term),
    sourceType:'news_aggregator' as const, defaultCredibility: 7, companyId:company.id, backup:true};
}

export function originalArticle(link: string) {
  try {
    let url=new URL(link);
    if (url.hostname === 'www.bing.com' && url.pathname === '/news/apiclick.aspx') {
      url=new URL(url.searchParams.get('url')||'');
    }
    if (!['https:','http:'].includes(url.protocol) || url.username || url.password || url.port ||
        !url.hostname.includes('.') || /(^|\.)(bing\.com|localhost|local|internal)$|^[\d.]+$/i.test(url.hostname)) return;
    url.hash='';
    return url.href;
  } catch { return; }
}

export async function pool<T>(items: T[], limit:number, work:(item:T)=>Promise<void>) {
  let cursor=0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)}, async ()=>{
    while(cursor<items.length) await work(items[cursor++]);
  }));
}

// Rotate the first company every six hours. Give each company a first
// opportunity before spending a second request on a narrower query.
export function googleOrder<T extends {companyId?:string}>(feeds:T[], now:number) {
  const groups = new Map<string, T[]>(), macro:T[]=[];
  for(const feed of feeds){
    if(!feed.companyId){macro.push(feed);continue;}
    if(!groups.has(feed.companyId))groups.set(feed.companyId,[]);
    groups.get(feed.companyId)!.push(feed);
  }
  const queues=[...groups.values()];
  if(!queues.length)return macro;
  const first=Math.floor(now/21600000)%queues.length;
  const rotated=[...queues.slice(first),...queues.slice(0,first)];
  const result:T[]=[];
  // High-yield search is last in the per-company input, after IR.
  while(rotated.some(q=>q.length))for(const q of rotated)if(q.length)result.push(q.pop()!);
  return result.concat(macro);
}

// Serialize starts, including retries. Network I/O stays outside the gate.
// A queued slot is never a promise to send after a 429 or the cutoff.
export function googleGate(until:number, blocked:()=>boolean, now=Date.now,
  sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)), jitter=Math.random){
  let next=0, tail=Promise.resolve();
  return ()=>{
    const slot=tail.then(async()=>{
      if(blocked())return 'paused_429';
      if(Math.max(now(),next)>=until)return 'deadline';
      const wait=next-now();
      if(wait>0)await sleep(wait);
      if(blocked())return 'paused_429';
      if(now()>=until)return 'deadline';
      next=now()+1200+Math.floor(jitter()*300);
      return null;
    });
    tail=slot.then(()=>{});
    return slot;
  };
}

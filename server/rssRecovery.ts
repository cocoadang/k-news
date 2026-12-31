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

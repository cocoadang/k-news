import {createHash} from 'node:crypto';

// Keep case-sensitive paths, repeated values and publisher identifiers.
// Only remove known attribution fields. Never rewrite the URL shown to readers.
const recent=new Map<string,string>();
export function articleKey(raw:string):string{
  const hit=recent.get(raw);
  if(hit!==undefined)return hit;
  const key=canonical(raw);
  if(raw.length<4096){
    if(recent.size>=6000)recent.clear();
    recent.set(raw,key);
  }
  return key;
}
function canonical(raw:string):string{
  try{
    const u=new URL(raw.trim());
    u.hash='';
    for(const key of Array.from(u.searchParams.keys()))
      if(/^(utm|utm_.+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid)$/i.test(key))u.searchParams.delete(key);
    u.searchParams.sort();
    return u.origin+u.pathname.replace(/\/+$/,'')+u.search;
  }catch{return raw.trim();}
}
const hash=(s:string)=>createHash('sha256').update(s).digest('hex').slice(0,32);
export const legacyUrlHash=(url:string)=>hash(url.trim().toLowerCase().split('?')[0].replace(/\/+$/,''));
export const computeUrlHash=(url:string)=>hash(articleKey(url));
export function sameStoredArticle(url:string,stored?:string){
  return typeof stored==='string' && articleKey(stored)===articleKey(url);
}

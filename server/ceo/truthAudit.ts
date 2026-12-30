import {createFetchText} from './fetchText';
import {curatedTrumpStatements} from './trumpStatements';

const url = 'https://ix.cnn.io/data/truth-social/truth_archive.json';
const get = createFetchText({allowHosts:['ix.cnn.io'], maxRedirects:0, timeoutMs:9000,
  maxBytes:32_000_000, headers:{Accept:'application/json'}});
const day = 86400000;

// Reconciliation only. A new archive ID does not establish relevance or verify a quotation.
// Retain references for review, never republish unreviewed posts as CEO news.
export function truthAudit(rows:unknown, now:number, published=curatedTrumpStatements()) {
  if (!Array.isArray(rows)) throw new Error('invalid_archive');
  const included = new Set(published.map(p=>p.statementId));
  const seen = new Set<string>();
  const candidates:{id:string; postedAt:string}[]=[];
  let latest=0, excluded=0, matched=0, invalid=0;
  for (const row of rows) {
    const id=row?.id, time=Date.parse(row?.created_at);
    if (time<now-30*day) continue;
    if (!Number.isFinite(time) || time>now || typeof id!=='string' || !/^\d{16,20}$/.test(id) ||
        row.url!=='https://truthsocial.com/@realDonaldTrump/'+id ||
        Math.abs(Number(BigInt(id)>>16n)-time)>60000) { invalid++; continue; }
    if (seen.has(id)) continue;
    seen.add(id);
    latest=Math.max(latest,time);
    if (typeof row.content!=='string' || !row.content.trim() || /^\s*(?:RT[:\s]|RETRUTH\b)/i.test(row.content)) {
      excluded++; continue;
    }
    if (included.has('truth_'+id)) matched++;
    else candidates.push({id,postedAt:new Date(time).toISOString()});
  }
  if (!latest) throw new Error('empty_or_old_archive');
  candidates.sort((a,b)=>b.postedAt.localeCompare(a.postedAt));
  return {status:now-latest>2*day?'stale':invalid?'partial':'ok',
    source:url, checkedAt:new Date(now).toISOString(), since:new Date(now-30*day).toISOString(),
    latestAt:new Date(latest).toISOString(), excluded, invalid, matched, unmatched:candidates.length,
    candidates:candidates.slice(0,1000)};
}

export async function refreshTruthAudit(db:any) {
  if (!db) return;
  const ref=db.collection('ceo_social_audit').doc('truth');
  try {
    const rows=JSON.parse(await get(url));
    const audit=truthAudit(rows,Date.now());
    await ref.set({...audit,attemptedAt:audit.checkedAt});
  } catch {
    // Keep the last successful window and distinguish unknown from a zero count.
    await ref.set({status:'unavailable',attemptedAt:new Date().toISOString()},{merge:true});
  }
}

export async function readTruthAudit(db:any) {
  if (!db) return null;
  const a=(await db.collection('ceo_social_audit').doc('truth').get()).data();
  if (!a) return null;
  const {status,attemptedAt,checkedAt,since,latestAt,excluded,invalid,matched,unmatched}=a;
  return {source:url,status,attemptedAt,checkedAt,since,latestAt,excluded,invalid,matched,unmatched};
}

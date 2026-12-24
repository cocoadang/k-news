// Compact operational manifest. Discoverability, eligibility and publication
// are independent. Never create an analysis row from a heuristic rejection.
import {PROGRAMMES} from './programmes.mjs';
const CHANNELS=new Set(PROGRAMMES.map(p=>p.channelId));
const ID=/^[A-Za-z0-9_-]{11}$/;
const MAX_ROWS=12000;
const VALID=new Set(['metadata_unresolved','outside_window','future_upload','nonpublic','live_or_scheduled',
  'before_activation','format_review_short_duration','format_review_title','format_review_duration','regular_candidate']);
const review=x=>x==='metadata_unresolved'||x.startsWith('format_review')||x==='programme_scope_review'||x==='programme_unmatched'||x==='not_queued';
export const reconciliationSlot=now=>Math.floor(now/(6*3600000));
export function candidateBatch(batch,channel,decisions){
 const explicit=Array.isArray(batch.candidates);
 const entries=new Map();let invalid=0;
 for(const row of explicit?batch.candidates:batch){
  if(!ID.test(row?.id||'')||row.channelId!==channel){invalid++;continue;}
  const disposition=VALID.has(row.disposition)?row.disposition:explicit?'metadata_unresolved':'regular_candidate';
  // Decisions only override admitted candidates, not explicit negative/unknown evidence.
  const status=disposition==='regular_candidate'?(decisions.get(row.id)||'not_queued'):disposition;
  entries.set(row.id,{id:row.id,channelId:channel,status,...(Number.isFinite(row.publishedAt)?{publishedAt:row.publishedAt}:{})});
 }
 const unresolved=[...entries.values()].filter(x=>review(x.status)).length;
 return {rows:[...entries.values()],unresolved:unresolved+invalid,manifestComplete:explicit&&batch.coverageComplete===true&&!unresolved&&!invalid};
}
export function retainCandidates(state,rows,now,{maxRows=MAX_ROWS}={}){
 state.text.reconciliationLedger ||= {rows:{},capacityReached:false};
 const ledger=state.text.reconciliationLedger;
 let size=Object.keys(ledger.rows).length;
 for(const row of rows){
  const old=Object.hasOwn(ledger.rows,row.id)?ledger.rows[row.id]:undefined;
  if(old&&old.channelId!==row.channelId){
    // Do not reassign an ID due to conflicting metadata.
    ledger.rows[row.id]={...old,status:'metadata_unresolved',lastSeenAt:now};
    continue;
  }
  if(!old&&size>=maxRows){ledger.capacityReached=true;continue;}
  if(!old)size++;
  const status=old?.status==='eligible'&&['outside_window','before_activation'].includes(row.status)?old.status:row.status;
  ledger.rows[row.id]={...old,...row,status,firstSeenAt:old?.firstSeenAt??now,lastSeenAt:now};
 }
}
export function publicationState(id,state,published){
 return published.has(id)?'published':(Object.hasOwn(state.videos||{},id)?state.videos[id]?.stage:undefined)||'not_discovered';
}
export function projectReconciliation(state,published){
 const raw=state.text?.reconciliation;if(!raw)return undefined;
 const ledger=state.text?.reconciliationLedger;
 const channels=Object.fromEntries(Object.entries(raw.channels||{}).map(([channel,entry])=>[
  channel,{...entry,publication:Object.fromEntries((entry.ids||[]).map(id=>[id,publicationState(id,state,published)]))},
 ]));
 const tally={candidates:0,published:0,eligiblePending:0,unresolved:0,scopeUnmatched:0,other:0};
 for(const row of Object.values(ledger?.rows||{})){
  tally.candidates++;
  if(published.has(row.id))tally.published++;
  else if(row.status==='eligible')tally.eligiblePending++;
  else if(row.status==='programme_unmatched')tally.scopeUnmatched++;
  else if(review(row.status))tally.unresolved++;
  else tally.other++;
 }
 return {...raw,channels,ledger:{...tally,capacityReached:ledger?.capacityReached===true},
   complete:raw.inProgress!==true&&Object.keys(channels).length===CHANNELS.size&&Object.keys(channels).every(k=>CHANNELS.has(k))&&Object.values(channels).every(x=>x.manifestComplete===true&&x.at===raw.at)&&!ledger?.capacityReached,
   publishedComplete:raw.inProgress!==true&&Object.keys(channels).length===CHANNELS.size&&Object.keys(channels).every(k=>CHANNELS.has(k))&&Object.values(channels).every(x=>x.manifestComplete===true&&x.at===raw.at&&Object.values(x.publication).every(p=>p==='published'))&&!ledger?.capacityReached&&tally.eligiblePending===0&&tally.unresolved===0&&tally.scopeUnmatched===0};
}

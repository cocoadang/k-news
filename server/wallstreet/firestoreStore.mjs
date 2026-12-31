import {wakeAt} from './freeContinuation.mjs';
import { randomUUID, createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { emptyState } from './core.mjs';

export const COLLECTION = 'wallstreet_newsletter_v1';
const STALE_OWNERSHIP_MS = 2*60*60*1000;
const STATE_OUTPUT_LIMIT = 64*1024*1024;
const digest = text => createHash('sha256').update(text).digest('hex');
const CHUNK_CHARS = 300000;
const MAX_CHUNKS = 24;
export const STATE_STORAGE_LIMIT = MAX_CHUNKS * CHUNK_CHARS;

export function packWallstreetState(bytes) {
  const plainChars = 4 * Math.ceil(bytes.length / 3);
  if (plainChars <= CHUNK_CHARS) return { bytes, encoding: 'json', storedChars: plainChars };
  let compressed = gzipSync(bytes);
  if (4 * Math.ceil(compressed.length / 3) > STATE_STORAGE_LIMIT) {
    const dense = gzipSync(bytes, { level: 9 });
    if (dense.length < compressed.length) compressed = dense;
  }
  const compressedChars = 4 * Math.ceil(compressed.length / 3);
  return compressedChars < plainChars
    ? { bytes: compressed, encoding: 'gzip', storedChars: compressedChars }
    : { bytes, encoding: 'json', storedChars: plainChars };
}

function encode(state) {
  const json = JSON.stringify(state), bytes = Buffer.from(json);
  if (bytes.length > STATE_OUTPUT_LIMIT) throw Error('wallstreet_state_capacity');
  const packed = packWallstreetState(bytes);
  if (packed.storedChars > STATE_STORAGE_LIMIT) throw Error('wallstreet_state_capacity');
  const base64 = packed.bytes.toString('base64');
  const chunks = [];
  for (let i = 0; i < base64.length; i += CHUNK_CHARS) chunks.push(base64.slice(i, i + CHUNK_CHARS));
  return { chunks, hash: digest(json), encoding: packed.encoding };
}
function decode(head,snaps) {
  if(!head) return emptyState();
  const encoded=snaps.map((s,i)=>{
    const d=s.data();
    if(!s.exists || d?.revision!==head.revision || d?.index!==i || typeof d?.base64!=='string') throw Error('wallstreet_state_corrupt');
    return d.base64;
  }).join('');
  const bytes=Buffer.from(encoded,'base64');
  const json=(head.encoding==='gzip'?gunzipSync(bytes,{maxOutputLength:STATE_OUTPUT_LIMIT}):bytes).toString('utf8');
  if(digest(json)!==head.hash) throw Error('wallstreet_state_corrupt');
  const state=JSON.parse(json);
  if(state.version!==1 || !state.videos || !state.budgets) throw Error('wallstreet_state_corrupt');
  return state;
}
function headOf(snap) {
  if(!snap.exists) return null;
  const h=snap.data();
  if(h?.schema!==1 || !Number.isSafeInteger(h.revision) || h.revision<0 || !Number.isSafeInteger(h.count) || h.count<1 || h.count>MAX_CHUNKS || typeof h.hash!=='string' || (h.encoding!==undefined&&!['json','gzip'].includes(h.encoding))) throw Error('wallstreet_head_corrupt');
  return h;
}
/** Same injected @google-cloud/firestore instance and ADC as existing CEO store.
 * All state, cost reservations, chunks and lock ownership use Firestore transactions.
 * Scheduled jobs never reclaim ownership. An authenticated manual run may
 * reclaim after two hours without a checkpoint; the revision fences the old worker.
 * No external API calls run inside a transaction callback (Firestore may replay callbacks).
 */
export class FirestoreWallstreetStore {
  constructor(db) { this.db=db; this.col=db.collection(COLLECTION); this.head=this.col.doc('head'); }
  chunk(i) {return this.col.doc(`state-${String(i).padStart(3,'0')}`);}
  async freeDue(now){
    const h=headOf(await this.head.get());
    return !!h&&!h.owner&&Number.isSafeInteger(h.freeWakeAt)&&h.freeWakeAt>0&&h.freeWakeAt<=now;
  }
  async read() {
    // Consistent snapshot only: never take the worker ownership lock or write state.
    return this.db.runTransaction(async tx=>{
      const head=headOf(await tx.get(this.head));
      // Keep one consistent snapshot. Read all state chunks in one RPC in
      // reference order rather than paying a round trip for each chunk.
      const refs=Array.from({length:head?.count??0},(_,i)=>this.chunk(i));
      const snaps=refs.length>1 && typeof tx.getAll==='function'
        ? await tx.getAll(...refs) : await Promise.all(refs.map(ref=>tx.get(ref)));
      return decode(head,snaps);
    }, {readOnly:true});
  }
  async exclusive(fn,{recoverStale=false}={}) {
    const owner=randomUUID(); let revision, recoveredLock=false;
    const state=await this.db.runTransaction(async tx=>{
      const head=headOf(await tx.get(this.head));
      recoveredLock=Boolean(head?.owner);
      if(recoveredLock&&(!recoverStale||!Number.isFinite(head.lockedAt)||Date.now()-head.lockedAt<STALE_OWNERSHIP_MS)){
        throw Error('wallstreet_locked');
      }
      const snaps=[];
      if(head) for(let i=0;i<head.count;i++) snaps.push(await tx.get(this.chunk(i)));
      const s=decode(head,snaps);
      const enc=head?null:encode(s);
      revision=head?.revision ?? 0;
      if(!head) enc.chunks.forEach((base64,index)=>tx.set(this.chunk(index),{revision,index,base64}));
      tx.set(this.head,{schema:1,revision,count:head?.count??enc.chunks.length,hash:head?.hash??enc.hash,encoding:head?head.encoding??'json':enc.encoding,owner,lockedAt:Date.now()});
      return s;
    });
    const save=async()=>{
      const enc=encode(state), expected=revision;
      await this.db.runTransaction(async tx=>{
        const h=headOf(await tx.get(this.head));
        if(h?.owner!==owner || h.revision!==expected) throw Error('wallstreet_lock_lost');
        const next=expected+1;
        enc.chunks.forEach((base64,index)=>tx.set(this.chunk(index),{revision:next,index,base64}));
        for(let i=enc.chunks.length;i<h.count;i++) tx.delete(this.chunk(i));
        tx.set(this.head,{...h,freeWakeAt:wakeAt(state),revision:next,count:enc.chunks.length,hash:enc.hash,encoding:enc.encoding,lockedAt:Date.now()});
      });
      revision=expected+1;
    };
    // Deliberately no finally/unlock on failure: uncertain commits must fail closed.
    const result=await fn(state,save,{recoveredLock});
    await this.db.runTransaction(async tx=>{
      const h=headOf(await tx.get(this.head));
      if(h?.owner!==owner || h.revision!==revision) throw Error('wallstreet_lock_lost');
      tx.set(this.head,{...h,owner:null,lockedAt:null});
    });
    return result;
  }
}

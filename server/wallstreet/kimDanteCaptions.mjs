import {createHash} from 'node:crypto';
import {validateTranscript} from './core.mjs';
import {INVESTING_CHANNELS,matchProgrammes} from './programmes.mjs';
import {reserveSupadata,refundSupadata} from './supadata.mjs';

const CHANNEL = INVESTING_CHANNELS.find(p=>p.id==='kimdante').channelId;
const DAY = 86400000;
const MAX_AGE = 7 * DAY;
const MAX_ATTEMPTS = 3;

export function isKimDante(r) {
  return r.programmes?.length===1 && r.programmes[0]==='kimdante' && r.video?.channelId===CHANNEL;
}

function isRegular(v,now,activatedAt) {
  return v?.channelId===CHANNEL && v.discoveryMethod==='youtube_uploads_api' &&
    matchProgrammes(v,{activatedAt,now,maxAgeMs:MAX_AGE}).includes('kimdante');
}

// Retain verifiable metadata after the worker prunes the original captions.
export function verifiedDanteSource(r) {
  const p=r.source,v=r.video;
  return isKimDante(r) && p?.method==='supadata_native' && p.videoId===v.id &&
    p.channelId===CHANNEL && p.durationSeconds===v.durationSeconds &&
    Number.isFinite(p.verifiedAt) && isRegular(v,p.verifiedAt,0) &&
    /^[a-f0-9]{64}$/.test(p.sha256||'');
}

export function canCheckDante(r,now) {
  return isKimDante(r) && r.stage==='text_waiting' && !r.transcript && !r.source &&
    !r.publication && !r.parts && !r.supadataAttempts && !r.danteClosed &&
    (!r.danteRetryAt || now>=r.danteRetryAt) &&
    Number.isFinite(r.video.publishedAt) && r.video.publishedAt<=now &&
    now-r.video.publishedAt<=MAX_AGE && /^[\w-]{11}$/.test(r.video.id);
}

// Use only the already-approved free native plan. Leave daily headroom for
// Bull & Bear, Wall Street fallback and the CEO worker, and keep seven shared
// credits in reserve. Never infer a renewal from a calendar date.
function reserveSpare(s,balance,now,c) {
  if(c.supadataRollingBudget!==true || c.supadataDailyLimit<=3 ||
      c.supadataCycleLimit<=7 || balance?.remaining<=7) return false;
  return reserveSupadata(s,balance,now,{...c,
    supadataDailyLimit:c.supadataDailyLimit-3,
    supadataCycleLimit:c.supadataCycleLimit-7});
}

// Called on at most three metadata candidates (one caption request), inside the regular worker's Firestore lock. A failure
// to save the pre-call checkpoint must prevent the request itself.
export async function fetchDanteCaptions({r,s,c,now,save,verifyDiscoveredVideo,supadata}) {
  let verified;
  try { verified=await verifyDiscoveredVideo(r.video,now,false,true); }
  catch { /* transient official verification failure, no transcript request */ }
  if(!isRegular(verified,now,c.activatedAt) || verified.id!==r.video.id) {
    r.hold='kimdante_metadata_unverified';
    r.danteRetryAt=now+12*60*60_000;
    return false;
  }
  delete r.danteRetryAt;
  let before;
  try {
    before=await supadata.balance();
    if(!reserveSpare(s,before,now,c)) {
      r.hold='kimdante_free_quota_reserved';
      return true;
    }
  } catch {
    r.hold='supadata_free_account_or_cycle_unverified';
    return true;
  }
  r.video=verified;
  r.stage='supadata_inflight';
  r.danteAttempts=(r.danteAttempts||0)+1;
  r.danteClosed=true; // uncertainty or a worker restart must never recharge
  await save();
  let response;
  try {
    response=await supadata.get(verified.id,{lang:'ko'});
    if(response.status!=='ok')throw Error('caption_unavailable');
    const t=response.segments;
    validateTranscript(t,verified);
    if(t.length<20 || t[0].start>90 || t.at(-1).start<verified.durationSeconds-90)
      throw Error('incomplete_transcript');
    r.source={method:'supadata_native',videoId:verified.id,channelId:CHANNEL,
      durationSeconds:verified.durationSeconds,verifiedAt:now,
      sha256:createHash('sha256').update(JSON.stringify(t)).digest('hex')};
    r.transcript=t;
    r.stage='text_summary';
    delete r.hold;
  } catch {
    // A confirmed no-charge response can retry on a later slot. Ambiguous
    // outcomes and truncated transcripts retain the manual UI import path.
    r.stage='text_waiting';
    r.hold='kimdante_caption_review_required';
    if(['pending','unavailable'].includes(response?.status)) {
      let after;
      try { after=await supadata.balance(); } catch { /* keep reservation */ }
      if(after?.organizationId===before.organizationId && after?.maximum===before.maximum &&
         Number.isSafeInteger(after.remaining) && after.remaining===before.remaining) {
        refundSupadata(s,now);
        if(r.danteAttempts<MAX_ATTEMPTS) {
          delete r.danteClosed;
          r.hold='kimdante_caption_retry_next_slot';
          r.danteRetryAt=now+60*60_000;
        }
      }
    }
  }
  await save();
  return true;
}

import {setTimeout as delay} from 'node:timers/promises';
import {validateTranscript} from './core.mjs';
import {matchProgrammes} from './programmes.mjs';
import {createSupadataProvider,programmeReserve,rollingWindow} from './supadata.mjs';

const DAY = 86_400_000;
const kstDay = ms => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const held = reason => ({status:'held', reason});
const unavailable = reason => ({status:'unavailable', reason});
const pending = () => ({status:'pending', reason:'speech_job_pending'});
const validJob = id => typeof id === 'string' && /^[\w-]{1,120}$/.test(id);
const origin = 'https://api.supadata.ai/v1/transcript';

function rolling(budget, day, first) {
  if (budget && (!budget.days || typeof budget.days !== 'object' || Array.isArray(budget.days))) return null;
  const days = {};
  let used = 0;
  for (const [date, credits] of Object.entries(budget?.days ?? {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > day || !Number.isSafeInteger(credits) || credits < 0) return null;
    if (date < first) continue;
    days[date] = credits;
    used += credits;
  }
  return {mode:'rolling', used, days};
}

// Free accounts only. One generation request uses two credits per minute.
// Round up before dispatch. Both ledgers retain the whole reservation even
// after a timeout, an empty transcript or an asynchronous handoff.
function plan(s, c, now, duration) {
  const day = kstDay(now), first = kstDay(now - 30 * DAY);
  const shared = rollingWindow(s.supadata, now), speech = rolling(s.speechBudget, day, first);
  const cost = 2 * Math.ceil(duration / 60);
  if (!shared || !speech || c.speech.dailyJobs !== 1 || speech.days[day] ||
      !Number.isSafeInteger(c.speech.rollingCredits) || speech.used + cost > Math.min(40,c.speech.rollingCredits) ||
      !Number.isSafeInteger(c.supadataCycleLimit) || shared.used + cost + programmeReserve > Math.min(90,c.supadataCycleLimit) ||
      !Number.isSafeInteger(c.supadataDailyLimit) || (shared.days[day] || 0) >= Math.min(6,c.supadataDailyLimit)) return null;
  const minBalance = cost + (shared.days[day] || 0) + programmeReserve;
  // The daily submission gate is shared. Recording the whole cost in
  // shared.days also closes today's native gate once its threshold is met.
  for (const b of [shared, speech]) {
    b.used += cost;
    b.days[day] = (b.days[day] || 0) + cost;
  }
  return {shared, speech, cost, minBalance};
}

function decode(body, video) {
  if (!/^ko(?:[-_]|$)/i.test(body?.lang || '') || !Array.isArray(body?.content) ||
      !body.content.length || body.content.length > 20_000) throw Error('speech_content');
  const segments = body.content.map(part => {
    if (!Number.isFinite(part.offset) || !Number.isFinite(part.duration) || part.duration < 0 ||
        (part.lang && !/^ko(?:[-_]|$)/i.test(part.lang))) throw Error('speech_segment');
    return {start:part.offset/1000, text:part.text};
  });
  validateTranscript(segments,video);
  return segments;
}

// Call only under the same durable Firestore lock as the native provider.
// The caller saves an 'ok' result together with the verified source and text.
// Never resubmit an interrupted claim. A persisted job ID permits GET polls only.
export function createSpeechFallback({apiKey, organizationId, approved=false, fetcher=fetch,
  sleep=delay, clock=Date.now}={}) {
  const provider = createSupadataProvider({apiKey, organizationId, approved,
    fetcher:(url,options)=>fetcher(url,{...options,signal:AbortSignal.timeout(5000)})});
  let busy = false;
  async function run({s,r,c,now,save,deadlineAt=Infinity}) {
    if (!approved || !apiKey || !organizationId || c.supadataOrganizationId !== organizationId ||
        c.speech?.enabled !== true || c.supadataApproved !== true || c.supadataRollingBudget !== true ||
        c.paidFallback !== false) return held('speech_disabled');
    const v = r.video, previous = r.speech;
    if (previous && previous.status !== 'pending') return unavailable('speech_already_claimed');
    const matches = matchProgrammes(v,{now,activatedAt:c.activatedAt,maxAgeMs:7*DAY,cryptoEpisodeOnly:true});
    if (v?.discoveryMethod !== 'youtube_uploads_api' || !Number.isSafeInteger(v.durationSeconds) ||
        !r.programmes?.length || !r.programmes.every(id=>matches.includes(id) && !c.disabledProgrammes?.includes(id)) ||
        c.excludedVideoIds?.includes(v.id) || r.transcript || r.parts || r.publication) return unavailable('speech_ineligible');
    let url = new URL(origin);
    if (previous) {
      if (!validJob(previous.jobId) || previous.videoId !== v.id || previous.channelId !== v.channelId ||
          previous.durationSeconds !== v.durationSeconds) return unavailable('speech_job_identity');
      if (!(deadlineAt - clock() >= 8000)) return pending();
      url.pathname += '/' + previous.jobId;
    } else {
      if (!(deadlineAt - clock() >= 115_000)) return held('speech_deadline');
      const reservation = plan(s,c,now,v.durationSeconds);
      if (!reservation) return held('speech_budget');
      let balance;
      try { balance = await provider.balance(); }
      catch { return held('speech_free_account_unverified'); }
      if (balance.remaining < reservation.minBalance) return held('speech_budget');
      await sleep(1100); // Supadata Free allows one request per second.
      if (!(deadlineAt - clock() >= 106_000)) return held('speech_deadline');
      s.supadata = reservation.shared;
      s.speechBudget = reservation.speech;
      r.speech = {status:'inflight',videoId:v.id,channelId:v.channelId,durationSeconds:v.durationSeconds,
        reservedCredits:reservation.cost,at:now};
      await save();
      url.search = new URLSearchParams({url:'https://www.youtube.com/watch?v='+v.id,mode:'generate',text:'false'});
    }

    const tracker = r.speech;
    const stop = async reason => {
      tracker.status = 'closed';
      delete tracker.jobId;
      await save();
      return unavailable(reason);
    };
    let response, body;
    try {
      const timeout = Math.min(previous ? 6000 : 105_000, Math.floor(deadlineAt-clock()-1000));
      if (timeout <= 0) throw Error('speech_deadline');
      response = await fetcher(url.toString(),{method:'GET',redirect:'error',headers:{'x-api-key':apiKey},
        signal:AbortSignal.timeout(timeout)});
      if (response.status === 200 || response.status === 202) {
        const text = await response.text();
        if (text.length > 2_000_000) throw Error('speech_payload');
        body = JSON.parse(text);
      }
    } catch {
      return previous ? pending() : stop('speech_outcome_unknown');
    }
    if (previous && (response.status === 429 || response.status >= 500)) return pending();
    if (response.status === 202) {
      if (previous) return pending();
      if (!validJob(body?.jobId)) return stop('speech_job_identity');
      tracker.status = 'pending';
      tracker.jobId = body.jobId;
      await save();
      return pending();
    }
    if (response.status !== 200) return stop('speech_unavailable');
    if (previous && ['queued','active'].includes(body?.status)) return pending();
    if (previous && body?.status !== 'completed') return stop('speech_job_failed');
    let segments;
    try { segments = decode(body,v); }
    catch { return stop('speech_unusable'); }
    tracker.status = 'completed';
    delete tracker.jobId;
    return {status:'ok',segments};
  }
  return {async run(input) {
    if (busy) return held('speech_busy');
    busy = true;
    try { return await run(input); }
    finally { busy = false; }
  }};
}

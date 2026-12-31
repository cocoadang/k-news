import {decodeEntities} from '../ceo/htmlText.ts';
import {validateTranscript} from './core.mjs';

const ORIGIN = 'https://www.youtube.com';
const PANEL = 'engagement-panel-searchable-transcript';
const SCRIPT_PATH = '/youtubei/v1/get_transcript';
const MIB = 1024 * 1024;
const unavailable = reason => ({status:'unavailable',reason});
class PublicReadError extends Error {}

// Public, anonymous requests only. Limit both the advertised and decoded size,
// including when the server compresses the response. Never persist page data.
async function read(fetcher,url,signal,types,limit,body) {
  const response = await fetcher(url, {
    credentials:'omit', redirect:'error', signal,
    headers:{'Accept-Language':'ko-KR,ko;q=0.9', ...(body ? {'Content-Type':'application/json'} : {})},
    ...(body ? {method:'POST',body:JSON.stringify(body)} : {}),
  });
  if (response.status !== 200 || response.redirected || (response.url && response.url !== url) ||
      !types.test(response.headers.get('content-type') || '') ||
      Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    if (response.status === 429) throw new PublicReadError('public_rate_limited');
    if (response.status === 403) throw new PublicReadError(body?'script_forbidden':'public_forbidden');
    if (body && response.status === 400) throw new PublicReadError('script_rejected');
    if (response.status === 200 && url.startsWith(ORIGIN+'/api/timedtext?') &&
        response.headers.get('content-length') === '0') throw new PublicReadError('empty_track');
    return null;
  }
  let size = 0;
  const pieces = [];
  for await (const bytes of response.body) {
    size += bytes.byteLength;
    if (size > limit) return null;
    pieces.push(bytes);
  }
  return Buffer.concat(pieces).toString('utf8');
}

// Parse a literal assignment only. Never evaluate JavaScript from a watch page.
function initial(page,name) {
  const hit = new RegExp('(?:\\b(?:var|let|const)\\s+' + name +
    '|\\bwindow(?:\\.' + name + '|\\[["\x27]' + name + '["\x27]\\]))\\s*=\\s*(?=\\{)').exec(page);
  if (!hit) return null;
  const start = hit.index + hit[0].length;
  let depth = 0, quoted = false;
  for (let i=start;i<page.length;i++) {
    const c = page[i];
    if (quoted && c === '\\') { i++; continue; }
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return JSON.parse(page.slice(start,i+1));
  }
  return null;
}

function panelFrom(content) {
  const panels = content?.engagementPanels;
  if (!Array.isArray(panels)) return null;
  return panels.find(p=>p?.engagementPanelSectionListRenderer?.targetId===PANEL)
    ?.engagementPanelSectionListRenderer?.content;
}

function transcriptRows(content) {
  const renderer = content?.transcriptRenderer;
  const body = renderer?.content?.transcriptSearchPanelRenderer?.body ?? renderer?.body;
  const list = body?.transcriptSegmentListRenderer?.initialSegments ??
    body?.transcriptSegmentListRenderer?.contents ?? renderer?.content?.transcriptSegmentListRenderer?.initialSegments;
  if (!Array.isArray(list)) return [];
  const segments = [];
  for (const row of list) {
    if (row?.transcriptSectionHeaderRenderer || row?.transcriptSectionHeaderViewModel) continue;
    const item = row?.transcriptSegmentRenderer ?? row?.transcriptSegmentViewModel ??
      row?.transcriptSegmentListItemViewModel?.transcriptSegmentViewModel;
    if (!item || !/^\d{1,9}$/.test(String(item.startMs))) return [];
    const snippet = item.snippet ?? item.text ?? item.segment;
    const text = typeof snippet==='string'?snippet:snippet?.runs?.map(r=>r.text).join('') ?? snippet?.simpleText ?? snippet?.content;
    if (typeof text !== 'string' || !text.trim()) return [];
    segments.push({start:Number(item.startMs)/1000,text:text.trim()});
  }
  return segments;
}

function nativeTracks(tracks,videoId,language) {
  if (!Array.isArray(tracks)) return [];
  let manual, automatic;
  const valid = tracks.filter(t=>(language==='en'?/^en(?:-[A-Za-z]{2})?$/i:/^ko(?:-KR)?$/i).test(t?.languageCode) &&
    typeof t.baseUrl==='string' && t.baseUrl.length <= 8192);
  for (const t of valid.sort((a,b)=>Number(a.kind==='asr')-Number(b.kind==='asr'))) {
    let u;
    try { u = new URL(t.baseUrl); } catch { continue; }
    if (u.origin !== ORIGIN || u.pathname !== '/api/timedtext' || u.username || u.password || u.hash ||
        u.searchParams.getAll('v').length !== 1 || u.searchParams.get('v') !== videoId ||
        u.searchParams.getAll('lang').length !== 1 || u.searchParams.get('lang') !== t.languageCode ||
        u.searchParams.has('tlang')) continue;
    if (t.kind==='asr') automatic??=u.href;
    else manual??=u.href;
  }
  return [...new Set([manual,automatic].filter(Boolean))];
}

async function watch(fetcher,v,signal,language) {
  const html = await read(fetcher,ORIGIN+'/watch?v='+v.id+'&hl='+language,signal,/^text\/html\b/i,4*MIB);
  if (!html) return {reason:'watch_invalid_response'};
  const player = initial(html,'ytInitialPlayerResponse');
  const d = player?.videoDetails;
  if (!player) return {reason:'watch_player_missing'};
  if (player.playabilityStatus?.status !== 'OK') return {reason:'watch_restricted'};
  if (d?.videoId !== v.id || d.channelId !== v.channelId ||
      d.isLive || d.isLiveContent || d.isPrivate || d.isUpcoming ||
      !Number.isFinite(Number(d.lengthSeconds)) || Math.abs(Number(d.lengthSeconds)-v.durationSeconds)>2) return {reason:'watch_metadata_mismatch'};
  const tracks = nativeTracks(player.captions?.playerCaptionsTracklistRenderer?.captionTracks,v.id,language);
  const version = /"INNERTUBE_CLIENT_VERSION"\s*:\s*"([0-9.]{3,40})"/.exec(html)?.[1];
  let content;
  try {
    const data = initial(html,'ytInitialData');
    const id = data?.currentVideoEndpoint?.watchEndpoint?.videoId;
    if (!id || id === v.id) content = panelFrom(data);
  } catch { /* A malformed script panel need not block the verified direct track. */ }
  // Only public client metadata from this watch page. Never send cookies or account identifiers.
  const lang = /"HL"\s*:\s*"(ko(?:-KR)?|en(?:-US)?)"/.exec(html)?.[1] || language;
  const region = /"GL"\s*:\s*"([A-Z]{2})"/.exec(html)?.[1];
  return {tracks,version,content,lang,region};
}

async function scriptRows(fetcher,page,signal,videoId) {
  const embedded = transcriptRows(page.content);
  if (embedded.length) return embedded;
  // Follow the exact public "Show transcript" continuation exposed by this
  // page. No account, API key, cookies, or alternate player client.
  const continuation = page.content?.continuationItemRenderer?.continuationEndpoint;
  const ep = continuation?.commandExecutorCommand?.commands?.find(c=>c?.getTranscriptEndpoint) ?? continuation;
  const cmd = ep?.commandMetadata?.webCommandMetadata;
  const params = ep?.getTranscriptEndpoint?.params;
  if (cmd?.apiUrl !== SCRIPT_PATH || cmd.sendPost !== true || !page.version ||
      typeof params !== 'string' || !params.length || params.length > 8192 ||
      (ep.getTranscriptEndpoint.videoId && ep.getTranscriptEndpoint.videoId !== videoId)) return [];
  const raw = await read(fetcher,ORIGIN+SCRIPT_PATH,signal,/^application\/json\b/i,3*MIB,{
    context:{client:{clientName:'WEB',clientVersion:page.version,hl:page.lang,gl:page.region}}, params,
  });
  if (!raw) return [];
  const payload = JSON.parse(raw);
  if (payload.videoId && payload.videoId !== videoId) return [];
  for (const a of [...(payload.actions ?? []), ...(payload.onResponseReceivedEndpoints ?? [])]) {
    const update = a?.updateEngagementPanelAction ?? a?.showEngagementPanelEndpoint;
    if (!update || (update.targetId && update.targetId !== PANEL)) continue;
    const rows = transcriptRows(update.content);
    if (rows.length) return rows;
    if (update.content) throw new PublicReadError('script_format');
  }
  return [];
}

function directRows(raw) {
  if (!raw) return [];
  if (raw.trimStart().startsWith('{')) {
    const events = JSON.parse(raw).events;
    if (!Array.isArray(events)) return [];
    return events.filter(e=>e?.segs).map(e=>{
      if (!Number.isFinite(e.tStartMs)) throw Error('caption_time');
      const text = e.segs.map(s=>s.utf8).join('').trim();
      return {start:e.tStartMs/1000,text};
    }).filter(s=>s.text);
  }
  // YouTube's srv3 XML uses milliseconds and one or more <s> spans per line.
  if (/^\s*(?:<\?xml[^>]*>\s*)?<timedtext\b/.test(raw) && !/<!DOCTYPE/i.test(raw)) {
    const body = /<body\b[^>]*>([\s\S]*?)<\/body>\s*<\/timedtext>\s*$/.exec(raw)?.[1];
    if (!body) return [];
    const out=[];
    for (const row of body.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
      const t=/\bt="(\d{1,9})"/.exec(row[1])?.[1];
      const line=row[2].replace(/<s(?:\s[^>]*)?>|<\/s>/g,'');
      if (!t || line.includes('<')) return [];
      const text=decodeEntities(line).trim();
      if(text)out.push({start:Number(t)/1000,text});
    }
    return [...body.matchAll(/<p\b/g)].length===(body.match(/<\/p>/g)||[]).length ? out : [];
  }
  // Standard timed-text XML contains plain, entity-escaped text. Refuse
  // alternate markup and malformed rows instead of publishing partial text.
  if (!/<transcript(?:\s[^>]*)?>/.test(raw) || !/<\/transcript>\s*$/.test(raw) || /<!DOCTYPE/i.test(raw)) return [];
  const rows = [];
  for (const row of raw.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)) {
    const time = /\bstart="(\d+(?:\.\d+)?)"/.exec(row[1])?.[1];
    if (!time) return [];
    rows.push({start:Number(time),text:decodeEntities(row[2]).trim()});
  }
  return rows.length===(raw.match(/<text\b/g)||[]).length ? rows : [];
}

function complete(segments,video,language) {
  const pattern=language==='ko'?/[가-힣]/:/[a-z]{2}/i;
  return segments.length>=20 && segments[0].start<=90 && segments.at(-1).start>=video.durationSeconds-90 &&
    !segments.some((s,i)=>i>0 && s.start-segments[i-1].start>180) &&
    segments.filter(s=>pattern.test(s.text)).length>=segments.length*0.7;
}

export function createPublicCaptions({fetcher=fetch,language='ko'}={}) {
  if(!['ko','en'].includes(language))throw Error('unsupported_caption_language');
  const request=language==='ko'?fetcher:(url,init)=>fetcher(url,{...init,
    headers:{...init.headers,'Accept-Language':'en-US,en;q=0.9'}});
  // Reuse just the immediately preceding lookup for the second free stage.
  // The cache holds no account state and is never persisted to Firestore.
  let previous, blockedUntil=0;
  async function acquire(video,method) {
    if (!/^[\w-]{11}$/.test(video?.id||'') || !/^UC[\w-]{22}$/.test(video?.channelId||'') ||
        !Number.isFinite(video?.durationSeconds) || video.durationSeconds<=180 ||
        video.isShort || video.isRebroadcast || (video.visibility && video.visibility!=='public') ||
        (video.status && video.status!=='completed')) return unavailable('invalid_video');
    if (Date.now()<blockedUntil) return unavailable('public_rate_limited');
    let signal = AbortSignal.timeout(6000);
    const key = video.channelId+':'+video.id+':'+video.durationSeconds;
    try {
      const cached = method==='direct' && previous?.key===key && Date.now()-previous.at<30000;
      const page = cached ? previous.page : await watch(request,video,signal,language);
      previous = method==='script' ? {key,page,at:Date.now()} : null;
      if (!page || page.reason) return unavailable(page?.reason || 'watch_unverified');
      if ((method==='direct' || language==='en') && !page.tracks.length) return unavailable('track_unavailable');
      // The watch page and its continuation are separate requests. An otherwise
      // valid script must not inherit an almost-expired page timeout.
      signal = AbortSignal.timeout(6000);
      let segments;
      if (method==='script') segments = await scriptRows(request,page,signal,video.id);
      else {
        // Only URLs supplied by this verified watch page. A panel denial does
        // not invalidate a public track. Never retry a rate limit or track denial.
        let reason='track_unavailable';
        for (const track of page.tracks) {
          try {
            const raw = await read(request,track,signal,/^(?:text\/(?:xml|plain)|application\/(?:xml|json))\b/i,3*MIB);
            if (raw==='') {reason='empty_track';continue;}
            segments=directRows(raw);
            if (!segments.length) {reason=raw?'track_format':'track_unavailable';continue;}
            validateTranscript(segments,video);
            if (complete(segments,video,language)) return {status:'ok',segments};
            reason=language==='ko'?'incomplete_korean_captions':'incomplete_english_captions';
          } catch(error) {
            if(error instanceof PublicReadError && error.message==='empty_track'){reason='empty_track';continue;}
            if(error instanceof SyntaxError){reason='track_format';continue;}
            throw error;
          }
        }
        return unavailable(reason);
      }
      if (!segments.length) return unavailable(method==='script'?'script_unavailable':'track_unavailable');
      validateTranscript(segments,video);
      if (!complete(segments,video,language)) {
        return unavailable(language==='ko'?'incomplete_korean_captions':'incomplete_english_captions');
      }
      return {status:'ok',segments};
    } catch (error) {
      if (error instanceof PublicReadError) {
        if (error.message==='public_rate_limited') blockedUntil=Date.now()+60_000;
        if (method==='script' && error.message==='public_forbidden')
          previous={key,page:{reason:error.message},at:Date.now()};
        return unavailable(error.message);
      }
      return unavailable(signal.aborted?'public_timeout':'public_unavailable');
    }
  }
  return {script:video=>acquire(video,'script'),direct:video=>acquire(video,'direct')};
}

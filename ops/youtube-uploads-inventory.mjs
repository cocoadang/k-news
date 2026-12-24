// A bounded, resumable, read-only historical metadata inventory. No caption
// acquisition, model calls, database writes, delivery, or scheduler changes.
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {PROGRAMMES,matchesProgrammeTitle} from '../server/wallstreet/programmes.mjs';
import {uploadCandidate,youtubeMetadata} from '../server/wallstreet/uploadsDiscovery.mjs';
const ID=/^[A-Za-z0-9_-]{11}$/;
const CHANNELS=new Set(PROGRAMMES.map(p=>p.channelId));
const FROM=Date.parse('2019-12-31T15:00:00Z'); // Jan 1, 2020 KST
const PARTS='snippet,contentDetails,liveStreamingDetails,status';
const regexp=/^[\w-]{10,100}$/;
export function emptyInventory(channelId,now=Date.now()){
 if(!CHANNELS.has(channelId)||!Number.isFinite(now))throw Error('inventory_channel');
 return {version:1,channelId,from:FROM,startedAt:now,pages:0,nextPageToken:null,seenPageTokens:[],terminalObserved:false,rows:{}};
}
function validateInventory(s){
 if(s?.version!==1||!CHANNELS.has(s.channelId)||s.from!==FROM||!Number.isFinite(s.startedAt)||!Number.isSafeInteger(s.pages)||s.pages<0||
   !Array.isArray(s.seenPageTokens)||!s.rows||Array.isArray(s.rows)||typeof s.terminalObserved!=='boolean'||
   (s.nextPageToken!==null&&(typeof s.nextPageToken!=='string'||!s.nextPageToken||s.nextPageToken.length>4096)))throw Error('inventory_invalid');
}
function metadataRows(data,ids,channelId,now){
 const byId=new Map();
 for(const x of data.items){
  if(!ids.has(x.id))continue;
  const candidate=uploadCandidate(x,channelId,now,FROM);
  const labels=candidate.disposition==='regular_candidate'?PROGRAMMES.filter(p=>matchesProgrammeTitle(p,channelId,x.snippet.title)).map(p=>p.id):[];
  const row={...candidate,programmes:labels};
  const old=byId.get(x.id);
  byId.set(x.id,old&&JSON.stringify(old)!==JSON.stringify(row)?{id:x.id,channelId,disposition:'metadata_unresolved',programmes:[]}:row);
 }
 return byId;
}
export async function retryInventoryMetadata(s,{apiKey,fetcher=fetch,now=Date.now()}={}){
 validateInventory(s);if(!apiKey||!Number.isFinite(now)||now<s.startedAt)throw Error('inventory_credentials_or_time');
 const pending=Object.values(s.rows).filter(row=>row.disposition==='metadata_unresolved'&&ID.test(row.id||'')&&row.channelId===s.channelId)
  .sort((a,b)=>(a.lastObservedAt||0)-(b.lastObservedAt||0)).slice(0,50);
 if(!pending.length)return s;
 const ids=new Set(pending.map(row=>row.id)),next=structuredClone(s);
 const data=await youtubeMetadata(fetcher,apiKey,'videos',{part:PARTS,id:[...ids].join(',')});
 const byId=metadataRows(data,ids,s.channelId,now);
 for(const old of pending)next.rows[old.id]={...(byId.get(old.id)||old),firstObservedAt:old.firstObservedAt,lastObservedAt:now};
 next.updatedAt=now;return next;
}
export async function collectInventoryPage(s,{apiKey,fetcher=fetch,now=Date.now()}={}){
 validateInventory(s);if(s.terminalObserved)return s;
 if(!apiKey||!Number.isFinite(now)||now<s.startedAt)throw Error('inventory_credentials_or_time');
 const next=structuredClone(s);
 const meta=(resource,params)=>youtubeMetadata(fetcher,apiKey,resource,params);
 if(!next.playlistId){
  const data=await meta('channels',{part:'contentDetails',id:s.channelId});
  const playlist=data.items.find(x=>x.id===s.channelId)?.contentDetails?.relatedPlaylists?.uploads;
  if(typeof playlist!=='string'||!regexp.test(playlist))throw Error('inventory_playlist_identity');
  next.playlistId=playlist;
 }
 const page=await meta('playlistItems',{part:'contentDetails',playlistId:next.playlistId,maxResults:50,...(s.nextPageToken?{pageToken:s.nextPageToken}:{})});
 const ids=new Set();
 for(const x of page.items){
  const id=x.contentDetails?.videoId;
  if(!ID.test(id||'')){next.invalidRows=(next.invalidRows||0)+1;continue;}
  ids.add(id);
 }
 // IDs are durable even if the metadata request fails. A pending row can be
 // resolved by a later explicit metadata pass, never considered absent.
 let data={items:[]};try{if(ids.size)data=await meta('videos',{part:PARTS,id:[...ids].join(',')});}
 catch{next.metadataFailurePages=(next.metadataFailurePages||0)+1;}
 const byId=metadataRows(data,ids,s.channelId,now);
 for(const id of ids){
  const old=Object.hasOwn(next.rows,id)?next.rows[id]:null;
  const row=byId.get(id)||{id,channelId:s.channelId,disposition:'metadata_unresolved',programmes:[]};
  next.rows[id]={...row,firstObservedAt:old?.firstObservedAt??now,lastObservedAt:now};
 }
 const token=page.nextPageToken;
 next.pages++;next.updatedAt=now;
 if(token===undefined||token===null||token===''){next.nextPageToken=null;next.terminalObserved=true;}
 else if(typeof token!=='string'||token.length>4096||s.seenPageTokens.includes(token)||token===s.nextPageToken){
  next.paginationError='repeated_or_invalid_token';next.nextPageToken=s.nextPageToken;
 }else{next.nextPageToken=token;next.seenPageTokens.push(token);}
 return next;
}
export function joinInventory(s,publicRows){
 validateInventory(s);
 if(!Array.isArray(publicRows))throw Error('inventory_summary_shape');
 const ready=new Map(publicRows.filter(x=>x?.status==='ready'&&ID.test(x.id||'')).map(x=>[x.id,x.source??null]));
 const rows=Object.values(s.rows).map(row=>({...row,publication:ready.has(row.id)?'published':'not_published',source:ready.get(row.id)??null}));
 const scoped=rows.filter(x=>x.disposition!=='outside_window');
 return {channelId:s.channelId,from:s.from,observedCandidates:scoped.length,published:scoped.filter(x=>x.publication==='published').length,
  notPublished:scoped.filter(x=>x.publication==='not_published').length,
  byDisposition:Object.fromEntries([...new Set(scoped.map(x=>x.disposition))].map(d=>[d,scoped.filter(x=>x.disposition===d).length])),
  paginationComplete:s.terminalObserved&&!s.paginationError&&!s.invalidRows,
  eligibleDenominator:null, // API does not prove ordinary/Shorts/replay format or programme membership.
  rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [channelId,stateFile,summariesFile,maxPagesRaw='1',mode]=process.argv.slice(2);
 if(!CHANNELS.has(channelId)||!stateFile||!summariesFile||!/^\d{1,2}$/.test(maxPagesRaw)||+maxPagesRaw<1||+maxPagesRaw>10||(mode!==undefined&&(mode!=='--retry-metadata'||+maxPagesRaw!==1)))throw Error('Usage: node ops/youtube-uploads-inventory.mjs CHANNEL_ID state.json summaries.json [1-10 pages] [--retry-metadata]');
 // Explicit invocation with existing authorized key only. Each invocation is capped
 // at 1 channels call + 2 calls per page. Never use another key or print a request.
 let state;try{state=JSON.parse(readFileSync(stateFile,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;state=emptyInventory(channelId);}
 if(state.channelId!==channelId)throw Error('inventory_channel_mismatch');
 const snapshot=JSON.parse(readFileSync(summariesFile,'utf8'));
 if(!Array.isArray(snapshot.videos))throw Error('inventory_summary_shape');
 for(let i=0;i<+maxPagesRaw;i++){
  if(mode==='--retry-metadata'){
   if(!Object.values(state.rows).some(row=>row.disposition==='metadata_unresolved'))break;
   state=await retryInventoryMetadata(state,{apiKey:process.env.YOUTUBE_API_KEY});
  }else{
   if(state.terminalObserved||state.paginationError)break;
   state=await collectInventoryPage(state,{apiKey:process.env.YOUTUBE_API_KEY});
  }
  writeFileSync(stateFile+'.tmp',JSON.stringify(state,null,2),{mode:0o600});renameSync(stateFile+'.tmp',stateFile);
 }
 const report=joinInventory(state,snapshot.videos);
 console.log(JSON.stringify(report,null,2));
}

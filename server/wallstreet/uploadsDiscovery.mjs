import {PROGRAMMES} from './programmes.mjs';
const VIDEO_PARTS='snippet,contentDetails,liveStreamingDetails,status';

function completedVideo(x,channelId,now,cutoff,regularOnly=false){
 if(x.snippet?.channelId!==channelId)return null;
 const publishedAt=Date.parse(x.snippet.publishedAt);
 const duration=x.contentDetails?.duration?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
 if(!duration||!Number.isFinite(publishedAt)||publishedAt<cutoff||publishedAt>now)return null;
 const durationSeconds=Number(duration[1]||0)*3600+Number(duration[2]||0)*60+Number(duration[3]||0);
 const live=x.liveStreamingDetails;
 if(x.status?.privacyStatus!=='public'||x.snippet.liveBroadcastContent!=='none'||(live?.actualStartTime&&(!live.actualEndTime||regularOnly))||(regularOnly&&live?.actualEndTime)||Date.parse(live?.scheduledStartTime)>now||durationSeconds<=180)return null;
 const title=x.snippet.title||'',description=x.snippet.description||'';
 if(/쇼츠|shorts|재방송|다시\s*보기|하이라이트|클립|rebroadcast|replay/iu.test(title))return null;
 return {id:x.id,channelId,title,description,publishedAt,durationSeconds,isShort:false,isRebroadcast:false,visibility:'public',status:'completed',discoveryMethod:'youtube_uploads_api'};
}

// The official API does not reliably expose Shorts/replay format. Keep ambiguous
// metadata as review candidates, rather than asserting they are excluded.
export function uploadCandidate(x,channelId,now,cutoff,activation=0){
 const id=x?.id;
 const row={id,channelId,disposition:'metadata_unresolved'};
 if(!x||x.snippet?.channelId!==channelId)return row;
 const publishedAt=Date.parse(x.snippet.publishedAt);
 if(Number.isFinite(publishedAt))row.publishedAt=publishedAt;
 const result=(disposition)=>({...row,disposition});
 if(!Number.isFinite(publishedAt))return result('metadata_unresolved');
 if(publishedAt<cutoff)return result('outside_window');
 if(publishedAt>now)return result('future_upload');
 const visibility=x.status?.privacyStatus;
 if(visibility==='private'||visibility==='unlisted')return result('nonpublic');
 if(visibility!=='public')return result('metadata_unresolved');
 const live=x.liveStreamingDetails;
 if(['live','upcoming'].includes(x.snippet.liveBroadcastContent)||live?.actualStartTime||live?.actualEndTime||Date.parse(live?.scheduledStartTime)>now)return result('live_or_scheduled');
 if(x.snippet.liveBroadcastContent!=='none')return result('metadata_unresolved');
 if(publishedAt<activation)return result('before_activation');
 const duration=x.contentDetails?.duration?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
 if(!duration||!duration.slice(1).some(Boolean)){
  // Day-based or zero-length duration isn't proof of live status. Keep reviewable.
  if(/^P\d+D(?:T.*)?$/.test(x.contentDetails?.duration||'')||x.contentDetails?.duration==='PT0S')return result('format_review_duration');
  return result('metadata_unresolved');
 }
 const durationSeconds=Number(duration[1]||0)*3600+Number(duration[2]||0)*60+Number(duration[3]||0);
 if(!Number.isSafeInteger(durationSeconds)||typeof x.snippet.title!=='string')return result('metadata_unresolved');
 if(durationSeconds<=0)return result('format_review_duration');
 row.durationSeconds=durationSeconds;
 if(durationSeconds<=180)return result('format_review_short_duration');
 if(/쇼츠|shorts|재방송|다시\s*보기|하이라이트|클립|rebroadcast|replay|몰아보기/iu.test(x.snippet.title))return result('format_review_title');
 return result('regular_candidate');
}

export function safeUploadsFailure(error){
 const code=typeof error?.message==='string'?error.message:'';
 const http=code.match(/^uploads_http_([1-5]\d{2})$/);
 return {source:'youtube_uploads_api',category:http?'http':code==='uploads_deadline'?'deadline':code==='uploads_network_no_retry'?'network':code==='uploads_response_shape'?'shape':code==='uploads_pagination'?'pagination':'unexpected',...(http?{httpStatus:Number(http[1])}:{})};
}
export async function youtubeMetadata(fetcher,apiKey,resource,params,timeoutMs=20000){
 const url=new URL('https://www.googleapis.com/youtube/v3/'+resource);
 for(const [k,v]of Object.entries(params))url.searchParams.set(k,String(v));
 let response;
 try{response=await fetcher(url,{headers:{'X-Goog-Api-Key':apiKey},signal:AbortSignal.timeout(timeoutMs)});}
 catch{throw Error('uploads_network_no_retry');}
 if(!response.ok)throw Error(`uploads_http_${Number(response.status)||0}`);
 const data=await response.json();
 if(!Array.isArray(data.items)||data.items.length>50)throw Error('uploads_response_shape');
 return data;
}

export async function verifyDiscoveredVideo(video,{apiKey,fetcher=fetch,now=Date.now(),knownRecovery=false,strictRegular=false,allowEndedArchive=false}={}){
 if(!apiKey||!video||!/^[\w-]{11}$/.test(video.id)||!PROGRAMMES.some(p=>p.channelId===video.channelId))return null;
 const data=await youtubeMetadata(fetcher,apiKey,'videos',{part:VIDEO_PARTS,id:video.id});
 const item=data.items.find(x=>x.id===video.id);
 if(!item)return null;
 const cutoff=now-(knownRecovery?30:7)*86400000;
 const regular=completedVideo(item,video.channelId,now,cutoff,knownRecovery||strictRegular);
 if(regular||!allowEndedArchive||!strictRegular||knownRecovery)return regular;
 // A requested public archive can only be verified after the actual end.
 // Keep the regular discovery filters (including title and age) unchanged.
 const start=Date.parse(item.liveStreamingDetails?.actualStartTime);
 const end=Date.parse(item.liveStreamingDetails?.actualEndTime);
 if(!(start>=cutoff && end>start && end<=now))return null;
 const archive=completedVideo(item,video.channelId,now,cutoff,false);
 if(!archive||Math.abs(archive.durationSeconds-(end-start)/1000)>90)return null;
 return {...archive,archiveEndedAt:end};
}
// Official metadata only. No captions, content generation, retry or fallback.
export function uploadsDiscovery({apiKey,approved=false,activatedAt,clock=Date.now,fetcher=fetch,maxAgeMs=172800000,regularOnly=false}={}){
 const channels=[...new Set(PROGRAMMES.map(p=>p.channelId))];
 return {async list(channelId,{deadlineAt=Infinity}={}){
  if(!approved||!apiKey||!channels.includes(channelId)||!Number.isFinite(activatedAt))throw Error('uploads_configuration');
  const now=clock(),cutoff=Math.max(activatedAt,now-maxAgeMs);
  const inventoryCutoff=regularOnly?now-maxAgeMs:cutoff;let requests=0;
  async function get(resource,params){
   if(++requests>7)throw Error('uploads_request_cap');
   const remaining=Math.floor(deadlineAt-clock());if(remaining<=0)throw Error('uploads_deadline');
   return youtubeMetadata(fetcher,apiKey,resource,params,Math.min(20000,remaining));
  }
  const ch=await get('channels',{part:'contentDetails',id:channelId});
  const channel=ch.items.find(x=>x.id===channelId),playlist=channel?.contentDetails?.relatedPlaylists?.uploads;
  if(typeof playlist!=='string'||!/^[\w-]{10,100}$/.test(playlist))throw Error('uploads_channel_identity');
  const ids=new Set();let invalidPlaylistRows=0,pageToken='',complete=false,failure;const tokens=new Set();
  for(let page=0;page<3;page++){
   let data;try{data=await get('playlistItems',{part:'contentDetails',playlistId:playlist,maxResults:50,...(pageToken?{pageToken}:{})});}
   catch(error){if(!regularOnly)throw error;failure=safeUploadsFailure(error);break;}
   let oldCount=0;
   for(const x of data.items){const id=x.contentDetails?.videoId,published=Date.parse(x.contentDetails?.videoPublishedAt);
    if(Number.isFinite(published)&&published<inventoryCutoff){oldCount++;continue;}
    if(/^[\w-]{11}$/.test(id||''))ids.add(id);else invalidPlaylistRows++;
   }
   pageToken=data.nextPageToken||'';
   if(!pageToken||(data.items.length>0&&oldCount===data.items.length)){complete=true;break;}
   if(typeof pageToken!=='string'||pageToken.length>4096||tokens.has(pageToken)){
    if(!regularOnly)throw Error('uploads_pagination');
    failure=safeUploadsFailure(Error('uploads_pagination'));break;
   }tokens.add(pageToken);
  }
  const videos=[],all=[...ids],returned=new Set(),metadataSeen=new Set(),candidateById=new Map();
  for(let start=0;start<all.length&&failure?.httpStatus!==429;start+=50){
   let data;try{data=await get('videos',{part:VIDEO_PARTS,id:all.slice(start,start+50).join(',')});}
   catch(error){if(!regularOnly)throw error;failure??=safeUploadsFailure(error);break;}
   for(const x of data.items){
    if(!ids.has(x.id))continue;
    if(regularOnly){
      const candidate=uploadCandidate(x,channelId,now,inventoryCutoff,activatedAt),prior=candidateById.get(x.id);
      candidateById.set(x.id,prior&&JSON.stringify(prior)!==JSON.stringify(candidate)?{id:x.id,channelId,disposition:'metadata_unresolved'}:candidate);
    }
    if(returned.has(x.id))continue;
    if(x.snippet?.channelId===channelId)metadataSeen.add(x.id);
    const video=completedVideo(x,channelId,now,cutoff,regularOnly);
    if(video){returned.add(x.id);videos.push(video);}
   }
  }
  const metadataMissing=ids.size-metadataSeen.size,paginationComplete=complete&&!invalidPlaylistRows;
  complete=paginationComplete&&!metadataMissing&&!failure;
  if(regularOnly){
    videos.candidates=all.map(id=>candidateById.get(id)??{id,channelId,disposition:'metadata_unresolved'});
    const byId=new Map(videos.candidates.map(row=>[row.id,row]));
    // Do not process a conflicting/ambiguous API response as an ordinary upload.
    for(let i=videos.length-1;i>=0;i--)if(byId.get(videos[i].id)?.disposition!=='regular_candidate')videos.splice(i,1);
    const unresolved=videos.candidates.filter(row=>row.disposition==='metadata_unresolved'||row.disposition.startsWith('format_review')).length;
    const metadataUnresolved=videos.candidates.filter(row=>row.disposition==='metadata_unresolved').length;
    videos.coverageComplete=complete&&!unresolved;
    videos.coverage={method:'youtube_uploads_api',maxPages:3,maxRequests:7,requests,cutoff:inventoryCutoff,
      complete:videos.coverageComplete,paginationComplete,metadataComplete:!metadataMissing&&!invalidPlaylistRows&&!metadataUnresolved,
      candidateCount:videos.candidates.length,unresolved,...(failure?{failure}:{}), ...(metadataMissing?{metadataMissing}:{}),...(invalidPlaylistRows?{invalidPlaylistRows}:{})};
  }else{
    videos.coverageComplete=complete;videos.coverage={method:'youtube_uploads_api',maxPages:3,maxRequests:7,requests,cutoff,complete,...(metadataMissing?{metadataMissing}:{})};
  }
  return videos;
 }};
}

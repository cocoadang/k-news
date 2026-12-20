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

async function youtubeMetadata(fetcher,apiKey,resource,params){
 const url=new URL('https://www.googleapis.com/youtube/v3/'+resource);
 for(const [k,v]of Object.entries(params))url.searchParams.set(k,String(v));
 let response;
 try{response=await fetcher(url,{headers:{'X-Goog-Api-Key':apiKey},signal:AbortSignal.timeout(20000)});}
 catch{throw Error('uploads_network_no_retry');}
 if(!response.ok)throw Error(`uploads_http_${Number(response.status)||0}`);
 const data=await response.json();
 if(!Array.isArray(data.items)||data.items.length>50)throw Error('uploads_response_shape');
 return data;
}

export async function verifyDiscoveredVideo(video,{apiKey,fetcher=fetch,now=Date.now(),knownRecovery=false,strictRegular=false}={}){
 if(!apiKey||!video||!/^[\w-]{11}$/.test(video.id)||!PROGRAMMES.some(p=>p.channelId===video.channelId))return null;
 const data=await youtubeMetadata(fetcher,apiKey,'videos',{part:VIDEO_PARTS,id:video.id});
 const item=data.items.find(x=>x.id===video.id);
 return item?completedVideo(item,video.channelId,now,now-(knownRecovery?30:7)*86400000,knownRecovery||strictRegular):null;
}
// Official metadata only. No captions, content generation, retry or fallback.
export function uploadsDiscovery({apiKey,approved=false,activatedAt,clock=Date.now,fetcher=fetch,maxAgeMs=172800000,regularOnly=false}={}){
 const channels=[...new Set(PROGRAMMES.map(p=>p.channelId))];
 return {async list(channelId){
  if(!approved||!apiKey||!channels.includes(channelId)||!Number.isFinite(activatedAt))throw Error('uploads_configuration');
  const now=clock(),cutoff=Math.max(activatedAt,now-maxAgeMs);let requests=0;
  async function get(resource,params){
   if(++requests>7)throw Error('uploads_request_cap');
   return youtubeMetadata(fetcher,apiKey,resource,params);
  }
  const ch=await get('channels',{part:'contentDetails',id:channelId});
  const channel=ch.items.find(x=>x.id===channelId),playlist=channel?.contentDetails?.relatedPlaylists?.uploads;
  if(typeof playlist!=='string'||!/^[\w-]{10,100}$/.test(playlist))throw Error('uploads_channel_identity');
  const ids=new Set();let pageToken='',complete=false;const tokens=new Set();
  for(let page=0;page<3;page++){
   const data=await get('playlistItems',{part:'contentDetails',playlistId:playlist,maxResults:50,...(pageToken?{pageToken}:{})});
   let oldCount=0;
   for(const x of data.items){const id=x.contentDetails?.videoId,published=Date.parse(x.contentDetails?.videoPublishedAt);
    if(Number.isFinite(published)&&published<cutoff){oldCount++;continue;}
    if(/^[\w-]{11}$/.test(id||''))ids.add(id);
   }
   pageToken=data.nextPageToken||'';
   if(!pageToken||(data.items.length>0&&oldCount===data.items.length)){complete=true;break;}
   if(typeof pageToken!=='string'||pageToken.length>4096||tokens.has(pageToken))throw Error('uploads_pagination');tokens.add(pageToken);
  }
  const videos=[],all=[...ids],returned=new Set(),metadataSeen=new Set();
  for(let start=0;start<all.length;start+=50){
   const data=await get('videos',{part:VIDEO_PARTS,id:all.slice(start,start+50).join(',')});
   for(const x of data.items){
    if(!ids.has(x.id)||returned.has(x.id))continue;
    if(x.snippet?.channelId===channelId)metadataSeen.add(x.id);
    const video=completedVideo(x,channelId,now,cutoff,regularOnly);
    if(video){returned.add(x.id);videos.push(video);}
   }
  }
  const metadataMissing=ids.size-metadataSeen.size;complete=complete&&!metadataMissing;
  videos.coverageComplete=complete;videos.coverage={method:'youtube_uploads_api',maxPages:3,maxRequests:7,requests,cutoff,complete,...(metadataMissing?{metadataMissing}:{})};return videos;
 }};
}

export const INVESTING_CHANNELS=Object.freeze([
  Object.freeze({id:'wisdomtooth',name:'위즈덤투스',nameEn:'Wisdom Tooth',channelId:'UCiAM9aJjVTmhtYgj0cyTPzA'}),
  Object.freeze({id:'hsacademy',name:'이효석아카데미',nameEn:'Lee Hyo-seok Academy',channelId:'UCxvdCnvGODDyuvnELnLkQWw'}),
  Object.freeze({id:'wsaj',name:'월가아재',nameEn:'Wall Street Ajae',channelId:'UCpqD9_OJNtF6suPpi6mOQCQ'}),
  Object.freeze({id:'songteamjang',name:'송팀장',nameEn:'Song Teamjang',channelId:'UCC8IAk37ddIvOqoo9yXKjqA'}),
  Object.freeze({id:'kpunch',name:'박종훈의 지식한방',nameEn:'Park Jong-hoon’s Knowledge Punch',channelId:'UCOB62fKRT7b73X7tRxMuN2g'}),
  Object.freeze({id:'economyreader',name:'경제읽어주는남자',nameEn:'EconomyReader',channelId:'UC3pfEoxaRDT6hvZZjpHu7Tg'}),
  Object.freeze({id:'jeoningu',name:'전인구경제연구소',nameEn:'Jun’s Economy Lab',channelId:'UCznImSIaxZR7fdLCICLdgaQ'}),
  Object.freeze({id:'kimdante',name:'김단테',nameEn:'Kim Dante',channelId:'UCKTMvIu9a4VGSrpWy-8bUrQ'}),
  Object.freeze({id:'migwajang',name:'미과장',nameEn:'Migwajang',channelId:'UC7JriZyW6E5phUSKfjoaEPA'}),
]);

export const PROGRAMMES=Object.freeze([
  Object.freeze({id:'wallstreet',name:'월가 뉴스레터',channelId:'UChlv4GSd7OQl3js-jkLOnFA',pattern:/월가\s*뉴스레터/iu}),
  Object.freeze({id:'bullbear',name:'홍장원의 불앤베어',channelId:'UCPTy0BNqiv-0SdAvFgrXvXg',pattern:/홍장원[의\s]*불\s*앤\s*베어/iu}),
  Object.freeze({id:'crypto',name:'크립토 PLUS',channelId:'UChlv4GSd7OQl3js-jkLOnFA',pattern:/크립토\s*(?:PLUS|플러스)/iu}),
  ...INVESTING_CHANNELS,
]);
export function usesYouTubeUiCaptions(id){return id==='crypto'||INVESTING_CHANNELS.some(channel=>channel.id===id);}

const CRYPTO_TOPIC=/크립토|비트코인|스테이블코인|알트코인|이더리움|가상\s*(?:자산|화폐)|암호\s*화폐|디지털\s*자산|블록체인|\b(?:BTC|ETH|crypto|bitcoin|ethereum)\b/iu;
const LIVE_OR_RESTRICTED=/\blive\b|라이브|생방송|방송\s*예정|공개\s*예정|회원\s*전용|멤버십\s*전용/iu;

/** @param {{id?:string,channelId:string,pattern?:RegExp}} programme @param {string} channelId @param {string} title */
export function matchesProgrammeTitle(programme,channelId,title){
  if(programme.channelId!==channelId||typeof title!=='string')return false;
  if(!programme.pattern||programme.pattern.test(title))return true;
  // 3PRO sometimes omits the Crypto PLUS label. Never override another show's label.
  return programme.id==='crypto'&&title.includes('서동주')&&title.includes('김동환')&&
    CRYPTO_TOPIC.test(title)&&!LIVE_OR_RESTRICTED.test(title)&&
    !PROGRAMMES.some(p=>p.id!=='crypto'&&p.pattern?.test(title));
}
export const TRIAL_IDS=Object.freeze(['Idn_d5ArZvA','annR-E8m5WQ','IggP39LRnT8']);
export const CRYPTO_PLUS_FROM=Date.parse('2026-12-04T00:00:00+09:00');
function isCryptoPlusEpisode(v,pending){
  return v.publishedAt>=CRYPTO_PLUS_FROM && !/\blive\b|라이브|생방송|전체\s*(?:보기|방송)|풀\s*버전/iu.test(v.title) &&
    (pending || (v.durationSeconds>=15*60 && v.durationSeconds<=50*60));
}
export function matchProgrammes(v,{activatedAt,now,maxAgeMs=172800000,allowProviderVerification=false,cryptoEpisodeOnly=false}) {
  const pending=allowProviderVerification&&v?.discoveryMethod==='official_rss'&&v.status==='awaiting_native_captions';
  if(!v || !/^[\w-]{11}$/.test(v.id) || typeof v.title!=='string' || typeof v.description!=='string' ||
    v.visibility!=='public' || (!pending&&(v.isShort!==false||v.status!=='completed'||!Number.isFinite(v.durationSeconds)||v.durationSeconds<=180)) || v.isRebroadcast!==false || !Number.isFinite(v.publishedAt) ||
    v.publishedAt<activatedAt || v.publishedAt>now || now-v.publishedAt>maxAgeMs ||
    /쇼츠|shorts|재방송|다시\s*보기|하이라이트|몰아보기|클립|rebroadcast|replay/iu.test(v.title)) return [];
  return PROGRAMMES.filter(p=>matchesProgrammeTitle(p,v.channelId,v.title) &&
    (p.pattern||!LIVE_OR_RESTRICTED.test(v.title)) &&
    // Only explicitly labelled uploads can use the legacy, non-episode matching mode.
    (p.id!=='crypto'||(!cryptoEpisodeOnly&&p.pattern.test(v.title))||isCryptoPlusEpisode(v,pending))).map(p=>p.id);
}

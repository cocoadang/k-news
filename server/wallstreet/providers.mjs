import {managedFreeVideo} from './managedFreeVideo.mjs';
import {captionMethods,createTranscriptApi,createGeminiCaptions} from './extraCaptions.mjs';
import {summaryLibrary,publicSummaryLibrary} from './library.mjs';
import {projectReconciliation,publicationState} from './reconciliationLedger.mjs';
import {reviewedVideoSummaries} from './reviewedVideoLibrary.mjs';
import {sendStoredChannelTest} from './channelTest.mjs';
import {isApprovedDeliveryRecipient} from './publicChannel.mjs';
import {createVidiqMcpClient} from './mcpClient.mjs';
import {youtubeDiscovery,vidiqCaptions,telegramTransport} from './adapters.mjs';
import {rssDiscovery} from './rssDiscovery.mjs';
import {uploadsDiscovery,verifyDiscoveredVideo} from './uploadsDiscovery.mjs';
import {boundedSummarizer} from './summaryClient.mjs';
import {groundedSummarizer} from './groundedSummary.mjs';
import {createLunaClient,lunaUsageCost} from './lunaClient.mjs';
import {lunaSummarizer} from './lunaSummary.mjs';
import {createWallstreetRuntime} from './runtime.mjs';
import {canStartFastPilot,wallstreetConfig} from './config.mjs';
import {createFreeVideoProvider} from './freeVideo.mjs';
import {createFreeRuntime} from './freeRuntime.mjs';
import {FirestoreWallstreetStore} from './firestoreStore.mjs';
import {PROGRAMMES,usesYouTubeUiCaptions} from './programmes.mjs';
import {createTextRuntime,TEXT_PROJECT} from './textRuntime.mjs';
import {createPublicCaptions} from './publicCaptions.mjs';
import {createSpeechFallback} from './speechFallback.mjs';
import {createSupadataProvider,createSupadataFetch} from './supadata.mjs';
import {isPublisherVideo,publisherTranscript} from './publisherTranscript.mjs';
import {checkedCeoClient,ceoScriptQueue,ceoVideoDiscovery,createCeoQuoteExtractor} from './ceoVideo.mjs';

// Same stateless Interactions contract used in the completed supervised text trial.
export function createGeminiTextSdkClient({GoogleGenAI,apiKey}){
  const ai=new GoogleGenAI({apiKey,httpOptions:{retryOptions:{attempts:1}}});
  return {
    async countTokens({model,contents}){return ai.models.countTokens({model,contents,config:{httpOptions:{timeout:10000,retryOptions:{attempts:1}}}});},
    async generate({model,contents,maxOutputTokens,timeoutMs}){
      if(model!=='gemini-3.5-flash-lite'||!Number.isSafeInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>4500)throw Error('text_model_or_cap_unverified');
      const result=await ai.interactions.create({model,input:contents,store:false,stream:false,
        generation_config:{thinking_level:'minimal',max_output_tokens:maxOutputTokens}},{maxRetries:0,timeout:timeoutMs});
      const text=typeof result.output_text==='string'?result.output_text:(result.steps||[]).filter(x=>x.type==='model_output').flatMap(x=>x.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('');
      if(result.status!=='completed'||!text)throw Error('summary_incomplete');
      return {text};
    }
  };
}

export function createGeminiSdkClient({GoogleGenAI,apiKey}) {
  const ai=new GoogleGenAI({apiKey,httpOptions:{retryOptions:{attempts:1}}});
  return {
    async countTokens({model,contents}) {
      return ai.models.countTokens({model,contents,config:{httpOptions:{timeout:10000,retryOptions:{attempts:1}}}});
    },
    async generate({model,contents,maxOutputTokens,timeoutMs}) {
      const r=await ai.models.generateContent({model,contents,config:{responseMimeType:'application/json',candidateCount:1,
        temperature:0.2,maxOutputTokens,thinkingConfig:{thinkingLevel:'LOW'},httpOptions:{timeout:timeoutMs,retryOptions:{attempts:1}}}});
      if(r.candidates?.[0]?.finishReason!=='STOP') throw Error('summary_incomplete');
      return {text:r.text};
    }
  };
}
export function classifyVidiqCaptionError(result) {
  const text=(result.content || []).filter(x=>x.type==='text').map(x=>x.text).join('\n');
  // Retry only an explicit provider instruction about caption processing, never
  // arbitrary errors, quota errors, private videos or success transcript text.
  if(result.isError===true && /(?:retry|try again)/i.test(text) &&
    /(?:still generating captions|captions (?:are )?(?:still )?processing)/i.test(text) &&
    !/(?:private|unavailable|no captions|quota|credit|authentication)/i.test(text)) return {status:'processing',...(result.structuredContent?._credits?.used===0?{billed:0}:{})};
  return {status:'unavailable'};
}
export async function createProviders({config,env,fetcher=fetch,loadGemini=()=>import('@google/genai')}) {
  if(config.enabled!==true) throw Error('wallstreet_disabled');
  for(const name of ['VIDIQ_API_KEY','YOUTUBE_API_KEY','GEMINI_API_KEY','TELEGRAM_BOT_TOKEN','WALLSTREET_TELEGRAM_CHAT_ID']) {
    if(typeof env[name]!=='string' || !env[name].trim()) throw Error(`wallstreet_missing_${name}`);
  }
  // A positive numeric Telegram chat ID is a private user. Group/channel IDs are negative.
  if(!/^[1-9]\d*$/.test(env.WALLSTREET_TELEGRAM_CHAT_ID)) throw Error('wallstreet_private_recipient_required');
  const mcp=createVidiqMcpClient({apiKey:env.VIDIQ_API_KEY,approved:true,fetcher});
  const {GoogleGenAI}=await loadGemini();
  const captions=vidiqCaptions({callTool:(name,args)=>mcp.callTool(name,args),approved:true,
    typedError:classifyVidiqCaptionError});
  const transport=telegramTransport({token:env.TELEGRAM_BOT_TOKEN,approved:true,fetcher});
  const recipient=env.WALLSTREET_TELEGRAM_CHAT_ID;
  return {discovery:youtubeDiscovery({apiKey:env.YOUTUBE_API_KEY,approved:true,fetcher}),captions,
    summarizer:boundedSummarizer({...config,approved:true,client:createGeminiSdkClient({GoogleGenAI,apiKey:env.GEMINI_API_KEY})}),
    telegram:{send(chatId,text) {
      if(chatId!==recipient) throw Error('wallstreet_recipient_mismatch');
      return transport.send(recipient,text);
    }}};
}
/** @param {{getFirestore?:()=>any,readPublicState?:(db:any)=>Promise<any>,config?:any,env?:any,fetcher?:any,loadGemini?:any,textDependencies?:any}} options */
export function createConfiguredWallstreetRuntime({getFirestore,readPublicState,config=wallstreetConfig,env=process.env,fetcher=fetch,loadGemini,textDependencies={}}={}) {
  let runtime;
  async function textRuntime(){
    if(config.mode!=='caption_text'||config.projectId!==TEXT_PROJECT||config.paidFallback!==false)throw Error('text_configuration');
    const db=getFirestore();if(!db)throw Error('wallstreet_firestore_unavailable');
    const dependencies={...textDependencies};
    const paced=config.captionPipeline?createSupadataFetch(fetcher,1050):fetcher;
    if(config.captionPipeline){
      dependencies.transcriptApi??=createTranscriptApi(env,fetcher);
      dependencies.geminiVideo??=managedFreeVideo(env,fetcher,undefined,Date.now)??createGeminiCaptions(env,fetcher);
      dependencies.publicCaptions??=createPublicCaptions({fetcher});
      if(config.speech?.enabled&&config.supadataApproved===true&&env.SUPADATA_API_KEY){
        dependencies.speech??=createSpeechFallback({apiKey:env.SUPADATA_API_KEY,organizationId:config.supadataOrganizationId,approved:true,fetcher:paced});
      }
    }
    if(!dependencies.supadata&&config.supadataApproved===true&&env.SUPADATA_API_KEY){
      dependencies.supadata=createSupadataProvider({apiKey:env.SUPADATA_API_KEY,organizationId:config.supadataOrganizationId,approved:true,fetcher:paced});
    }
    if(!dependencies.captions&&config.vidiqApproved===true&&(!config.captionPipeline||env.VIDIQ_API_KEY)){
      if(!env.VIDIQ_API_KEY)throw Error('vidiq_server_credential_required');
      const mcp=createVidiqMcpClient({apiKey:env.VIDIQ_API_KEY,approved:true,fetcher,...(config.captionPipeline?{timeoutMs:8000}:{})});
      dependencies.captions={...vidiqCaptions({callTool:(name,args)=>mcp.callTool(name,args),approved:true,typedError:classifyVidiqCaptionError}),balance:()=>mcp.balance()};
    }
    if(!dependencies.discovery&&config.discoveryApproved===true){
        if(!['official_rss','youtube_uploads_api'].includes(config.discoverySource||'official_rss'))throw Error('discovery_source_invalid');
      dependencies.discovery=config.discoverySource==='youtube_uploads_api'?uploadsDiscovery({approved:true,apiKey:env.YOUTUBE_API_KEY,activatedAt:config.activatedAt,fetcher}):rssDiscovery({approved:true,fetcher});
    }
    if(!dependencies.reconciliationDiscovery&&config.discoveryApproved===true&&env.YOUTUBE_API_KEY){
      dependencies.reconciliationDiscovery=uploadsDiscovery({approved:true,apiKey:env.YOUTUBE_API_KEY,activatedAt:config.activatedAt,fetcher,maxAgeMs:7*86400000,regularOnly:true});
    }
    if(!dependencies.summarizer&&config.summaryApproved===true&&config.combinedTokenCapVerified===true){
      if(config.model==='gpt-6-luna'){
        dependencies.summarizer=lunaSummarizer({...config,approved:true,client:createLunaClient({apiKey:env.OPENAI_API_KEY,fetcher})});
      }else{
        if(!env.GEMINI_API_KEY)throw Error('text_credentials_not_configured');
        const {GoogleGenAI}=await (loadGemini||(()=>import('@google/genai')))();
        dependencies.summarizer=groundedSummarizer({...config,approved:true,client:createGeminiTextSdkClient({GoogleGenAI,apiKey:env.GEMINI_API_KEY})});
      }
    }
    if(!dependencies.telegram&&config.deliveryApproved===true){
      if(!env.TELEGRAM_BOT_TOKEN||!isApprovedDeliveryRecipient(config.recipient))throw Error('private_delivery_configuration_required');
      const transport=telegramTransport({token:env.TELEGRAM_BOT_TOKEN,approved:true,fetcher});
      dependencies.telegram={send(id,text,meta){if(id!==config.recipient)throw Error('recipient_mismatch');return transport.send(id,text,meta);}};
    }
    if(config.ceoVideo?.enabled===true){
      if(env.YOUTUBE_API_KEY&&config.discoveryApproved===true)dependencies.ceoDiscovery??=ceoVideoDiscovery({apiKey:env.YOUTUBE_API_KEY,fetcher});
      if(config.captionPipeline===true && config.discoveryApproved===true)
        dependencies.ceoPublicCaptions??=createPublicCaptions({fetcher,language:'en'});
      dependencies.ceoPublisher??={supports:isPublisherVideo,get:video=>publisherTranscript(video,fetcher)};
      if(!dependencies.ceoExtractor&&env.OPENAI_API_KEY&&config.summaryApproved===true&&config.combinedTokenCapVerified===true){
        const luna=createLunaClient({apiKey:env.OPENAI_API_KEY,fetcher});
        dependencies.ceoExtractor=createCeoQuoteExtractor({client:checkedCeoClient(luna,lunaUsageCost)});
      }
    }
    return createTextRuntime({verifyDiscoveredVideo:(video,now,knownRecovery,strictRegular,allowEndedArchive)=>verifyDiscoveredVideo(video,{apiKey:env.YOUTUBE_API_KEY,fetcher,now,knownRecovery,strictRegular,allowEndedArchive}),
      ...dependencies,store:new FirestoreWallstreetStore(db),config});
  }
  const fastConfigured=()=>config.enabled===true&&config.fastLaneEnabled===true&&config.mode==='caption_text'&&config.model==='gpt-6-luna'&&(config.discoverySource||'official_rss')==='official_rss';
  const fastLaneReady=()=>fastConfigured()&&canStartFastPilot(config.fastPilotEndsAt,Date.now())&&Boolean(env.YOUTUBE_API_KEY?.trim()&&env.OPENAI_API_KEY?.trim());
  return {
    fastLaneReady,
    fastLaneClockMatches:value=>typeof value==='string'&&Number.isSafeInteger(config.fastPilotEndsAt)&&value===String(config.fastPilotEndsAt),
    status:()=>({status:config.enabled===true?'configured_pending_first_run':'disabled',intervalMs:config.dailyCheckTimes?null:600000,dailyCheckTimes:config.dailyCheckTimes||null,timeZone:config.scheduleTimeZone||'Asia/Seoul',mode:config.mode,
      acquisition:config.captionPipeline?'sequential_captions':config.mode==='caption_text'?'routed_native_captions_and_ui_import':config.mode,
      summaryModel:config.model,summaryCredentialReady:config.model==='gpt-6-luna'?Boolean(env.OPENAI_API_KEY?.trim()):Boolean(env.GEMINI_API_KEY?.trim()),
      captionProviders:config.captionPipeline?Object.fromEntries(PROGRAMMES.map(p=>[p.id,captionMethods.join(',')])):{wallstreet:config.vidiqApproved===true?'vidiq':'disabled',bullbear:config.supadataApproved===true?'supadata_native':'disabled',
        ...Object.fromEntries(PROGRAMMES.filter(p=>usesYouTubeUiCaptions(p.id)).map(p=>[p.id,
          p.id==='kimdante'&&config.kimDanteNativeCaptions===true&&config.supadataApproved===true&&env.SUPADATA_API_KEY&&env.YOUTUBE_API_KEY
            ?'supadata_native_or_youtube_ui_import':'youtube_ui_import']))},automaticCaptionsReady:Boolean(config.captionPipeline&&env.YOUTUBE_API_KEY?.trim()),
      ...(config.captionPipeline?{captionRetryMinutes:30,transcriptApiConfigured:!!createTranscriptApi(env),geminiVideoConfigured:!!(managedFreeVideo(env)??createGeminiCaptions(env)),supadataReady:Boolean(config.supadataApproved&&env.SUPADATA_API_KEY?.trim()),vidiqReady:Boolean(config.vidiqApproved&&env.VIDIQ_API_KEY?.trim())}:{})}),
    async library(){const db=getFirestore();if(!db)throw Error("store_unavailable");const state=await new FirestoreWallstreetStore(db).read();
      const published=new Set(publicSummaryLibrary(state,reviewedVideoSummaries()).videos.map(v=>v.id));
      const reconciliation=projectReconciliation(state,published);
      const candidates=Object.values(state.text?.reconciliationLedger?.rows||{}).map(row=>({...row,publication:publicationState(row.id,state,published)}));
      return {...summaryLibrary(state),ceoScriptQueue:ceoScriptQueue(state,config),...(reconciliation?{reconciliation,reconciliationCandidates:candidates}:{})};
    },
    async publicLibrary(){const db=getFirestore();if(!db)throw Error('store_unavailable');return publicSummaryLibrary(await (readPublicState ? readPublicState(db) : new FirestoreWallstreetStore(db).read()),reviewedVideoSummaries());},
    async sendChannelTest(videoId){
      if(!config.enabled||!config.deliveryApproved||!env.TELEGRAM_BOT_TOKEN)return {status:'disabled'};
      const db=getFirestore();if(!db)throw Error('store_unavailable');
      return sendStoredChannelTest({store:new FirestoreWallstreetStore(db),telegram:telegramTransport({token:env.TELEGRAM_BOT_TOKEN,approved:true,fetcher}),videoId});
    },
    async importTranscript(input){if(!config.enabled)return {status:'disabled'};runtime ||= textRuntime();return (await runtime).importTranscript(input);},
    async run(options={}) {
      if(config.enabled!==true) return {status:'disabled'};
      if(options.retryOnly&&(config.mode!=='caption_text'||!config.captionPipeline||options.fastLane||options.manualRunId))return {status:'caption_retry_disabled'};
      if(options.fastLane&&!fastConfigured())return {status:'fast_lane_disabled'};
      if(options.fastLane&&!canStartFastPilot(config.fastPilotEndsAt,Date.now()))return {status:'fast_pilot_window_closed'};
      if(options.fastLane&&!fastLaneReady())return {status:'fast_lane_credentials_unavailable'};
      if(config.mode==='caption_text'){runtime ||= textRuntime();return (await runtime).run(options);}
      if(options.manualRunId)throw Error('manual_run_requires_caption_text_mode');
      if(!runtime) {
        // Production entrypoint cannot fall back to the legacy paid transcript path.
        if(config.mode!=='gemini_youtube_free'||config.paidFallback!==false||!config.freeEvidence||config.freeEvidence.tier!=='free'||config.freeEvidence.billingEnabled!==false)throw Error('free_tier_unverified');
        if(!env.GEMINI_API_KEY||!env.YOUTUBE_API_KEY)throw Error('free_credentials_not_configured');
        const db=getFirestore();if(!db)throw Error('wallstreet_firestore_unavailable');
        const provider=createFreeVideoProvider({apiKey:env.GEMINI_API_KEY,projectId:config.projectId,model:config.model,evidence:config.freeEvidence,approved:true,fetcher});
        runtime=createFreeRuntime({store:new FirestoreWallstreetStore(db),config,provider,
          discovery:youtubeDiscovery({apiKey:env.YOUTUBE_API_KEY,approved:true,fetcher,allowedChannels:PROGRAMMES.map(p=>p.channelId)})});
      }
      return runtime.run();
    }
  };
}

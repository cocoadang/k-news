import { Router } from 'express';
import { db } from './db';
import { firestoreRepo, getIsFirestoreAvailable, initFirestore } from './firestore';
import type { CeoRuntime } from './ceo/runtime';

export function createOpsHealthRouter(getRuntime: () => CeoRuntime) {
  const router = Router();
  // 운영 점검용 공개 요약: 숫자/상태만(비밀값·IP·로그 원문 없음). Firestore 읽기를 줄이려고 10분 캐시.
  let opsHealthCache: { at: number; body: any } | null = null;
  router.get('/api/ops/health', async (_req, res) => {
    try {
      if (!opsHealthCache || Date.now() - opsHealthCache.at > 10 * 60_000) {
        const { buildOpsHealth, readAnalysisWindows } = await import('./opsHealth.mjs');
        const { wallstreetConfig } = await import('./wallstreet/config.mjs');
        const { freeVideoStatus } = await import('./wallstreet/managedFreeVideo.mjs');
        const videoCheck = freeVideoStatus();
        let logs: any[] = [];
        // Reserve 12 of the existing 200 reads for six-hour collection runs.
        // High-volume noise exclusions used to evict the prior cycle.
        const dbForRss=getIsFirestoreAvailable()?initFirestore():null;
        const recentLimit=dbForRss?188:200;
        let rssLogs:any[]=[];
        try { logs = await firestoreRepo.getLogs(recentLimit); } catch { logs = []; }
        if(dbForRss)try{
          const snap=await dbForRss.collection('logs').orderBy('rssAt','desc').limit(12).get();
          rssLogs=snap.docs.map(d=>d.data());
        }catch{/* still expose recent runs, never invent missing slots */}
        if (!logs.length) logs = db.getLogs(200);
        const analysisHistory = await readAnalysisWindows(getIsFirestoreAvailable() ? initFirestore() : null);
        let youtube: any = null;
        try {
          const fs = getIsFirestoreAvailable() ? initFirestore() : null;
          if (fs) { const { FirestoreWallstreetStore } = await import('./wallstreet/firestoreStore.mjs'); youtube = await new FirestoreWallstreetStore(fs as any).read(); }
        } catch { youtube = null; }
        let ko: any = null;
        try { ko = (await getRuntime().snapshot() as any).koSummary || null; } catch { ko = null; }
        const lastPollTime = db.getSettings().lastPollTime || null;
        // 콜드 스타트 중(설정 미적재)에는 캐시하지 않아 10분간 잘못된 '미실행' 경고가 고정되지 않게 합니다.
        const {mayResumeAnalysis}=await import('./analysisAutoRetry');
        const { publicNewsEvent } = await import('./screeningAnalysis');
        const events=db.getEvents().map(publicNewsEvent);
        const analysisRecovery={enabled:db.getSettings().autoAnalyzeWithGemini!==false,limit:1,
          reviewPersistence:await firestoreRepo.getReviewProgress().catch(() => null),
          pending:events.filter(e=>(e.analysisStatus==='failed'&&mayResumeAnalysis(e))||e.analysisAutoRetry?.status==='ready').length,
          reviewRequired:events.filter(e=>(e.analysisStatus==='failed'&&!mayResumeAnalysis(e))||['inflight','review_required'].includes(e.analysisAutoRetry?.status||'')).length,
          recovered:events.filter(e=>e.analysisAutoRetry?.status==='recovered').length};
        const freeVideo = await videoCheck;
        opsHealthCache = { at: lastPollTime && analysisHistory.state==='available' && (!wallstreetConfig.captionPipeline || youtube?.videos) ? Date.now() : 0, body: buildOpsHealth({ lastPollTime, logs, rssLogs, recentLimit, youtube, ko, config: wallstreetConfig, analysisRecovery, analysisHistory }) };
        if (opsHealthCache.body.youtube?.captionPipeline) opsHealthCache.body.youtube.captionPipeline.freeVideo = freeVideo;
      }
      const body = opsHealthCache.body;
      const rss = body.news?.lastRss;
      const age = Date.now()-Date.parse(rss?.at);
      if (process.env.K_REVISION && rss?.googleTotal > 0 && rss.googleTotal===rss.googleFailed &&
          !rss.googleErrors && age>=0 && age<6*3600_000 && !body.news.rssProbe) {
        const {checkLegacyOutage} = await import('./collector');
        body.news.rssProbe = await checkLegacyOutage();
      }
      res.set('Cache-Control', 'no-store').json(body);
    } catch {
      res.status(500).json({ ok: false, error: 'ops_health_failed' });
    }
  });
  return router;
}

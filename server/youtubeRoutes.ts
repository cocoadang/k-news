import type express from 'express';
import { getIsFirestoreAvailable, initFirestore } from './firestore';
import { packedCache, publicCdnHeader, sendPacked } from './httpDelivery';
import { createFastJobVerifier } from './wallstreet/fastJobOidc.mjs';
import { verifyCronAuth } from './security';
import { createConfiguredWallstreetRuntime } from './wallstreet/providers.mjs';
import { registerWallstreetRoutes } from './wallstreet/runtime.mjs';
import { createMigwajangChannelPortrait } from './wallstreet/channelPortrait.mjs';

export function registerYoutubeRoutes(app: express.Express, verifyAdmin: express.RequestHandler) {
  const channelPortrait = createMigwajangChannelPortrait({apiKey: process.env.YOUTUBE_API_KEY});
  app.get('/api/youtube/channel-portrait/migwajang', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({portrait: await channelPortrait()});
  });
  const wallstreetRuntime = createConfiguredWallstreetRuntime({
    getFirestore: () => getIsFirestoreAvailable() ? initFirestore() : null,
  });
  // 유튜브 요약 목록(공개): 저장 상태 전체를 읽는 데 ~1초 → 서버 60초 보관 + CDN 60초(이후 5분 묵은 본 제공하며 갱신)
  const youtubeCache = packedCache(() => wallstreetRuntime.publicLibrary(), process.env.NODE_ENV === 'production' ? 60_000 : 0);
  registerWallstreetRoutes(app, { verifyAdmin,
    verifyFastJob: createFastJobVerifier(),
    verifyJob: (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (!process.env.CRON_SECRET?.trim()) return res.status(503).json({status:'job_auth_unconfigured'});
      if (!verifyCronAuth(req).authorized) return res.status(401).json({status:'unauthorized'});
      next();
    }, runtime: wallstreetRuntime,
    publicSummaries: async (req: express.Request, res: express.Response) => {
      const t0 = Date.now();
      const r = await youtubeCache.get();
      res.setHeader('Cache-Control', publicCdnHeader(60, 300));
      res.setHeader('Server-Timing', `yt;desc="${r.hit ? 'hit' : 'miss'}";dur=${Date.now() - t0}`);
      sendPacked(req, res, r.packed);
    },
    onRunFinished: () => youtubeCache.invalidate(),
  });
}

import { fetchNasdaqCot } from './nasdaqCot';
import { Router } from 'express';
import { fetchSystemHealth } from './systemHealth';
import { fetchTripod, fetchTripodPortfolio } from './tripod';
import { fetchMarketIndicators } from './marketIndicators';
import { fetchQqqRsi } from './qqqRsi';
import { packedCache, publicCdnHeader, sendPacked } from './httpDelivery';

export function createMarketRouter() {
  const router = Router();
  const recentSeries = {};
  const systemHealthCache = packedCache(() => fetchSystemHealth(recentSeries), 60 * 60_000);
  router.get('/api/market/system-health', async (req, res) => {
    try {
      const {packed} = await systemHealthCache.get();
      res.setHeader('Cache-Control', publicCdnHeader(300, 60));
      sendPacked(req, res, packed);
    } catch {
      res.status(503).set('Cache-Control', 'no-store').json({error: 'System health data unavailable'});
    }
  });

  const tripodPortfolioCache = packedCache(fetchTripodPortfolio, 10 * 60_000);
  router.get('/api/market/tripod-portfolio', async (req, res) => {
    try {
      const {packed} = await tripodPortfolioCache.get();
      res.setHeader('Cache-Control', publicCdnHeader(300, 60));
      sendPacked(req, res, packed);
    } catch {
      res.status(503).set('Cache-Control', 'no-store').json({error: 'Tripod tracking unavailable'});
    }
  });

  const tripodCache = packedCache(fetchTripod, 10 * 60_000);
  router.get('/api/market/tripod', async (req, res) => {
    try {
      const {packed} = await tripodCache.get();
      res.setHeader('Cache-Control', publicCdnHeader(300, 60));
      sendPacked(req, res, packed);
    } catch {
      res.status(503).set('Cache-Control', 'no-store').json({error: 'Tripod signal unavailable'});
    }
  });

  const marketIndicatorsCache = packedCache(fetchMarketIndicators, 180_000);
  router.get('/api/market/indicators', async (req, res) => {
    try {
      const {packed} = await marketIndicatorsCache.get();
      res.setHeader('Cache-Control', publicCdnHeader(60, 0));
      sendPacked(req, res, packed);
    } catch {
      res.status(503).set('Cache-Control', 'no-store').json({error: 'Market indicators unavailable'});
    }
  });

  const qqqRsiCache = packedCache(() => fetchQqqRsi(), 10 * 60_000);
  router.get('/api/market/qqq-rsi', async (req, res) => {
    try {
      const { packed } = await qqqRsiCache.get();
      res.setHeader('Cache-Control', publicCdnHeader(300, 60));
      sendPacked(req, res, packed);
    } catch {
      res.status(503).set('Cache-Control', 'no-store').json({ error: 'QQQ RSI unavailable' });
    }
  });
  const nasdaqCotCache = packedCache(fetchNasdaqCot, 60 * 60_000);
  router.get('/api/market/nasdaq-cot', async (req, res) => {
    try {
      const { packed } = await nasdaqCotCache.get();
      res.setHeader('Cache-Control', publicCdnHeader(300, 60));
      sendPacked(req, res, packed);
    } catch {
      res.status(503).set('Cache-Control', 'no-store').json({ error: 'CFTC positions unavailable' });
    }
  });
  return router;
}

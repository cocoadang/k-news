import {useEffect, useState} from 'react';

// 나스닥 전략 비교 — 자료 출처는 KS Wealth OS(asset.dsoom.com)
//  · 백테스트: https://asset.dsoom.com/strategy-backtest.json (CORS: news.dsoom.com 허용)
//  · 실전 추적: Firestore kswealth_public/strategy (공개 읽기, 금액·계좌 정보 없음)
const BACKTEST_URL = 'https://asset.dsoom.com/strategy-backtest.json';
const LIVE_URL = 'https://firestore.googleapis.com/v1/projects/busan-redevelopment/databases/(default)/documents/kswealth_public/strategy';
export type Live = {asOf: string; start: string; updatedAt: number; order?: string[];
  market: {dd?: number; peak?: number; vix?: {value?: number; label?: string; percentile?: number}; fearGreed?: {score?: number; label?: string}; stale?: boolean};
  virtual: Record<string, {label: string; twr: number | null; mdd: number; series: [string, number][]; bucket: string | null; deployLeft: number | null;
    mubot: {mode: string; T: number; avgUsd: number; closeUsd: number} | null}>};
export type Strat = {label: string; note: string; irr?: number; irrLiq?: number; mdd?: number; final?: number; invested?: number; curve?: [string, number, number][]; na?: string};
export type Variant = {name: string; label: string; period: [string, string]; strategies: Record<string, Strat>};
export type Backtest = {monthly: number; dataEnd: string; order?: string[]; variants: Record<string, Variant>; assumptions?: string[];
  startYears: Record<string, any>[]; fiveYear: Record<string, any>[]; startRange: [number, number]; fiveRange: [number, number];
  summary: Record<string, {startAvg: number; startWorstMdd: number; fiveAvg: number; fiveMin: number; fiveBeatQqq: number | null; fiveN: number}>};

export function useStrategyData() {
  const [live, setLive] = useState<Live | null>(null);
  const [backtest, setBacktest] = useState<Backtest | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      const [liveResult, backtestResult] = await Promise.allSettled([
        fetch(LIVE_URL, {signal: controller.signal}).then(async response => {
          if (!response.ok) throw new Error('live');
          const data = await response.json();
          return JSON.parse(data.fields.payload.stringValue) as Live;
        }),
        fetch(BACKTEST_URL, {signal: controller.signal}).then(response => {
          if (!response.ok) throw new Error('backtest');
          return response.json() as Promise<Backtest>;
        }),
      ]);
      if (controller.signal.aborted) return;
      const nextLive = liveResult.status === 'fulfilled' ? liveResult.value : null;
      const nextBacktest = backtestResult.status === 'fulfilled' ? backtestResult.value : null;
      setLive(nextLive);
      setBacktest(nextBacktest);
      setStatus(nextLive || nextBacktest ? 'ready' : 'error');
    };
    void load();
    return () => controller.abort();
  }, []);

  return {live, backtest, status};
}

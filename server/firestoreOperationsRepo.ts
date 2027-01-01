import { getIsFirestoreAvailable, handleFirestoreError, initFirestore } from './firestoreConnection';
import { sanitizeForFirestore } from './firestoreValues';
import type { MonitorSettings, SystemLog, TelegramSubscriber, DailyPollRunDoc } from './types';

export const firestoreOperationsRepo = {
  // 1. Settings
  async getSettings(): Promise<MonitorSettings | null> {
    if (!getIsFirestoreAvailable()) return null;
    const db = initFirestore();
    if (!db) return null;
    try {
      const snap = await db.collection('settings').doc('global').get();
      if (snap.exists) {
        return snap.data() as MonitorSettings;
      }
    } catch (e: any) {
      handleFirestoreError('getSettings', e);
    }
    return null;
  },

  async saveSettings(settings: MonitorSettings): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      await db.collection('settings').doc('global').set(
        sanitizeForFirestore({ ...settings, updatedAt: new Date().toISOString() }),
        { merge: true }
      );
    } catch (e: any) {
      handleFirestoreError('saveSettings', e);
    }
  },
  // 5. System Logs
  async getLogs(limitCount = 150): Promise<SystemLog[]> {
    if (!getIsFirestoreAvailable()) return [];
    const db = initFirestore();
    if (!db) return [];
    try {
      const snap = await db.collection('logs').orderBy('timestamp', 'desc').limit(limitCount).get();
      return snap.docs.map(d => d.data() as SystemLog);
    } catch (e: any) {
      handleFirestoreError('getLogs', e);
    }
    return [];
  },

  async addLog(log: SystemLog): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      // Sparse timestamp on the existing document, no additional write.
      const entry=log.module==='Collector' && log.message.startsWith('[RSS]')?{...log,rssAt:log.timestamp}:log;
      await db.collection('logs').doc(log.id).set(sanitizeForFirestore(entry));
    } catch (e: any) {
      handleFirestoreError('addLog', e);
    }
  },
  // 6. Telegram Subscribers
  async getTelegramSubscriber(chatId: string): Promise<TelegramSubscriber | null> {
    if (!getIsFirestoreAvailable()) return null;
    const db = initFirestore();
    if (!db) return null;
    try {
      const snap = await db.collection('telegramSubscribers').doc(String(chatId)).get();
      if (snap.exists) {
        return snap.data() as TelegramSubscriber;
      }
    } catch (e: any) {
      handleFirestoreError(`getTelegramSubscriber (${chatId})`, e);
    }
    return null;
  },

  async saveTelegramSubscriber(subscriber: TelegramSubscriber): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const id = String(subscriber.chatId);
      await db.collection('telegramSubscribers').doc(id).set(
        sanitizeForFirestore({
          ...subscriber,
          chatId: id,
          updatedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
    } catch (e: any) {
      handleFirestoreError(`saveTelegramSubscriber (${subscriber.chatId})`, e);
    }
  },

  async getActiveTelegramSubscribers(): Promise<TelegramSubscriber[]> {
    if (!getIsFirestoreAvailable()) return [];
    const db = initFirestore();
    if (!db) return [];
    try {
      const snap = await db.collection('telegramSubscribers').where('active', '==', true).get();
      if (!snap.empty) {
        return snap.docs.map(d => d.data() as TelegramSubscriber);
      }
    } catch (e: any) {
      handleFirestoreError('getActiveTelegramSubscribers', e);
    }
    return [];
  },

  async updateTelegramSubscriberActive(chatId: string, active: boolean): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const id = String(chatId);
      await db.collection('telegramSubscribers').doc(id).set(
        sanitizeForFirestore({
          active,
          updatedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
    } catch (e: any) {
      handleFirestoreError(`updateTelegramSubscriberActive (${chatId})`, e);
    }
  },
  // 7. Daily Poll Run Guard (하루 1회 실행 보장 - Asia/Seoul 기준)
  async getDailyPollRun(dateStr: string): Promise<DailyPollRunDoc | null> {
    if (!getIsFirestoreAvailable()) return null;
    const db = initFirestore();
    if (!db) return null;
    try {
      const snap = await db.collection('poll_runs').doc(dateStr).get();
      if (snap.exists) {
        return snap.data() as DailyPollRunDoc;
      }
    } catch (e: any) {
      handleFirestoreError(`getDailyPollRun (${dateStr})`, e);
    }
    return null;
  },

  async claimDailyPollRun(dateStr: string, triggerSource: string = 'Cloud Scheduler'): Promise<{
    canRun: boolean;
    reason?: 'already_completed' | 'currently_running' | 'firestore_error';
    existingRecord?: DailyPollRunDoc;
  }> {
    if (!getIsFirestoreAvailable()) return { canRun: true };
    const db = initFirestore();
    if (!db) return { canRun: true };

    try {
      const runRef = db.collection('poll_runs').doc(dateStr);
      const result = await db.runTransaction(async (transaction) => {
        const snap = await transaction.get(runRef);
        const now = new Date().toISOString();

        if (snap.exists) {
          const data = snap.data() as DailyPollRunDoc;
          if (data.status === 'completed') {
            console.log(`[DailyGuard] Blocked: Daily poll for Asia/Seoul date "${dateStr}" is already completed.`);
            return {
              canRun: false,
              reason: 'already_completed' as const,
              existingRecord: data,
            };
          }
          if (data.status === 'running') {
            const started = data.startedAt ? new Date(data.startedAt).getTime() : 0;
            // 30 minute lease time: if started within 30 min, another instance is actively running
            if (Date.now() - started < 30 * 60 * 1000) {
              console.log(`[DailyGuard] Blocked: Daily poll for Asia/Seoul date "${dateStr}" is currently in progress by another instance.`);
              return {
                canRun: false,
                reason: 'currently_running' as const,
                existingRecord: data,
              };
            }
          }
        }

        // Atomically claim today's run
        transaction.set(
          runRef,
          sanitizeForFirestore({
            date: dateStr,
            status: 'running',
            startedAt: now,
            triggerSource,
            updatedAt: now,
          }),
          { merge: true }
        );

        return { canRun: true };
      });

      return result;
    } catch (e: any) {
      handleFirestoreError('claimDailyPollRun', e);
      return { canRun: false, reason: 'firestore_error' };
    }
  },

  async completeDailyPollRun(
    dateStr: string,
    summary: { articlesCount: number; eventsCreatedCount: number; telegramAlertsCount: number }
  ): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const now = new Date().toISOString();
      await db.collection('poll_runs').doc(dateStr).set(
        sanitizeForFirestore({
          date: dateStr,
          status: 'completed',
          completedAt: now,
          articlesCount: summary.articlesCount,
          eventsCreatedCount: summary.eventsCreatedCount,
          telegramAlertsCount: summary.telegramAlertsCount,
          updatedAt: now,
        }),
        { merge: true }
      );
    } catch (e: any) {
      handleFirestoreError('completeDailyPollRun', e);
    }
  },

  async recordDailyPollRunFailed(dateStr: string, errorMessage: string): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const now = new Date().toISOString();
      await db.collection('poll_runs').doc(dateStr).set(
        sanitizeForFirestore({
          date: dateStr,
          status: 'failed',
          errorMessage,
          updatedAt: now,
        }),
        { merge: true }
      );
    } catch (e: any) {
      handleFirestoreError('recordDailyPollRunFailed', e);
    }
  },
};

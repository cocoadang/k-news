import { getIsFirestoreAvailable, handleFirestoreError, initFirestore } from './firestoreConnection';
import { sanitizeForFirestore } from './firestoreValues';
import { INITIAL_COMPANIES, TOP10_ADDITIONAL_COMPANIES } from './companyProfiles';
import type { CompanyProfile, CompanyRenewalHistoryEntry } from './types';

export const firestoreCompanyRepo = {
  // 2. Companies
  async getCompanies(): Promise<CompanyProfile[]> {
    if (!getIsFirestoreAvailable()) return [];
    const db = initFirestore();
    if (!db) return [];
    try {
      const snap = await db.collection('companies').get();
      if (!snap.empty) {
        return snap.docs.map(d => d.data() as CompanyProfile);
      }
    } catch (e: any) {
      handleFirestoreError('getCompanies', e);
    }
    return [];
  },

  async saveCompany(company: CompanyProfile): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      await db.collection('companies').doc(company.id).set(
        sanitizeForFirestore({ ...company, updatedAt: new Date().toISOString() }),
        { merge: true }
      );
    } catch (e: any) {
      handleFirestoreError('saveCompany', e);
    }
  },

  async deleteCompany(companyId: string): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      await db.collection('companies').doc(companyId).delete();
    } catch (e: any) {
      handleFirestoreError(`deleteCompany (${companyId})`, e);
    }
  },

  async saveCompaniesBatch(companies: CompanyProfile[]): Promise<void> {
    if (!getIsFirestoreAvailable() || companies.length === 0) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const batch = db.batch();
      for (const comp of companies) {
        const docRef = db.collection('companies').doc(comp.id);
        batch.set(docRef, sanitizeForFirestore({ ...comp, updatedAt: new Date().toISOString() }), { merge: true });
      }
      await batch.commit();
    } catch (e: any) {
      handleFirestoreError('saveCompaniesBatch', e);
    }
  },

  async seedUsMarketCapCompanies(): Promise<CompanyProfile[]> {
    if (!getIsFirestoreAvailable()) return [];
    const db = initFirestore();
    if (!db) return [];
    const marker = db.collection('app_metadata').doc('us_market_cap_top10_2026_12');
    const companies = db.collection('companies');
    const refs = TOP10_ADDITIONAL_COMPANIES.map(company => companies.doc(company.id));
    const spacexRef = companies.doc('spacex');
    try {
      return await db.runTransaction(async transaction => {
        const migration = await transaction.get(marker);
        const snapshots = await transaction.getAll(...refs, spacexRef);
        const profiles = snapshots.flatMap(snapshot => snapshot.exists ? [snapshot.data() as CompanyProfile] : []);
        if (migration.exists) return profiles;

        const updatedAt = new Date().toISOString();
        for (const [index, profile] of TOP10_ADDITIONAL_COMPANIES.entries()) {
          if (snapshots[index].exists) continue;
          const created = { ...profile, updatedAt };
          transaction.create(refs[index], sanitizeForFirestore(created));
          profiles.push(created);
        }
        const spacex = profiles.find(profile => profile.id === 'spacex');
        if (spacex?.ticker === 'SpaceX (Private)') {
          spacex.ticker = 'SPCX';
          transaction.update(spacexRef, { ticker: spacex.ticker });
        }
        // Record completion so an operator can remove a profile without it being recreated at restart.
        transaction.create(marker, { completedAt: updatedAt });
        return profiles;
      });
    } catch (error) {
      handleFirestoreError('seedUsMarketCapCompanies', error);
      return [];
    }
  },

  // 8. Weekly Company Keyword & Business Renewal (Firestore Transactions)
  async getWeeklyRenewalBudget(weekId: string): Promise<{ usedCount: number; maxBudget: number; remaining: number }> {
    const maxBudget = 5;
    if (!getIsFirestoreAvailable()) return { usedCount: 0, maxBudget, remaining: maxBudget };
    const db = initFirestore();
    if (!db) return { usedCount: 0, maxBudget, remaining: maxBudget };
    try {
      const snap = await db.collection('weekly_renewal_budgets').doc(weekId).get();
      if (snap.exists) {
        const data = snap.data();
        const usedCount = Number(data?.callsCount) || 0;
        return { usedCount, maxBudget, remaining: Math.max(0, maxBudget - usedCount) };
      }
    } catch (e: any) {
      handleFirestoreError(`getWeeklyRenewalBudget (${weekId})`, e);
    }
    return { usedCount: 0, maxBudget, remaining: maxBudget };
  },

  async claimWeeklyCompanyRenewalLock(
    companyId: string,
    weekId: string,
    maxWeeklyBudget = 5,
    now: Date = new Date()
  ): Promise<{
    success: boolean;
    reason?: 'not_found' | 'disabled' | 'cooldown_7_days' | 'currently_locked' | 'weekly_budget_exhausted' | 'firestore_error';
    company?: CompanyProfile;
    expectedVersion?: number;
    lockToken?: string;
  }> {
    if (!getIsFirestoreAvailable()) return { success: false, reason: 'firestore_error' };
    const db = initFirestore();
    if (!db) return { success: false, reason: 'firestore_error' };

    try {
      const compRef = db.collection('companies').doc(companyId);
      const budgetRef = db.collection('weekly_renewal_budgets').doc(weekId);

      const result = await db.runTransaction(async (transaction) => {
        const compSnap = await transaction.get(compRef);
        if (!compSnap.exists) {
          return { success: false, reason: 'not_found' as const };
        }
        const authoritativeCompany = compSnap.data() as CompanyProfile;

        // Re-verify eligibility inside transaction
        if (authoritativeCompany.enabled === false || authoritativeCompany.autoWeeklyRenewalEnabled === false) {
          return { success: false, reason: 'disabled' as const, company: authoritativeCompany };
        }

        const nowTime = now.getTime();
        const nowIso = now.toISOString();

        // 7-day cooldown check using injected now
        if (authoritativeCompany.lastKeywordRenewalAttemptAt) {
          const lastAttemptTime = new Date(authoritativeCompany.lastKeywordRenewalAttemptAt).getTime();
          if (nowTime - lastAttemptTime < 7 * 24 * 60 * 60 * 1000) {
            return { success: false, reason: 'cooldown_7_days' as const, company: authoritativeCompany };
          }
        }

        // Active lock check (5 min lease)
        if (authoritativeCompany.renewalLock?.lockedAt) {
          const lockedTime = new Date(authoritativeCompany.renewalLock.lockedAt).getTime();
          const leaseMs = authoritativeCompany.renewalLock.leaseMs || 300000;
          if (nowTime - lockedTime < leaseMs) {
            return { success: false, reason: 'currently_locked' as const, company: authoritativeCompany };
          }
        }

        // Weekly budget check
        const budgetSnap = await transaction.get(budgetRef);
        let usedCalls = 0;
        if (budgetSnap.exists) {
          usedCalls = Number(budgetSnap.data()?.callsCount) || 0;
        }

        if (usedCalls >= maxWeeklyBudget) {
          return { success: false, reason: 'weekly_budget_exhausted' as const, company: authoritativeCompany };
        }

        const lockToken = crypto.randomUUID();
        const expectedVersion = typeof authoritativeCompany.version === 'number' ? authoritativeCompany.version : 1;

        // Atomically lock company & update lastKeywordRenewalAttemptAt so daily cycle won't retry on failure
        const lockedCompany: CompanyProfile = {
          ...authoritativeCompany,
          lastKeywordRenewalAttemptAt: nowIso,
          lastRenewalStatus: 'running',
          renewalLock: {
            lockedAt: nowIso,
            leaseMs: 300000,
            token: lockToken,
          },
          updatedAt: nowIso,
        };

        transaction.set(compRef, sanitizeForFirestore(lockedCompany), { merge: true });

        // Atomically increment weekly budget
        transaction.set(
          budgetRef,
          sanitizeForFirestore({
            weekId,
            callsCount: usedCalls + 1,
            updatedAt: nowIso,
          }),
          { merge: true }
        );

        return {
          success: true,
          company: lockedCompany,
          expectedVersion,
          lockToken,
        };
      });

      return result;
    } catch (e: any) {
      handleFirestoreError(`claimWeeklyCompanyRenewalLock (${companyId})`, e);
      return { success: false, reason: 'firestore_error' };
    }
  },

  async recordCompanyRenewalAttemptFailed(
    companyId: string,
    lockToken: string | undefined,
    status: 'failed' | 'skipped' | 'rate_limited',
    reason: string,
    now: Date = new Date()
  ): Promise<{ success: boolean; company?: CompanyProfile }> {
    if (!getIsFirestoreAvailable()) return { success: false };
    const db = initFirestore();
    if (!db) return { success: false };

    try {
      const compRef = db.collection('companies').doc(companyId);
      const result = await db.runTransaction(async (transaction) => {
        const compSnap = await transaction.get(compRef);
        if (!compSnap.exists) {
          return { success: false };
        }
        const currentData = compSnap.data() as CompanyProfile;

        // Lock owner verification:
        if (lockToken) {
          // If lockToken is provided, currentData.renewalLock?.token must strictly match!
          if (!currentData.renewalLock?.token || currentData.renewalLock.token !== lockToken) {
            console.warn(`[Firestore] Lock ownership mismatch for ${companyId}: expected ${lockToken}, got ${currentData.renewalLock?.token}`);
            return { success: false, company: currentData };
          }
        } else {
          // If lockToken is NOT provided, check if another worker currently holds an active lock
          if (currentData.renewalLock?.lockedAt) {
            const lockedTime = new Date(currentData.renewalLock.lockedAt).getTime();
            const leaseMs = currentData.renewalLock.leaseMs || 300000;
            if (now.getTime() - lockedTime < leaseMs) {
              console.warn(`[Firestore] Cannot record failure without token while active lock exists for ${companyId}`);
              return { success: false, company: currentData };
            }
          }
        }

        const nowIso = now.toISOString();
        const metadataPatch: Partial<CompanyProfile> = {
          lastKeywordRenewalAttemptAt: nowIso,
          lastRenewalStatus: status,
          lastRenewalReason: reason,
          renewalLock: lockToken ? null : (currentData.renewalLock || null),
          updatedAt: nowIso,
        };

        // Strictly patch only metadata to preserve any concurrent human edits to keywords/businesses/pins!
        transaction.set(compRef, sanitizeForFirestore(metadataPatch), { merge: true });

        const patched: CompanyProfile = {
          ...currentData,
          ...metadataPatch,
        };
        return { success: true, company: patched };
      });

      return result;
    } catch (e: any) {
      handleFirestoreError(`recordCompanyRenewalAttemptFailed (${companyId})`, e);
      return { success: false };
    }
  },

  async saveCompanyRenewalSuccess(
    companyId: string,
    updatedCompany: CompanyProfile,
    expectedVersion: number,
    lockToken?: string
  ): Promise<{ success: boolean; reason?: 'not_found' | 'version_conflict' | 'lock_mismatch' | 'firestore_error'; updatedCompany?: CompanyProfile }> {
    if (!getIsFirestoreAvailable()) return { success: false, reason: 'firestore_error' };
    const db = initFirestore();
    if (!db) return { success: false, reason: 'firestore_error' };

    try {
      const compRef = db.collection('companies').doc(companyId);

      const result = await db.runTransaction(async (transaction) => {
        const compSnap = await transaction.get(compRef);
        if (!compSnap.exists) {
          return { success: false, reason: 'not_found' as const };
        }
        const currentData = compSnap.data() as CompanyProfile;
        const currentVersion = typeof currentData.version === 'number' ? currentData.version : 1;

        if (currentVersion !== expectedVersion) {
          console.warn(`[Firestore] Conflict: Company "${companyId}" was modified by an admin or another worker (expected v${expectedVersion}, got v${currentVersion}). Aborting auto renewal.`);
          return { success: false, reason: 'version_conflict' as const };
        }

        // Lock verification: if lockToken is provided, currentData.renewalLock?.token must strictly match!
        if (lockToken) {
          if (!currentData.renewalLock?.token || currentData.renewalLock.token !== lockToken) {
            console.warn(`[Firestore] Lock mismatch: Company "${companyId}" lock token mismatch (expected ${lockToken}, got ${currentData.renewalLock?.token}). Aborting auto renewal.`);
            return { success: false, reason: 'lock_mismatch' as const };
          }
        }

        const now = new Date().toISOString();
        const newVersion = currentVersion + 1;

        const merged: CompanyProfile = {
          ...currentData,
          ...updatedCompany,
          version: newVersion,
          lastKeywordRenewalSuccessAt: now,
          lastRenewalStatus: 'success',
          renewalLock: null,
          updatedAt: now,
        };

        transaction.set(compRef, sanitizeForFirestore(merged), { merge: true });
        return { success: true, updatedCompany: merged };
      });

      return result;
    } catch (e: any) {
      handleFirestoreError(`saveCompanyRenewalSuccess (${companyId})`, e);
      return { success: false, reason: 'firestore_error' };
    }
  },

  async saveCompanyHumanEdit(
    company: CompanyProfile,
    expectedVersion?: number
  ): Promise<{ success: boolean; reason?: 'not_found' | 'version_conflict' | 'firestore_error'; company?: CompanyProfile }> {
    if (!getIsFirestoreAvailable()) return { success: false, reason: 'firestore_error' };
    const db = initFirestore();
    if (!db) return { success: false, reason: 'firestore_error' };

    try {
      const compRef = db.collection('companies').doc(company.id);

      const result = await db.runTransaction(async (transaction) => {
        const compSnap = await transaction.get(compRef);
        const exists = compSnap.exists;
        const currentData = exists ? (compSnap.data() as CompanyProfile) : null;
        const currentVersion = currentData && typeof currentData.version === 'number' ? currentData.version : 1;

        if (exists && expectedVersion !== undefined && currentVersion !== expectedVersion) {
          return { success: false, reason: 'version_conflict' as const };
        }

        const nowIso = new Date().toISOString();
        const nextVersion = exists ? currentVersion + 1 : (typeof company.version === 'number' ? company.version : 1);

        const initialMatch = INITIAL_COMPANIES.find(ic => ic.id === company.id);
        const sanitized: CompanyProfile = {
          ...(currentData || {}),
          id: company.id,
          name: company.name || currentData?.name || initialMatch?.name || company.id,
          ticker: company.ticker !== undefined ? company.ticker : (currentData?.ticker || initialMatch?.ticker),
          color: company.color || currentData?.color || initialMatch?.color || '#3b82f6',
          enabled: company.enabled !== undefined ? company.enabled : (currentData?.enabled ?? true),
          autoWeeklyRenewalEnabled: company.autoWeeklyRenewalEnabled !== undefined ? company.autoWeeklyRenewalEnabled : (currentData?.autoWeeklyRenewalEnabled ?? true),
          searchKeywords: (company.searchKeywords || currentData?.searchKeywords || []).slice(0, 6),
          coreBusinesses: (company.coreBusinesses || currentData?.coreBusinesses || []).slice(0, 4),
          // 중요한 중요도 프로필(importantKeywords)은 6개 한도 없이 원형 보존
          importantKeywords: company.importantKeywords || currentData?.importantKeywords || initialMatch?.importantKeywords || [],
          lowImportanceKeywords: company.lowImportanceKeywords || currentData?.lowImportanceKeywords || initialMatch?.lowImportanceKeywords || [],
          competitorKeywords: company.competitorKeywords || currentData?.competitorKeywords || initialMatch?.competitorKeywords || [],
          pinnedSearchKeywords: (company.pinnedSearchKeywords || currentData?.pinnedSearchKeywords || initialMatch?.pinnedSearchKeywords || []).slice(0, 6),
          pinnedCoreBusinesses: (company.pinnedCoreBusinesses || currentData?.pinnedCoreBusinesses || initialMatch?.pinnedCoreBusinesses || []).slice(0, 4),
          // 서버 메타데이터는 클라이언트 입력 덮어쓰기를 방지하고 현재 서버값 엄격 보존
          lastKeywordRenewalAttemptAt: currentData?.lastKeywordRenewalAttemptAt ?? company.lastKeywordRenewalAttemptAt,
          lastKeywordRenewalSuccessAt: currentData?.lastKeywordRenewalSuccessAt ?? company.lastKeywordRenewalSuccessAt,
          lastRenewalStatus: currentData?.lastRenewalStatus ?? company.lastRenewalStatus,
          lastRenewalReason: currentData?.lastRenewalReason ?? company.lastRenewalReason,
          renewalLock: currentData?.renewalLock !== undefined ? currentData.renewalLock : (company.renewalLock || null),
          renewalHistory: currentData?.renewalHistory && currentData.renewalHistory.length > 0
            ? currentData.renewalHistory.slice(0, 10)
            : (company.renewalHistory || []).slice(0, 10),
          version: nextVersion,
          updatedAt: nowIso,
        };

        transaction.set(compRef, sanitizeForFirestore(sanitized), { merge: true });
        return { success: true, company: sanitized };
      });

      return result;
    } catch (e: any) {
      handleFirestoreError(`saveCompanyHumanEdit (${company.id})`, e);
      return { success: false, reason: 'firestore_error' };
    }
  },

  async rollbackCompanyInFirestore(
    companyId: string,
    historyId: string,
    expectedVersion?: number
  ): Promise<{ success: boolean; error?: string; company?: CompanyProfile }> {
    if (!getIsFirestoreAvailable()) return { success: false, error: 'firestore_unavailable' };
    const db = initFirestore();
    if (!db) return { success: false, error: 'firestore_unavailable' };

    try {
      const compRef = db.collection('companies').doc(companyId);

      const result = await db.runTransaction(async (transaction) => {
        const compSnap = await transaction.get(compRef);
        if (!compSnap.exists) {
          return { success: false, error: `Company "${companyId}" not found` };
        }
        const current = compSnap.data() as CompanyProfile;
        const currentVersion = typeof current.version === 'number' ? current.version : 1;

        if (expectedVersion !== undefined && currentVersion !== expectedVersion) {
          return {
            success: false,
            error: `기업 정보가 다른 사용자에 의해 변경되었습니다 (현재 v${currentVersion}, 요청 v${expectedVersion}). 새로고침 후 다시 시도해주세요.`,
          };
        }

        const historyEntry = (current.renewalHistory || []).find((h) => h.id === historyId);
        if (!historyEntry) {
          return { success: false, error: `History record "${historyId}" not found for company "${companyId}"` };
        }

        const pinnedKeywords = (current.pinnedSearchKeywords || []).map((k) => k.trim()).filter(Boolean);
        const pinnedBusinesses = (current.pinnedCoreBusinesses || []).map((b) => b.trim()).filter(Boolean);

        const restoredKeywords = historyEntry.before.searchKeywords || [];
        const restoredBusinesses = historyEntry.before.coreBusinesses || [];

        const finalKeywords = Array.from(new Set([...pinnedKeywords, ...restoredKeywords])).slice(0, 6);
        const finalBusinesses = Array.from(new Set([...pinnedBusinesses, ...restoredBusinesses])).slice(0, 4);

        const nowIso = new Date().toISOString();
        const nextVersion = currentVersion + 1;

        const rollbackAuditEntry: CompanyRenewalHistoryEntry = {
          id: `hist-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          companyId: current.id,
          timestamp: nowIso,
          status: 'rolled_back',
          before: {
            searchKeywords: [...current.searchKeywords],
            coreBusinesses: [...current.coreBusinesses],
          },
          after: {
            searchKeywords: finalKeywords,
            coreBusinesses: finalBusinesses,
          },
          addedKeywords: finalKeywords.filter((k) => !current.searchKeywords.includes(k)),
          removedKeywords: current.searchKeywords.filter((k) => !finalKeywords.includes(k)),
          addedBusinesses: finalBusinesses.filter((b) => !current.coreBusinesses.includes(b)),
          removedBusinesses: current.coreBusinesses.filter((b) => !finalBusinesses.includes(b)),
          reason: `관리자에 의한 이전 상태 복원 (기준 이력: ${new Date(historyEntry.timestamp).toLocaleString('ko-KR')})`,
          evidenceArticleIds: historyEntry.evidenceArticleIds || [],
          versionBefore: currentVersion,
          versionAfter: nextVersion,
        };

        const restoredProfile: CompanyProfile = {
          ...current,
          searchKeywords: finalKeywords,
          coreBusinesses: finalBusinesses,
          version: nextVersion,
          lastRenewalStatus: 'success',
          lastRenewalReason: rollbackAuditEntry.reason,
          renewalHistory: [rollbackAuditEntry, ...(current.renewalHistory || [])].slice(0, 10),
          updatedAt: nowIso,
        };

        transaction.set(compRef, sanitizeForFirestore(restoredProfile), { merge: true });
        return { success: true, company: restoredProfile };
      });

      return result;
    } catch (e: any) {
      handleFirestoreError(`rollbackCompanyInFirestore (${companyId})`, e);
      return { success: false, error: String(e?.message || e) };
    }
  },

  async releaseCompanyRenewalLock(
    companyId: string,
    status?: 'failed' | 'skipped' | 'rate_limited',
    reason?: string
  ): Promise<void> {
    if (!getIsFirestoreAvailable()) return;
    const db = initFirestore();
    if (!db) return;
    try {
      const now = new Date().toISOString();
      const patch: any = {
        renewalLock: null,
        updatedAt: now,
      };
      if (status) patch.lastRenewalStatus = status;
      if (reason) patch.lastRenewalReason = reason;

      await db.collection('companies').doc(companyId).set(
        sanitizeForFirestore(patch),
        { merge: true }
      );
    } catch (e: any) {
      handleFirestoreError(`releaseCompanyRenewalLock (${companyId})`, e);
    }
  },
};

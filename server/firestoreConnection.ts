import { Firestore } from '@google-cloud/firestore';
import fs from 'node:fs';
import path from 'node:path';

let dbInstance: Firestore | null = null;
let isFirestoreAvailable = false;

export function initFirestore(): Firestore | null {
  if (dbInstance) return dbInstance;

  try {
    let firebaseConfig: any = null;
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');

    if (fs.existsSync(configPath)) {
      firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    } else if (process.env.FIREBASE_CONFIG) {
      firebaseConfig = JSON.parse(process.env.FIREBASE_CONFIG);
    }

    const projectId = firebaseConfig?.projectId || 'gen-lang-client-0064554427';
    const databaseId = firebaseConfig?.firestoreDatabaseId || 'ai-studio-spacexintelligen-5ece8bd2-4283-450c-8ff7-bbc38569174d';

    // Initialize using Google Cloud Application Default Credentials (ADC)
    dbInstance = new Firestore({
      projectId,
      databaseId,
    });

    isFirestoreAvailable = true;
    console.log(`✅ [Firestore] Initialized Google Cloud Firestore server connection successfully (Project: ${projectId}, Database: ${databaseId}, Auth: ADC/IAM).`);
    return dbInstance;
  } catch (err: any) {
    console.warn('⚠️ [Firestore] Initialization warning:', err.message);
  }

  isFirestoreAvailable = false;
  return null;
}

export function getIsFirestoreAvailable(): boolean {
  return isFirestoreAvailable && dbInstance !== null;
}

export function _setIsFirestoreAvailableForTesting(available: boolean, mockDb: any = null): void {
  isFirestoreAvailable = available;
  if (mockDb !== null || !available) {
    dbInstance = mockDb;
  }
}

export function handleFirestoreError(operation: string, e: any) {
  const msg = e?.message || String(e);
  console.error(`[Firestore] ${operation} error:`, msg);
  if (
    e?.code === 'resource-exhausted' ||
    e?.code === 8 ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota exceeded')
  ) {
    if (isFirestoreAvailable) {
      isFirestoreAvailable = false;
      console.warn('⚠️ [Firestore] Free daily quota exceeded. Falling back to persistent local storage for remaining session.');
    }
  }
}

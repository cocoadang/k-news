import crypto from 'node:crypto';
import { TELEGRAM_LIFECYCLE_KEYS, type TelegramLifecycleKey } from './types';

/**
 * Returns today's date formatted as YYYY-MM-DD in Asia/Seoul (UTC+9) timezone
 */
export function getSeoulDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Returns the current ISO-8601 week string as YYYY-Www in Asia/Seoul (UTC+9) timezone
 */
export function getSeoulWeekString(date: Date = new Date()): string {
  const seoulDateStr = getSeoulDateString(date);
  const [yearStr, monthStr, dayStr] = seoulDateStr.split('-');
  const target = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr)));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.getTime();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay() + 7) % 7));
  }
  const weekNumber = 1 + Math.ceil((firstThursday - target.getTime()) / 604800000);
  const weekPad = weekNumber < 10 ? `0${weekNumber}` : `${weekNumber}`;
  return `${yearStr}-W${weekPad}`;
}

/**
 * Strips all Telegram lifecycle fields from an event payload
 * to prevent stale in-memory states from clobbering Firestore's
 * authoritative Telegram dispatch records.
 */
export function stripTelegramLifecycleFields<T extends Record<string, any>>(obj: T): Omit<T, TelegramLifecycleKey> {
  const result: any = { ...obj };
  for (const key of TELEGRAM_LIFECYCLE_KEYS) {
    delete result[key];
  }
  return result;
}

/**
 * Recursively strips all `undefined` values from an object or array,
 * because Firestore set/update throws on `undefined`.
 * Preserves `null`, `0`, `false`, `""`, empty objects `{}`, empty arrays `[]`,
 * and special Firestore SDK objects (Date, Timestamp, FieldValue, DocumentReference).
 */
export function sanitizeForFirestore<T>(data: T): T {
  if (data === undefined) {
    return undefined as any;
  }
  if (data === null || typeof data !== 'object') {
    return data;
  }
  // Preserve special class instances like Date, Firestore Timestamp, FieldValue, DocumentReference
  if (
    data instanceof Date ||
    typeof (data as any).toDate === 'function' ||
    (data.constructor && data.constructor.name !== 'Object' && data.constructor.name !== 'Array')
  ) {
    return data;
  }
  if (Array.isArray(data)) {
    return data
      .filter(item => item !== undefined)
      .map(item => sanitizeForFirestore(item)) as any;
  }
  const sanitized: Record<string, any> = {};
  for (const [key, value] of Object.entries(data as Record<string, any>)) {
    if (value !== undefined) {
      sanitized[key] = sanitizeForFirestore(value);
    }
  }
  return sanitized as T;
}

// Compute deterministic URL Hash for permanent duplicate checking
export function computeUrlHash(url: string): string {
  const normalized = url.trim().toLowerCase().split('?')[0].replace(/\/+$/, '');
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32);
}

// Compute deterministic Title Hash for normalization checking
export function computeNormalizedTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9가-힣\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

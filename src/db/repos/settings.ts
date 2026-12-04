import { settings } from '../schema';
import type { AppDb } from '../types';

export interface AppSettings {
  /** S-01 finished (Set up my shop / Explore with sample shops). */
  onboarded: boolean;
  /** S-03: the shop on screen, or 'all' (All shops). null = first shop. */
  currentShop: number | 'all' | null;
  /** S-22 Appearance. */
  theme: 'system' | 'light' | 'dark';
  /** S-24 App lock. */
  appLock: boolean;
  lockAfter: 'immediately' | '1min' | '5min';
  /** Set when the phone has no biometrics: hash of the app PIN (salted, never the PIN). */
  appPinHash: string | null;
  /** S-23. */
  lastBackupAt: string | null;
  lastBackupBytes: number | null;
  autoBackup: 'off' | 'weekly';
  backupFolderUri: string | null;
  /** S-22 Reminders (§7). `weeklyAdsDay`: 0 = Sunday … 6 = Saturday; `weeklyAdsTime` 'HH:MM'. */
  reminders: { weeklyAds: boolean; weeklyAdsDay: number; weeklyAdsTime: string; backup: boolean };
  /** The notification permission was asked once (first reminder turned on). */
  notificationsAsked: boolean;
  /** S-15 first-time help card closed. */
  adsHelpSeen: boolean;
  /**
   * S-05 period shared by every tab: a preset (moves with today) or a fixed custom range; null = "This month".
   * Parsed and checked by src/state (parsePeriodChoice). Travels with the backup file.
   */
  period: { kind: 'preset'; preset: string } | { kind: 'custom'; from: string; to: string } | null;
  /** S-04 reminder cards hidden with ✕: card id → first day it shows again ('YYYY-MM-DD'). */
  dismissedCards: Record<string, string>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  onboarded: false,
  currentShop: null,
  theme: 'system',
  appLock: false,
  lockAfter: 'immediately',
  appPinHash: null,
  lastBackupAt: null,
  lastBackupBytes: null,
  autoBackup: 'off',
  backupFolderUri: null,
  reminders: { weeklyAds: true, weeklyAdsDay: 0, weeklyAdsTime: '19:00', backup: true },
  notificationsAsked: false,
  adsHelpSeen: false,
  period: null,
  dismissedCards: {},
};

type Key = keyof AppSettings;

/**
 * 5C (B-20): the cold start reads settings ~15 times (shop and period choice of every tab, dismissed cards, reminders, backup
 * card…), each one a full table read + JSON clone (≈ 5 ms on the A13). The last read is kept for the same connection until a
 * write: `updateSettings` clears it at once, and so does `markTablesChanged('settings')` (restore, change events).
 */
let cache: { db: AppDb; value: AppSettings } | null = null;

export function clearSettingsCache(): void {
  cache = null;
}

/** A copy, so a caller changing what it got cannot change the cached value. */
function copyOf(s: AppSettings): AppSettings {
  return {
    ...s,
    reminders: { ...s.reminders },
    period: s.period ? { ...s.period } : null,
    dismissedCards: { ...s.dismissedCards },
  };
}

/** All settings, defaults filled in for keys never written (and for a value that fails to parse). */
export function getSettings(db: AppDb): AppSettings {
  if (cache && cache.db === db) return copyOf(cache.value);
  const out: AppSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  for (const row of db.select().from(settings).all()) {
    if (!(row.key in DEFAULT_SETTINGS)) continue;
    try {
      (out as unknown as Record<string, unknown>)[row.key] = JSON.parse(row.value);
    } catch {
      // Keep the default.
    }
  }
  cache = { db, value: out };
  return copyOf(out);
}

export function getSetting<K extends Key>(db: AppDb, key: K): AppSettings[K] {
  return getSettings(db)[key];
}

/** Writes only the keys given (whole value per key: pass the full `reminders` object). */
export function updateSettings(db: AppDb, patch: Partial<AppSettings>): void {
  cache = null;
  try {
    db.transaction((tx) => {
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) continue;
        const json = JSON.stringify(value);
        tx.insert(settings).values({ key, value: json }).onConflictDoUpdate({ target: settings.key, set: { value: json } }).run();
      }
    });
  } finally {
    cache = null;
  }
}

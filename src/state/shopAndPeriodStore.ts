/**
 * Saving the shop + period choice in the settings table (survives closing the app, travels with the backup file).
 * Sync, `db` first like the repos. Imports the repo files directly (not `@/db`) so Jest can pass `makeTestDb()`.
 */
import { getSetting, updateSettings } from '@/db/repos/settings';
import type { AppDb } from '@/db/types';

import { parsePeriodChoice, type PeriodChoice, type ShopSelection } from './shopAndPeriod';

export function readPeriodChoice(db: AppDb): PeriodChoice {
  return parsePeriodChoice(getSetting(db, 'period'));
}

export function savePeriodChoice(db: AppDb, choice: PeriodChoice): void {
  updateSettings(db, { period: choice });
}

/** The saved shop (null = never chosen → first shop). */
export function readShopSelection(db: AppDb): ShopSelection | null {
  const v = getSetting(db, 'currentShop');
  return v === 'all' || typeof v === 'number' ? v : null;
}

export function saveShopSelection(db: AppDb, selection: ShopSelection): void {
  updateSettings(db, { currentShop: selection });
}

/** Card id → first day it shows again ("✕ hides for 7 days", S-04). Broken values are dropped. */
export function readDismissedCards(db: AppDb): Record<string, string> {
  const v = getSetting(db, 'dismissedCards');
  if (!v || typeof v !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, until] of Object.entries(v as Record<string, unknown>)) if (typeof until === 'string') out[k] = until;
  return out;
}

export function saveDismissedCards(db: AppDb, cards: Record<string, string>): void {
  updateSettings(db, { dismissedCards: cards });
}

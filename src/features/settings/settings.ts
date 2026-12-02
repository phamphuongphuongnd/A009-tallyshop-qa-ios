/**
 * S-22 Settings (F-17) logic, taking the database (+ adapters) so Jest runs it; ./index.ts binds it to the phone.
 * Appearance is only stored here (`settings.theme`) — 1D's theme reads it. Labor per shop is 2A's (S-02); S-22 shows
 * its state and links there.
 */
import { lastBackupInfo } from '@/backup/service';
import { backupRowSubtitle } from '@/backup/text';
import type { FileStore } from '@/db/files';
import { getSettings, updateSettings, type AppSettings } from '@/db/repos/settings';
import { feeScheduleOn } from '@/db/repos/feeSchedules';
import { listOverheads } from '@/db/repos/entries';
import { listShops } from '@/db/repos/shops';
import type { AppDb, Shop } from '@/db/types';
import { t } from '@/i18n';
import { lockRowSubtitle } from '@/lock/text';
import { weeklyAdsSubtitle } from '@/notifications/text';
import { formatMoney } from '@/ui/format';
import { routes } from '@/routes';
import { hasSampleShops, loadSampleShops, removeSampleShops } from '@/sample';
import { resolveShopSelection } from '@/state/shopAndPeriod';

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

export type Appearance = AppSettings['theme'];
export const APPEARANCE_OPTIONS: readonly Appearance[] = ['system', 'light', 'dark'];

export function setAppearance(db: AppDb, theme: Appearance): void {
  if (!APPEARANCE_OPTIONS.includes(theme)) throw new Error('invalid appearance');
  updateSettings(db, { theme });
}

/** "System" · "Light" · "Dark". */
export const appearanceLabel = (v: Appearance) => t(`system:s22.appearance.${v}`);

// ---------------------------------------------------------------------------
// Sample data (S-22 "Load sample shops" / "Remove sample shops")
// ---------------------------------------------------------------------------

/** Which button the row shows. */
export const sampleAction = (db: AppDb): 'load' | 'remove' => (hasSampleShops(db) ? 'remove' : 'load');

/** Loads §8 (no-op when loaded). The switcher stays where it was unless nothing was chosen yet. */
export function loadSamples(db: AppDb): number[] {
  const ids = loadSampleShops(db);
  if (getSettings(db).currentShop == null && ids.length) updateSettings(db, { currentShop: ids[0] });
  return ids;
}

/** Removes every sample shop with its rows and photos; the seller's own shops stay. Returns how many went. */
export function removeSamples(db: AppDb, files: FileStore): number {
  return removeSampleShops(db, files);
}

// ---------------------------------------------------------------------------
// Row subtitles
// ---------------------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * The shop S-22's Fee schedule / Overheads / Labor rows describe and open: the shop on screen (2C's resolver — a
 * deleted / archived choice falls back to the first active shop). null at All shops: the rows ask "Which shop?" first
 * (§4, gap review #9), and without shops.
 */
export function settingsShop(db: AppDb): Shop | null {
  const r = resolveShopSelection(getSettings(db).currentShop, listShops(db, { includeArchived: true }));
  return r.isAll ? null : r.shop;
}

/** S-22 rows that belong to one shop. */
export type ShopSettingsRow = 'feeSchedule' | 'overheads' | 'labor';

/** Where a shop row goes for `shopId` (Labor lives in the shop editor, S-02). */
export function shopSettingsRoute(row: ShopSettingsRow, shopId: number) {
  if (row === 'feeSchedule') return routes.feeSchedules(shopId);
  if (row === 'overheads') return routes.overheads({ shopId });
  return routes.shopEdit(shopId);
}

export interface SettingsSummary {
  /** The shop the Fee schedule / Overheads / Labor rows open (null at All shops or without shops). */
  shopId: number | null;
  /** All shops: the shop rows show "Choose a shop" and ask "Which shop?" when tapped. */
  askShop: boolean;
  /** "2 shops · 1 archived" · "1 shop". */
  shops: string;
  /** Today's fee schedule label of the shop on screen ("US standard"), null at All shops / without shops. */
  feeSchedule: string | null;
  /** "$96.00 in Nov" · "None in Nov". */
  overheads: string | null;
  /** "On · $18.00/h" · "Off". */
  labor: string | null;
  weeklyAds: string;
  backupReminder: boolean;
  appearance: string;
  appLock: string;
  backup: string;
  sample: 'load' | 'remove';
}

/** Every S-22 subtitle in one read (`useLive` on settings, shops, fee_schedules, overheads). */
export function settingsSummary(db: AppDb, now: Date = new Date()): SettingsSummary {
  const s = getSettings(db);
  const all = listShops(db, { includeArchived: true });
  const archived = all.filter((x) => x.archivedAt).length;
  const active = all.length - archived;
  const shopsLine = [t('system:s22.rows.shops', { count: active }), archived ? t('system:s22.rows.archived', { count: archived }) : null]
    .filter(Boolean)
    .join(' · ');
  const shop = settingsShop(db);
  const askShop = !shop && all.some((x) => !x.archivedAt);
  const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const monthName = MONTHS[now.getMonth()];
  let overheads: string | null = null;
  if (shop) {
    const sum = listOverheads(db, { shopIds: [shop.id], fromMonth: month, toMonth: month }).reduce((n, o) => n + o.amountCents, 0);
    overheads = sum ? t('system:s22.rows.overheadsIn', { amount: formatMoney(sum), month: monthName }) : t('system:s22.rows.overheadsNone', { month: monthName });
  }
  return {
    shopId: shop?.id ?? null,
    askShop,
    shops: shopsLine,
    feeSchedule: shop ? (feeScheduleOn(db, shop.id, isoDay(now))?.label ?? null) : null,
    overheads,
    labor: shop ? (shop.laborOn ? t('system:s22.rows.laborOn', { rate: formatMoney(shop.laborRateCents) }) : t('system:s22.rows.off')) : null,
    weeklyAds: weeklyAdsSubtitle(s.reminders),
    backupReminder: s.reminders.backup,
    appearance: appearanceLabel(s.theme),
    appLock: lockRowSubtitle(s),
    backup: backupRowSubtitle(lastBackupInfo(db)),
    sample: sampleAction(db),
  };
}

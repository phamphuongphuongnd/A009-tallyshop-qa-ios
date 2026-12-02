/**
 * S-02 Shop editor, S-02a Manage shops (F-02, F-14 shop part). Pure functions over the database (`db` first), tested
 * with `makeTestDb`. Screens use them through ./hooks.ts.
 */
import { count, eq, isNull } from 'drizzle-orm';

import { OFFSITE_10K_PLUS_BP, OFFSITE_UNDER_10K_BP } from '@/db/feeDefaults';
import type { FileStore } from '@/db/files';
import { addFeeScheduleVersion } from '@/db/repos/feeSchedules';
import { getSetting, updateSettings, type AppSettings } from '@/db/repos/settings';
import {
  archiveShop,
  createShop,
  deleteShop,
  getShop,
  listShops,
  reorderShops,
  shopCounts,
  shopNameTaken,
  unarchiveShop,
  updateShop,
} from '@/db/repos/shops';
import { shops, type ShopColor } from '@/db/schema';
import { RepoError, type AppDb, type Shop } from '@/db/types';

import { cleanText, fail, hasErrors, isValidIsoDate, nowStamp, ok, type CentsField, type FieldErrors, type Result } from './common';

export const SHOP_NAME_MAX = 40;
/** S-02 "Hourly rate" default $18.00. */
export const DEFAULT_LABOR_RATE_CENTS = 1800;
/** The 6 identity colours, in the order of the S-02 dots. */
export const SHOP_COLORS: readonly ShopColor[] = ['moss', 'clay', 'lake', 'mustard', 'plum', 'slate'];

/** S-02 "Offsite Ads fee" segmented: "15% (under $10k/yr)" · "12%" · "Opted out". */
export type OffsiteChoice = 'under10k' | 'over10k' | 'optedOut';

export interface ShopForm {
  name: string;
  /** "Etsy shop URL or name" (optional, only to recognise the shop). */
  etsyShop: string;
  color: ShopColor;
  offsite: OffsiteChoice;
  /** "Track payouts from" — default today. */
  trackFrom: string;
  /** "Etsy balance then" — default $0.00, may be negative. Empty = $0.00. */
  openingBalanceCents: CentsField;
  /** "Count my time (labor)". */
  laborOn: boolean;
  /** "Hourly rate" ($/h), only checked while labor is on. */
  laborRateCents: CentsField;
}

export type ShopField = keyof ShopForm;

export function offsiteChoiceOf(shop: Pick<Shop, 'offsiteBp' | 'offsiteOptedOut'>): OffsiteChoice {
  if (shop.offsiteOptedOut) return 'optedOut';
  return shop.offsiteBp === OFFSITE_10K_PLUS_BP ? 'over10k' : 'under10k';
}

/** Choice → shop columns. An opted-out shop keeps 15 % (its orders can't be flagged Offsite anyway). */
export function offsiteColumns(choice: OffsiteChoice): { offsiteBp: number; offsiteOptedOut: boolean } {
  if (choice === 'over10k') return { offsiteBp: OFFSITE_10K_PLUS_BP, offsiteOptedOut: false };
  return { offsiteBp: OFFSITE_UNDER_10K_BP, offsiteOptedOut: choice === 'optedOut' };
}

/** The first colour no shop uses yet (else cycles), so a new shop is told apart at a glance. */
export function nextShopColor(db: AppDb): ShopColor {
  const used = listShops(db, { includeArchived: true }).map((s) => s.color);
  return SHOP_COLORS.find((c) => !used.includes(c)) ?? SHOP_COLORS[used.length % SHOP_COLORS.length];
}

/** Empty S-02 form for "Create shop". */
export function newShopForm(db: AppDb, today: string): ShopForm {
  return {
    name: '',
    etsyShop: '',
    color: nextShopColor(db),
    offsite: 'under10k',
    trackFrom: today,
    openingBalanceCents: 0,
    laborOn: false,
    laborRateCents: DEFAULT_LABOR_RATE_CENTS,
  };
}

/** S-02 form filled from a saved shop (every key always present, so an untouched form is not "dirty"). */
export function shopFormOf(shop: Shop): ShopForm {
  return {
    name: shop.name,
    etsyShop: shop.etsyShop ?? '',
    color: shop.color,
    offsite: offsiteChoiceOf(shop),
    trackFrom: shop.trackFrom,
    openingBalanceCents: shop.openingBalanceCents,
    laborOn: shop.laborOn,
    laborRateCents: shop.laborRateCents,
  };
}

/** Checks on leaving a field and on Save. `exceptId` = the shop being edited. */
export function validateShopForm(db: AppDb, f: ShopForm, exceptId?: number): FieldErrors<ShopField> {
  const e: FieldErrors<ShopField> = {};
  const name = cleanText(f.name);
  if (!name) e.name = { code: 'shopNameRequired' };
  else if (name.length > SHOP_NAME_MAX) e.name = { code: 'shopNameTooLong', params: { max: SHOP_NAME_MAX } };
  else if (shopNameTaken(db, name, exceptId)) e.name = { code: 'shopNameTaken' };
  if (!isValidIsoDate(f.trackFrom)) e.trackFrom = { code: 'dateInvalid' };
  if (f.laborOn) {
    if (f.laborRateCents === null) e.laborRateCents = { code: 'hourlyRateRequired' };
    else if (f.laborRateCents < 0) e.laborRateCents = { code: 'amountNegative' };
  }
  return e;
}

export interface SaveShopResult {
  shop: Shop;
  /** Offsite rate changed → a fee schedule version from today was added (old orders keep their rate). */
  feeVersionFrom: string | null;
}

/**
 * S-02 "Create shop" / "Save". One transaction. Editing the Offsite Ads choice adds a fee schedule version from
 * `today` with the new rate (decision at the Phase 1 merge) — the versions already saved are not touched.
 */
export function saveShop(db: AppDb, f: ShopForm, o: { id?: number; today: string }): Result<SaveShopResult> {
  const errors = validateShopForm(db, f, o.id);
  if (hasErrors(errors)) return fail(errors);
  const cols = {
    name: cleanText(f.name),
    etsyShop: cleanText(f.etsyShop) || null,
    color: f.color,
    ...offsiteColumns(f.offsite),
    trackFrom: f.trackFrom,
    openingBalanceCents: f.openingBalanceCents ?? 0,
    laborOn: f.laborOn,
    // A switched-off rate keeps its last valid value for next time.
    ...(f.laborRateCents !== null && f.laborRateCents >= 0 ? { laborRateCents: f.laborRateCents } : {}),
  };
  try {
    return ok(
      db.transaction((tx) => {
        if (o.id === undefined) return { shop: createShop(tx, cols), feeVersionFrom: null };
        const cur = getShop(tx, o.id);
        if (!cur) throw new RepoError('not_found');
        updateShop(tx, o.id, cols);
        let feeVersionFrom: string | null = null;
        if (cur.offsiteBp !== cols.offsiteBp) {
          addFeeScheduleVersion(tx, o.id, o.today, { offsiteBp: cols.offsiteBp });
          feeVersionFrom = o.today;
        }
        return { shop: getShop(tx, o.id)!, feeVersionFrom };
      }),
    );
  } catch (err) {
    if (err instanceof RepoError && err.code === 'shop_name_taken') return fail({ name: { code: 'shopNameTaken' } });
    if (err instanceof RepoError && err.code === 'not_found') return fail({ form: { code: 'notFound' } });
    throw err;
  }
}

const totalShops = (db: AppDb) => db.select({ n: count() }).from(shops).get()?.n ?? 0;
const activeShops = (db: AppDb) => db.select({ n: count() }).from(shops).where(isNull(shops.archivedAt)).get()?.n ?? 0;

/** Archived shop: hidden from the switcher, data kept, no new orders (2B: check before "Add order" / import). */
export const canAddOrders = (shop: Pick<Shop, 'archivedAt'>) => shop.archivedAt === null;
/** "Opted out" → the order editor can't flag Offsite Ads ("Only shops under $10k/yr can opt out."). */
export const canFlagOffsite = (shop: Pick<Shop, 'offsiteOptedOut'>) => !shop.offsiteOptedOut;

export interface ArchiveUndo {
  shopId: number;
  /** The switcher's value before the archive (restored by Undo). */
  currentShop: AppSettings['currentShop'];
}

/**
 * S-02 "Archive shop" (Undo snackbar). The last active shop can't be archived — the switcher would be empty
 * ("You need at least one shop."). The switcher moves to All shops when it showed this shop.
 */
export function archiveShopAction(db: AppDb, id: number, now: Date = new Date()): Result<ArchiveUndo> {
  const shop = getShop(db, id);
  if (!shop) return fail({ form: { code: 'notFound' } });
  if (shop.archivedAt === null && activeShops(db) <= 1) return fail({ form: { code: 'lastActiveShop' } });
  return ok(
    db.transaction((tx) => {
      const currentShop = getSetting(tx, 'currentShop');
      archiveShop(tx, id, nowStamp(now));
      if (currentShop === id) updateSettings(tx, { currentShop: 'all' });
      return { shopId: id, currentShop };
    }),
  );
}

/** Undo of "Archive shop". */
export function undoArchiveShop(db: AppDb, u: ArchiveUndo): void {
  db.transaction((tx) => {
    unarchiveShop(tx, u.shopId);
    if (getSetting(tx, 'currentShop') === 'all' && u.currentShop !== 'all') updateSettings(tx, { currentShop: u.currentShop });
  });
}

/** S-02a "Archived" row → back in the switcher. */
export function unarchiveShopAction(db: AppDb, id: number): void {
  unarchiveShop(db, id);
}

/** S-02a drag to sort (active shops; archived ones keep their place after them). */
export function reorderShopsAction(db: AppDb, activeIds: number[]): void {
  const archived = listShops(db, { includeArchived: true })
    .filter((s) => s.archivedAt !== null && !activeIds.includes(s.id))
    .map((s) => s.id);
  reorderShops(db, [...activeIds, ...archived]);
}

export interface ShopDeleteInfo {
  name: string;
  orders: number;
  listings: number;
  adEntries: number;
  deposits: number;
  /** false for the only shop: button disabled + "You need at least one shop.". */
  canDelete: boolean;
}

/** For the S-02 delete dialog: "Delete Willow & Wick and its 214 orders, 12 listings, ads and deposits? …". */
export function shopDeleteInfo(db: AppDb, id: number): ShopDeleteInfo | null {
  const shop = getShop(db, id);
  if (!shop) return null;
  return { name: shop.name, ...shopCounts(db, id), canDelete: totalShops(db) > 1 };
}

/** The typed name must equal the shop name (spaces around ignored, case kept). Enables the red "Delete" button. */
export const deleteNameMatches = (shopName: string, typed: string) => cleanText(typed) === shopName;

/** S-02 "Delete shop" after the typed-name confirmation: the shop, everything under it and its listing photos. */
export function deleteShopConfirmed(db: AppDb, files: FileStore, id: number, typedName: string): Result<null> {
  const shop = getShop(db, id);
  if (!shop) return fail({ form: { code: 'notFound' } });
  if (!deleteNameMatches(shop.name, typedName)) return fail({ confirm: { code: 'deleteNameMismatch' } });
  try {
    deleteShop(db, files, id);
  } catch (err) {
    if (err instanceof RepoError && err.code === 'last_shop') return fail({ form: { code: 'lastShop' } });
    throw err;
  }
  return ok(null);
}

export function shopExists(db: AppDb, id: number): boolean {
  return !!db.select({ id: shops.id }).from(shops).where(eq(shops.id, id)).get();
}

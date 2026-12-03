import { asc, count, eq, inArray, sql } from 'drizzle-orm';

import { usStandardFees } from '../feeDefaults';
import type { FileStore } from '../files';
import {
  adEntries,
  deposits,
  feeSchedules,
  imports,
  listings,
  orderItems,
  orders,
  overheads,
  refunds,
  shops,
  unitCosts,
  variations,
  type ShopColor,
} from '../schema';
import { RepoError, type AppDb, type Patch, type Shop } from '../types';
import { getSetting, updateSettings } from './settings';

/** S-02 fields. `trackFrom` defaults to today on the screen; the repo takes it as given. */
export interface ShopInput {
  name: string;
  trackFrom: string;
  color?: ShopColor;
  etsyShop?: string | null;
  offsiteBp?: number;
  offsiteOptedOut?: boolean;
  laborOn?: boolean;
  laborRateCents?: number;
  openingBalanceCents?: number;
  isSample?: boolean;
}

const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Shops in the switcher's order (S-03 drag to sort). Archived ones only when asked ("Archived (1)"). */
export function listShops(db: AppDb, opts: { includeArchived?: boolean } = {}): Shop[] {
  // Raw SQL + a hand mapping (perf, 2C): the drizzle select + row mapping was ~100 ms of JS on the A13 each time a tab
  // opened (shared shop state reads this on every screen). Same rows as `db.select().from(shops)` — tested against it.
  const rows = db.values<ShopRow>(
    sql`SELECT id, name, etsy_shop, color, offsite_bp, offsite_opted_out, labor_on, labor_rate_cents, track_from,
        opening_balance_cents, archived_at, sort, is_sample, created_at FROM shops
        ${opts.includeArchived ? sql`` : sql`WHERE archived_at IS NULL`} ORDER BY sort, id`,
  );
  return rows.map(shopOfRow);
}

type ShopRow = [number, string, string | null, string, number, number, number, number, string, number, string | null, number, number, string];

function shopOfRow(r: ShopRow): Shop {
  return {
    id: r[0],
    name: r[1],
    etsyShop: r[2],
    color: r[3] as ShopColor,
    offsiteBp: r[4],
    offsiteOptedOut: !!r[5],
    laborOn: !!r[6],
    laborRateCents: r[7],
    trackFrom: r[8],
    openingBalanceCents: r[9],
    archivedAt: r[10],
    sort: r[11],
    isSample: !!r[12],
    createdAt: r[13],
  };
}

export function getShop(db: AppDb, id: number): Shop | undefined {
  return db.select().from(shops).where(eq(shops.id, id)).get();
}

/** S-02 "You already have a shop with this name." (case and extra spaces ignored). */
export function shopNameTaken(db: AppDb, name: string, exceptId?: number): boolean {
  const n = normName(name);
  return db
    .select({ id: shops.id, name: shops.name })
    .from(shops)
    .all()
    .some((s) => s.id !== exceptId && normName(s.name) === n);
}

/** Creates the shop and its "US standard · from the beginning" fee schedule. */
export function createShop(db: AppDb, input: ShopInput): Shop {
  if (shopNameTaken(db, input.name)) throw new RepoError('shop_name_taken');
  return db.transaction((tx) => {
    const last = tx.select({ sort: shops.sort }).from(shops).orderBy(asc(shops.sort)).all().at(-1);
    const shop = tx
      .insert(shops)
      .values({ ...input, name: input.name.trim(), sort: (last?.sort ?? -1) + 1 })
      .returning()
      .get();
    tx.insert(feeSchedules)
      .values({ shopId: shop.id, effectiveFrom: null, ...usStandardFees(shop.offsiteBp) })
      .run();
    return shop;
  });
}

/**
 * S-02 Save. Changing the Offsite Ads choice here does NOT rewrite fee schedule versions (old orders keep their
 * rate); the screen adds a version from a date (`addFeeScheduleVersion`) when the rate should change.
 */
export function updateShop(db: AppDb, id: number, patch: Patch<Shop>): void {
  if (patch.name !== undefined) {
    if (shopNameTaken(db, patch.name, id)) throw new RepoError('shop_name_taken');
    patch = { ...patch, name: patch.name.trim() };
  }
  db.update(shops).set(patch).where(eq(shops.id, id)).run();
}

/** S-02 "Archive shop": hidden from the switcher, data kept. `at` = ISO timestamp. */
export function archiveShop(db: AppDb, id: number, at: string): void {
  db.update(shops).set({ archivedAt: at }).where(eq(shops.id, id)).run();
}

export function unarchiveShop(db: AppDb, id: number): void {
  db.update(shops).set({ archivedAt: null }).where(eq(shops.id, id)).run();
}

/** S-03 "Manage shops": new order, first = top. */
export function reorderShops(db: AppDb, ids: number[]): void {
  db.transaction((tx) => {
    ids.forEach((id, i) => tx.update(shops).set({ sort: i }).where(eq(shops.id, id)).run());
  });
}

/** For the delete confirmation: "Delete Willow & Wick and its 214 orders, 12 listings, ads and deposits?". */
export function shopCounts(db: AppDb, id: number): { orders: number; listings: number; adEntries: number; deposits: number } {
  const n = (t: typeof orders | typeof listings | typeof adEntries | typeof deposits) =>
    db.select({ n: count() }).from(t).where(eq(t.shopId, id)).get()?.n ?? 0;
  return { orders: n(orders), listings: n(listings), adEntries: n(adEntries), deposits: n(deposits) };
}

/**
 * Deletes a shop's rows, children first (no file work). Runs inside the caller's transaction. Returns the listing
 * photo paths to delete once the transaction has committed.
 */
export function deleteShopRows(tx: AppDb, id: number): string[] {
  const listingRows = tx.select({ id: listings.id, photoPath: listings.photoPath }).from(listings).where(eq(listings.shopId, id)).all();
  const orderIds = tx.select({ id: orders.id }).from(orders).where(eq(orders.shopId, id));
  const listingIds = tx.select({ id: listings.id }).from(listings).where(eq(listings.shopId, id));
  tx.delete(orderItems).where(inArray(orderItems.orderId, orderIds)).run();
  tx.delete(refunds).where(inArray(refunds.orderId, orderIds)).run();
  tx.delete(orders).where(eq(orders.shopId, id)).run();
  tx.delete(adEntries).where(eq(adEntries.shopId, id)).run();
  tx.delete(unitCosts).where(inArray(unitCosts.listingId, listingIds)).run();
  tx.delete(variations).where(inArray(variations.listingId, listingIds)).run();
  tx.delete(listings).where(eq(listings.shopId, id)).run();
  tx.delete(feeSchedules).where(eq(feeSchedules.shopId, id)).run();
  tx.delete(overheads).where(eq(overheads.shopId, id)).run();
  tx.delete(deposits).where(eq(deposits.shopId, id)).run();
  tx.delete(imports).where(eq(imports.shopId, id)).run();
  tx.delete(shops).where(eq(shops.id, id)).run();
  return listingRows.map((l) => l.photoPath).filter((p): p is string => !!p);
}

/** Photos are deleted after the rows (a failed transaction keeps both). Clears the switcher if it pointed here. */
export function removePhotos(files: FileStore, paths: string[]): void {
  for (const p of paths) files.deleteFile(p);
}

/**
 * S-02 "Delete shop" (typed-name confirmation on the screen): the shop and everything under it — listings + photos,
 * variations, unit costs, orders + items + refunds, ad entries, overheads, deposits, imports, fee schedules.
 * The last shop can't be deleted ("You need at least one shop.").
 */
export function deleteShop(db: AppDb, files: FileStore, id: number): void {
  const total = db.select({ n: count() }).from(shops).get()?.n ?? 0;
  if (total <= 1) throw new RepoError('last_shop');
  const photos = db.transaction((tx) => {
    const p = deleteShopRows(tx, id);
    if (getSetting(tx, 'currentShop') === id) updateSettings(tx, { currentShop: 'all' });
    return p;
  });
  removePhotos(files, photos);
}

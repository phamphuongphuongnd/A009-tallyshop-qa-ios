import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type * as schema from './schema';

/**
 * Both drivers are synchronous: expo-sqlite on the phone, better-sqlite3 in Jest. Repositories take this type so the
 * same code runs in both (pattern from A006 – A008).
 */
export type AppDb = BaseSQLiteDatabase<'sync', unknown, typeof schema>;
/** `db` or the `tx` of an open transaction (pass `tx` down inside a transaction — never call db.transaction there). */
export type DbOrTx = AppDb | Parameters<Parameters<AppDb['transaction']>[0]>[0];

export type Shop = typeof schema.shops.$inferSelect;
export type NewShop = typeof schema.shops.$inferInsert;
export type FeeSchedule = typeof schema.feeSchedules.$inferSelect;
export type NewFeeSchedule = typeof schema.feeSchedules.$inferInsert;
export type Listing = typeof schema.listings.$inferSelect;
export type NewListing = typeof schema.listings.$inferInsert;
export type Variation = typeof schema.variations.$inferSelect;
export type UnitCost = typeof schema.unitCosts.$inferSelect;
export type Order = typeof schema.orders.$inferSelect;
export type NewOrder = typeof schema.orders.$inferInsert;
export type OrderItem = typeof schema.orderItems.$inferSelect;
export type Refund = typeof schema.refunds.$inferSelect;
export type AdEntry = typeof schema.adEntries.$inferSelect;
export type NewAdEntry = typeof schema.adEntries.$inferInsert;
export type Overhead = typeof schema.overheads.$inferSelect;
export type NewOverhead = typeof schema.overheads.$inferInsert;
export type Deposit = typeof schema.deposits.$inferSelect;
export type NewDeposit = typeof schema.deposits.$inferInsert;
export type ImportRow = typeof schema.imports.$inferSelect;

/** Fields a caller may change on an existing row (never the id / owner). */
export type Patch<T> = Partial<Omit<T, 'id' | 'shopId' | 'createdAt'>>;

/** A rule the UI shows as a message (S-02 "You already have a shop with this name.", S-08 "Archive instead …"). */
export type RepoErrorCode =
  | 'shop_name_taken'
  | 'last_shop'
  | 'listing_has_orders'
  | 'etsy_listing_id_taken'
  | 'variation_has_orders'
  | 'etsy_order_id_taken'
  | 'order_needs_items'
  | 'base_version'
  | 'not_found';

export class RepoError extends Error {
  constructor(
    readonly code: RepoErrorCode,
    /** e.g. the order count for "Archive instead — this listing has 7 orders.", or the clashing order's id. */
    readonly detail?: number,
  ) {
    super(code);
    this.name = 'RepoError';
  }
}

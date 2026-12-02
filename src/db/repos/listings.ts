import { and, asc, countDistinct, eq, gte, inArray, isNull, ne, sql } from 'drizzle-orm';

import type { FileStore } from '../files';
import { listings, orderItems, orders, unitCosts, variations } from '../schema';
import { RepoError, type AppDb, type Listing, type Patch, type UnitCost, type Variation } from '../types';

export interface VariationInput {
  name: string;
  /** null / undefined = uses the listing's cost. */
  unitCostCents?: number | null;
}

/** S-08 fields (+ CSV-created listings with `unitCostCents: null` → "Needs unit cost"). */
export interface ListingInput {
  shopId: number;
  name: string;
  unitCostCents: number | null;
  /** "Cost applies from": null = from the beginning. */
  costFrom?: string | null;
  priceCents?: number;
  defaultLabelCents?: number;
  laborMinutes?: number | null;
  etsyListingId?: string | null;
  sku?: string | null;
  variations?: VariationInput[];
}

/** CSV matching: case-insensitive, extra spaces ignored (§6). */
export const normalizeName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Listings of some shops (all shops when `shopIds` is omitted), by name. */
export function listListings(db: AppDb, opts: { shopIds?: number[]; includeArchived?: boolean } = {}): Listing[] {
  const conds = [];
  if (opts.shopIds) conds.push(inArray(listings.shopId, opts.shopIds));
  if (!opts.includeArchived) conds.push(isNull(listings.archivedAt));
  return db
    .select()
    .from(listings)
    .where(and(...conds))
    .orderBy(sql`${listings.name} COLLATE NOCASE`, asc(listings.id))
    .all();
}

export function getListing(db: AppDb, id: number): Listing | undefined {
  return db.select().from(listings).where(eq(listings.id, id)).get();
}

/** S-08 "Another listing already uses this Etsy ID." */
export function etsyListingIdTaken(db: AppDb, shopId: number, etsyListingId: string, exceptId?: number): boolean {
  const conds = [eq(listings.shopId, shopId), eq(listings.etsyListingId, etsyListingId)];
  if (exceptId !== undefined) conds.push(ne(listings.id, exceptId));
  return !!db.select({ id: listings.id }).from(listings).where(and(...conds)).get();
}

export function findListingByEtsyId(db: AppDb, shopId: number, etsyListingId: string): Listing | undefined {
  return db
    .select()
    .from(listings)
    .where(and(eq(listings.shopId, shopId), eq(listings.etsyListingId, etsyListingId)))
    .get();
}

/** §6 match by name (after the Etsy ID): archived listings count too (old orders). */
export function findListingByName(db: AppDb, shopId: number, name: string): Listing | undefined {
  const n = normalizeName(name);
  return db
    .select()
    .from(listings)
    .where(eq(listings.shopId, shopId))
    .orderBy(asc(listings.id))
    .all()
    .find((l) => normalizeName(l.name) === n);
}

/** Listing + its cost from `costFrom` + variations (+ their own costs), in one transaction. */
export function createListing(db: AppDb, input: ListingInput): Listing {
  const { variations: vars = [], unitCostCents, costFrom = null, ...fields } = input;
  if (fields.etsyListingId && etsyListingIdTaken(db, fields.shopId, fields.etsyListingId)) throw new RepoError('etsy_listing_id_taken');
  return db.transaction((tx) => {
    const listing = tx
      .insert(listings)
      .values({ ...fields, name: fields.name.trim(), needsCost: unitCostCents === null })
      .returning()
      .get();
    if (unitCostCents !== null) tx.insert(unitCosts).values({ listingId: listing.id, variationId: null, effectiveFrom: costFrom, costCents: unitCostCents }).run();
    vars.forEach((v, i) => addVariation(tx, listing.id, v.name, v.unitCostCents ?? null, i));
    return listing;
  });
}

export function updateListing(db: AppDb, id: number, patch: Patch<Listing>): void {
  if (patch.etsyListingId) {
    const cur = getListing(db, id);
    if (cur && etsyListingIdTaken(db, cur.shopId, patch.etsyListingId, id)) throw new RepoError('etsy_listing_id_taken');
  }
  db.update(listings).set(patch).where(eq(listings.id, id)).run();
}

export function archiveListing(db: AppDb, id: number, at: string): void {
  db.update(listings).set({ archivedAt: at }).where(eq(listings.id, id)).run();
}

export function unarchiveListing(db: AppDb, id: number): void {
  db.update(listings).set({ archivedAt: null }).where(eq(listings.id, id)).run();
}

/** Orders with at least one item of this listing (from `from` on, when given). */
export function countListingOrders(db: AppDb, listingId: number, from?: string | null): number {
  const conds = [eq(orderItems.listingId, listingId)];
  if (from) conds.push(gte(orders.orderDate, from));
  return (
    db
      .select({ n: countDistinct(orderItems.orderId) })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(...conds))
      .get()?.n ?? 0
  );
}

/**
 * S-08 "Delete" — only without orders; else RepoError('listing_has_orders', n) → "Archive instead — this listing has
 * n orders." Variations, unit costs and its ad entries go with it; then its photo.
 */
export function deleteListing(db: AppDb, files: FileStore, id: number): void {
  const n = countListingOrders(db, id);
  if (n > 0) throw new RepoError('listing_has_orders', n);
  const cur = getListing(db, id);
  if (!cur) return;
  db.delete(listings).where(eq(listings.id, id)).run();
  if (cur.photoPath) files.deleteFile(cur.photoPath);
}

// ---------------- Variations ----------------

export function listVariations(db: AppDb, listingId: number, opts: { includeHidden?: boolean } = {}): Variation[] {
  const conds = [eq(variations.listingId, listingId)];
  if (!opts.includeHidden) conds.push(eq(variations.hidden, false));
  return db
    .select()
    .from(variations)
    .where(and(...conds))
    .orderBy(asc(variations.sort), asc(variations.id))
    .all();
}

/** Adds a variation (+ its own cost "from the beginning" when given). */
export function addVariation(db: AppDb, listingId: number, name: string, unitCostCents: number | null = null, sort?: number): Variation {
  return db.transaction((tx) => {
    const order = sort ?? tx.select({ id: variations.id }).from(variations).where(eq(variations.listingId, listingId)).all().length;
    const v = tx.insert(variations).values({ listingId, name: name.trim(), sort: order }).returning().get();
    if (unitCostCents !== null) tx.insert(unitCosts).values({ listingId, variationId: v.id, effectiveFrom: null, costCents: unitCostCents }).run();
    return v;
  });
}

export function updateVariation(db: AppDb, id: number, patch: { name?: string; hidden?: boolean; sort?: number }): void {
  db.update(variations).set(patch).where(eq(variations.id, id)).run();
}

/** S-08 delete a variation — only without orders (else rename / hide). Its cost rows go with it. */
export function deleteVariation(db: AppDb, id: number): void {
  const used = db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.variationId, id)).get();
  if (used) throw new RepoError('variation_has_orders');
  db.delete(variations).where(eq(variations.id, id)).run();
}

/** CSV "Variations" ("Size:Large 16 oz" → "Large 16 oz"): existing by name, else a new one without its own cost. */
export function findOrCreateVariation(db: AppDb, listingId: number, name: string): { variation: Variation; created: boolean } {
  const n = normalizeName(name);
  const hit = listVariations(db, listingId, { includeHidden: true }).find((v) => normalizeName(v.name) === n);
  if (hit) return { variation: hit, created: false };
  return { variation: addVariation(db, listingId, name), created: true };
}

// ---------------- Unit costs ----------------

/** S-09 history: listing rows then each variation's, "from the beginning" first, then by date. */
export function listUnitCosts(db: AppDb, listingId: number): UnitCost[] {
  return db
    .select()
    .from(unitCosts)
    .where(eq(unitCosts.listingId, listingId))
    .orderBy(sql`${unitCosts.variationId} IS NOT NULL`, asc(unitCosts.variationId), sql`${unitCosts.effectiveFrom} IS NOT NULL`, asc(unitCosts.effectiveFrom))
    .all();
}

/**
 * Unit cost of one unit on `date`: the variation's own latest version on or before the date, else the listing's;
 * null when neither has one (CSV listing that "Needs unit cost"). Pure — the engine's rule (§3.3 unitCost()).
 */
export function resolveUnitCost(
  rows: readonly Pick<UnitCost, 'variationId' | 'effectiveFrom' | 'costCents'>[],
  variationId: number | null,
  date: string,
): number | null {
  const pick = (vid: number | null) => {
    let best: (typeof rows)[number] | undefined;
    for (const r of rows) {
      if (r.variationId !== vid || (r.effectiveFrom !== null && r.effectiveFrom > date)) continue;
      if (!best || (r.effectiveFrom ?? '') >= (best.effectiveFrom ?? '')) best = r;
    }
    return best;
  };
  return ((variationId !== null ? pick(variationId) : undefined) ?? pick(null))?.costCents ?? null;
}

export function unitCostOn(db: AppDb, listingId: number, variationId: number | null, date: string): number | null {
  return resolveUnitCost(listUnitCosts(db, listingId), variationId, date);
}

/**
 * S-08 / S-09 "Orders from today" or a dated row: a version from `from` (null = from the beginning); a version on the
 * same day is replaced. A listing cost clears "Needs unit cost".
 */
export function setUnitCost(db: AppDb, o: { listingId: number; variationId?: number | null; from: string | null; costCents: number }): UnitCost {
  const variationId = o.variationId ?? null;
  return db.transaction((tx) => {
    const same = tx
      .select()
      .from(unitCosts)
      .where(
        and(
          eq(unitCosts.listingId, o.listingId),
          variationId === null ? isNull(unitCosts.variationId) : eq(unitCosts.variationId, variationId),
          o.from === null ? isNull(unitCosts.effectiveFrom) : eq(unitCosts.effectiveFrom, o.from),
        ),
      )
      .get();
    const row = same
      ? tx.update(unitCosts).set({ costCents: o.costCents }).where(eq(unitCosts.id, same.id)).returning().get()
      : tx.insert(unitCosts).values({ listingId: o.listingId, variationId, effectiveFrom: o.from, costCents: o.costCents }).returning().get();
    if (variationId === null) tx.update(listings).set({ needsCost: false }).where(eq(listings.id, o.listingId)).run();
    return row;
  });
}

/** S-08 "Apply the new cost to: All orders": the history of (listing, variation) becomes this one cost. */
export function replaceUnitCost(db: AppDb, o: { listingId: number; variationId?: number | null; costCents: number }): void {
  const variationId = o.variationId ?? null;
  db.transaction((tx) => {
    tx.delete(unitCosts)
      .where(and(eq(unitCosts.listingId, o.listingId), variationId === null ? isNull(unitCosts.variationId) : eq(unitCosts.variationId, variationId)))
      .run();
    setUnitCost(tx, { ...o, variationId, from: null });
  });
}

/** S-08 variation cost "optional — uses listing cost if empty": removes every row of the variation. */
export function clearVariationCost(db: AppDb, variationId: number): void {
  db.delete(unitCosts).where(eq(unitCosts.variationId, variationId)).run();
}

/** S-09 delete a row. The listing's "from the beginning" row can't be deleted. */
export function deleteUnitCost(db: AppDb, id: number): void {
  const cur = db.select().from(unitCosts).where(eq(unitCosts.id, id)).get();
  if (!cur) return;
  if (cur.variationId === null && cur.effectiveFrom === null) throw new RepoError('base_version');
  db.delete(unitCosts).where(eq(unitCosts.id, id)).run();
}

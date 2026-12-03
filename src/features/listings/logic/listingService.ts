/**
 * S-06 (listing rows — profit columns come from 2C), S-07 Costs section, S-08 Listing editor actions (F-04, F-14
 * listing part). Pure functions over the database, tested with `makeTestDb`.
 */
import {
  addVariation,
  archiveListing,
  clearVariationCost,
  countListingOrders,
  createListing,
  deleteListing,
  deleteVariation,
  getListing,
  listListings,
  listUnitCosts,
  listVariations,
  normalizeName,
  replaceUnitCost,
  setUnitCost,
  unarchiveListing,
  updateListing,
  updateVariation,
} from '@/db/repos/listings';
import { getShop, listShops } from '@/db/repos/shops';
import type { FileStore } from '@/db/files';
import type { ShopColor } from '@/db/schema';
import { RepoError, type AppDb, type Listing, type Variation } from '@/db/types';
import type { AppFiles } from '@/files/files';

import { cleanText, fail, formatShortDate, hasErrors, nowStamp, ok, type Result } from '../../shops/logic/common';
import { listingFormOf, validateListingForm, type ListingForm, type PhotoChange } from './listingForm';
import { withCostRecalc } from './recalc';

/** S-08 "Apply the new cost to: (•) Orders from today (○) All orders". */
export type CostApply = 'fromToday' | 'allOrders';

export interface ListingSavePlan {
  /** Ask "Apply the new cost to…" before saving. */
  needsCostChoice: boolean;
  /** The listing's orders (all dates). */
  orders: number;
}

type Draft = ListingForm['variations'][number];

/** Existing variations whose own cost gets a new value (clearing = back to the listing's cost, for all orders). */
function changedVariationCosts(loaded: ListingForm, f: ListingForm): Draft[] {
  return f.variations.filter((v) => {
    if (v.id === null || v.unitCostCents === null) return false;
    const before = loaded.variations.find((x) => x.id === v.id);
    return before?.unitCostCents !== v.unitCostCents;
  });
}

const listingCostChanged = (loaded: ListingForm, f: ListingForm) => loaded.unitCostCents !== f.unitCostCents || loaded.costFrom !== f.costFrom;

/**
 * Before Save on an edit: does the cost change need the "Apply the new cost to" question? A cost counts as changed only
 * when the seller changed the FIELD: `baseline` = the form's values when it was opened (or last re-based after S-09
 * saved), never the database's current cost — S-09 may have added a dated row meanwhile (B-32). Without `baseline`
 * the database is the baseline (fresh form).
 */
export function planListingSave(db: AppDb, id: number, f: ListingForm, today: string, baseline?: ListingForm): ListingSavePlan {
  const listing = getListing(db, id);
  if (!listing) return { needsCostChoice: false, orders: 0 };
  const loaded = listingFormOf(db, listing, today);
  const base = baseline ?? loaded;
  const orders = countListingOrders(db, id);
  // A listing without a cost yet (CSV "Needs unit cost"): the first cost covers every order, nothing to ask.
  const firstCost = loaded.unitCostCents === null;
  const costChange = (!firstCost && f.unitCostCents !== null && base.unitCostCents !== f.unitCostCents) || changedVariationCosts(base, f).length > 0;
  return { needsCostChoice: orders > 0 && costChange, orders };
}

export interface SaveListingResult {
  listing: Listing;
  /** "Recalculated 7 orders." when > 0. */
  recalculated: number;
}

function fields(f: ListingForm) {
  return {
    name: cleanText(f.name),
    etsyListingId: f.etsyListingId.trim() || null,
    sku: cleanText(f.sku) || null,
    priceCents: f.priceCents ?? 0,
    defaultLabelCents: f.defaultLabelCents ?? 0,
    laborMinutes: f.laborMinutes,
  };
}

/** Cost of (listing | variation) to `cost`: from today, for all orders, or from a date (listing without orders). */
function applyCost(tx: AppDb, o: { listingId: number; variationId: number | null; cost: number; apply: CostApply | { from: string | null }; today: string }) {
  const { listingId, variationId, cost: costCents } = o;
  if (o.apply === 'allOrders') replaceUnitCost(tx, { listingId, variationId, costCents });
  else setUnitCost(tx, { listingId, variationId, costCents, from: o.apply === 'fromToday' ? o.today : o.apply.from });
}

/** `loaded` = the database now (which variations exist), `base` = the form when opened (which costs the seller changed). */
function saveVariations(tx: AppDb, listingId: number, loaded: ListingForm, base: ListingForm, f: ListingForm, apply: CostApply | null, today: string) {
  const keep = new Set(f.variations.map((v) => v.id).filter((id): id is number => id !== null));
  for (const v of loaded.variations) if (v.id !== null && !keep.has(v.id)) deleteVariation(tx, v.id);
  f.variations.forEach((v, sort) => {
    const name = cleanText(v.name);
    if (v.id === null) {
      const created = addVariation(tx, listingId, name, v.unitCostCents, sort);
      if (v.hidden) updateVariation(tx, created.id, { hidden: true });
      return;
    }
    const before = base.variations.find((x) => x.id === v.id) ?? loaded.variations.find((x) => x.id === v.id);
    updateVariation(tx, v.id, { name, hidden: v.hidden, sort });
    if (!before || before.unitCostCents === v.unitCostCents) return;
    if (v.unitCostCents === null) clearVariationCost(tx, v.id);
    else applyCost(tx, { listingId, variationId: v.id, cost: v.unitCostCents, apply: apply ?? 'allOrders', today });
  });
}

/**
 * S-08 Save. New listing: listing + cost (from "Cost applies from") + variations. Edit: one transaction; a cost change
 * on a listing with orders needs `costApply` (else `costApplyRequired`, ask first with planListingSave).
 */
export function saveListing(
  db: AppDb,
  f: ListingForm,
  o: { shopId: number; id?: number; today: string; costApply?: CostApply; baseline?: ListingForm },
): Result<SaveListingResult> {
  const errors = validateListingForm(db, f, { shopId: o.shopId, id: o.id });
  if (hasErrors(errors)) return fail(errors);
  try {
    if (o.id === undefined) {
      const listing = db.transaction((tx) => {
        const l = createListing(tx, {
          shopId: o.shopId,
          ...fields(f),
          unitCostCents: f.unitCostCents,
          costFrom: f.costFrom,
          variations: f.variations.map((v) => ({ name: cleanText(v.name), unitCostCents: v.unitCostCents })),
        });
        const hidden = new Set(f.variations.filter((v) => v.hidden).map((v) => normalizeName(v.name)));
        if (hidden.size) for (const v of listVariations(tx, l.id)) if (hidden.has(normalizeName(v.name))) updateVariation(tx, v.id, { hidden: true });
        return l;
      });
      return ok({ listing, recalculated: 0 });
    }
    const id = o.id;
    const cur = getListing(db, id);
    if (!cur) return fail({ form: { code: 'notFound' } });
    const plan = planListingSave(db, id, f, o.today, o.baseline);
    if (plan.needsCostChoice && !o.costApply) return fail({ costApply: { code: 'costApplyRequired', params: { count: plan.orders } } });
    const loaded = listingFormOf(db, cur, o.today);
    const base = o.baseline ?? loaded;
    const apply: CostApply | null = plan.orders > 0 ? (o.costApply ?? 'fromToday') : null;
    const { recalculated } = db.transaction((tx) =>
      withCostRecalc(tx, id, () => {
        updateListing(tx, id, fields(f));
        // With orders, "Apply the new cost to" replaces "Cost applies from": only a new amount counts.
        // Only a field the seller changed is written — never the whole history from stale form values (B-32).
        if (f.unitCostCents !== null && (apply ? base.unitCostCents !== f.unitCostCents : listingCostChanged(base, f))) {
          const how = loaded.unitCostCents === null ? 'allOrders' : (apply ?? { from: f.costFrom });
          applyCost(tx, { listingId: id, variationId: null, cost: f.unitCostCents, apply: how, today: o.today });
        }
        saveVariations(tx, id, loaded, base, f, apply, o.today);
      }),
    );
    return ok({ listing: getListing(db, id)!, recalculated });
  } catch (err) {
    if (err instanceof RepoError && err.code === 'etsy_listing_id_taken') return fail({ etsyListingId: { code: 'etsyIdTaken' } });
    if (err instanceof RepoError && err.code === 'variation_has_orders') return fail({ variations: { code: 'variationHasOrders' } });
    throw err;
  }
}

// ---------------- Photo ----------------

/** What the editor needs from `@/files` (`files` there). */
export type PhotoFiles = Pick<AppFiles, 'saveListingPhoto' | 'deleteFile'>;

/** Applies the editor's photo change after Save: compress + store `listings/{id}.jpg`, or delete it. */
export async function applyPhotoChange(db: AppDb, files: PhotoFiles, listingId: number, change: PhotoChange): Promise<string | null> {
  const cur = getListing(db, listingId);
  if (!cur || change === null) return cur?.photoPath ?? null;
  if (change === 'remove') {
    if (cur.photoPath) files.deleteFile(cur.photoPath);
    updateListing(db, listingId, { photoPath: null });
    return null;
  }
  const saved = await files.saveListingPhoto(listingId, change.uri);
  updateListing(db, listingId, { photoPath: saved.path });
  return saved.path;
}

/**
 * Save + photo. The rows are saved first (the photo needs the listing id); a failed photo keeps the saved rows and
 * reports `photoFailed` (the screen says so and stays on the listing).
 */
export async function saveListingWithPhoto(
  db: AppDb,
  files: PhotoFiles,
  f: ListingForm,
  o: { shopId: number; id?: number; today: string; costApply?: CostApply; baseline?: ListingForm },
): Promise<Result<SaveListingResult & { photoFailed: boolean }>> {
  const r = saveListing(db, f, o);
  if (!r.ok) return r;
  let photoFailed = false;
  try {
    await applyPhotoChange(db, files, r.value.listing.id, f.photo);
  } catch {
    photoFailed = true;
  }
  return ok({ ...r.value, listing: getListing(db, r.value.listing.id)!, photoFailed });
}

// ---------------- Archive / delete ----------------

/** S-06 swipe "Archive" / S-08 "Archive" (Undo snackbar → undoArchiveListing). */
export function archiveListingAction(db: AppDb, id: number, now: Date = new Date()): Result<{ listingId: number }> {
  if (!getListing(db, id)) return fail({ form: { code: 'notFound' } });
  archiveListing(db, id, nowStamp(now));
  return ok({ listingId: id });
}

export function undoArchiveListing(db: AppDb, id: number): void {
  unarchiveListing(db, id);
}

/** "Archived" filter → back to the list. */
export const unarchiveListingAction = undoArchiveListing;

export interface ListingDeleteInfo {
  name: string;
  orders: number;
  /** Delete only without orders; else "Archive instead — this listing has 7 orders.". */
  canDelete: boolean;
}

export function listingDeleteInfo(db: AppDb, id: number): ListingDeleteInfo | null {
  const l = getListing(db, id);
  if (!l) return null;
  const orders = countListingOrders(db, id);
  return { name: l.name, orders, canDelete: orders === 0 };
}

/** S-08 "Delete" (after "Delete {name}? This can't be undone."): rows, ad entries and its photo. */
export function deleteListingAction(db: AppDb, files: FileStore, id: number): Result<null> {
  try {
    deleteListing(db, files, id);
    return ok(null);
  } catch (err) {
    if (err instanceof RepoError && err.code === 'listing_has_orders') return fail({ form: { code: 'listingHasOrders', params: { count: err.detail ?? 0 } } });
    throw err;
  }
}

// ---------------- S-06 rows / S-07 Costs ----------------

export interface ListingRow {
  listing: Listing;
  shopName: string;
  shopColor: ShopColor;
  /** No photo → first letter on the shop colour. */
  initial: string;
}

/** Listings of the shops on screen (All shops = every active shop's id), archived ones only for the "Archived" chip. */
export function listingRows(db: AppDb, o: { shopIds: number[]; archived?: boolean }): ListingRow[] {
  const shops = new Map(listShops(db, { includeArchived: true }).map((s) => [s.id, s]));
  return listListings(db, { shopIds: o.shopIds, includeArchived: !!o.archived })
    .filter((l) => (o.archived ? l.archivedAt !== null : true))
    .map((listing) => {
      const shop = shops.get(listing.shopId);
      return { listing, shopName: shop?.name ?? '', shopColor: shop?.color ?? 'moss', initial: listing.name.trim().charAt(0).toUpperCase() };
    });
}

/** S-06 search by name (case and extra spaces ignored). */
export function matchesListingSearch(name: string, query: string): boolean {
  const q = normalizeName(query);
  return !q || normalizeName(name).includes(q);
}

export interface ListingCosts {
  /** "$11.50 since Nov 1, 2026" / "since the beginning"; cents null = "Needs unit cost". */
  unitCost: { cents: number | null; from: string | null; fromText: string | null };
  variations: { variation: Variation; ownCents: number | null; effectiveCents: number | null }[];
  /** "Default label $7.40 est." */
  defaultLabelCents: number;
  /** "Labor 20 min" — only when the shop counts labor. */
  laborMinutes: number | null;
  showLabor: boolean;
  needsCost: boolean;
}

export function listingCosts(db: AppDb, listingId: number, today: string): ListingCosts | null {
  const l = getListing(db, listingId);
  if (!l) return null;
  const form = listingFormOf(db, l, today);
  const showLabor = !!getShop(db, l.shopId)?.laborOn;
  const vars = listVariations(db, listingId);
  return {
    unitCost: { cents: form.unitCostCents, from: form.costFrom, fromText: form.costFrom ? formatShortDate(form.costFrom) : null },
    variations: vars.map((variation) => {
      const own = form.variations.find((d) => d.id === variation.id)?.unitCostCents ?? null;
      return { variation, ownCents: own, effectiveCents: own ?? form.unitCostCents };
    }),
    defaultLabelCents: l.defaultLabelCents,
    laborMinutes: showLabor ? l.laborMinutes : null,
    showLabor,
    needsCost: l.needsCost,
  };
}

/** S-08 "Labor minutes per unit" only when the listing's shop counts labor (F-14). */
export const showLaborField = (db: AppDb, shopId: number) => !!getShop(db, shopId)?.laborOn;

/** S-09 row count etc. use listUnitCosts directly; re-exported for the screens' imports from one place. */
export { listUnitCosts };

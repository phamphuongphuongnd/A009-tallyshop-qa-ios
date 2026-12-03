/** Ad entries in a period and the Estimated split of whole-shop entries (product.md §3.5). */
import { daysInclusive, overlapDays } from './dates';
import { allocate, mulDivRound } from './money';
import { boundedMemo } from './lru';
import { firstOnOrAfter, type EngineModel } from './model';
import type { AdEntry, Id, IsoDate, Period } from './types';

export interface AdLine {
  entry: AdEntry;
  /** 'listing' = entered for this Listing; 'split' = its share of a whole-shop entry (estimated). */
  kind: 'listing' | 'split';
  /** Amounts counted in the period (pro-rated by overlapping days, then split). */
  spendCents: number;
  adRevenueCents: number;
  adOrders: number;
  overlapDays: number;
  entryDays: number;
}

export interface AdTotals {
  spendCents: number;
  adRevenueCents: number;
  adOrders: number;
  lines: AdLine[];
}

export interface ShopAdsInPeriod {
  byListing: Map<Id, AdTotals>;
  /** "Shop-level ads (no sales in range)": whole-shop entries with no Listing revenue in their range. */
  shopLevel: AdTotals;
  spendCents: number;
  adRevenueCents: number;
  /** Entries overlapping the period (S-15 list). */
  entries: AdEntry[];
}

export interface SplitShare {
  listingId: Id;
  revenueInRange: number;
  spendCents: number;
  adRevenueCents: number;
  adOrders: number;
}

function emptyTotals(): AdTotals {
  return { spendCents: 0, adRevenueCents: 0, adOrders: 0, lines: [] };
}

/** Revenue of each Listing of the shop from Orders dated in [from, to], in listing order. */
export function listingRevenueInRange(model: EngineModel, shopId: Id, range: Period): { ids: Id[]; revenue: number[] } {
  // The model never changes after buildModel, so a range's result is kept (the same whole-shop entries are split on
  // every view). Callers only read the arrays.
  const key = `rev|${typeof shopId}:${String(shopId)}|${range.from}|${range.to}`;
  const hit = model.memo.get(key) as { ids: Id[]; revenue: number[] } | undefined;
  if (hit) return hit;
  const listings = model.listingsByShop.get(shopId) ?? [];
  const ids: Id[] = new Array(listings.length);
  const revenue: number[] = new Array(listings.length);
  const pos = new Map<Id, number>();
  for (let i = 0; i < listings.length; i++) {
    ids[i] = listings[i].id;
    revenue[i] = 0;
    pos.set(listings[i].id, i);
  }
  const sorted = model.ordersByShop.get(shopId) ?? [];
  for (let k = firstOnOrAfter(sorted, range.from); k < sorted.length && sorted[k].order.orderDate <= range.to; k++) {
    const items = sorted[k].items;
    for (let j = 0; j < items.length; j++) {
      const it = items[j];
      let p = pos.get(it.listingId);
      if (p === undefined) {
        p = ids.length;
        ids.push(it.listingId);
        revenue.push(0);
        pos.set(it.listingId, p);
      }
      revenue[p] += it.revenue;
    }
  }
  const res = { ids, revenue };
  model.memo.set(key, res);
  return res;
}

/** Whole-shop entries of a year view (200 on the 5k data set) + the pro-rated ones of a few other periods. */
const SPLITS_KEPT = 500;

/**
 * Split amounts over the shop's Listings by revenue in [from, to]; null when no Listing sold in the range.
 * Only Listings with revenue take part (zero weights get 0 anyway, and the leftover cents never go to them), and the
 * result is kept per model: the same whole-shop entry is split with the same amounts in every period that holds it.
 */
export function estimatedSplit(
  model: EngineModel,
  shopId: Id,
  from: IsoDate,
  to: IsoDate,
  spendCents: number,
  adRevenueCents: number,
  adOrders = 0,
): SplitShare[] | null {
  const memo = boundedMemo<SplitShare[] | null>(model, 'estimatedSplit', SPLITS_KEPT);
  const key = `${typeof shopId}:${String(shopId)}|${from}|${to}|${spendCents}|${adRevenueCents}|${adOrders}`;
  const cached = memo.get(key);
  if (cached !== undefined) return cached;
  const { ids, revenue } = listingRevenueInRange(model, shopId, { from, to });
  const pos: number[] = [];
  const weights: number[] = [];
  for (let i = 0; i < revenue.length; i++) {
    if (revenue[i] > 0) {
      pos.push(i);
      weights.push(revenue[i]);
    }
  }
  let out: SplitShare[] | null = null;
  if (pos.length > 0) {
    const sp = allocate(spendCents, weights);
    const ar = allocate(adRevenueCents, weights);
    const ao = allocate(adOrders, weights);
    out = new Array<SplitShare>(pos.length);
    for (let k = 0; k < pos.length; k++) {
      out[k] = { listingId: ids[pos[k]], revenueInRange: weights[k], spendCents: sp[k], adRevenueCents: ar[k], adOrders: ao[k] };
    }
  }
  memo.set(key, out);
  return out;
}

export function adsInPeriod(model: EngineModel, shopId: Id, period: Period): ShopAdsInPeriod {
  const byListing = new Map<Id, AdTotals>();
  const shopLevel = emptyTotals();
  const entries: AdEntry[] = [];
  let spend = 0;
  let adRev = 0;
  const add = (t: AdTotals, line: AdLine) => {
    t.spendCents += line.spendCents;
    t.adRevenueCents += line.adRevenueCents;
    t.adOrders += line.adOrders;
    t.lines.push(line);
  };
  const forListing = (id: Id) => {
    let t = byListing.get(id);
    if (!t) {
      t = emptyTotals();
      byListing.set(id, t);
    }
    return t;
  };

  for (const e of model.adEntriesByShop.get(shopId) ?? []) {
    const entryDays = daysInclusive(e.fromDate, e.toDate);
    const ov = overlapDays({ from: e.fromDate, to: e.toDate }, period);
    if (ov === 0 || entryDays === 0) continue;
    entries.push(e);
    const s = mulDivRound(e.spendCents, ov, entryDays);
    const r = mulDivRound(e.adRevenueCents, ov, entryDays);
    const n = mulDivRound(e.adOrders, ov, entryDays);
    spend += s;
    adRev += r;
    const base = { entry: e, overlapDays: ov, entryDays };
    if (e.listingId !== null) {
      add(forListing(e.listingId), { ...base, kind: 'listing', spendCents: s, adRevenueCents: r, adOrders: n });
      continue;
    }
    const split = estimatedSplit(model, shopId, e.fromDate, e.toDate, s, r, n);
    if (!split) {
      add(shopLevel, { ...base, kind: 'split', spendCents: s, adRevenueCents: r, adOrders: n });
      continue;
    }
    for (const sh of split) {
      // Plain literal, not `{ ...base }`: ~17k of these per year view on the 5k data set (spread is slow on Hermes).
      add(forListing(sh.listingId), {
        entry: e,
        overlapDays: ov,
        entryDays,
        kind: 'split',
        spendCents: sh.spendCents,
        adRevenueCents: sh.adRevenueCents,
        adOrders: sh.adOrders,
      });
    }
  }
  return { byListing, shopLevel, spendCents: spend, adRevenueCents: adRev, entries };
}

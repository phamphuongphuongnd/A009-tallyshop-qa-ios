/**
 * Matching and duplicate checks for an import (product.md §6, S-14b/c). Pure: the caller passes what the shop already
 * has (rows mapped from the DB) and gets back decisions; nothing is written here.
 */
import type { Id } from '../engine/types';
import { normalizeName } from './parse';
import type { CsvDepositRow, CsvItemsOrder, CsvOrderItem, CsvOrderRow } from './readers';

// ---------- Listings and Variations ----------

export interface ListingRef {
  id: Id;
  name: string;
  etsyListingId?: string | null;
  archivedAt?: string | null;
}

export interface VariationRef {
  id: Id;
  listingId: Id;
  name: string;
}

export type ListingMatch =
  | { by: 'etsyId'; listingId: Id }
  | { by: 'name'; listingId: Id }
  | { by: 'none' };

export interface ListingMatcher {
  match(item: Pick<CsvOrderItem, 'etsyListingId' | 'itemName'>): ListingMatch;
}

/** Listing ID = etsyListingId → same name (case and extra spaces ignored) → no match (asked at S-14c). */
export function buildListingMatcher(listings: readonly ListingRef[]): ListingMatcher {
  const byEtsy = new Map<string, Id>();
  const byName = new Map<string, Id>();
  // Active listings win over archived ones with the same name.
  const sorted = [...listings].sort((a, b) => Number(!!a.archivedAt) - Number(!!b.archivedAt));
  for (const l of sorted) {
    const e = l.etsyListingId?.trim();
    if (e && !byEtsy.has(e)) byEtsy.set(e, l.id);
    const n = normalizeName(l.name);
    if (!byName.has(n)) byName.set(n, l.id);
  }
  return {
    match(item) {
      const e = item.etsyListingId?.trim();
      if (e) {
        const id = byEtsy.get(e);
        if (id !== undefined) return { by: 'etsyId', listingId: id };
      }
      const id = byName.get(normalizeName(item.itemName));
      return id !== undefined ? { by: 'name', listingId: id } : { by: 'none' };
    },
  };
}

/** Variation of a Listing whose name equals the CSV value (case and spaces ignored); null → create a new one. */
export function matchVariation(listingId: Id, variationName: string | null, variations: readonly VariationRef[]): Id | null {
  if (!variationName) return null;
  const n = normalizeName(variationName);
  const v = variations.find((x) => x.listingId === listingId && normalizeName(x.name) === n);
  return v ? v.id : null;
}

export interface UnmatchedItemName {
  /** Item name as in the CSV (first spelling seen). */
  itemName: string;
  etsyListingId: string | null;
  /** Price of the first row seen, for "Create new listing". */
  priceCents: number;
  sku: string | null;
  variationNames: string[];
  orderCount: number;
}

/** S-14c: distinct item names no Listing matched, with what a new Listing would be created from. */
export function unmatchedItemNames(orders: readonly CsvItemsOrder[], matcher: ListingMatcher): UnmatchedItemName[] {
  const out = new Map<string, UnmatchedItemName & { orders: Set<string> }>();
  for (const o of orders) {
    for (const it of o.items) {
      if (matcher.match(it).by !== 'none') continue;
      const key = it.etsyListingId?.trim() || normalizeName(it.itemName);
      let u = out.get(key);
      if (!u) {
        u = {
          itemName: it.itemName,
          etsyListingId: it.etsyListingId,
          priceCents: it.unitPriceCents,
          sku: it.sku,
          variationNames: [],
          orderCount: 0,
          orders: new Set(),
        };
        out.set(key, u);
      }
      if (it.variationName && !u.variationNames.includes(it.variationName)) u.variationNames.push(it.variationName);
      u.orders.add(o.etsyOrderId);
    }
  }
  return [...out.values()].map(({ orders: set, ...u }) => ({ ...u, orderCount: set.size }));
}

// ---------- Orders: new / duplicate / updated / kept-user-edits ----------

/** What the app already has for an Order of this shop (mapped from the DB by the caller). */
export interface ExistingOrder {
  id: Id;
  etsyOrderId: string;
  editedByUser: boolean;
  shippingCents: number;
  shippingDiscountCents: number;
  salesTaxCents: number;
  procFeeActualCents: number | null;
  /** Σ refunds saved on the order. */
  refundCents: number;
  items: { qty: number; unitPriceCents: number; itemDiscountCents: number; etsyTransactionId?: string | null }[];
}

export type ImportStatus = 'new' | 'duplicate' | 'updated' | 'keptUserEdits';

export interface Classified<T> {
  row: T;
  status: ImportStatus | 'notInApp';
  existingId: Id | null;
  /** Fields that differ (for "updated" / "kept your edits"). */
  changes: string[];
}

function itemsKey(items: readonly { qty: number; unitPriceCents: number; itemDiscountCents: number }[]): string {
  return items
    .map((i) => `${i.qty}x${i.unitPriceCents}-${i.itemDiscountCents}`)
    .sort()
    .join('|');
}

function decide(existing: ExistingOrder, changes: string[]): ImportStatus {
  if (changes.length === 0) return 'duplicate';
  return existing.editedByUser ? 'keptUserEdits' : 'updated';
}

/** Order Items import: duplicate key is (shop, Order ID); the caller passes only this shop's orders. */
export function classifyItemsOrders(orders: readonly CsvItemsOrder[], existing: readonly ExistingOrder[]): Classified<CsvItemsOrder>[] {
  const byId = new Map(existing.map((e) => [e.etsyOrderId, e] as const));
  return orders.map((o) => {
    const e = byId.get(o.etsyOrderId);
    if (!e) return { row: o, status: 'new', existingId: null, changes: [] };
    const changes: string[] = [];
    if (e.shippingCents !== o.shippingCents) changes.push('shipping');
    if (e.shippingDiscountCents !== o.shippingDiscountCents) changes.push('shippingDiscount');
    if (e.salesTaxCents !== o.salesTaxCents) changes.push('salesTax');
    if (itemsKey(e.items) !== itemsKey(o.items)) changes.push('items');
    return { row: o, status: decide(e, changes), existingId: e.id, changes };
  });
}

/**
 * Orders import (sales tax, real processing fee, refund). An Order not in Tallyshop yet is "notInApp": the Orders file
 * has no items, so the Order Items file must be imported first.
 */
export function classifyOrderRows(rows: readonly CsvOrderRow[], existing: readonly ExistingOrder[]): Classified<CsvOrderRow>[] {
  const byId = new Map(existing.map((e) => [e.etsyOrderId, e] as const));
  return rows.map((r) => {
    const e = byId.get(r.etsyOrderId);
    if (!e) return { row: r, status: 'notInApp', existingId: null, changes: [] };
    const changes: string[] = [];
    if (r.procFeeActualCents !== null && e.procFeeActualCents !== r.procFeeActualCents) changes.push('procFee');
    if (r.refundCents !== e.refundCents && (r.refundCents > 0 || e.refundCents > 0)) changes.push('refund');
    if (r.salesTaxCents !== null && r.salesTaxCents !== e.salesTaxCents) changes.push('salesTax');
    return { row: r, status: decide(e, changes), existingId: e.id, changes };
  });
}

export interface ExistingDeposit {
  depositDate: string;
  amountCents: number;
}

/** Deposits: same date + amount as one already saved (or earlier in the file) → duplicate. */
export function classifyDeposits(rows: readonly CsvDepositRow[], existing: readonly ExistingDeposit[]): Classified<CsvDepositRow>[] {
  const seen = new Map<string, number>();
  for (const d of existing) {
    const k = `${d.depositDate}|${d.amountCents}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  return rows.map((r) => {
    const k = `${r.depositDate}|${r.amountCents}`;
    const n = seen.get(k) ?? 0;
    if (n > 0) {
      seen.set(k, n - 1);
      return { row: r, status: 'duplicate', existingId: null, changes: [] };
    }
    return { row: r, status: 'new', existingId: null, changes: [] };
  });
}

export interface ImportSummary {
  rows: number;
  new: number;
  duplicate: number;
  updated: number;
  keptUserEdits: number;
  notInApp: number;
  errorRows: number;
}

/** S-14b counts: "16 new orders · 4 already in Tallyshop (skipped) · 2 orders updated · 1 row can't be read". */
export function summarizeImport(rowCount: number, classified: readonly Classified<unknown>[], errorRows: number): ImportSummary {
  const s: ImportSummary = { rows: rowCount, new: 0, duplicate: 0, updated: 0, keptUserEdits: 0, notInApp: 0, errorRows };
  for (const c of classified) s[c.status]++;
  return s;
}

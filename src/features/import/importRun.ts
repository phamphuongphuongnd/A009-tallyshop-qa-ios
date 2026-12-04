/**
 * S-14c "Import" / S-14b "Continue": writes a previewed file to the database in ONE transaction (listings created at
 * S-14c, variations, orders or deposits, and the imports log row) — a failure leaves nothing half imported.
 * Buyer columns never reach here (1B drops them). Then S-14d's summary.
 */
import { normalizeName, type CsvItemsOrder, type CsvRowError } from '@/csv';
import { importDepositsCsv } from '@/db/repos/entries';
import { createListing, etsyListingIdTaken, findOrCreateVariation, getListing, updateListing } from '@/db/repos/listings';
import { importOrdersCsv, type CsvOrderInput, type OrderItemInput } from '@/db/repos/orders';
import type { ImportError } from '@/db/schema';
import type { AppDb } from '@/db/types';
import { t } from '@/i18n';

import { importTrace, nowMs, traced } from './perfTrace';
import { shopListingMatcher, unmatchedKey, type ImportPreview, type MatchChoice, type OrderItemsPreview, type OrdersPreview } from './importPreview';

export interface ImportResult {
  kind: ImportPreview['kind'];
  shopId: number;
  created: number;
  updated: number;
  /** Already in Tallyshop, nothing new. */
  skipped: number;
  keptEdits: number;
  /** Orders file rows whose order isn't in Tallyshop (import Order Items first). */
  notFound: number;
  /** Listings created at S-14c ("Needs unit cost"). */
  newListingIds: number[];
  importId: number;
  /** S-14d lines: "Imported 16 orders and 2 new listings." … */
  lines: string[];
  /** "2 listings need a unit cost" [Add costs]; null when none. */
  needCostText: string | null;
}

const toLog = (errors: readonly CsvRowError[]): ImportError[] => errors.map((e) => ({ row: e.rowNumber, message: e.message }));

const dbKind = { orderItems: 'order_items', orders: 'orders' } as const;

/** Listings for the S-14c choices (inside the import's transaction). Returns key → listing id, and the new ones. */
function resolveUnmatched(tx: AppDb, p: OrderItemsPreview, choices: Record<string, MatchChoice>) {
  const byKey = new Map<string, number>();
  const created: number[] = [];
  for (const u of p.unmatched) {
    const choice = choices[u.key] ?? { kind: 'create' };
    const etsyId = u.etsyListingId?.trim() || null;
    if (choice.kind === 'match') {
      const l = getListing(tx, choice.listingId);
      if (!l || l.shopId !== p.shopId) throw new Error('match_to_other_shop');
      // Remember the Etsy listing id: the next import matches by itself.
      if (etsyId && !l.etsyListingId && !etsyListingIdTaken(tx, p.shopId, etsyId, l.id)) updateListing(tx, l.id, { etsyListingId: etsyId });
      byKey.set(u.key, l.id);
      continue;
    }
    const listing = createListing(tx, {
      shopId: p.shopId,
      name: u.itemName,
      unitCostCents: null, // → "Needs unit cost"
      priceCents: u.priceCents,
      etsyListingId: etsyId && !etsyListingIdTaken(tx, p.shopId, etsyId) ? etsyId : null,
      sku: u.sku,
    });
    byKey.set(u.key, listing.id);
    created.push(listing.id);
  }
  return { byKey, created };
}

/** "Size:Large 16 oz" → variation "Large 16 oz" of the listing, created when missing (cost empty = listing's cost).
 * Looked up once per (listing, name) in a file: a 1,000-row file asks SQLite a few times, not once per row. */
function variationCache(tx: AppDb) {
  const ids = new Map<string, number>();
  return (listingId: number, name: string) => {
    const key = `${listingId}|${normalizeName(name)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = findOrCreateVariation(tx, listingId, name).variation.id;
      ids.set(key, id);
    }
    return id;
  };
}

function itemsOf(o: CsvItemsOrder, listingIdOf: (it: CsvItemsOrder['items'][number]) => number, variationIdOf: (listingId: number, name: string) => number): OrderItemInput[] {
  return o.items.map((it) => {
    const listingId = listingIdOf(it);
    const variationId = it.variationName ? variationIdOf(listingId, it.variationName) : null;
    return {
      listingId,
      variationId,
      qty: it.qty,
      unitPriceCents: it.unitPriceCents,
      itemDiscountCents: it.itemDiscountCents,
      etsyTransactionId: it.etsyTransactionId,
    };
  });
}

function runOrderItems(db: AppDb, p: OrderItemsPreview, choices: Record<string, MatchChoice>, at: string) {
  return db.transaction((tx) => {
    const t0 = nowMs();
    const { byKey, created } = resolveUnmatched(tx, p, choices);
    const matcher = shopListingMatcher(tx, p.shopId);
    const variationIdOf = variationCache(tx);
    // The seller's S-14c choice first, then Listing ID → name (1B).
    const listingIdOf = (it: CsvItemsOrder['items'][number]) => {
      const chosen = byKey.get(unmatchedKey(it));
      if (chosen !== undefined) return chosen;
      const m = matcher.match(it);
      if (m.by === 'none') throw new Error(`unmatched item ${it.itemName}`);
      return Number(m.listingId);
    };
    const orders: CsvOrderInput[] = p.classified.map(({ row: o, status }) => ({
      etsyOrderId: o.etsyOrderId,
      orderDate: o.orderDate,
      // Orders already in Tallyshop with the same lines keep their items (and their listings) as saved.
      items: status === 'new' || status === 'updated' ? itemsOf(o, listingIdOf, variationIdOf) : undefined,
      shippingCents: o.shippingCents,
      shippingDiscountCents: o.shippingDiscountCents,
      salesTaxCents: o.salesTaxCents,
    }));
    importTrace('write.items', { ms: nowMs() - t0, listings: created.length });
    // TODO(1A, perf): the main connection opens with enableChangeListener, so every row written (~1,500 for a 1,000-row
    // file) sends an event to JS. If `import.write` / `import.after` stay high on the A13, write on a second connection
    // with the listener off (as src/backup/native.ts does) and call markTablesChanged() once after the commit.
    const s = traced('write.db', () => importOrdersCsv(tx, { shopId: p.shopId, kind: dbKind.orderItems, fileName: p.fileName, rows: p.rowCount, orders, errors: toLog(p.errors), at }));
    return { ...s, newListingIds: created };
  });
}

// Seller fields (Offsite, label, note) never set edited_by_user (repos/orders), so later Orders files still bring real fees + refunds.
function runOrders(db: AppDb, p: OrdersPreview, at: string, today: string) {
  // The Orders file has no refund date: the refund is dated the day it is imported (S-13 can change it).
  const orders: CsvOrderInput[] = p.classified.map(({ row: r }) => ({
    etsyOrderId: r.etsyOrderId,
    orderDate: r.orderDate,
    salesTaxCents: r.salesTaxCents ?? undefined,
    procFeeActualCents: r.procFeeActualCents ?? undefined,
    refund: r.refundCents > 0 ? { amountCents: r.refundCents, refundDate: today } : undefined,
  }));
  const s = importOrdersCsv(db, { shopId: p.shopId, kind: dbKind.orders, fileName: p.fileName, rows: p.rowCount, orders, errors: toLog(p.errors), at });
  return { ...s, newListingIds: [] as number[] };
}

function doneLines(kind: ImportPreview['kind'], r: Omit<ImportResult, 'lines' | 'needCostText'>): string[] {
  const out: string[] = [];
  const what = kind === 'deposits' ? t('orders:s14d.deposits', { count: r.created }) : t('orders:s14d.orders', { count: r.created });
  const nl = r.newListingIds.length;
  if (r.created > 0 || kind !== 'orders') {
    out.push(nl > 0 ? t('orders:s14d.importedAnd', { what, listings: t('orders:s14d.listings', { count: nl }) }) : t('orders:s14d.imported', { what }));
  }
  if (r.updated > 0) out.push(t('orders:s14d.updated', { count: r.updated }));
  if (r.keptEdits > 0) out.push(t('orders:s14d.keptEdits', { count: r.keptEdits }));
  if (r.skipped > 0) out.push(t('orders:s14d.skipped', { count: r.skipped }));
  if (r.notFound > 0) out.push(t('orders:s14b.notInApp', { count: r.notFound }));
  return out;
}

/**
 * Writes the previewed file. `at` = local timestamp of the import (log + "Imported from Etsy CSV Nov 30"); `today` =
 * local date (refund date of Orders-file refunds). Throws on a database failure (nothing written): the screen shows
 * "Nothing was imported — …".
 */
export function runImport(db: AppDb, p: ImportPreview, o: { choices?: Record<string, MatchChoice>; at: string; today: string }): ImportResult {
  let base: Omit<ImportResult, 'lines' | 'needCostText'>;
  if (p.kind === 'deposits') {
    const s = importDepositsCsv(db, {
      shopId: p.shopId,
      fileName: p.fileName,
      rows: p.rowCount,
      deposits: p.classified.map(({ row }) => ({ depositDate: row.depositDate, amountCents: row.amountCents })),
      errors: toLog(p.errors),
      at: o.at,
    });
    base = { kind: p.kind, shopId: p.shopId, created: s.created, updated: 0, skipped: s.skipped, keptEdits: 0, notFound: 0, newListingIds: [], importId: s.importId };
  } else {
    const s = p.kind === 'orderItems' ? runOrderItems(db, p, o.choices ?? {}, o.at) : runOrders(db, p, o.at, o.today);
    // 1C reports every order the seller edited as "kept your edits", even when the file brings nothing new for it;
    // S-14d says so only for the ones the preview found changed (the others were "already in Tallyshop").
    const kept = Math.min(s.keptEdits, p.summary.keptUserEdits);
    base = {
      kind: p.kind,
      shopId: p.shopId,
      created: s.created,
      updated: s.updated,
      skipped: s.skipped + (s.keptEdits - kept),
      keptEdits: kept,
      notFound: s.notFound,
      newListingIds: s.newListingIds,
      importId: s.importId,
    };
  }
  const nl = base.newListingIds.length;
  return { ...base, lines: doneLines(p.kind, base), needCostText: nl > 0 ? t('orders:s14d.needCost', { count: nl }) : null };
}

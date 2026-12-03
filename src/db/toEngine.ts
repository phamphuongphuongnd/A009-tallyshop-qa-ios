/**
 * DB → engine: plain objects in the engine's input types (`EngineData`, flat tables like the DB). Raw SQL, one query
 * per table, rows read as arrays (`db.values`): expo-sqlite hands them over without building one JS object per row on
 * the native side (`executeForRawResultSync`) and Drizzle skips its per-row result mapper (fact rn-perf-android-measure;
 * B-11 / B-12); then each table is read as ONE JSON text (`rows()` below, B-35) so a table is a single bridge crossing. Each loader turns a row into the engine object with a literal (a fixed shape in Hermes). The column
 * order of each SELECT must match its mapper. Booleans come back from SQLite as 0/1 and are turned into true / false.
 */
import { sql, type SQL } from 'drizzle-orm';

import type { EngineData, Overhead } from '@/engine/types';

import type { AppDb } from './types';

export type { EngineData } from '@/engine/types';

export interface LoadOptions {
  /** Shops to load (All shops = every id). Omitted = every shop, archived included. */
  shopIds?: number[];
  /**
   * Repeating overheads are expanded into one row per month up to this month ('YYYY-MM', usually the later of the
   * period's last month and this month) — the engine counts each overhead row in its own month only.
   */
  throughMonth: string;
  /** Test / benchmark switch: 'rows' reads value by value (the old path); default one JSON text per table. */
  read?: 'json' | 'rows';
}

type Row = unknown[];
const raw = (db: AppDb, q: SQL): Row[] => db.values<Row>(q) as Row[];

/** Splits a SELECT list at top-level commas ("COALESCE(a, 0), b" → 2 expressions). */
function splitCols(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of list) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** Rows of one table in column order. `list` = SELECT list, `from` = FROM … WHERE … ORDER BY …. */
function rows(db: AppDb, f: Filter, list: string, from: SQL): Row[] {
  const cols = splitCols(list).map((c, i) => `${c} AS c${i}`);
  const inner = sql`SELECT ${sql.raw(cols.join(', '))} ${from}`;
  if (f.read !== 'rows') {
    // ONE statement, ONE string across the native bridge (B-35: a value-by-value read cost 730 ms at 5,000 orders on an
    // A13). Integers and text round-trip exactly through JSON (the schema has no REAL / BLOB columns); a SQLite
    // without JSON, or any hiccup, falls back to reading the rows.
    try {
      const names = cols.map((_, i) => `c${i}`).join(',');
      const json = db.values<[unknown]>(sql`SELECT json_group_array(json_array(${sql.raw(names)})) FROM (${inner})`)[0]?.[0];
      if (typeof json === 'string') return JSON.parse(json) as Row[];
    } catch {
      // fall through
    }
  }
  return raw(db, inner);
}
const num = (v: unknown) => v as number;
const str = (v: unknown) => v as string;
const strOrNull = (v: unknown) => v as string | null;
const numOrNull = (v: unknown) => v as number | null;
const flag = (v: unknown) => v === 1 || v === true;

/** Next month of 'YYYY-MM'. */
export function nextMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
}

/** Engine id of an overhead row → its DB id ("7" and "7@2026-12" both → 7). */
export const overheadDbId = (engineId: string | number) => Number(String(engineId).split('@')[0]);

type Filter = { ids: number[] | undefined; inShops: (col: SQL) => SQL; throughMonth: string; read?: 'json' | 'rows' };

/**
 * One loader per engine table (exported for the benchmark). Not loaded: free text and ids the engine and its screens
 * never read from the model (order note / source / edited flag, Etsy transaction id, listing SKU / Etsy listing id; each column costs ~2.5 ms per 20,000 rows) — screens that need them
 * read the row through the repositories. Orders are not sorted here: `buildModel` sorts them itself.
 */
export const ENGINE_LOADERS: { [K in keyof EngineData]: (db: AppDb, f: Filter) => EngineData[K] } = {
  shops: (db, f) =>
    rows(db, f, 'id, name, offsite_bp, offsite_opted_out, labor_on, labor_rate_cents, track_from, opening_balance_cents, archived_at', sql`FROM shops WHERE ${f.inShops(sql`id`)} ORDER BY sort, id`).map((r) => ({
      id: num(r[0]),
      name: str(r[1]),
      offsiteBp: num(r[2]),
      offsiteOptedOut: flag(r[3]),
      laborOn: flag(r[4]),
      laborRateCents: num(r[5]),
      trackFrom: strOrNull(r[6]),
      openingBalanceCents: num(r[7]),
      archivedAt: strOrNull(r[8]),
    })),

  feeSchedules: (db, f) =>
    rows(db, f, 'id, shop_id, effective_from, txn_bp, proc_bp, proc_fixed_cents, renewal_cents, renewal_on, offsite_bp, offsite_cap_cents, refund_txn, refund_proc, refund_offsite, label', sql`FROM fee_schedules WHERE ${f.inShops(sql`shop_id`)} ORDER BY shop_id, effective_from IS NOT NULL, effective_from`).map((r) => ({
      id: num(r[0]),
      shopId: num(r[1]),
      effectiveFrom: strOrNull(r[2]),
      txnBp: num(r[3]),
      procBp: num(r[4]),
      procFixedCents: num(r[5]),
      renewalCents: num(r[6]),
      renewalOn: flag(r[7]),
      offsiteBp: num(r[8]),
      offsiteCapCents: num(r[9]),
      refundTxn: flag(r[10]),
      refundProc: flag(r[11]),
      refundOffsite: flag(r[12]),
      label: str(r[13]),
    })),

  listings: (db, f) =>
    rows(db, f, 'id, shop_id, name, price_cents, default_label_cents, COALESCE(labor_minutes, 0), needs_cost, archived_at', sql`FROM listings WHERE ${f.inShops(sql`shop_id`)} ORDER BY id`).map((r) => ({
      id: num(r[0]),
      shopId: num(r[1]),
      name: str(r[2]),
      priceCents: num(r[3]),
      defaultLabelCents: num(r[4]),
      laborMinutes: num(r[5]),
      needsCost: flag(r[6]),
      archivedAt: strOrNull(r[7]),
    })),

  variations: (db, f) =>
    rows(db, f, 'v.id, v.listing_id, v.name, v.hidden', sql`FROM variations v JOIN listings l ON l.id = v.listing_id WHERE ${f.inShops(sql`l.shop_id`)} ORDER BY v.listing_id, v.sort, v.id`).map((r) => ({ id: num(r[0]), listingId: num(r[1]), name: str(r[2]), hidden: flag(r[3]) })),

  unitCosts: (db, f) =>
    rows(db, f, 'u.id, u.listing_id, u.variation_id, u.effective_from, u.cost_cents', sql`FROM unit_costs u JOIN listings l ON l.id = u.listing_id WHERE ${f.inShops(sql`l.shop_id`)}
          ORDER BY u.listing_id, u.variation_id, u.effective_from IS NOT NULL, u.effective_from`).map((r) => ({ id: num(r[0]), listingId: num(r[1]), variationId: numOrNull(r[2]), effectiveFrom: strOrNull(r[3]), costCents: num(r[4]) })),

  orders: (db, f) =>
    rows(db, f, 'id, shop_id, etsy_order_id, order_date, shipping_cents, shipping_discount_cents, coupon_cents, gift_wrap_cents, sales_tax_cents, offsite, label_cents, label_on_etsy, proc_fee_actual_cents', sql`FROM orders WHERE ${f.inShops(sql`shop_id`)}`).map((r) => ({
      id: num(r[0]),
      shopId: num(r[1]),
      etsyOrderId: strOrNull(r[2]),
      orderDate: str(r[3]),
      shippingCents: num(r[4]),
      shippingDiscountCents: num(r[5]),
      couponCents: num(r[6]),
      giftWrapCents: num(r[7]),
      salesTaxCents: num(r[8]),
      offsite: flag(r[9]),
      labelCents: numOrNull(r[10]),
      labelOnEtsy: flag(r[11]),
      procFeeActualCents: numOrNull(r[12]),
    })),

  orderItems: (db, f) =>
    rows(
      db,
      f,
      'i.id, i.order_id, i.listing_id, i.variation_id, i.qty, i.unit_price_cents, i.item_discount_cents',
      // rowid order = insertion order, so an order's items keep their order with no sort step; all shops: no filter at
      // all (a join + ORDER BY order_id cost 40 % more with 20,000 orders).
      f.ids
        ? sql`FROM order_items i WHERE EXISTS (SELECT 1 FROM orders o WHERE o.id = i.order_id AND ${f.inShops(sql`o.shop_id`)}) ORDER BY i.id`
        : sql`FROM order_items i ORDER BY i.id`,
    ).map((r) => ({
      id: num(r[0]),
      orderId: num(r[1]),
      listingId: num(r[2]),
      variationId: numOrNull(r[3]),
      qty: num(r[4]),
      unitPriceCents: num(r[5]),
      itemDiscountCents: num(r[6]),
    })),

  refunds: (db, f) =>
    rows(db, f, 'r.id, r.order_id, r.refund_date, r.amount_cents, r.restockable, r.return_label_cents, r.return_label_on_etsy', sql`FROM refunds r JOIN orders o ON o.id = r.order_id WHERE ${f.inShops(sql`o.shop_id`)} ORDER BY r.order_id`).map((r) => ({
      id: num(r[0]),
      orderId: num(r[1]),
      refundDate: str(r[2]),
      amountCents: num(r[3]),
      restockable: flag(r[4]),
      returnLabelCents: num(r[5]),
      returnLabelOnEtsy: flag(r[6]),
    })),

  adEntries: (db, f) =>
    rows(db, f, 'id, shop_id, listing_id, from_date, to_date, spend_cents, ad_revenue_cents, ad_orders', sql`FROM ad_entries WHERE ${f.inShops(sql`shop_id`)} ORDER BY from_date, id`).map((r) => ({
      id: num(r[0]),
      shopId: num(r[1]),
      listingId: numOrNull(r[2]),
      fromDate: str(r[3]),
      toDate: str(r[4]),
      spendCents: num(r[5]),
      adRevenueCents: num(r[6]),
      adOrders: num(r[7]),
    })),

  overheads: (db, f) => {
    const out: Overhead[] = [];
    for (const r of rows(db, f, 'id, shop_id, month, name, amount_cents, repeats, end_month, charged_by_etsy', sql`FROM overheads WHERE ${f.inShops(sql`shop_id`)} ORDER BY month, id`)) {
      const id = num(r[0]);
      const base: Overhead = { id: String(id), shopId: num(r[1]), month: str(r[2]), name: str(r[3]), amountCents: num(r[4]), repeats: flag(r[5]), chargedByEtsy: flag(r[7]) };
      out.push(base);
      if (!base.repeats) continue;
      // end_month = last month a repeating overhead counts (null = still repeating).
      const endMonth = strOrNull(r[6]);
      const last = endMonth && endMonth < f.throughMonth ? endMonth : f.throughMonth;
      for (let m = nextMonth(base.month); m <= last; m = nextMonth(m)) out.push({ ...base, id: `${id}@${m}`, month: m });
    }
    out.sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0)); // stable: same month keeps row order
    return out;
  },

  deposits: (db, f) =>
    rows(db, f, 'id, shop_id, deposit_date, amount_cents, note, source', sql`FROM deposits WHERE ${f.inShops(sql`shop_id`)} ORDER BY deposit_date, id`).map((r) => ({ id: num(r[0]), shopId: num(r[1]), depositDate: str(r[2]), amountCents: num(r[3]), note: strOrNull(r[4]), source: str(r[5]) as 'manual' | 'csv' })),
};

/** The shop filter + overhead horizon every loader uses. */
export function engineFilter(shopIds: number[] | undefined, throughMonth: string, read?: 'json' | 'rows'): Filter {
  return {
    ids: shopIds,
    inShops: (col: SQL) => (shopIds ? sql`${col} IN (${sql.join(shopIds.map((i) => sql`${i}`), sql`, `)})` : sql`1`),
    throughMonth,
    read,
  };
}

export function loadEngineData(db: AppDb, opts: LoadOptions): EngineData {
  const ids = opts.shopIds;
  if (ids && ids.length === 0) {
    return { shops: [], feeSchedules: [], listings: [], variations: [], unitCosts: [], orders: [], orderItems: [], refunds: [], adEntries: [], overheads: [], deposits: [] };
  }
  const f = engineFilter(ids, opts.throughMonth, opts.read);
  const out = {} as Record<keyof EngineData, unknown>;
  for (const k of Object.keys(ENGINE_LOADERS) as (keyof EngineData)[]) out[k] = ENGINE_LOADERS[k](db, f);
  return out as EngineData;
}

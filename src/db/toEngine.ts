/**
 * DB → engine: plain objects in the engine's input types (`EngineData`, flat tables like the DB). Raw SQL with camelCase
 * aliases, one query per table — Drizzle's row mapping was the slow part on a Galaxy A13 (fact rn-perf-android-measure).
 * Booleans come back from SQLite as 0/1 and are turned into true/false here.
 */
import { sql, type SQL } from 'drizzle-orm';

import type { AppDb } from './types';
import type { AdEntry, Deposit, EngineData, FeeSchedule, Listing, Order, OrderItem, Overhead, Refund, Shop, UnitCost, Variation } from '@/engine/types';

export type { EngineData } from '@/engine/types';

export interface LoadOptions {
  /** Shops to load (All shops = every id). Omitted = every shop, archived included. */
  shopIds?: number[];
  /**
   * Repeating overheads are expanded into one row per month up to this month ('YYYY-MM', usually the later of the
   * period's last month and this month) — the engine counts each overhead row in its own month only.
   */
  throughMonth: string;
}

type Raw<T> = { [K in keyof T]: T[K] extends boolean ? number | boolean : T[K] extends boolean | undefined ? number | boolean | undefined : T[K] };

const rows = <T>(db: AppDb, q: SQL): Raw<T>[] => db.all<Raw<T>>(q);
const bools = <T extends object>(r: T, keys: readonly string[]): T => {
  const o = r as Record<string, unknown>;
  for (const k of keys) o[k] = !!o[k];
  return r;
};

/** Next month of 'YYYY-MM'. */
export function nextMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
}

/** Engine id of an overhead row → its DB id ("7" and "7@2026-12" both → 7). */
export const overheadDbId = (engineId: string | number) => Number(String(engineId).split('@')[0]);

export function loadEngineData(db: AppDb, opts: LoadOptions): EngineData {
  const ids = opts.shopIds;
  if (ids && ids.length === 0) {
    return { shops: [], feeSchedules: [], listings: [], variations: [], unitCosts: [], orders: [], orderItems: [], refunds: [], adEntries: [], overheads: [], deposits: [] };
  }
  const inShops = (col: SQL) => (ids ? sql`${col} IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})` : sql`1`);

  const shops = rows<Shop>(
    db,
    sql`SELECT id, name, offsite_bp AS offsiteBp, offsite_opted_out AS offsiteOptedOut, labor_on AS laborOn,
        labor_rate_cents AS laborRateCents, track_from AS trackFrom, opening_balance_cents AS openingBalanceCents,
        archived_at AS archivedAt
        FROM shops WHERE ${inShops(sql`id`)} ORDER BY sort, id`,
  ).map((r) => bools(r, ['offsiteOptedOut', 'laborOn']) as Shop);

  const feeSchedules = rows<FeeSchedule>(
    db,
    sql`SELECT id, shop_id AS shopId, effective_from AS effectiveFrom, txn_bp AS txnBp, proc_bp AS procBp,
        proc_fixed_cents AS procFixedCents, renewal_cents AS renewalCents, renewal_on AS renewalOn, offsite_bp AS offsiteBp,
        offsite_cap_cents AS offsiteCapCents, refund_txn AS refundTxn, refund_proc AS refundProc,
        refund_offsite AS refundOffsite, label
        FROM fee_schedules WHERE ${inShops(sql`shop_id`)} ORDER BY shop_id, effective_from IS NOT NULL, effective_from`,
  ).map((r) => bools(r, ['renewalOn', 'refundTxn', 'refundProc', 'refundOffsite']) as FeeSchedule);

  const listings = rows<Listing>(
    db,
    sql`SELECT id, shop_id AS shopId, name, etsy_listing_id AS etsyListingId, sku, price_cents AS priceCents,
        default_label_cents AS defaultLabelCents, COALESCE(labor_minutes, 0) AS laborMinutes, needs_cost AS needsCost,
        archived_at AS archivedAt
        FROM listings WHERE ${inShops(sql`shop_id`)} ORDER BY id`,
  ).map((r) => bools(r, ['needsCost']) as Listing);

  const variations = rows<Variation>(
    db,
    sql`SELECT v.id, v.listing_id AS listingId, v.name, v.hidden
        FROM variations v JOIN listings l ON l.id = v.listing_id WHERE ${inShops(sql`l.shop_id`)} ORDER BY v.listing_id, v.sort, v.id`,
  ).map((r) => bools(r, ['hidden']) as Variation);

  const unitCosts = rows<UnitCost>(
    db,
    sql`SELECT u.id, u.listing_id AS listingId, u.variation_id AS variationId, u.effective_from AS effectiveFrom,
        u.cost_cents AS costCents
        FROM unit_costs u JOIN listings l ON l.id = u.listing_id WHERE ${inShops(sql`l.shop_id`)}
        ORDER BY u.listing_id, u.variation_id, u.effective_from IS NOT NULL, u.effective_from`,
  ) as UnitCost[];

  const orders = rows<Order>(
    db,
    sql`SELECT id, shop_id AS shopId, etsy_order_id AS etsyOrderId, order_date AS orderDate, shipping_cents AS shippingCents,
        shipping_discount_cents AS shippingDiscountCents, coupon_cents AS couponCents, gift_wrap_cents AS giftWrapCents,
        sales_tax_cents AS salesTaxCents, offsite, label_cents AS labelCents, label_on_etsy AS labelOnEtsy,
        proc_fee_actual_cents AS procFeeActualCents, source, edited_by_user AS editedByUser, note
        FROM orders WHERE ${inShops(sql`shop_id`)} ORDER BY order_date, id`,
  ).map((r) => bools(r, ['offsite', 'labelOnEtsy', 'editedByUser']) as Order);

  const orderItems = rows<OrderItem>(
    db,
    sql`SELECT i.id, i.order_id AS orderId, i.listing_id AS listingId, i.variation_id AS variationId, i.qty,
        i.unit_price_cents AS unitPriceCents, i.item_discount_cents AS itemDiscountCents, i.etsy_transaction_id AS etsyTransactionId
        FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${inShops(sql`o.shop_id`)} ORDER BY i.order_id, i.id`,
  ) as OrderItem[];

  const refunds = rows<Refund>(
    db,
    sql`SELECT r.id, r.order_id AS orderId, r.refund_date AS refundDate, r.amount_cents AS amountCents, r.restockable,
        r.return_label_cents AS returnLabelCents, r.return_label_on_etsy AS returnLabelOnEtsy
        FROM refunds r JOIN orders o ON o.id = r.order_id WHERE ${inShops(sql`o.shop_id`)} ORDER BY r.order_id`,
  ).map((r) => bools(r, ['restockable', 'returnLabelOnEtsy']) as Refund);

  const adEntries = rows<AdEntry>(
    db,
    sql`SELECT id, shop_id AS shopId, listing_id AS listingId, from_date AS fromDate, to_date AS toDate, spend_cents AS spendCents,
        ad_revenue_cents AS adRevenueCents, ad_orders AS adOrders
        FROM ad_entries WHERE ${inShops(sql`shop_id`)} ORDER BY from_date, id`,
  ) as AdEntry[];

  const overheads: Overhead[] = [];
  for (const r of rows<Overhead & { endMonth: string | null; id: number }>(
    db,
    sql`SELECT id, shop_id AS shopId, month, name, amount_cents AS amountCents, repeats, end_month AS endMonth,
        charged_by_etsy AS chargedByEtsy
        FROM overheads WHERE ${inShops(sql`shop_id`)} ORDER BY month, id`,
  )) {
    const base: Overhead = { id: String(r.id), shopId: r.shopId, month: r.month, name: r.name, amountCents: r.amountCents, repeats: !!r.repeats, chargedByEtsy: !!r.chargedByEtsy };
    overheads.push(base);
    if (!r.repeats) continue;
    const last = r.endMonth && r.endMonth < opts.throughMonth ? r.endMonth : opts.throughMonth;
    for (let m = nextMonth(r.month); m <= last; m = nextMonth(m)) overheads.push({ ...base, id: `${r.id}@${m}`, month: m });
  }
  overheads.sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0)); // stable: same month keeps row order

  const deposits = rows<Deposit>(
    db,
    sql`SELECT id, shop_id AS shopId, deposit_date AS depositDate, amount_cents AS amountCents, note, source
        FROM deposits WHERE ${inShops(sql`shop_id`)} ORDER BY deposit_date, id`,
  ) as Deposit[];

  return { shops, feeSchedules, listings, variations, unitCosts, orders, orderItems, refunds, adEntries, overheads, deposits };
}

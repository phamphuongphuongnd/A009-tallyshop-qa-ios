import { and, desc, eq, gte, inArray, lte, ne } from 'drizzle-orm';

import { imports, orderItems, orders, refunds, type ImportError } from '../schema';
import { RepoError, type AppDb, type Order, type OrderItem, type Refund } from '../types';

export interface OrderItemInput {
  listingId: number;
  variationId?: number | null;
  qty: number;
  unitPriceCents: number;
  itemDiscountCents?: number;
  etsyTransactionId?: string | null;
}

/** S-11 fields. Money in cents; `labelCents` null = default label ("est."). */
export interface OrderInput {
  shopId: number;
  etsyOrderId?: string | null;
  orderDate: string;
  items: OrderItemInput[];
  shippingCents?: number;
  shippingDiscountCents?: number;
  couponCents?: number;
  giftWrapCents?: number;
  salesTaxCents?: number;
  offsite?: boolean;
  labelCents?: number | null;
  labelOnEtsy?: boolean;
  procFeeActualCents?: number | null;
  note?: string | null;
  source?: 'manual' | 'csv';
  importedAt?: string | null;
}

/** S-13 fields. A partial refund is never restockable. */
export interface RefundInput {
  refundDate: string;
  full: boolean;
  amountCents: number;
  restockable?: boolean;
  returnLabelCents?: number;
  returnLabelOnEtsy?: boolean;
}

export interface OrderFull {
  order: Order;
  items: OrderItem[];
  refund: Refund | null;
}

const itemRow = (orderId: number, it: OrderItemInput) => ({
  orderId,
  listingId: it.listingId,
  variationId: it.variationId ?? null,
  qty: it.qty,
  unitPriceCents: it.unitPriceCents,
  itemDiscountCents: it.itemDiscountCents ?? 0,
  etsyTransactionId: it.etsyTransactionId ?? null,
});

const refundRow = (orderId: number, r: RefundInput) => ({
  orderId,
  refundDate: r.refundDate,
  full: r.full,
  amountCents: r.amountCents,
  restockable: r.full && !!r.restockable,
  returnLabelCents: r.returnLabelCents ?? 0,
  returnLabelOnEtsy: !!r.returnLabelOnEtsy,
});

export function findOrderByEtsyId(db: AppDb, shopId: number, etsyOrderId: string): Order | undefined {
  return db
    .select()
    .from(orders)
    .where(and(eq(orders.shopId, shopId), eq(orders.etsyOrderId, etsyOrderId)))
    .get();
}

function checkOrder(db: AppDb, input: OrderInput, exceptId?: number) {
  if (input.items.length === 0) throw new RepoError('order_needs_items');
  if (input.etsyOrderId) {
    const conds = [eq(orders.shopId, input.shopId), eq(orders.etsyOrderId, input.etsyOrderId)];
    if (exceptId !== undefined) conds.push(ne(orders.id, exceptId));
    const clash = db.select({ id: orders.id }).from(orders).where(and(...conds)).get();
    // S-11 "Order #3416 is already in Tallyshop." [Open it] → detail = that order's id.
    if (clash) throw new RepoError('etsy_order_id_taken', clash.id);
  }
}

type OrderFields = Omit<OrderInput, 'items'>;

function orderFields(input: OrderInput): OrderFields {
  const { items: _items, ...fields } = input;
  return fields;
}

/** S-11 Save order: order + items (+ refund) in one transaction. */
export function createOrder(db: AppDb, input: OrderInput, refund?: RefundInput | null): Order {
  checkOrder(db, input);
  return db.transaction((tx) => {
    const order = tx.insert(orders).values(orderFields(input)).returning().get();
    tx.insert(orderItems).values(input.items.map((it) => itemRow(order.id, it))).run();
    if (refund) tx.insert(refunds).values(refundRow(order.id, refund)).run();
    return order;
  });
}

/**
 * Fields an Etsy CSV brings (PLAN "Quyết định khi ghép Phase 2 logic"): changing one by hand marks the order "edited by
 * you" and a later CSV keeps the seller's version. The seller's own fields (Offsite flag, label, label bought on Etsy,
 * note) are not in any Etsy CSV: editing them leaves the flag alone, so later files still bring real fees and refunds.
 */
const CSV_SCALARS = ['etsyOrderId', 'orderDate', 'shippingCents', 'shippingDiscountCents', 'couponCents', 'giftWrapCents', 'salesTaxCents'] as const;

function csvFieldsChanged(db: AppDb, id: number, input: OrderInput): boolean {
  const cur = db.select().from(orders).where(eq(orders.id, id)).get();
  if (!cur) return true;
  for (const k of CSV_SCALARS) {
    const next = input[k] ?? (k === 'etsyOrderId' ? null : 0);
    if (next !== cur[k]) return true;
  }
  if (input.procFeeActualCents !== undefined && input.procFeeActualCents !== cur.procFeeActualCents) return true;
  const items = db.select().from(orderItems).where(eq(orderItems.orderId, id)).all();
  return !sameItems(input.items, items);
}

/** S-11 edit: fields + items replaced. A change to a CSV field marks the order as edited by hand (a later CSV keeps it). */
export function updateOrder(db: AppDb, id: number, input: OrderInput): void {
  checkOrder(db, input, id);
  const csvEdit = csvFieldsChanged(db, id, input);
  db.transaction((tx) => {
    const { source: _s, importedAt: _a, ...fields } = orderFields(input);
    tx.update(orders)
      .set(csvEdit ? { ...fields, editedByUser: true } : fields)
      .where(eq(orders.id, id))
      .run();
    tx.delete(orderItems).where(eq(orderItems.orderId, id)).run();
    tx.insert(orderItems).values(input.items.map((it) => itemRow(id, it))).run();
    // A full refund returns the whole Revenue: follow the edit (the engine reads `amountCents` only).
    tx.update(refunds)
      .set({ amountCents: orderRevenueCents(input) })
      .where(and(eq(refunds.orderId, id), eq(refunds.full, true)))
      .run();
  });
}

/** §3.3 Revenue = Σ(price × qty − item discount) − coupon + shipping − shipping discount + gift wrap. */
export function orderRevenueCents(o: Pick<OrderInput, 'items' | 'couponCents' | 'shippingCents' | 'shippingDiscountCents' | 'giftWrapCents'>): number {
  const items = o.items.reduce((s, it) => s + it.unitPriceCents * it.qty - (it.itemDiscountCents ?? 0), 0);
  return items - (o.couponCents ?? 0) + (o.shippingCents ?? 0) - (o.shippingDiscountCents ?? 0) + (o.giftWrapCents ?? 0);
}

export function getOrderFull(db: AppDb, id: number): OrderFull | undefined {
  const order = db.select().from(orders).where(eq(orders.id, id)).get();
  if (!order) return undefined;
  return {
    order,
    items: db.select().from(orderItems).where(eq(orderItems.orderId, id)).orderBy(orderItems.id).all(),
    refund: db.select().from(refunds).where(eq(refunds.orderId, id)).get() ?? null,
  };
}

export interface OrderFilter {
  shopIds?: number[];
  from?: string;
  to?: string;
}

/** Orders with items and refund, newest first (S-10 groups by day). Three queries, whatever the count. */
export function listOrdersFull(db: AppDb, f: OrderFilter = {}): OrderFull[] {
  const conds = [];
  if (f.shopIds) conds.push(inArray(orders.shopId, f.shopIds));
  if (f.from) conds.push(gte(orders.orderDate, f.from));
  if (f.to) conds.push(lte(orders.orderDate, f.to));
  const list = db
    .select()
    .from(orders)
    .where(and(...conds))
    .orderBy(desc(orders.orderDate), desc(orders.id))
    .all();
  if (list.length === 0) return [];
  const ids = db.select({ id: orders.id }).from(orders).where(and(...conds));
  const byOrder = new Map<number, OrderFull>(list.map((o) => [o.id, { order: o, items: [], refund: null }]));
  for (const it of db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(orderItems.id).all()) byOrder.get(it.orderId)?.items.push(it);
  for (const r of db.select().from(refunds).where(inArray(refunds.orderId, ids)).all()) {
    const o = byOrder.get(r.orderId);
    if (o) o.refund = r;
  }
  return [...byOrder.values()];
}

/** S-12 "Delete order". Returns what was deleted, for Undo (`restoreOrder`). */
export function deleteOrder(db: AppDb, id: number): OrderFull | undefined {
  const full = getOrderFull(db, id);
  if (full) db.delete(orders).where(eq(orders.id, id)).run(); // items + refund cascade
  return full;
}

/** Undo of `deleteOrder`: the same rows with the same ids. */
export function restoreOrder(db: AppDb, full: OrderFull): void {
  db.transaction((tx) => {
    tx.insert(orders).values(full.order).run();
    if (full.items.length) tx.insert(orderItems).values(full.items).run();
    if (full.refund) tx.insert(refunds).values(full.refund).run();
  });
}

/** S-13 Save refund (one per order: replaces the existing one). */
export function setRefund(db: AppDb, orderId: number, r: RefundInput): Refund {
  const row = refundRow(orderId, r);
  return db
    .insert(refunds)
    .values(row)
    .onConflictDoUpdate({ target: refunds.orderId, set: row })
    .returning()
    .get();
}

/** S-12 "Remove refund". */
export function removeRefund(db: AppDb, orderId: number): void {
  db.delete(refunds).where(eq(refunds.orderId, orderId)).run();
}

// ---------------- CSV import (§6 "Chống trùng") ----------------

/**
 * One order as read from an Etsy CSV (1B `src/csv` → after S-14c matching, listings are ids). Fields a file doesn't
 * carry are left undefined: Order Items gives `items` + shipping / tax / discounts, Orders gives tax, real processing
 * fee and a partial refund (Order Total − Adjusted Order Total).
 */
export interface CsvOrderInput {
  etsyOrderId: string;
  orderDate: string;
  items?: OrderItemInput[];
  shippingCents?: number;
  shippingDiscountCents?: number;
  couponCents?: number;
  giftWrapCents?: number;
  salesTaxCents?: number;
  procFeeActualCents?: number | null;
  /** Partial refund from the Orders CSV. */
  refund?: { amountCents: number; refundDate: string } | null;
}

/**
 * created — new order · skipped — already in Tallyshop, nothing new · updated — new data (refund, real fee, items) ·
 * kept_edits — the seller edited it by hand, left as it is · not_found — Orders / no-items row for an order Tallyshop
 * doesn't have (import Order Items first).
 */
export type CsvUpsertResult = 'created' | 'skipped' | 'updated' | 'kept_edits' | 'not_found';

const SCALARS = ['shippingCents', 'shippingDiscountCents', 'couponCents', 'giftWrapCents', 'salesTaxCents', 'procFeeActualCents'] as const;

const itemKey = (it: { listingId: number; variationId?: number | null; qty: number; unitPriceCents: number; itemDiscountCents?: number }) =>
  `${it.listingId}/${it.variationId ?? ''}/${it.qty}/${it.unitPriceCents}/${it.itemDiscountCents ?? 0}`;
const sameItems = (a: OrderItemInput[], b: OrderItem[]) => a.map(itemKey).sort().join('|') === b.map(itemKey).sort().join('|');

/** Upsert by (shop, Etsy order id), respecting the seller's edits. Use inside `importOrdersCsv` (one transaction). */
export function upsertOrderFromCsv(db: AppDb, shopId: number, input: CsvOrderInput, importedAt: string): { result: CsvUpsertResult; orderId: number | null } {
  const existing = findOrderByEtsyId(db, shopId, input.etsyOrderId);
  if (!existing) {
    if (!input.items?.length) return { result: 'not_found', orderId: null };
    const order = createOrder(
      db,
      {
        shopId,
        etsyOrderId: input.etsyOrderId,
        orderDate: input.orderDate,
        items: input.items,
        ...Object.fromEntries(SCALARS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]])),
        source: 'csv',
        importedAt,
      },
      input.refund ? { ...input.refund, full: false } : null,
    );
    return { result: 'created', orderId: order.id };
  }
  if (existing.editedByUser) return { result: 'kept_edits', orderId: existing.id };

  const patch: Partial<Order> = {};
  for (const k of SCALARS) if (input[k] !== undefined && input[k] !== existing[k]) (patch as Record<string, unknown>)[k] = input[k];
  const items = db.select().from(orderItems).where(eq(orderItems.orderId, existing.id)).all();
  const newItems = input.items?.length && !sameItems(input.items, items) ? input.items : null;
  const refund = db.select().from(refunds).where(eq(refunds.orderId, existing.id)).get();
  // A full refund the seller entered wins over the CSV's adjusted total.
  const newRefund = input.refund && !refund?.full && refund?.amountCents !== input.refund.amountCents ? input.refund : null;
  if (Object.keys(patch).length === 0 && !newItems && !newRefund) return { result: 'skipped', orderId: existing.id };

  db.transaction((tx) => {
    tx.update(orders)
      .set({ ...patch, importedAt })
      .where(eq(orders.id, existing.id))
      .run();
    if (newItems) {
      tx.delete(orderItems).where(eq(orderItems.orderId, existing.id)).run();
      tx.insert(orderItems).values(newItems.map((it) => itemRow(existing.id, it))).run();
    }
    if (newRefund) setRefund(tx, existing.id, { ...newRefund, full: false, returnLabelCents: refund?.returnLabelCents, returnLabelOnEtsy: refund?.returnLabelOnEtsy });
  });
  return { result: 'updated', orderId: existing.id };
}

export interface CsvImportSummary {
  created: number;
  skipped: number;
  updated: number;
  keptEdits: number;
  notFound: number;
  importId: number;
}

/**
 * S-14 "Import": every order of one file + the imports log row, in one transaction (a failure leaves nothing half
 * imported). `errors` are the rows the reader couldn't use (S-14b "1 row can't be read").
 */
export function importOrdersCsv(
  db: AppDb,
  o: { shopId: number; kind: 'order_items' | 'orders'; fileName?: string | null; rows: number; orders: CsvOrderInput[]; errors?: ImportError[]; at: string },
): CsvImportSummary {
  return db.transaction((tx) => {
    const s = { created: 0, skipped: 0, updated: 0, keptEdits: 0, notFound: 0 };
    for (const ord of o.orders) {
      const { result } = upsertOrderFromCsv(tx, o.shopId, ord, o.at);
      if (result === 'created') s.created++;
      else if (result === 'updated') s.updated++;
      else if (result === 'kept_edits') s.keptEdits++;
      else if (result === 'not_found') s.notFound++;
      else s.skipped++;
    }
    const log = tx
      .insert(imports)
      .values({
        shopId: o.shopId,
        kind: o.kind,
        fileName: o.fileName ?? null,
        at: o.at,
        rows: o.rows,
        created: s.created,
        skipped: s.skipped + s.keptEdits + s.notFound,
        updated: s.updated,
        errors: o.errors ?? [],
      })
      .returning({ id: imports.id })
      .get();
    return { ...s, importId: log.id };
  });
}

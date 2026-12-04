import { and, desc, eq, gte, inArray, lte, ne, sql } from 'drizzle-orm';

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

/** Ids per `IN (…)` list: under the old 999-variable limit of SQLite (+1 for the shop), 1–2 chunks for a 1,000-row file. */
const IN_LIST = 900;

/**
 * The shop's orders with these Etsy order numbers, with items and refund (S-14: the orders a file mentions, not the
 * shop's whole history — on a 20k-order database that read was most of the preview and of the write). A few
 * statements per 900 numbers, whatever the shop's size. Order numbers the shop doesn't have are simply absent.
 */
export function listOrdersByEtsyIds(db: AppDb, shopId: number, numbers: readonly string[]): OrderFull[] {
  const out: OrderFull[] = [];
  const wanted = [...new Set(numbers)];
  for (const part of chunks(wanted, IN_LIST)) {
    // The lists are written as literals (see `lit`): drizzle binds and maps every `IN` value, ~5× slower for 900 of them.
    const list = db
      .select()
      .from(orders)
      .where(sql.raw(`shop_id = ${lit(shopId)} AND etsy_order_id IN (${part.map(lit).join(',')})`))
      .all();
    if (list.length === 0) continue;
    const byOrder = new Map<number, OrderFull>(list.map((o) => [o.id, { order: o, items: [], refund: null }]));
    const ids = list.map((o) => lit(o.id)).join(',');
    for (const it of db.select().from(orderItems).where(sql.raw(`order_id IN (${ids})`)).orderBy(orderItems.id).all()) byOrder.get(it.orderId)?.items.push(it);
    for (const r of db.select().from(refunds).where(sql.raw(`order_id IN (${ids})`)).all()) {
      const o = byOrder.get(r.orderId);
      if (o) o.refund = r;
    }
    out.push(...byOrder.values());
  }
  return out;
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

/** Order Items rows carry the coupon as each item's "Discount Amount": when the file brings the items, an order-level
 * coupon (typed by hand, or the sample shop's) would take the same discount off twice (B-02) → it becomes the file's (0). */
const csvCoupon = (csv: CsvOrderInput): CsvOrderInput => (csv.items?.length && csv.couponCents === undefined ? { ...csv, couponCents: 0 } : csv);

const csvOrderFields = (shopId: number, input: CsvOrderInput, importedAt: string): OrderInput => ({
  shopId,
  etsyOrderId: input.etsyOrderId,
  orderDate: input.orderDate,
  items: input.items ?? [],
  ...Object.fromEntries(SCALARS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]])),
  source: 'csv',
  importedAt,
});

/** What a file changes in an order already in Tallyshop (null fields: nothing to change there). */
interface PlannedUpdate {
  id: number;
  patch: Partial<Order>;
  items: OrderItemInput[] | null;
  refund: ReturnType<typeof refundRow> | null;
}

/** An order already in Tallyshop (its items and refund given): kept / skipped, or what the file changes. */
function planExisting(
  existing: Order,
  items: OrderItem[],
  refund: Refund | undefined,
  input: CsvOrderInput,
): { result: 'kept_edits' | 'skipped' } | { result: 'updated'; update: PlannedUpdate } {
  if (existing.editedByUser) return { result: 'kept_edits' };
  const patch: Partial<Order> = {};
  for (const k of SCALARS) if (input[k] !== undefined && input[k] !== existing[k]) (patch as Record<string, unknown>)[k] = input[k];
  const newItems = input.items?.length && !sameItems(input.items, items) ? input.items : null;
  // A full refund the seller entered wins over the CSV's adjusted total.
  const newRefund = input.refund && !refund?.full && refund?.amountCents !== input.refund.amountCents ? input.refund : null;
  if (Object.keys(patch).length === 0 && !newItems && !newRefund) return { result: 'skipped' };
  return {
    result: 'updated',
    update: {
      id: existing.id,
      patch,
      items: newItems,
      refund: newRefund ? refundRow(existing.id, { ...newRefund, full: false, returnLabelCents: refund?.returnLabelCents, returnLabelOnEtsy: refund?.returnLabelOnEtsy }) : null,
    },
  };
}

const SCALAR_COLUMN: Record<(typeof SCALARS)[number], string> = {
  shippingCents: 'shipping_cents',
  shippingDiscountCents: 'shipping_discount_cents',
  couponCents: 'coupon_cents',
  giftWrapCents: 'gift_wrap_cents',
  salesTaxCents: 'sales_tax_cents',
  procFeeActualCents: 'proc_fee_actual_cents',
};

/**
 * Writes the planned updates of a file in a handful of statements (not ~4 per order): one `UPDATE … CASE id` per 300
 * orders for every changed field, one DELETE + multi-row INSERT for replaced items, one upsert for refunds. A file
 * naming an order twice: the last one wins.
 */
function applyUpdates(tx: AppDb, updates: readonly PlannedUpdate[], importedAt: string): void {
  const list = [...new Map(updates.map((u) => [u.id, u] as const)).values()];
  for (const part of chunks(list, 300)) {
    const sets = [`imported_at = ${lit(importedAt)}`];
    for (const k of SCALARS) {
      const some = part.filter((u) => u.patch[k] !== undefined);
      if (some.length === 0) continue;
      sets.push(`${SCALAR_COLUMN[k]} = CASE id ${some.map((u) => `WHEN ${lit(u.id)} THEN ${lit(u.patch[k] as number | null)}`).join(' ')} ELSE ${SCALAR_COLUMN[k]} END`);
    }
    tx.run(sql.raw(`UPDATE orders SET ${sets.join(', ')} WHERE id IN (${part.map((u) => lit(u.id)).join(',')})`));

    const replaced = part.filter((u) => u.items);
    if (replaced.length > 0) {
      tx.run(sql.raw(`DELETE FROM order_items WHERE order_id IN (${replaced.map((u) => lit(u.id)).join(',')})`));
      insertItemRows(tx, replaced.flatMap((u) => (u.items ?? []).map((it) => itemRow(u.id, it))));
    }
    insertRefundRows(tx, part.flatMap((u) => (u.refund ? [u.refund] : [])), true);
  }
}

/** An order already in Tallyshop (its items and refund given): what the file changes, written at once. */
function upsertExisting(db: AppDb, existing: Order, items: OrderItem[], refund: Refund | undefined, input: CsvOrderInput, importedAt: string): CsvUpsertResult {
  const plan = planExisting(existing, items, refund, input);
  if (plan.result !== 'updated') return plan.result;
  db.transaction((tx) => applyUpdates(tx, [plan.update], importedAt));
  return 'updated';
}

/** Upsert by (shop, Etsy order id), respecting the seller's edits. Use inside `importOrdersCsv` (one transaction). */
export function upsertOrderFromCsv(db: AppDb, shopId: number, csv: CsvOrderInput, importedAt: string): { result: CsvUpsertResult; orderId: number | null } {
  const input = csvCoupon(csv);
  const existing = findOrderByEtsyId(db, shopId, input.etsyOrderId);
  if (!existing) {
    if (!input.items?.length) return { result: 'not_found', orderId: null };
    const order = createOrder(db, csvOrderFields(shopId, input, importedAt), input.refund ? { ...input.refund, full: false } : null);
    return { result: 'created', orderId: order.id };
  }
  const items = db.select().from(orderItems).where(eq(orderItems.orderId, existing.id)).all();
  const refund = db.select().from(refunds).where(eq(refunds.orderId, existing.id)).get();
  return { result: upsertExisting(db, existing, items, refund, input, importedAt), orderId: existing.id };
}

export interface CsvImportSummary {
  created: number;
  skipped: number;
  updated: number;
  keptEdits: number;
  notFound: number;
  importId: number;
}

/** A SQL literal for the multi-row INSERTs below: integers, NULL, booleans (0/1) and text ('' doubles a quote). */
function lit(v: number | string | boolean | null | undefined): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new Error('csv value is not an integer');
    return String(v);
  }
  return `'${v.replace(/\u0000/g, '').replace(/'/g, "''")}'`;
}

/** Rows per multi-row INSERT: short statements (well under SQLite's SQL length limit), few native calls. */
const ORDERS_PER_INSERT = 200;
const ROWS_PER_INSERT = 400;

function chunks<T>(rows: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/**
 * New CSV orders with multi-row INSERTs written as SQL text (values as literals, see `lit`). On the phone every
 * statement is a native call through expo-sqlite, so 850 orders + 1,000 items go in ~10 calls instead of one (or two)
 * per row; and drizzle builds no query object per row (its insert builder costs ~1 ms per row on Hermes).
 */
function insertCsvOrders(tx: AppDb, shopId: number, fresh: readonly CsvOrderInput[], importedAt: string): void {
  for (const batch of chunks(fresh, ORDERS_PER_INSERT)) {
    const values = batch.map(
      (o) =>
        `(${[shopId, o.etsyOrderId, o.orderDate, o.shippingCents ?? 0, o.shippingDiscountCents ?? 0, o.couponCents ?? 0, o.giftWrapCents ?? 0, o.salesTaxCents ?? 0, o.procFeeActualCents ?? null, 'csv', importedAt]
          .map(lit)
          .join(',')})`,
    );
    tx.run(
      sql.raw(
        `INSERT INTO orders (shop_id, etsy_order_id, order_date, shipping_cents, shipping_discount_cents, coupon_cents, gift_wrap_cents, sales_tax_cents, proc_fee_actual_cents, source, imported_at) VALUES ${values.join(',')}`,
      ),
    );
    const ids = new Map(
      tx
        .select({ id: orders.id, etsyOrderId: orders.etsyOrderId })
        .from(orders)
        .where(sql.raw(`shop_id = ${lit(shopId)} AND etsy_order_id IN (${batch.map((o) => lit(o.etsyOrderId)).join(',')})`))
        .all()
        .map((r) => [r.etsyOrderId, r.id] as const),
    );
    const idOf = (o: CsvOrderInput) => {
      const id = ids.get(o.etsyOrderId);
      if (id === undefined) throw new Error('csv order was not written');
      return id;
    };
    insertItemRows(tx, batch.flatMap((o) => (o.items ?? []).map((it) => itemRow(idOf(o), it))));
    insertRefundRows(tx, batch.flatMap((o) => (o.refund ? [refundRow(idOf(o), { ...o.refund, full: false })] : [])), false);
  }
}

/** Multi-row INSERT of order items. */
function insertItemRows(tx: AppDb, items: readonly ReturnType<typeof itemRow>[]): void {
  for (const part of chunks(items, ROWS_PER_INSERT)) {
    const rows = part.map((r) => `(${[r.orderId, r.listingId, r.variationId, r.qty, r.unitPriceCents, r.itemDiscountCents, r.etsyTransactionId].map(lit).join(',')})`);
    tx.run(sql.raw(`INSERT INTO order_items (order_id, listing_id, variation_id, qty, unit_price_cents, item_discount_cents, etsy_transaction_id) VALUES ${rows.join(',')}`));
  }
}

/** Multi-row INSERT of refunds; `replace` = an order that has one already takes the new values (one refund per order). */
function insertRefundRows(tx: AppDb, refundRows: readonly ReturnType<typeof refundRow>[], replace: boolean): void {
  for (const part of chunks(refundRows, ROWS_PER_INSERT)) {
    const rows = part.map((r) => `(${[r.orderId, r.refundDate, r.full, r.amountCents, r.restockable, r.returnLabelCents, r.returnLabelOnEtsy].map(lit).join(',')})`);
    const upsert = replace
      ? ' ON CONFLICT(order_id) DO UPDATE SET refund_date = excluded.refund_date, "full" = excluded."full", amount_cents = excluded.amount_cents, restockable = excluded.restockable, return_label_cents = excluded.return_label_cents, return_label_on_etsy = excluded.return_label_on_etsy'
      : '';
    tx.run(sql.raw(`INSERT INTO refunds (order_id, refund_date, "full", amount_cents, restockable, return_label_cents, return_label_on_etsy) VALUES ${rows.join(',')}${upsert}`));
  }
}

/**
 * S-14 "Import": every order of one file + the imports log row, in one transaction (a failure leaves nothing half
 * imported). `errors` are the rows the reader couldn't use (S-14b "1 row can't be read").
 *
 * Speed (5,000-row files on an A13): the shop's orders, items and refunds are read once (no query per row to find
 * duplicates); new orders go in with multi-row INSERTs (`insertCsvOrders`): 850 orders ≈ 15 statements instead of ~5,500.
 */
export function importOrdersCsv(
  db: AppDb,
  o: { shopId: number; kind: 'order_items' | 'orders'; fileName?: string | null; rows: number; orders: CsvOrderInput[]; errors?: ImportError[]; at: string },
): CsvImportSummary {
  return db.transaction((tx) => {
    const s = { created: 0, skipped: 0, updated: 0, keptEdits: 0, notFound: 0 };
    // Only the orders this file mentions (the duplicate check), not every order of the shop.
    const byNumber = new Map<string, OrderFull>();
    for (const f of listOrdersByEtsyIds(tx, o.shopId, o.orders.map((x) => x.etsyOrderId))) if (f.order.etsyOrderId) byNumber.set(f.order.etsyOrderId, f);

    const updates: PlannedUpdate[] = [];
    const fresh: CsvOrderInput[] = [];
    const freshNumbers = new Set<string>();
    for (const csv of o.orders) {
      const input = csvCoupon(csv);
      const existing = byNumber.get(input.etsyOrderId);
      if (existing) {
        const plan = planExisting(existing.order, existing.items, existing.refund ?? undefined, input);
        if (plan.result === 'updated') {
          s.updated++;
          updates.push(plan.update);
        } else if (plan.result === 'kept_edits') s.keptEdits++;
        else s.skipped++;
      } else if (!input.items?.length) s.notFound++;
      else if (freshNumbers.has(input.etsyOrderId)) s.skipped++; // the same order twice in one file: the first one wins
      else {
        freshNumbers.add(input.etsyOrderId);
        fresh.push(input);
      }
    }

    applyUpdates(tx, updates, o.at);
    insertCsvOrders(tx, o.shopId, fresh, o.at);
    s.created = fresh.length;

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

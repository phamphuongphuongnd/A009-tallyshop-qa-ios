/**
 * S-14 Import CSV (product.md §5 S-14a–d, §6): file problems, preview counts, listing matching / "Needs unit cost",
 * writing in one transaction, imports log, buyer data never saved — and the three 1B fixture files imported into a test
 * database rebuild §8.3 (Willow & Wick) to the cent.
 */
import fs from 'fs';
import path from 'path';

import { sql } from 'drizzle-orm';

import { dumpAll } from '@/db/repos/data';
import { listDeposits, listImports } from '@/db/repos/entries';
import { createListing, getListing, listListings, listVariations } from '@/db/repos/listings';
import { findOrderByEtsyId, getOrderFull, importOrdersCsv, listOrdersFull } from '@/db/repos/orders';
import { createShop } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import type { AppDb } from '@/db/types';
import { payoutsForShop, shopInPeriod } from '@/engine';
import { EXPECTED_ORDERS } from '@/engine/__fixtures__/sample';
import { loadModel, loadOrderForEdit, orderFormReducer, ordersListView, saveOrderForm } from '@/features/orders';
import { NOV, TODAY, sampleDb, willowWithoutOrders } from '@/features/orders/testing/sampleDb';

import {
  canChooseFile,
  chooseCsvFile,
  fileErrorMessage,
  initialImportFlow,
  importFlowReducer,
  buildImportPreview,
  monthRange,
  needsMatching,
  nextAfterPreview,
  readCsvText,
  runImport,
  type CsvFileSource,
  type CsvRead,
  type ImportPreview,
  type MatchChoice,
  type OrderItemsPreview,
} from '..';

const FIX = path.join(__dirname, '../../../csv/__fixtures__');
const ITEMS = fs.readFileSync(path.join(FIX, 'willow-wick-order-items-2026-11.csv'), 'utf8');
const ORDERS = fs.readFileSync(path.join(FIX, 'willow-wick-orders-2026-11.csv'), 'utf8');
const DEPOSITS = fs.readFileSync(path.join(FIX, 'willow-wick-deposits-2026-11.csv'), 'utf8');
const AT = '2026-12-02T10:15:00';

/** A refund the seller entered with a return label (the CSV's refund must keep the label). */
function setRefundFor(db: AppDb, orderId: number) {
  db.run(sql.raw(`INSERT INTO refunds (order_id, refund_date, "full", amount_cents, restockable, return_label_cents, return_label_on_etsy) VALUES (${orderId}, '2026-11-20', 0, 100, 0, 450, 1)`));
}

/** Fake picker: returns `text` as the chosen file. */
function source(text: string | null, o: { size?: number; pickThrows?: boolean; readThrows?: boolean } = {}): CsvFileSource {
  return {
    async pick() {
      if (o.pickThrows) throw new Error('picker');
      return text === null ? null : { uri: 'file:///cache/x.csv', name: 'EtsySoldOrderItems2026-11.csv', size: o.size ?? text.length };
    },
    async readText() {
      if (o.readThrows) throw new Error('read');
      return text ?? '';
    },
  };
}

function read(kind: 'orderItems' | 'orders' | 'deposits', text: string): CsvRead {
  const r = readCsvText(kind, text);
  if (!r.ok) throw new Error(r.message);
  return r.read;
}

const preview = (db: AppDb, shopId: number, kind: 'orderItems' | 'orders' | 'deposits', text: string, fileName = `${kind}.csv`) =>
  buildImportPreview(db, { shopId, fileName, read: read(kind, text) });

const importFile = (db: AppDb, shopId: number, kind: 'orderItems' | 'orders' | 'deposits', text: string, choices?: Record<string, MatchChoice>) =>
  runImport(db, preview(db, shopId, kind, text), { choices, at: AT, today: TODAY });

describe('S-14a choose file', () => {
  it('cancelled, picker / read failures, too big', async () => {
    expect(await chooseCsvFile(source(null), 'orderItems')).toEqual({ status: 'cancelled' });
    expect(await chooseCsvFile(source(ITEMS, { pickThrows: true }), 'orderItems')).toEqual({ status: 'error', message: "Couldn't open this file. Try choosing it again." });
    expect(await chooseCsvFile(source(ITEMS, { readThrows: true }), 'orderItems')).toEqual({ status: 'error', message: "Couldn't open this file. Try choosing it again." });
    expect(await chooseCsvFile(source(ITEMS, { size: 21 * 1024 * 1024 }), 'orderItems')).toEqual({ status: 'error', message: 'This file is too big to import (over 20 MB).' });
  });

  it('wrong kind of file → "This doesn\'t look like an Etsy {type} CSV. Missing column: …"', async () => {
    expect(await chooseCsvFile(source(ORDERS), 'orderItems')).toEqual({ status: 'error', message: "This doesn't look like an Etsy Order Items CSV. Missing column: Item Name." });
    expect(await chooseCsvFile(source(DEPOSITS), 'orders')).toEqual({ status: 'error', message: "This doesn't look like an Etsy Orders CSV. Missing column: Sale Date." });
    expect(await chooseCsvFile(source(ITEMS), 'deposits')).toEqual({ status: 'error', message: "This doesn't look like an Etsy Deposits CSV. Missing column: Date." });
    expect(fileErrorMessage({ ok: false, kind: 'orders', error: { kind: 'unreadable', message: 'x' } })).toBe("This doesn't look like an Etsy Orders CSV.");
  });

  it('empty file → "This file has no orders." / "This file has no deposits."', async () => {
    const header = ITEMS.split('\n')[0];
    expect(await chooseCsvFile(source(`${header}\n`), 'orderItems')).toEqual({ status: 'error', message: 'This file has no orders.' });
    expect(await chooseCsvFile(source(''), 'orders')).toEqual({ status: 'error', message: 'This file has no orders.' });
    expect(await chooseCsvFile(source('Date,Amount\n'), 'deposits')).toEqual({ status: 'error', message: 'This file has no deposits.' });
  });

  it('a good file → parsed, with its name', async () => {
    const r = await chooseCsvFile(source(ITEMS), 'orderItems');
    expect(r).toMatchObject({ status: 'ok', fileName: 'EtsySoldOrderItems2026-11.csv', read: { kind: 'orderItems', rowCount: 21 } });
  });
});

describe('S-14 → §8.3: the three fixture files into a Willow & Wick shop', () => {
  const { db, shopId } = willowWithoutOrders();

  it('S-14b Order Items preview: 16 new, 4 rows can\'t be read (EUR, bad qty, bad date, bad price), buyer columns dropped', () => {
    const p = preview(db, shopId, 'orderItems', ITEMS) as OrderItemsPreview;
    expect(p.header).toBe('Order Items · Nov 2026 · 21 rows');
    expect(p.lines.map((l) => l.text)).toEqual(['16 new orders', "4 rows can't be read"]);
    expect(p.errors.map((e) => e.message)).toContain('Row 19: Currency is EUR — only USD shops are supported.');
    expect(p.ignoredColumns).toEqual(expect.arrayContaining(['buyer', 'ship name']));
    expect(p.unmatched).toEqual([]);
    expect([p.canImport, needsMatching(p)]).toEqual([true, false]);
  });

  it('import Order Items: 16 orders, log row, no buyer data anywhere in the database', () => {
    const r = importFile(db, shopId, 'orderItems', ITEMS);
    expect([r.created, r.updated, r.skipped, r.newListingIds]).toEqual([16, 0, 0, []]);
    expect(r.lines).toEqual(['Imported 16 orders.']);
    expect(r.needCostText).toBeNull();
    const log = listImports(db, shopId)[0];
    expect(log).toMatchObject({ kind: 'order_items', fileName: 'orderItems.csv', rows: 21, created: 16, skipped: 0, updated: 0, at: AT });
    expect(log.errors).toHaveLength(4);
    expect(log.errors[0]).toEqual({ row: expect.any(Number), message: expect.stringMatching(/^Row \d+: /) });
    const dump = JSON.stringify(dumpAll(db));
    for (const buyer of ['Jane', 'Buyer', 'Portland', 'Main St', '97201', 'janebuyer']) expect(dump).not.toContain(buyer);
    const o3405 = getOrderFull(db, findOrderByEtsyId(db, shopId, '3405')!.id)!;
    const custom = listListings(db, { shopIds: [shopId] }).find((l) => l.name === 'Custom Name Candle')!;
    expect(o3405.items[0].variationId).toBe(listVariations(db, custom.id).find((v) => v.name === 'Small 8 oz')!.id);
    expect(o3405.order).toMatchObject({ source: 'csv', importedAt: AT, editedByUser: false });
  });

  it('S-14b Orders preview: 16 updated (real fees, 3408 refund); import writes them', () => {
    const p = preview(db, shopId, 'orders', ORDERS);
    expect(p.lines.map((l) => l.text)).toEqual(['16 orders updated (refund info)', "2 rows can't be read"]);
    expect(p.errors.map((e) => e.message).join(' ')).toContain('Currency is GBP');
    const r = runImport(db, p, { at: AT, today: TODAY });
    expect([r.created, r.updated, r.notFound]).toEqual([0, 16, 0]);
    expect(r.lines).toEqual(['16 orders updated.']);
    expect(getOrderFull(db, findOrderByEtsyId(db, shopId, '3408')!.id)!.refund).toMatchObject({ full: false, amountCents: 1000, refundDate: TODAY });
  });

  it('Deposits: 2 new (2 rows can\'t be read: "ninety", CAD); importing again → already in Tallyshop', () => {
    const p = preview(db, shopId, 'deposits', DEPOSITS);
    expect(p.header).toBe('Deposits · Nov 2026 · 4 rows');
    expect(p.lines.map((l) => l.text)).toEqual(['2 new deposits', "2 rows can't be read"]);
    const r = runImport(db, p, { at: AT, today: TODAY });
    expect([r.created, r.skipped]).toEqual([2, 0]);
    expect(r.lines).toEqual(['Imported 2 deposits.']);
    expect(listDeposits(db, { shopIds: [shopId] }).map((d) => [d.depositDate, d.amountCents, d.source])).toEqual([
      ['2026-11-24', 12000, 'csv'],
      ['2026-11-10', 9000, 'csv'],
    ]);
    const again = preview(db, shopId, 'deposits', DEPOSITS);
    expect([again.lines.map((l) => l.text), again.canImport]).toEqual([['2 already in Tallyshop (skipped)', "2 rows can't be read"], false]);
    expect(runImport(db, again, { at: AT, today: TODAY })).toMatchObject({ created: 0, skipped: 2 });
  });

  it('after the seller marks Offsite (3402, 3408, 3411) and the 3406 label ($6.10): every §8.3 Willow & Wick row to the cent, Held $31.13', () => {
    const edit = (num: string, change: (v: ReturnType<typeof loadOrderForEdit> & object) => Parameters<typeof saveOrderForm>[1]) => {
      const id = findOrderByEtsyId(db, shopId, num)!.id;
      const data = loadOrderForEdit(db, id, TODAY)!;
      expect(saveOrderForm(db, change(data), { today: TODAY, orderId: id })).toEqual({ ok: true, orderId: id });
    };
    for (const n of ['3402', '3408', '3411']) edit(n, (d) => orderFormReducer(d.values, { type: 'setOffsite', value: true, optedOut: false }));
    edit('3406', (d) => orderFormReducer(d.values, { type: 'set', field: 'labelCost', value: '6.10' }));

    const model = loadModel(db, [shopId], '2026-11');
    const byNum = new Map(listOrdersFull(db, { shopIds: [shopId] }).map((o) => [o.order.etsyOrderId, o.order.id]));
    const ww = EXPECTED_ORDERS.filter(([n]) => n.startsWith('34'));
    expect(ww).toHaveLength(16);
    for (const [num, tax, rev, txn, proc, renew, off, label, cost, refundNet, pba, payout] of ww) {
      const o = model.orderResultById.get(byNum.get(num)!)!;
      expect([num, o.salesTax, o.revenue, o.txnFee, o.procFee, o.renewalFee, o.offsiteFee, o.label, o.unitCost, o.refundNet, o.profitBeforeAds, o.estimatedPayout]).toEqual([
        num, tax, rev, txn, proc, renew, off, label, cost, refundNet, pba, payout,
      ]);
      expect(o.procFeeEstimated).toBe(false); // "from Etsy"
    }
    const shop = shopInPeriod(model, shopId, NOV);
    expect([shop.revenue, shop.profitBeforeAds, shop.adSpendCents, shop.listingsNet, shop.overheads, shop.shopNet]).toEqual([58255, 23543, 14200, 9343, 9600, -257]);
    const pay = payoutsForShop(model, shopId);
    expect(pay.heldByEtsyCents).toBe(3113);
    const rows = ordersListView(model, { shopIds: [shopId], period: NOV, filter: 'held', query: '' }).rows;
    expect(rows.map((r) => [r.etsyOrderId, r.payout])).toEqual([
      ['3416', 'held'],
      ['3415', 'partly'],
    ]);
  });

  it('the same files again: nothing new; edited orders stay as the seller left them', () => {
    const items = preview(db, shopId, 'orderItems', ITEMS);
    expect([items.lines.map((l) => l.text), items.canImport]).toEqual([['16 already in Tallyshop (skipped)', "4 rows can't be read"], false]);
    expect(runImport(db, items, { at: AT, today: TODAY })).toMatchObject({ created: 0, updated: 0, skipped: 16, keptEdits: 0, lines: ['Imported 0 orders.', '16 skipped (already in Tallyshop).'] });
    const orders = preview(db, shopId, 'orders', ORDERS);
    expect(orders.summary).toMatchObject({ duplicate: 16, updated: 0, keptUserEdits: 0 });
    expect(getOrderFull(db, findOrderByEtsyId(db, shopId, '3402')!.id)!.order).toMatchObject({ offsite: true, editedByUser: false });
  });

  it("Offsite / label are the seller's fields: a later Orders file still updates the refund of 3408", () => {
    const changed = ORDERS.replace('$55.64,Completed,$1.92,,$45.64', '$55.64,Completed,$1.92,,$35.64');
    const p = preview(db, shopId, 'orders', changed);
    expect(p.lines.map((l) => l.text)).toEqual(['15 already in Tallyshop (skipped)', '1 order updated (refund info)', "2 rows can't be read"]);
    expect(runImport(db, p, { at: AT, today: TODAY })).toMatchObject({ updated: 1, keptEdits: 0, skipped: 15 });
    const o = getOrderFull(db, findOrderByEtsyId(db, shopId, '3408')!.id)!;
    expect([o.refund!.amountCents, o.order.offsite]).toEqual([2000, true]);
  });

  it('a CSV field edited by hand (3409 sales tax) → the next file keeps it ("kept your edits")', () => {
    const id = findOrderByEtsyId(db, shopId, '3409')!.id;
    const data = loadOrderForEdit(db, id, TODAY)!;
    expect(saveOrderForm(db, orderFormReducer(data.values, { type: 'set', field: 'salesTax', value: '2.50' }), { today: TODAY, orderId: id })).toEqual({ ok: true, orderId: id });
    expect(getOrderFull(db, id)!.order.editedByUser).toBe(true);
    const changed = ORDERS.replace('$32.74,Completed,$1.23,,$32.74', '$32.74,Completed,$1.25,,$32.74');
    const p = preview(db, shopId, 'orders', changed);
    expect(p.lines.map((l) => l.text)).toContain('1 order you edited is kept as you left it');
    const r = runImport(db, p, { at: AT, today: TODAY });
    expect(r.lines).toContain('Kept your edits on 1 order.');
    expect(getOrderFull(db, id)!.order).toMatchObject({ salesTaxCents: 250, procFeeActualCents: 123 });
  });
});

describe('B-02: the fixture files into the sample shop (coupon 3409) change no §8 number', () => {
  /** Every Willow & Wick order's §8.3 numbers + the shop's Nov totals and Held. */
  function numbers(s: ReturnType<typeof sampleDb>) {
    const model = s.model([s.ww]);
    const orders = listOrdersFull(s.db, { shopIds: [s.ww] }).map((o) => {
      const r = model.orderResultById.get(o.order.id)!;
      return [o.order.etsyOrderId, r.revenue, r.txnFee, r.procFee, r.label, r.unitCost, r.refundNet, r.profitBeforeAds, r.estimatedPayout];
    });
    const shop = shopInPeriod(model, s.ww, NOV);
    return { orders, shop: [shop.revenue, shop.profitBeforeAds, shop.listingsNet, shop.shopNet], held: payoutsForShop(model, s.ww).heldByEtsyCents };
  }
  const o3409 = (s: ReturnType<typeof sampleDb>) => getOrderFull(s.db, s.orderId('3409'))!;

  it('Order Items twice: 3409 keeps Revenue $30.60 / profit $8.28 (discount once, on the item); the 2nd file skips all 16', () => {
    const s = sampleDb();
    const before = numbers(s);
    expect(before.orders.find(([n]) => n === '3409')!.slice(1, 2)).toEqual([3060]);
    const first = importFile(s.db, s.ww, 'orderItems', ITEMS);
    expect([first.created, first.updated, first.skipped]).toEqual([0, 1, 15]);
    expect(o3409(s).order.couponCents).toBe(0);
    expect(o3409(s).items.map((i) => i.itemDiscountCents)).toEqual([340]);
    expect(numbers(s)).toEqual(before);
    const r3409 = s.model([s.ww]).orderResultById.get(s.orderId('3409'))!;
    expect([r3409.revenue, r3409.profitBeforeAds]).toEqual([3060, 828]);
    const second = importFile(s.db, s.ww, 'orderItems', ITEMS);
    expect([second.created, second.updated, second.skipped]).toEqual([0, 0, 16]);
    expect(numbers(s)).toEqual(before);
  });

  it('Orders then Order Items, and Order Items then Orders: same numbers as before', () => {
    for (const order of [['orders', 'orderItems'], ['orderItems', 'orders']] as const) {
      const s = sampleDb();
      const before = numbers(s);
      for (const kind of order) importFile(s.db, s.ww, kind, kind === 'orders' ? ORDERS : ITEMS);
      expect([order, numbers(s)]).toEqual([order, before]);
      expect(o3409(s).order.couponCents).toBe(0);
    }
  });
});

describe('multi-row INSERT of new CSV orders', () => {
  it("text with quotes is stored as written; amounts, refund and the log row as before", () => {
    const { db, shopId, listingIds } = willowWithoutOrders();
    const listingId = listingIds.get('L2')!;
    const s = importOrdersCsv(db, {
      shopId,
      kind: 'order_items',
      rows: 2,
      at: AT,
      orders: [
        { etsyOrderId: '9001', orderDate: '2026-11-03', shippingCents: 499, salesTaxCents: 238, items: [{ listingId, qty: 2, unitPriceCents: 3400, itemDiscountCents: 340, etsyTransactionId: "tx'); DROP TABLE orders;--" }] },
        { etsyOrderId: '9002', orderDate: '2026-11-04', items: [{ listingId, qty: 1, unitPriceCents: 3400 }], refund: { amountCents: 500, refundDate: TODAY } },
      ],
    });
    expect([s.created, s.skipped]).toEqual([2, 0]);
    const a = getOrderFull(db, findOrderByEtsyId(db, shopId, '9001')!.id)!;
    expect(a.order).toMatchObject({ shippingCents: 499, salesTaxCents: 238, couponCents: 0, source: 'csv', importedAt: AT, offsite: false, labelOnEtsy: true, editedByUser: false });
    expect(a.items.map((i) => [i.listingId, i.qty, i.unitPriceCents, i.itemDiscountCents, i.etsyTransactionId])).toEqual([[listingId, 2, 3400, 340, "tx'); DROP TABLE orders;--"]]);
    const b = getOrderFull(db, findOrderByEtsyId(db, shopId, '9002')!.id)!;
    expect(b.refund).toMatchObject({ amountCents: 500, refundDate: TODAY, full: false, restockable: false });
    expect(listImports(db, shopId)[0]).toMatchObject({ created: 2, rows: 2 });
  });
});

describe('updates of orders already in Tallyshop are written in batches', () => {
  it('changed fields, replaced items, a refund added / replaced (return label kept), kept edits, the last of a repeated order wins', () => {
    const { db, shopId, listingIds } = willowWithoutOrders();
    const L = listingIds.get('L2')!;
    const base = (n: string, extra: Partial<Parameters<typeof importOrdersCsv>[1]['orders'][number]> = {}) => ({
      etsyOrderId: n,
      orderDate: '2026-11-03',
      shippingCents: 499,
      salesTaxCents: 100,
      items: [{ listingId: L, qty: 1, unitPriceCents: 3400 }],
      ...extra,
    });
    importOrdersCsv(db, { shopId, kind: 'order_items', rows: 6, at: AT, orders: ['7001', '7002', '7003', '7004', '7005', "7'6"].map((n) => base(n)) });
    const id = (n: string) => findOrderByEtsyId(db, shopId, n)!.id;
    // 7003: a refund with a return label the seller set; 7005: edited by hand.
    setRefundFor(db, id('7003'));
    db.run(sql.raw(`UPDATE orders SET edited_by_user = 1 WHERE id = ${id('7005')}`));

    const later = '2026-12-03T09:00:00';
    const s = importOrdersCsv(db, {
      shopId,
      kind: 'order_items',
      rows: 8,
      at: later,
      orders: [
        base('7001', { salesTaxCents: 250, shippingCents: 599 }), // two fields
        base('7002', { items: [{ listingId: L, qty: 3, unitPriceCents: 3000, etsyTransactionId: "t'1" }, { listingId: L, qty: 1, unitPriceCents: 500 }] }), // items replaced
        base('7003', { refund: { amountCents: 777, refundDate: TODAY } }), // refund replaced
        base('7004', { refund: { amountCents: 500, refundDate: TODAY } }), // refund added
        base('7005', { salesTaxCents: 999 }), // kept
        base("7'6", { procFeeActualCents: 321 }),
        base('7001', { salesTaxCents: 333, shippingCents: 599 }), // the same order again: this one wins
        base('7004', { refund: { amountCents: 500, refundDate: TODAY } }), // nothing new on top of the first
      ],
    });
    expect({ created: s.created, updated: s.updated, kept: s.keptEdits, skipped: s.skipped }).toEqual({ created: 0, updated: 7, kept: 1, skipped: 0 });
    const o = (n: string) => getOrderFull(db, id(n))!;
    expect(o('7001').order).toMatchObject({ salesTaxCents: 333, shippingCents: 599, importedAt: later });
    expect(o('7002').items.map((i) => [i.qty, i.unitPriceCents, i.etsyTransactionId])).toEqual([[3, 3000, "t'1"], [1, 500, null]]);
    expect(o('7003').refund).toMatchObject({ amountCents: 777, refundDate: TODAY, full: false, returnLabelCents: 450, returnLabelOnEtsy: true });
    expect(o('7004').refund).toMatchObject({ amountCents: 500, refundDate: TODAY });
    expect(o('7005').order).toMatchObject({ salesTaxCents: 100, importedAt: AT });
    expect(o("7'6").order).toMatchObject({ procFeeActualCents: 321, salesTaxCents: 100, shippingCents: 499, importedAt: later });
  });
});

describe('S-14b Orders before Order Items', () => {
  it('"16 orders aren\'t in Tallyshop yet — import Order Items first." and nothing is created', () => {
    const { db, shopId } = willowWithoutOrders();
    const p = preview(db, shopId, 'orders', ORDERS);
    expect(p.lines.map((l) => l.text)).toEqual(["16 orders aren't in Tallyshop yet — import Order Items first.", "2 rows can't be read"]);
    expect(p.canImport).toBe(false);
    const r = runImport(db, p, { at: AT, today: TODAY });
    expect([r.created, r.notFound]).toEqual([0, 16]);
    expect(r.lines).toEqual(["16 orders aren't in Tallyshop yet — import Order Items first."]);
    expect(listOrdersFull(db, { shopIds: [shopId] })).toEqual([]);
  });
});

describe('S-14c match listings / create "Needs unit cost"', () => {
  function emptyShop() {
    const db = makeTestDb();
    const shop = createShop(db, { name: 'New shop', trackFrom: '2026-11-01' });
    return { db, shopId: shop.id };
  }

  it('unmatched names listed once with CSV price, variations and order count; default "Create new listing"', () => {
    const { db, shopId } = emptyShop();
    const p = preview(db, shopId, 'orderItems', ITEMS) as OrderItemsPreview;
    expect(p.unmatched.map((u) => [u.key, u.itemName, u.priceCents, u.variationNames, u.orderCount])).toEqual([
      ['1001', 'Lavender Soy Candle 8 oz', 2400, [], 5],
      ['1002', 'Cedar & Smoke Candle 12 oz', 3400, [], 7],
      ['1004', 'Custom Name Candle', 3900, ['Small 8 oz', 'Large 16 oz'], 3],
      ['1003', 'Wax Melt Sampler', 1200, [], 2],
    ]);
    const s = importFlowReducer(initialImportFlow({ shopId }), { type: 'previewReady', preview: p });
    expect(s.choices).toEqual({ '1001': { kind: 'create' }, '1002': { kind: 'create' }, '1003': { kind: 'create' }, '1004': { kind: 'create' } });
    expect(nextAfterPreview(s)).toBe('match');
  });

  it('import: 3 listings created with no unit cost + 1 matched (Etsy id remembered); "Imported 16 orders and 3 new listings."', () => {
    const { db, shopId } = emptyShop();
    const mine = createListing(db, { shopId, name: 'Lavender candle (small)', unitCostCents: 650, defaultLabelCents: 480 });
    const r = importFile(db, shopId, 'orderItems', ITEMS, { '1001': { kind: 'match', listingId: mine.id } });
    expect(r.lines).toEqual(['Imported 16 orders and 3 new listings.']);
    expect(r.needCostText).toBe('3 listings need a unit cost and label cost');
    const created = r.newListingIds.map((id) => getListing(db, id)!);
    expect(created.map((l) => [l.name, l.priceCents, l.etsyListingId, l.needsCost])).toEqual([
      ['Cedar & Smoke Candle 12 oz', 3400, '1002', true],
      ['Custom Name Candle', 3900, '1004', true],
      ['Wax Melt Sampler', 1200, '1003', true],
    ]);
    expect(getListing(db, mine.id)!.etsyListingId).toBe('1001');
    const custom = created[1];
    expect(listVariations(db, custom.id).map((v) => v.name)).toEqual(['Small 8 oz', 'Large 16 oz']);
    // Lavender orders went to the seller's listing.
    expect(getOrderFull(db, findOrderByEtsyId(db, shopId, '3401')!.id)!.items[0].listingId).toBe(mine.id);
    // S-10 shows "Needs unit cost" on orders of the new listings.
    const rows = ordersListView(loadModel(db, [shopId], '2026-11'), { shopIds: [shopId], period: NOV, filter: 'all', query: 'cedar' }).rows;
    expect(rows.every((x) => x.costMissing)).toBe(true);
    // Next import of the same file matches by Etsy listing id: no S-14c.
    const again = preview(db, shopId, 'orderItems', ITEMS) as OrderItemsPreview;
    expect([again.unmatched, again.summary.duplicate]).toEqual([[], 16]);
  });

  it('a failure while importing leaves nothing half imported (one transaction)', () => {
    const { db, shopId } = emptyShop();
    const other = createShop(db, { name: 'Other', trackFrom: '2026-11-01' });
    const foreign = createListing(db, { shopId: other.id, name: 'Not mine', unitCostCents: 100 });
    const p = preview(db, shopId, 'orderItems', ITEMS);
    expect(() => runImport(db, p, { choices: { '1003': { kind: 'match', listingId: foreign.id } }, at: AT, today: TODAY })).toThrow();
    expect(listOrdersFull(db, { shopIds: [shopId] })).toEqual([]);
    expect(listListings(db, { shopIds: [shopId] })).toEqual([]);
    expect(listImports(db, shopId)).toEqual([]);
  });
});

describe('S-14 flow (a → b → c → d)', () => {
  const fakePreview = (unmatched: number): ImportPreview =>
    ({ kind: 'orderItems', unmatched: Array.from({ length: unmatched }, (_, i) => ({ key: `k${i}` })) }) as unknown as ImportPreview;

  it('choose: kind and shop only on step a; file needs a shop (All shops asks "Which shop?")', () => {
    let s = initialImportFlow({ shopId: null });
    expect([s.step, s.kind, canChooseFile(s)]).toEqual(['choose', 'orderItems', false]);
    s = importFlowReducer(s, { type: 'chooseShop', shopId: 7 });
    s = importFlowReducer(s, { type: 'chooseKind', kind: 'deposits' });
    expect([s.shopId, s.kind, canChooseFile(s)]).toEqual([7, 'deposits', true]);
    expect(canChooseFile(importFlowReducer(s, { type: 'busy' }))).toBe(false);
  });

  it('file error stays on a with the message; cancel just stops the spinner', () => {
    let s = importFlowReducer(initialImportFlow({ shopId: 1 }), { type: 'busy' });
    expect(importFlowReducer(s, { type: 'cancelled' })).toMatchObject({ busy: false, step: 'choose', fileError: null });
    s = importFlowReducer(s, { type: 'fileError', message: 'This file has no orders.' });
    expect(s).toMatchObject({ busy: false, step: 'choose', fileError: 'This file has no orders.' });
    expect(importFlowReducer(s, { type: 'chooseKind', kind: 'orders' }).fileError).toBeNull();
  });

  it('b → c only when names need matching; back c → b → a; done; failed import keeps the step with a message', () => {
    let s = importFlowReducer(initialImportFlow({ shopId: 1 }), { type: 'previewReady', preview: fakePreview(2) });
    expect(s.step).toBe('preview');
    expect(importFlowReducer(s, { type: 'chooseKind', kind: 'orders' }).kind).toBe('orderItems');
    s = importFlowReducer(s, { type: 'toMatch' });
    expect(s.step).toBe('match');
    s = importFlowReducer(s, { type: 'setChoice', key: 'k1', choice: { kind: 'match', listingId: 9 } });
    expect(s.choices).toEqual({ k0: { kind: 'create' }, k1: { kind: 'match', listingId: 9 } });
    expect(importFlowReducer(s, { type: 'importFailed' })).toMatchObject({ step: 'match', saveError: 'Nothing was imported — something went wrong saving. Try again.' });
    s = importFlowReducer(s, { type: 'back' });
    expect(s.step).toBe('preview');
    s = importFlowReducer(s, { type: 'back' });
    expect([s.step, s.preview, s.choices]).toEqual(['choose', null, {}]);
    const none = importFlowReducer(initialImportFlow({ shopId: 1 }), { type: 'previewReady', preview: fakePreview(0) });
    expect([nextAfterPreview(none), importFlowReducer(none, { type: 'toMatch' }).step]).toEqual(['import', 'preview']);
    const done = importFlowReducer(none, { type: 'done', result: { lines: [] } as never });
    expect(done.step).toBe('done');
    expect(importFlowReducer(done, { type: 'reset' })).toEqual(initialImportFlow({ shopId: 1 }));
  });

  it('month range of a file: one month, two months, across a year', () => {
    expect(monthRange(['2026-11-30', '2026-11-02'])).toBe('Nov 2026');
    expect(monthRange(['2026-10-30', '2026-11-02'])).toBe('Oct – Nov 2026');
    expect(monthRange(['2025-12-30', '2026-01-02'])).toBe('Dec 2025 – Jan 2026');
    expect(monthRange([])).toBeNull();
  });
});

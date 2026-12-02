import { count, eq } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

import { US_STANDARD_FEES } from '../feeDefaults';
import { dumpAll, deleteAllData, replaceAllData, TABLE_NAMES } from '../repos/data';
import { createAdEntries, createDeposit, createOverhead, findOverlappingAdEntries, findSameDeposit, importDepositsCsv, listImports, listOverheads } from '../repos/entries';
import {
  addFeeScheduleVersion,
  countOrdersUsingFeeSchedule,
  deleteFeeSchedule,
  feeScheduleOn,
  listFeeSchedules,
  resetFeeSchedule,
  updateFeeSchedule,
} from '../repos/feeSchedules';
import {
  countListingOrders,
  createListing,
  deleteListing,
  deleteUnitCost,
  deleteVariation,
  findListingByEtsyId,
  findListingByName,
  findOrCreateVariation,
  getListing,
  listUnitCosts,
  listVariations,
  replaceUnitCost,
  resolveUnitCost,
  setUnitCost,
  unitCostOn,
  updateListing,
} from '../repos/listings';
import {
  createOrder,
  deleteOrder,
  getOrderFull,
  importOrdersCsv,
  listOrdersFull,
  orderRevenueCents,
  removeRefund,
  restoreOrder,
  setRefund,
  updateOrder,
  upsertOrderFromCsv,
  type OrderInput,
} from '../repos/orders';
import { getSetting, getSettings, updateSettings } from '../repos/settings';
import { archiveShop, createShop, deleteShop, listShops, reorderShops, shopCounts, updateShop } from '../repos/shops';
import * as schema from '../schema';
import { makeTestDb, makeTestFiles } from '../testing/testDb';
import { RepoError, type AppDb } from '../types';

const rows = (db: AppDb, t: SQLiteTable) => db.select({ n: count() }).from(t).get()!.n;

function setup() {
  const db = makeTestDb();
  const shop = createShop(db, { name: 'Willow & Wick', trackFrom: '2026-11-01' });
  const candle = createListing(db, { shopId: shop.id, name: 'Lavender Soy Candle 8 oz', unitCostCents: 650, defaultLabelCents: 480, priceCents: 2400 });
  return { db, shop, candle };
}

const order = (shopId: number, listingId: number, extra: Partial<OrderInput> = {}): OrderInput => ({
  shopId,
  orderDate: '2026-11-02',
  items: [{ listingId, qty: 1, unitPriceCents: 2400 }],
  shippingCents: 499,
  salesTaxCents: 203,
  ...extra,
});

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof RepoError ? e.code : String(e);
  }
  return null;
};

describe('shops', () => {
  it('a new shop gets the US standard fee schedule "from the beginning" with its Offsite rate', () => {
    const db = makeTestDb();
    const s = createShop(db, { name: 'Second Bloom', trackFrom: '2026-11-01', offsiteBp: 1200 });
    const [v] = listFeeSchedules(db, s.id);
    expect(v).toMatchObject({ ...US_STANDARD_FEES, offsiteBp: 1200, effectiveFrom: null, label: 'US standard' });
    expect(s).toMatchObject({ laborOn: false, laborRateCents: 1800, openingBalanceCents: 0, isSample: false, color: 'moss' });
  });

  it('names are unique ignoring case and spaces; sort follows creation; archive hides', () => {
    const { db, shop } = setup();
    expect(code(() => createShop(db, { name: '  willow &  wick ', trackFrom: '2026-11-01' }))).toBe('shop_name_taken');
    const b = createShop(db, { name: 'B', trackFrom: '2026-11-01' });
    expect(code(() => updateShop(db, b.id, { name: 'WILLOW & WICK' }))).toBe('shop_name_taken');
    expect(listShops(db).map((s) => s.id)).toEqual([shop.id, b.id]);
    reorderShops(db, [b.id, shop.id]);
    expect(listShops(db).map((s) => s.id)).toEqual([b.id, shop.id]);
    archiveShop(db, b.id, '2026-12-02T10:00:00Z');
    expect(listShops(db).map((s) => s.id)).toEqual([shop.id]);
    expect(listShops(db, { includeArchived: true })).toHaveLength(2);
  });

  it('the last shop cannot be deleted', () => {
    const { db, shop } = setup();
    expect(code(() => deleteShop(db, makeTestFiles(), shop.id))).toBe('last_shop');
  });

  it('deleting a shop deletes everything under it (rows + listing photos) and nothing of the other shop', () => {
    const { db, shop, candle } = setup();
    const other = createShop(db, { name: 'Second Bloom', trackFrom: '2026-11-01' });
    const vase = createListing(db, { shopId: other.id, name: 'Vase', unitCostCents: 1500 });
    updateListing(db, candle.id, { photoPath: `listings/${candle.id}.jpg` });
    updateListing(db, vase.id, { photoPath: `listings/${vase.id}.jpg` });
    const big = createListing(db, { shopId: shop.id, name: 'Custom', unitCostCents: 700, variations: [{ name: 'Large', unitCostCents: 1200 }] });
    const large = listVariations(db, big.id)[0];
    const o = createOrder(db, order(shop.id, candle.id), { refundDate: '2026-11-05', full: false, amountCents: 100 });
    createOrder(db, order(shop.id, big.id, { items: [{ listingId: big.id, variationId: large.id, qty: 1, unitPriceCents: 5200 }] }));
    createOrder(db, order(other.id, vase.id));
    addFeeScheduleVersion(db, shop.id, '2027-01-01', { txnBp: 700 });
    createAdEntries(db, [{ shopId: shop.id, listingId: candle.id, fromDate: '2026-11-01', toDate: '2026-11-30', spendCents: 1800 }]);
    createAdEntries(db, [{ shopId: shop.id, listingId: null, fromDate: '2026-11-16', toDate: '2026-11-30', spendCents: 1500 }]);
    createOverhead(db, { shopId: shop.id, month: '2026-11', name: 'Etsy Plus', amountCents: 1000 });
    createDeposit(db, { shopId: shop.id, depositDate: '2026-11-10', amountCents: 9000 });
    importDepositsCsv(db, { shopId: shop.id, rows: 1, deposits: [{ depositDate: '2026-11-24', amountCents: 12000 }], at: '2026-12-01T00:00:00Z' });
    updateSettings(db, { currentShop: shop.id });
    expect(shopCounts(db, shop.id)).toEqual({ orders: 2, listings: 2, adEntries: 2, deposits: 2 });

    const files = makeTestFiles([`listings/${candle.id}.jpg`, `listings/${vase.id}.jpg`]);
    deleteShop(db, files, shop.id);

    expect(files.files).toEqual(new Set([`listings/${vase.id}.jpg`]));
    expect(listShops(db).map((s) => s.id)).toEqual([other.id]);
    expect(getOrderFull(db, o.id)).toBeUndefined();
    const left = dumpAll(db);
    for (const t of TABLE_NAMES) {
      for (const r of left[t] as { shopId?: number }[]) if ('shopId' in r) expect(r.shopId).toBe(other.id);
    }
    expect(left.listings.map((l) => l.id)).toEqual([vase.id]);
    expect(left.order_items.every((i) => i.listingId === vase.id)).toBe(true);
    expect(left.refunds).toHaveLength(0);
    expect(left.variations).toHaveLength(0);
    expect(left.unit_costs.map((u) => u.listingId)).toEqual([vase.id]);
    expect(left.fee_schedules.map((f) => f.shopId)).toEqual([other.id]);
    expect(getSetting(db, 'currentShop')).toBe('all');
  });
});

describe('fee schedules', () => {
  it('versions "from a date": an order uses the latest version on or before its date', () => {
    const { db, shop, candle } = setup();
    const v2 = addFeeScheduleVersion(db, shop.id, '2027-01-01', { txnBp: 700 });
    expect(v2).toMatchObject({ txnBp: 700, procBp: 300, offsiteBp: 1500, label: 'Custom', effectiveFrom: '2027-01-01' });
    expect(feeScheduleOn(db, shop.id, '2026-12-31')!.txnBp).toBe(650);
    expect(feeScheduleOn(db, shop.id, '2027-01-01')!.txnBp).toBe(700);
    // Same date again replaces, no duplicate.
    addFeeScheduleVersion(db, shop.id, '2027-01-01', { txnBp: 720 });
    expect(listFeeSchedules(db, shop.id).map((v) => [v.effectiveFrom, v.txnBp])).toEqual([
      [null, 650],
      ['2027-01-01', 720],
    ]);
    createOrder(db, order(shop.id, candle.id, { orderDate: '2026-11-02' }));
    createOrder(db, order(shop.id, candle.id, { orderDate: '2027-01-05' }));
    createOrder(db, order(shop.id, candle.id, { orderDate: '2027-02-05' }));
    const [base, jan] = listFeeSchedules(db, shop.id);
    expect(countOrdersUsingFeeSchedule(db, base.id)).toBe(1);
    expect(countOrdersUsingFeeSchedule(db, jan.id)).toBe(2);
  });

  it('the base version keeps its "beginning" date and cannot be deleted; reset restores US defaults', () => {
    const { db, shop } = setup();
    const [base] = listFeeSchedules(db, shop.id);
    expect(code(() => deleteFeeSchedule(db, base.id))).toBe('base_version');
    expect(code(() => updateFeeSchedule(db, base.id, { effectiveFrom: '2026-01-01' }))).toBe('base_version');
    updateFeeSchedule(db, base.id, { txnBp: 999, refundProc: false });
    resetFeeSchedule(db, base.id);
    expect(listFeeSchedules(db, shop.id)[0]).toMatchObject({ ...US_STANDARD_FEES, offsiteBp: 1500 });
    const v = addFeeScheduleVersion(db, shop.id, '2027-01-01');
    deleteFeeSchedule(db, v.id);
    expect(listFeeSchedules(db, shop.id)).toHaveLength(1);
  });
});

describe('listings, variations, unit costs', () => {
  it('Etsy listing ID unique within a shop; CSV matching by ID and by name', () => {
    const { db, shop, candle } = setup();
    updateListing(db, candle.id, { etsyListingId: '1234567890' });
    expect(code(() => createListing(db, { shopId: shop.id, name: 'X', unitCostCents: 1, etsyListingId: '1234567890' }))).toBe('etsy_listing_id_taken');
    const other = createShop(db, { name: 'Other', trackFrom: '2026-11-01' });
    expect(code(() => createListing(db, { shopId: other.id, name: 'X', unitCostCents: 1, etsyListingId: '1234567890' }))).toBeNull();
    expect(findListingByEtsyId(db, shop.id, '1234567890')?.id).toBe(candle.id);
    expect(findListingByName(db, shop.id, '  lavender   SOY candle 8 OZ ')?.id).toBe(candle.id);
    expect(findListingByName(db, shop.id, 'Nope')).toBeUndefined();
  });

  it('a listing with orders cannot be deleted (archive instead, with the count); without orders it goes with its photo', () => {
    const { db, shop, candle } = setup();
    createOrder(db, order(shop.id, candle.id));
    createOrder(db, order(shop.id, candle.id));
    try {
      deleteListing(db, makeTestFiles(), candle.id);
      throw new Error('should throw');
    } catch (e) {
      expect(e).toMatchObject({ code: 'listing_has_orders', detail: 2 });
    }
    const spare = createListing(db, { shopId: shop.id, name: 'Spare', unitCostCents: 100, variations: [{ name: 'Big' }] });
    updateListing(db, spare.id, { photoPath: `listings/${spare.id}.jpg` });
    createAdEntries(db, [{ shopId: shop.id, listingId: spare.id, fromDate: '2026-11-01', toDate: '2026-11-07', spendCents: 100 }]);
    const files = makeTestFiles([`listings/${spare.id}.jpg`]);
    deleteListing(db, files, spare.id);
    expect(getListing(db, spare.id)).toBeUndefined();
    expect(files.files.size).toBe(0);
    expect(rows(db, schema.variations)).toBe(0);
    expect(rows(db, schema.adEntries)).toBe(0);
    expect(rows(db, schema.unitCosts)).toBe(1);
  });

  it('a variation with orders cannot be deleted; CSV variations are matched or created without a cost', () => {
    const { db, shop } = setup();
    const l = createListing(db, { shopId: shop.id, name: 'Custom Name Candle', unitCostCents: 700, variations: [{ name: 'Small 8 oz', unitCostCents: 700 }, { name: 'Large 16 oz', unitCostCents: 1200 }] });
    const [small, large] = listVariations(db, l.id);
    createOrder(db, order(shop.id, l.id, { items: [{ listingId: l.id, variationId: large.id, qty: 1, unitPriceCents: 5200 }] }));
    expect(code(() => deleteVariation(db, large.id))).toBe('variation_has_orders');
    deleteVariation(db, small.id);
    expect(findOrCreateVariation(db, l.id, ' large 16 OZ')).toMatchObject({ created: false, variation: { id: large.id } });
    const made = findOrCreateVariation(db, l.id, 'Medium 12 oz');
    expect(made.created).toBe(true);
    expect(unitCostOn(db, l.id, made.variation.id, '2026-11-20')).toBe(700); // uses the listing's cost
  });

  it('unit cost by date: latest version on or before the order date; variation first, then listing', () => {
    const { db, shop } = setup();
    const l = createListing(db, { shopId: shop.id, name: 'Cedar', unitCostCents: 920, variations: [{ name: 'Large', unitCostCents: 1500 }] });
    const [large] = listVariations(db, l.id);
    setUnitCost(db, { listingId: l.id, from: '2026-11-01', costCents: 1150 });
    setUnitCost(db, { listingId: l.id, from: '2026-12-01', costCents: 1200 });
    setUnitCost(db, { listingId: l.id, variationId: large.id, from: '2026-12-15', costCents: 1700 });
    expect(unitCostOn(db, l.id, null, '2026-10-31')).toBe(920);
    expect(unitCostOn(db, l.id, null, '2026-11-01')).toBe(1150);
    expect(unitCostOn(db, l.id, null, '2026-11-30')).toBe(1150);
    expect(unitCostOn(db, l.id, null, '2027-03-01')).toBe(1200);
    expect(unitCostOn(db, l.id, large.id, '2026-11-20')).toBe(1500);
    expect(unitCostOn(db, l.id, large.id, '2026-12-15')).toBe(1700);
    // Same day again replaces; the history reads base first.
    setUnitCost(db, { listingId: l.id, from: '2026-11-01', costCents: 1100 });
    expect(listUnitCosts(db, l.id).map((u) => [u.variationId, u.effectiveFrom, u.costCents])).toEqual([
      [null, null, 920],
      [null, '2026-11-01', 1100],
      [null, '2026-12-01', 1200],
      [large.id, null, 1500],
      [large.id, '2026-12-15', 1700],
    ]);
    // "From the beginning" of the listing can't be deleted; a dated row can.
    const rowsNow = listUnitCosts(db, l.id);
    expect(code(() => deleteUnitCost(db, rowsNow[0].id))).toBe('base_version');
    deleteUnitCost(db, rowsNow[2].id);
    expect(unitCostOn(db, l.id, null, '2027-03-01')).toBe(1100);
    // "All orders": the history becomes one cost.
    replaceUnitCost(db, { listingId: l.id, costCents: 1000 });
    expect(unitCostOn(db, l.id, null, '2026-11-15')).toBe(1000);
    expect(unitCostOn(db, l.id, large.id, '2026-11-15')).toBe(1500);
  });

  it('a CSV listing without cost "needs cost" until one is set; resolveUnitCost gives null', () => {
    const { db, shop } = setup();
    const l = createListing(db, { shopId: shop.id, name: 'From CSV', unitCostCents: null, priceCents: 1800 });
    expect(getListing(db, l.id)!.needsCost).toBe(true);
    expect(unitCostOn(db, l.id, null, '2026-11-02')).toBeNull();
    setUnitCost(db, { listingId: l.id, from: null, costCents: 300 });
    expect(getListing(db, l.id)!.needsCost).toBe(false);
    expect(resolveUnitCost([], null, '2026-11-02')).toBeNull();
  });

  it('counts the orders a cost change recalculates', () => {
    const { db, shop, candle } = setup();
    createOrder(db, order(shop.id, candle.id, { orderDate: '2026-11-02' }));
    createOrder(db, order(shop.id, candle.id, { orderDate: '2026-11-20' }));
    expect(countListingOrders(db, candle.id)).toBe(2);
    expect(countListingOrders(db, candle.id, '2026-11-10')).toBe(1);
  });
});

describe('orders', () => {
  it('order + items + refund are saved in one transaction (a bad item leaves nothing)', () => {
    const { db, shop, candle } = setup();
    const o = createOrder(db, order(shop.id, candle.id, { etsyOrderId: '3401' }), { refundDate: '2026-11-05', full: false, amountCents: 500, restockable: true });
    const full = getOrderFull(db, o.id)!;
    expect(full.items).toHaveLength(1);
    expect(full.refund).toMatchObject({ amountCents: 500, restockable: false, full: false }); // partial is never restockable
    expect(() => createOrder(db, order(shop.id, candle.id, { items: [{ listingId: candle.id, qty: 1, unitPriceCents: 1 }, { listingId: 9999, qty: 1, unitPriceCents: 1 }] }))).toThrow();
    expect(rows(db, schema.orders)).toBe(1);
    expect(rows(db, schema.orderItems)).toBe(1);
    expect(code(() => createOrder(db, order(shop.id, candle.id, { items: [] })))).toBe('order_needs_items');
  });

  it('Etsy order number unique within a shop (detail = the existing order to open)', () => {
    const { db, shop, candle } = setup();
    const o = createOrder(db, order(shop.id, candle.id, { etsyOrderId: '3416' }));
    try {
      createOrder(db, order(shop.id, candle.id, { etsyOrderId: '3416' }));
      throw new Error('should throw');
    } catch (e) {
      expect(e).toMatchObject({ code: 'etsy_order_id_taken', detail: o.id });
    }
    expect(code(() => updateOrder(db, o.id, order(shop.id, candle.id, { etsyOrderId: '3416' })))).toBeNull();
  });

  it('edit replaces items, marks the order edited, and a full refund follows the new Revenue', () => {
    const { db, shop, candle } = setup();
    const o = createOrder(db, order(shop.id, candle.id), { refundDate: '2026-11-29', full: true, amountCents: 2899, restockable: true });
    const edit = order(shop.id, candle.id, { items: [{ listingId: candle.id, qty: 2, unitPriceCents: 2400, itemDiscountCents: 100 }], couponCents: 200 });
    updateOrder(db, o.id, edit);
    const full = getOrderFull(db, o.id)!;
    expect(full.order.editedByUser).toBe(true);
    expect(full.items.map((i) => [i.qty, i.itemDiscountCents])).toEqual([[2, 100]]);
    expect(orderRevenueCents(edit)).toBe(4800 - 100 - 200 + 499);
    expect(full.refund).toMatchObject({ amountCents: 4999, restockable: true });
  });

  it('refund set / replace / remove; delete + Undo restores the same rows', () => {
    const { db, shop, candle } = setup();
    const o = createOrder(db, order(shop.id, candle.id));
    setRefund(db, o.id, { refundDate: '2026-11-15', full: false, amountCents: 1000 });
    setRefund(db, o.id, { refundDate: '2026-11-16', full: false, amountCents: 1200, returnLabelCents: 450, returnLabelOnEtsy: true });
    expect(rows(db, schema.refunds)).toBe(1);
    expect(getOrderFull(db, o.id)!.refund).toMatchObject({ amountCents: 1200, returnLabelCents: 450, returnLabelOnEtsy: true });
    const before = getOrderFull(db, o.id)!;
    const gone = deleteOrder(db, o.id)!;
    expect(rows(db, schema.orderItems)).toBe(0);
    expect(rows(db, schema.refunds)).toBe(0);
    restoreOrder(db, gone);
    expect(getOrderFull(db, o.id)).toEqual(before);
    removeRefund(db, o.id);
    expect(getOrderFull(db, o.id)!.refund).toBeNull();
  });

  it('lists orders with items and refunds by shop and date range, newest first', () => {
    const { db, shop, candle } = setup();
    const other = createShop(db, { name: 'Other', trackFrom: '2026-11-01' });
    const vase = createListing(db, { shopId: other.id, name: 'Vase', unitCostCents: 1 });
    const a = createOrder(db, order(shop.id, candle.id, { orderDate: '2026-11-02' }));
    const b = createOrder(db, order(shop.id, candle.id, { orderDate: '2026-11-20' }), { refundDate: '2026-11-21', full: false, amountCents: 1 });
    createOrder(db, order(shop.id, candle.id, { orderDate: '2026-12-01' }));
    createOrder(db, order(other.id, vase.id, { orderDate: '2026-11-03' }));
    const list = listOrdersFull(db, { shopIds: [shop.id], from: '2026-11-01', to: '2026-11-30' });
    expect(list.map((x) => x.order.id)).toEqual([b.id, a.id]);
    expect(list[0].refund?.amountCents).toBe(1);
    expect(list[1].items).toHaveLength(1);
    expect(listOrdersFull(db)).toHaveLength(4);
  });
});

describe('CSV upsert by (shop, Etsy order id) — §6 "Chống trùng"', () => {
  const at = '2026-12-01T09:00:00Z';
  const items = (listingId: number) => [{ listingId, qty: 1, unitPriceCents: 2400, etsyTransactionId: 't1' }];

  it('new → created; same again → skipped (duplicate); new refund / real fee → updated; hand-edited → kept edits', () => {
    const { db, shop, candle } = setup();
    const row = { etsyOrderId: '3401', orderDate: '2026-11-02', items: items(candle.id), shippingCents: 499, salesTaxCents: 203 };
    const first = upsertOrderFromCsv(db, shop.id, row, at);
    expect(first.result).toBe('created');
    expect(getOrderFull(db, first.orderId!)!.order).toMatchObject({ source: 'csv', importedAt: at, labelCents: null, labelOnEtsy: true, editedByUser: false });

    expect(upsertOrderFromCsv(db, shop.id, row, at).result).toBe('skipped');
    // Orders CSV for the same order: tax unchanged, real processing fee + partial refund are new.
    const ordersRow = { etsyOrderId: '3401', orderDate: '2026-11-02', salesTaxCents: 203, procFeeActualCents: 118, refund: { amountCents: 1000, refundDate: '2026-11-02' } };
    expect(upsertOrderFromCsv(db, shop.id, ordersRow, at).result).toBe('updated');
    const after = getOrderFull(db, first.orderId!)!;
    expect(after.order.procFeeActualCents).toBe(118);
    expect(after.refund).toMatchObject({ amountCents: 1000, full: false });
    expect(after.items).toHaveLength(1); // the Orders file carries no items: kept
    expect(upsertOrderFromCsv(db, shop.id, ordersRow, at).result).toBe('skipped');

    // The label is the seller's field (not in Etsy's CSVs): editing it doesn't stop later files.
    updateOrder(db, first.orderId!, order(shop.id, candle.id, { etsyOrderId: '3401', labelCents: 520 }));
    expect(upsertOrderFromCsv(db, shop.id, { ...ordersRow, procFeeActualCents: 119 }, at).result).toBe('updated');
    // A CSV field (sales tax) edited by hand → kept.
    updateOrder(db, first.orderId!, order(shop.id, candle.id, { etsyOrderId: '3401', labelCents: 520, salesTaxCents: 250 }));
    expect(upsertOrderFromCsv(db, shop.id, { ...ordersRow, procFeeActualCents: 120 }, at).result).toBe('kept_edits');
    expect(getOrderFull(db, first.orderId!)!.order).toMatchObject({ procFeeActualCents: 119, labelCents: 520, salesTaxCents: 250 });
  });

  it('Orders file for an unknown order → not_found; changed items → updated; other shop is separate', () => {
    const { db, shop, candle } = setup();
    expect(upsertOrderFromCsv(db, shop.id, { etsyOrderId: '9999', orderDate: '2026-11-02', salesTaxCents: 1 }, at)).toEqual({ result: 'not_found', orderId: null });
    const row = { etsyOrderId: '3403', orderDate: '2026-11-04', items: items(candle.id) };
    upsertOrderFromCsv(db, shop.id, row, at);
    const r = upsertOrderFromCsv(db, shop.id, { ...row, items: [{ ...row.items[0], qty: 2 }] }, at);
    expect(r.result).toBe('updated');
    expect(getOrderFull(db, r.orderId!)!.items[0].qty).toBe(2);
    const other = createShop(db, { name: 'Other', trackFrom: '2026-11-01' });
    const vase = createListing(db, { shopId: other.id, name: 'Vase', unitCostCents: 1 });
    expect(upsertOrderFromCsv(db, other.id, { ...row, items: items(vase.id) }, at).result).toBe('created');
  });

  it('a full refund entered by the seller is not replaced by the CSV adjusted total', () => {
    const { db, shop, candle } = setup();
    const { orderId } = upsertOrderFromCsv(db, shop.id, { etsyOrderId: '8806', orderDate: '2026-11-25', items: items(candle.id) }, at);
    setRefund(db, orderId!, { refundDate: '2026-11-29', full: true, amountCents: 2400, restockable: true });
    expect(upsertOrderFromCsv(db, shop.id, { etsyOrderId: '8806', orderDate: '2026-11-25', refund: { amountCents: 2400, refundDate: '2026-11-25' } }, at).result).toBe('skipped');
    expect(getOrderFull(db, orderId!)!.refund).toMatchObject({ full: true, restockable: true });
  });

  it('a whole file imports in one transaction with its log row (S-14d summary)', () => {
    const { db, shop, candle } = setup();
    upsertOrderFromCsv(db, shop.id, { etsyOrderId: '1', orderDate: '2026-11-02', items: items(candle.id) }, at);
    const edited = upsertOrderFromCsv(db, shop.id, { etsyOrderId: '2', orderDate: '2026-11-02', items: items(candle.id) }, at);
    updateOrder(db, edited.orderId!, order(shop.id, candle.id, { etsyOrderId: '2' }));
    const s = importOrdersCsv(db, {
      shopId: shop.id,
      kind: 'order_items',
      fileName: 'EtsySoldOrderItems2026-11.csv',
      rows: 5,
      at,
      errors: [{ row: 14, message: 'Currency is EUR — only USD shops are supported.' }],
      orders: [
        { etsyOrderId: '1', orderDate: '2026-11-02', items: items(candle.id) },
        { etsyOrderId: '2', orderDate: '2026-11-02', items: items(candle.id), salesTaxCents: 9 },
        { etsyOrderId: '3', orderDate: '2026-11-03', items: items(candle.id) },
        { etsyOrderId: '4', orderDate: '2026-11-04', items: items(candle.id) },
      ],
    });
    expect(s).toMatchObject({ created: 2, skipped: 1, keptEdits: 1, updated: 0, notFound: 0 });
    const [log] = listImports(db, shop.id);
    expect(log).toMatchObject({ kind: 'order_items', rows: 5, created: 2, skipped: 2, updated: 0, errors: [{ row: 14 }] });
    // A failing row rolls the whole file back.
    expect(() =>
      importOrdersCsv(db, { shopId: shop.id, kind: 'order_items', rows: 2, at, orders: [{ etsyOrderId: '5', orderDate: '2026-11-05', items: items(candle.id) }, { etsyOrderId: '6', orderDate: '2026-11-05', items: items(424242) }] }),
    ).toThrow();
    expect(listOrdersFull(db)).toHaveLength(4);
    expect(listImports(db)).toHaveLength(1);
  });
});

describe('ad entries, overheads, deposits', () => {
  it('finds overlapping entries of the same listing (or whole shop)', () => {
    const { db, shop, candle } = setup();
    createAdEntries(db, [
      { shopId: shop.id, listingId: candle.id, fromDate: '2026-11-01', toDate: '2026-11-30', spendCents: 1800 },
      { shopId: shop.id, listingId: null, fromDate: '2026-11-16', toDate: '2026-11-30', spendCents: 1500 },
    ]);
    expect(findOverlappingAdEntries(db, { shopId: shop.id, listingId: candle.id, from: '2026-11-30', to: '2026-12-06' })).toHaveLength(1);
    expect(findOverlappingAdEntries(db, { shopId: shop.id, listingId: candle.id, from: '2026-12-01', to: '2026-12-06' })).toHaveLength(0);
    expect(findOverlappingAdEntries(db, { shopId: shop.id, listingId: null, from: '2026-11-01', to: '2026-11-15' })).toHaveLength(0);
    expect(findOverlappingAdEntries(db, { shopId: shop.id, listingId: null, from: '2026-11-01', to: '2026-11-16' })).toHaveLength(1);
  });

  it('overheads in a month range include repeating ones until their end month', () => {
    const { db, shop } = setup();
    const plus = createOverhead(db, { shopId: shop.id, month: '2026-11', name: 'Etsy Plus', amountCents: 1000, repeats: true, chargedByEtsy: true });
    createOverhead(db, { shopId: shop.id, month: '2026-11', name: 'Wax', amountCents: 8600 });
    expect(listOverheads(db, { shopIds: [shop.id], fromMonth: '2026-11', toMonth: '2026-11' })).toHaveLength(2);
    expect(listOverheads(db, { shopIds: [shop.id], fromMonth: '2027-02', toMonth: '2027-02' }).map((o) => o.name)).toEqual(['Etsy Plus']);
    expect(listOverheads(db, { fromMonth: '2026-10', toMonth: '2026-10' })).toHaveLength(0);
    db.update(schema.overheads).set({ endMonth: '2026-12' }).where(eq(schema.overheads.id, plus.id)).run();
    expect(listOverheads(db, { fromMonth: '2027-01', toMonth: '2027-01' })).toHaveLength(0);
  });

  it('deposits: same date + amount is flagged; the CSV skips what is already there, counting duplicates', () => {
    const { db, shop } = setup();
    createDeposit(db, { shopId: shop.id, depositDate: '2026-11-24', amountCents: 12000 });
    expect(findSameDeposit(db, { shopId: shop.id, depositDate: '2026-11-24', amountCents: 12000 })).toBeDefined();
    const r = importDepositsCsv(db, {
      shopId: shop.id,
      rows: 4,
      at: '2026-12-01T00:00:00Z',
      deposits: [
        { depositDate: '2026-11-24', amountCents: 12000 },
        { depositDate: '2026-11-24', amountCents: 12000 },
        { depositDate: '2026-11-10', amountCents: 9000 },
        { depositDate: '2026-11-10', amountCents: 9000 },
      ],
    });
    expect(r).toMatchObject({ created: 3, skipped: 1 });
    expect(importDepositsCsv(db, { shopId: shop.id, rows: 1, at: '2026-12-02T00:00:00Z', deposits: [{ depositDate: '2026-11-10', amountCents: 9000 }] })).toMatchObject({ created: 0, skipped: 1 });
    expect(listImports(db, shop.id)[0]).toMatchObject({ kind: 'deposits', created: 0, skipped: 1 });
  });
});

describe('settings and whole-database operations', () => {
  it('settings: defaults, partial update, bad JSON falls back', () => {
    const db = makeTestDb();
    expect(getSettings(db).reminders).toEqual({ weeklyAds: true, weeklyAdsDay: 0, weeklyAdsTime: '19:00', backup: true });
    updateSettings(db, { theme: 'dark', currentShop: 'all' });
    db.insert(schema.settings).values({ key: 'appLock', value: '{oops' }).run();
    expect(getSettings(db)).toMatchObject({ theme: 'dark', currentShop: 'all', appLock: false });
  });

  it('dump → replace round-trips; delete all empties every table and the photo folder', () => {
    const { db, shop, candle } = setup();
    createOrder(db, order(shop.id, candle.id), { refundDate: '2026-11-05', full: false, amountCents: 100 });
    updateSettings(db, { onboarded: true });
    const dump = dumpAll(db);
    const fresh = makeTestDb();
    replaceAllData(fresh, dump);
    expect(dumpAll(fresh)).toEqual(dump);
    const files = makeTestFiles(['listings/1.jpg', 'listings/2.jpg']);
    deleteAllData(db, files);
    for (const t of TABLE_NAMES) expect(dumpAll(db)[t]).toHaveLength(0);
    expect(files.files.size).toBe(0);
    expect(createShop(db, { name: 'New', trackFrom: '2026-12-02' }).id).toBe(1);
  });
});

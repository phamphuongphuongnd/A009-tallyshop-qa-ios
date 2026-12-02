/** product.md §6: the three Etsy CSV files, matching, duplicates, and an end-to-end check against §8. */
import fs from 'fs';
import path from 'path';
import { EXPECTED_ORDERS, listings as sampleListings, sampleData, variations as sampleVariations } from '../../engine/__fixtures__/sample';
import { buildModel, payoutsForShop, type EngineData, type Order, type OrderItem, type Refund } from '../../engine';
import {
  buildListingMatcher,
  classifyDeposits,
  classifyItemsOrders,
  classifyOrderRows,
  isBuyerColumn,
  matchVariation,
  normalizeName,
  parseCsvDate,
  parseMoneyCents,
  parseVariations,
  readDepositsCsv,
  readEtsyCsv,
  readOrderItemsCsv,
  readOrdersCsv,
  readTable,
  summarizeImport,
  unmatchedItemNames,
  type CsvItemsOrder,
  type DepositsRead,
  type ExistingOrder,
  type OrderItemsRead,
  type OrdersRead,
} from '..';

const FIX = path.join(__dirname, '..', '__fixtures__');
const file = (name: string) => fs.readFileSync(path.join(FIX, name), 'utf8');
const ITEMS = file('willow-wick-order-items-2026-11.csv');
const ORDERS = file('willow-wick-orders-2026-11.csv');
const DEPOSITS = file('willow-wick-deposits-2026-11.csv');

function ok<T extends { ok: boolean }>(r: T | { ok: false }): T {
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r)}`);
  return r as T;
}

describe('values', () => {
  it.each([
    ['$1,234.56', 123456],
    ['1234.56', 123456],
    ['34.00', 3400],
    ['12', 1200],
    ['0.5', 50],
    ['-$5.00', -500],
    ['$-5.00', -500],
    ['($5.00)', -500],
    ['USD 3.10', 310],
    ['2.345', 235],
    ['2.344', 234],
  ])('money %s → %d cents', (s, c) => expect(parseMoneyCents(s)).toBe(c));

  it('empty money is null, junk is NaN', () => {
    expect(parseMoneyCents('')).toBeNull();
    expect(parseMoneyCents('  ')).toBeNull();
    expect(parseMoneyCents('ninety')).toBeNaN();
    expect(parseMoneyCents('12,00 €')).toBeNaN();
    expect(parseMoneyCents('$')).toBeNaN();
  });

  it.each([
    ['11/26/26', '2026-11-26'],
    ['11/26/2026', '2026-11-26'],
    ['1/5/2027', '2027-01-05'],
    ['2026-11-26', '2026-11-26'],
    ['2026-11-26 14:03:00', '2026-11-26'],
  ])('date %s → %s', (s, d) => expect(parseCsvDate(s)).toBe(d));

  it.each(['13/45/2026', '02/30/2026', 'Nov 26, 2026', '', '26.11.2026'])('bad date %s → null', (s) => {
    expect(parseCsvDate(s)).toBeNull();
  });

  it('variations "Name:Value", several, and commas inside a value', () => {
    expect(parseVariations('Size:Large 16 oz')).toEqual([{ name: 'Size', value: 'Large 16 oz' }]);
    expect(parseVariations('Size:Small,Scent:Cedar, Smoke')).toEqual([
      { name: 'Size', value: 'Small' },
      { name: 'Scent', value: 'Cedar, Smoke' },
    ]);
    expect(parseVariations('')).toEqual([]);
    expect(parseVariations('Personalization:')).toEqual([]);
  });

  it('buyer columns are recognised', () => {
    for (const h of ['buyer', 'full name', 'first name', 'last name', 'ship name', 'ship address1', 'ship city', 'ship state', 'ship zipcode', 'ship country', 'buyer user id', 'buyer email', 'street 1']) {
      expect(isBuyerColumn(h)).toBe(true);
    }
    for (const h of ['order id', 'item name', 'ship date', 'date shipped', 'order shipping']) expect(isBuyerColumn(h)).toBe(false);
  });
});

describe('readTable', () => {
  it('headers by name: BOM, case, spaces; empty lines skipped; row numbers as in a spreadsheet', () => {
    const t = readTable('﻿  ORDER ID , Item  Name,Buyer\r\n\r\n3416,"Cedar & Smoke, 12 oz",Jane\r\n') as Exclude<ReturnType<typeof readTable>, { kind: string }>;
    expect(t.headers).toEqual(['order id', 'item name']);
    expect(t.droppedColumns).toEqual(['buyer']);
    expect(t.rows).toEqual([{ rowNumber: 3, cells: { 'order id': '3416', 'item name': 'Cedar & Smoke, 12 oz' } }]);
  });

  it('empty file', () => {
    expect(readTable('')).toMatchObject({ kind: 'empty' });
    expect(readTable('\n\n  \n')).toMatchObject({ kind: 'empty' });
  });
});

describe('Order Items CSV', () => {
  const r = ok(readOrderItemsCsv(ITEMS)) as OrderItemsRead;

  it('groups 17 good rows into the 16 Willow & Wick orders; bad rows reported, their orders left out', () => {
    expect(r.rowCount).toBe(21);
    expect(r.orders.map((o) => o.etsyOrderId)).toEqual(EXPECTED_ORDERS.filter(([id]) => id.startsWith('34')).map(([id]) => id));
    expect(r.errors.map((e) => [e.rowNumber, e.code])).toEqual([
      [19, 'currency'],
      [20, 'badNumber'],
      [21, 'badDate'],
      [22, 'badNumber'],
    ]);
    expect(r.errors[0].message).toBe('Row 19: Currency is EUR — only USD shops are supported.');
  });

  it('never returns buyer data', () => {
    expect(r.ignoredColumns).toEqual(
      expect.arrayContaining(['buyer', 'ship name', 'ship address1', 'ship city', 'ship state', 'ship zipcode', 'ship country']),
    );
    expect(JSON.stringify(r)).not.toMatch(/Jane|Main St|Portland|97201/);
  });

  it('order-level shipping / tax / shipping discount are taken once; items keep their own fields', () => {
    const o3406 = r.orders.find((o) => o.etsyOrderId === '3406')!;
    expect(o3406).toMatchObject({ orderDate: '2026-11-08', shippingCents: 499, salesTaxCents: 287, shippingDiscountCents: 0 });
    expect(o3406.items.map((i) => [i.itemName, i.qty, i.unitPriceCents, i.etsyListingId])).toEqual([
      ['Wax Melt Sampler', 1, 1200, '1003'],
      ['Lavender Soy Candle 8 oz', 1, 2400, '1001'],
    ]);
    const o3412 = r.orders.find((o) => o.etsyOrderId === '3412')!;
    expect(o3412.shippingDiscountCents).toBe(499);
    const o3409 = r.orders.find((o) => o.etsyOrderId === '3409')!;
    expect(o3409.items[0]).toMatchObject({ itemDiscountCents: 340, itemTotalCents: 3060, sku: 'WW-1002' });
    expect(o3409.items[0].etsyTransactionId).toMatch(/^9000\d\d$/);
  });

  it('variations: "Size:Large 16 oz" → "Large 16 oz"', () => {
    const o = r.orders.find((x) => x.etsyOrderId === '3408')!;
    expect(o.items[0].variationName).toBe('Large 16 oz');
    expect(r.orders.find((x) => x.etsyOrderId === '3401')!.items[0].variationName).toBeNull();
  });

  it('missing required column → file error naming it', () => {
    const bad = readOrderItemsCsv('Sale Date,Item Name,Quantity,Price\n11/02/2026,Candle,1,24.00\n');
    expect(bad).toEqual({
      ok: false,
      kind: 'orderItems',
      error: { kind: 'missingColumn', column: 'Order ID', message: "This doesn't look like an Etsy Order Items CSV. Missing column: Order ID." },
    });
  });

  it('header only → "This file has no orders."', () => {
    expect(readOrderItemsCsv('Sale Date,Item Name,Quantity,Price,Order ID\n')).toMatchObject({ ok: false, error: { kind: 'empty', message: 'This file has no orders.' } });
  });

  it('a Deposits file chosen as Order Items is refused', () => {
    expect(readEtsyCsv('orderItems', DEPOSITS)).toMatchObject({ ok: false, error: { kind: 'missingColumn', column: 'Sale Date' } });
  });

  it('empty Order ID and empty Item Name are row errors', () => {
    const t = ok(readOrderItemsCsv('Sale Date,Item Name,Quantity,Price,Order ID\n11/02/2026,,1,24.00,1\n11/02/2026,Candle,1,24.00,\n')) as OrderItemsRead;
    expect(t.orders).toEqual([]);
    expect(t.errors.map((e) => e.code)).toEqual(['missingValue', 'missingValue']);
  });
});

describe('Orders CSV', () => {
  const r = ok(readOrdersCsv(ORDERS)) as OrdersRead;

  it('reads Card Processing Fees as the real fee and Adjusted Order Total as a refund', () => {
    expect(r.orders).toHaveLength(16);
    const o = r.orders.find((x) => x.etsyOrderId === '3408')!;
    expect(o).toMatchObject({ orderDate: '2026-11-11', orderTotalCents: 5564, adjustedOrderTotalCents: 4564, refundCents: 1000, procFeeActualCents: 192, salesTaxCents: 364 });
    expect(r.orders.find((x) => x.etsyOrderId === '3401')!.refundCents).toBe(0);
    expect(r.orders.find((x) => x.etsyOrderId === '3406')!.orderValueCents).toBe(3600);
  });

  it('currency ≠ USD and missing Order ID are row errors; buyer and street columns ignored', () => {
    expect(r.errors.map((e) => [e.rowNumber, e.code, e.column])).toEqual([
      [18, 'currency', 'Currency'],
      [19, 'missingValue', 'Order ID'],
    ]);
    expect(r.ignoredColumns).toEqual(expect.arrayContaining(['buyer user id', 'full name', 'first name', 'last name', 'street 1', 'street 2', 'buyer']));
    expect(JSON.stringify(r)).not.toMatch(/Jane|janebuyer|Main St/);
  });

  it('a repeated Order ID is read once', () => {
    const t = ok(readOrdersCsv('Sale Date,Order ID,Order Total\n11/02/26,1,$10.00\n11/02/26,1,$10.00\n')) as OrdersRead;
    expect(t.orders).toHaveLength(1);
  });
});

describe('Deposits CSV', () => {
  const r = ok(readDepositsCsv(DEPOSITS)) as DepositsRead;
  it('reads deposits; bad amount and CAD are row errors', () => {
    expect(r.deposits.map((d) => [d.depositDate, d.amountCents])).toEqual([
      ['2026-11-10', 9000],
      ['2026-11-24', 12000],
    ]);
    expect(r.errors.map((e) => [e.rowNumber, e.code])).toEqual([
      [4, 'badNumber'],
      [5, 'currency'],
    ]);
    expect(r.rowCount).toBe(4);
  });

  it('duplicates: same date + amount as a saved deposit (each saved one matches once)', () => {
    const c = classifyDeposits(r.deposits, [{ depositDate: '2026-11-10', amountCents: 9000 }]);
    expect(c.map((x) => x.status)).toEqual(['duplicate', 'new']);
    const twice = classifyDeposits([...r.deposits, r.deposits[0]], [{ depositDate: '2026-11-10', amountCents: 9000 }]);
    expect(twice.map((x) => x.status)).toEqual(['duplicate', 'new', 'new']);
  });

  it('missing Amount column', () => {
    expect(readDepositsCsv('Date,Currency\n2026-11-10,USD\n')).toMatchObject({ ok: false, error: { column: 'Amount' } });
    expect(readDepositsCsv('Date,Amount\n')).toMatchObject({ ok: false, error: { kind: 'empty', message: 'This file has no deposits.' } });
  });
});

describe('listing matching (Listing ID → name → ask)', () => {
  const refs = [
    { id: 'L1', name: 'Lavender Soy Candle 8 oz', etsyListingId: '1001' },
    { id: 'L2', name: 'Cedar & Smoke Candle 12 oz' },
    { id: 'OLD', name: 'Wax Melt Sampler', archivedAt: '2026-01-01' },
    { id: 'L3', name: 'Wax  Melt Sampler ' },
  ];
  const m = buildListingMatcher(refs);

  it('Listing ID first, then name without case / extra spaces; active listing wins over archived', () => {
    expect(m.match({ etsyListingId: '1001', itemName: 'Renamed on Etsy' })).toEqual({ by: 'etsyId', listingId: 'L1' });
    expect(m.match({ etsyListingId: '9999', itemName: '  cedar & smoke  candle 12 OZ' })).toEqual({ by: 'name', listingId: 'L2' });
    expect(m.match({ etsyListingId: null, itemName: 'wax melt sampler' })).toEqual({ by: 'name', listingId: 'L3' });
    expect(m.match({ etsyListingId: null, itemName: 'Gift Card' })).toEqual({ by: 'none' });
    expect(normalizeName('  A   b ')).toBe('a b');
  });

  it('variation by name; none → null (create a new one)', () => {
    const vs = [{ id: 'v1', listingId: 'L4', name: 'Large 16 oz' }];
    expect(matchVariation('L4', 'large 16 OZ', vs)).toBe('v1');
    expect(matchVariation('L4', 'Huge', vs)).toBeNull();
    expect(matchVariation('L1', 'Large 16 oz', vs)).toBeNull();
    expect(matchVariation('L4', null, vs)).toBeNull();
  });

  it('S-14c: unmatched names listed once with price, variations and order count', () => {
    const csv = [
      'Sale Date,Item Name,Quantity,Price,Order ID,Listing ID,Variations,SKU',
      '11/02/2026,Gift Card Candle,1,15.00,1,555,Size:Small,GC',
      '11/03/2026,Gift Card Candle,2,15.00,2,555,Size:Big,GC',
      '11/03/2026,Lavender Soy Candle 8 oz,1,24.00,2,1001,,',
    ].join('\n');
    const r = ok(readOrderItemsCsv(csv)) as OrderItemsRead;
    expect(unmatchedItemNames(r.orders, m)).toEqual([
      { itemName: 'Gift Card Candle', etsyListingId: '555', priceCents: 1500, sku: 'GC', variationNames: ['Small', 'Big'], orderCount: 2 },
    ]);
  });
});

describe('new / duplicate / updated / kept your edits', () => {
  const items = (ok(readOrderItemsCsv(ITEMS)) as OrderItemsRead).orders;
  const rows = (ok(readOrdersCsv(ORDERS)) as OrdersRead).orders;
  const existingFrom = (o: CsvItemsOrder, over: Partial<ExistingOrder> = {}): ExistingOrder => ({
    id: `db-${o.etsyOrderId}`,
    etsyOrderId: o.etsyOrderId,
    editedByUser: false,
    shippingCents: o.shippingCents,
    shippingDiscountCents: o.shippingDiscountCents,
    salesTaxCents: o.salesTaxCents,
    procFeeActualCents: null,
    refundCents: 0,
    items: o.items.map((i) => ({ qty: i.qty, unitPriceCents: i.unitPriceCents, itemDiscountCents: i.itemDiscountCents })),
    ...over,
  });

  it('Order Items: unknown → new, same → duplicate, changed → updated, changed but edited by hand → kept', () => {
    const existing = [
      existingFrom(items[0]),
      existingFrom(items[1], { salesTaxCents: 1 }),
      existingFrom(items[2], { editedByUser: true, shippingCents: 0 }),
      existingFrom(items[3], { editedByUser: true }),
    ];
    const c = classifyItemsOrders(items, existing);
    expect(c.slice(0, 5).map((x) => [x.row.etsyOrderId, x.status, x.changes])).toEqual([
      ['3401', 'duplicate', []],
      ['3402', 'updated', ['salesTax']],
      ['3403', 'keptUserEdits', ['shipping']],
      ['3404', 'duplicate', []],
      ['3405', 'new', []],
    ]);
    expect(c[1].existingId).toBe('db-3402');
    expect(summarizeImport(21, c, 4)).toEqual({ rows: 21, new: 12, duplicate: 2, updated: 1, keptUserEdits: 1, notInApp: 0, errorRows: 4 });
  });

  it('Orders: real fee / refund differences → updated; not imported yet → notInApp', () => {
    const existing = items.slice(0, 10).map((o) => existingFrom(o));
    existing[7] = existingFrom(items[7], { procFeeActualCents: 192, refundCents: 1000 }); // 3408 already up to date
    const c = classifyOrderRows(rows, existing);
    const by = Object.fromEntries(c.map((x) => [x.row.etsyOrderId, x]));
    expect(by['3401']).toMatchObject({ status: 'updated', changes: ['procFee'] });
    expect(by['3408']).toMatchObject({ status: 'duplicate', changes: [] });
    expect(by['3416']).toMatchObject({ status: 'notInApp' });
    const edited = classifyOrderRows(rows.slice(7, 8), [existingFrom(items[7], { editedByUser: true })]);
    expect(edited[0]).toMatchObject({ status: 'keptUserEdits', changes: ['procFee', 'refund'] });
  });
});

describe('end to end: CSV → engine → §8.3 Willow & Wick to the cent', () => {
  it('Order Items + Orders + Deposits rebuild the sample numbers', () => {
    const itemsRead = ok(readOrderItemsCsv(ITEMS)) as OrderItemsRead;
    const ordersRead = ok(readOrdersCsv(ORDERS)) as OrdersRead;
    const depositsRead = ok(readDepositsCsv(DEPOSITS)) as DepositsRead;

    const base = sampleData();
    const ww = sampleListings.filter((l) => l.shopId === 'WW').map((l, i) => ({ ...l, etsyListingId: String(1001 + i) }));
    const matcher = buildListingMatcher(ww);
    const orders: Order[] = [];
    const orderItems: OrderItem[] = [];
    for (const o of itemsRead.orders) {
      orders.push({
        id: o.etsyOrderId,
        shopId: 'WW',
        etsyOrderId: o.etsyOrderId,
        orderDate: o.orderDate,
        shippingCents: o.shippingCents,
        shippingDiscountCents: o.shippingDiscountCents,
        couponCents: 0,
        giftWrapCents: 0,
        salesTaxCents: o.salesTaxCents,
        offsite: ['3402', '3408', '3411'].includes(o.etsyOrderId), // Offsite is not in Etsy's CSVs; set by hand.
        labelCents: o.etsyOrderId === '3406' ? 610 : null,
        labelOnEtsy: true,
        procFeeActualCents: null,
        source: 'csv',
      });
      o.items.forEach((it, i) => {
        const mt = matcher.match(it);
        if (mt.by === 'none') throw new Error(`unmatched ${it.itemName}`);
        orderItems.push({
          id: `${o.etsyOrderId}-${i}`,
          orderId: o.etsyOrderId,
          listingId: mt.listingId,
          variationId: matchVariation(mt.listingId, it.variationName, sampleVariations),
          qty: it.qty,
          unitPriceCents: it.unitPriceCents,
          itemDiscountCents: it.itemDiscountCents,
          etsyTransactionId: it.etsyTransactionId,
        });
      });
    }
    const refunds: Refund[] = [];
    for (const r of ordersRead.orders) {
      const o = orders.find((x) => x.etsyOrderId === r.etsyOrderId)!;
      o.procFeeActualCents = r.procFeeActualCents;
      if (r.refundCents > 0) {
        refunds.push({ id: `R${o.id}`, orderId: o.id, refundDate: '2026-11-15', amountCents: r.refundCents, restockable: false, returnLabelCents: 0, returnLabelOnEtsy: false });
      }
    }
    const data: EngineData = {
      ...base,
      shops: base.shops.filter((s) => s.id === 'WW'),
      listings: ww,
      orders,
      orderItems,
      refunds,
      deposits: depositsRead.deposits.map((d, i) => ({ id: `d${i}`, shopId: 'WW', depositDate: d.depositDate, amountCents: d.amountCents, source: 'csv' as const })),
    };
    const m = buildModel(data);
    for (const [id, tax, rev, txn, proc, renew, off, label, cost, refundNet, pba, payout] of EXPECTED_ORDERS.filter(([x]) => x.startsWith('34'))) {
      const o = m.orderResultById.get(id)!;
      expect([id, o.salesTax, o.revenue, o.txnFee, o.procFee, o.renewalFee, o.offsiteFee, o.label, o.unitCost, o.refundNet, o.profitBeforeAds, o.estimatedPayout]).toEqual([
        id, tax, rev, txn, proc, renew, off, label, cost, refundNet, pba, payout,
      ]);
      expect(o.procFeeEstimated).toBe(false);
    }
    expect(payoutsForShop(m, 'WW').heldByEtsyCents).toBe(3113);
  });
});

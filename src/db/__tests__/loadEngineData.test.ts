import { createListing } from '../repos/listings';
import { createOrder } from '../repos/orders';
import { createDeposit, createOverhead } from '../repos/entries';
import { createShop } from '../repos/shops';
import { seedBigData } from '../testing/bigData';
import { makeTestDb } from '../testing/testDb';
import { loadEngineData } from '../toEngine';

describe('loadEngineData on a larger data set (B-11 / B-12 loader)', () => {
  const db = makeTestDb();
  seedBigData(db, { shops: 3, listings: 60, orders: 600, adEntries: 90 });
  const all = loadEngineData(db, { throughMonth: '2026-12' });

  it('loads every row once, with real booleans and the fields the engine reads', () => {
    expect([all.shops.length, all.listings.length, all.orders.length, all.refunds.length, all.adEntries.length, all.deposits.length]).toEqual([3, 60, 600, 30, 90, 200]);
    expect(all.orderItems).toHaveLength(600 + 200);
    expect(all.orders.every((o) => typeof o.offsite === 'boolean' && typeof o.labelOnEtsy === 'boolean')).toBe(true);
    expect(all.refunds.filter((r) => r.restockable)).toHaveLength(15);
    expect(all.orders.find((o) => o.etsyOrderId === '100020')).toMatchObject({ offsite: true, shippingCents: 499, labelCents: null, procFeeActualCents: 140 });
  });

  it('a shop filter returns exactly that shop’s rows, items of one order in insertion order', () => {
    const one = loadEngineData(db, { shopIds: [2], throughMonth: '2026-12' });
    const orderIds = new Set(all.orders.filter((o) => o.shopId === 2).map((o) => o.id));
    expect(new Set(one.orders.map((o) => o.id))).toEqual(orderIds);
    expect(one.orderItems).toEqual(all.orderItems.filter((i) => orderIds.has(i.orderId)));
    expect(one.refunds).toEqual(all.refunds.filter((r) => orderIds.has(r.orderId)));
    expect(one.listings.every((l) => l.shopId === 2)).toBe(true);
    expect(one.adEntries.every((a) => a.shopId === 2)).toBe(true);
    const twoOrders = all.orderItems.filter((i) => i.orderId === 3);
    expect(twoOrders.length).toBeGreaterThan(0);
    expect(twoOrders.map((i) => Number(i.id))).toEqual(twoOrders.map((i) => Number(i.id)).sort((a, b) => a - b));
  });
});

describe('JSON read path equals the value-by-value path (B-35)', () => {
  const HARD = ['plain', 'He said "hi" \ \\ \'quoted\'', 'line1\nline2\ttab\r\n', 'ünï © 日本語 😀 𝒳', '</script> ]; DROP TABLE orders; --', '', ' ', 'a\u0001\u001f\u007f\u2028\u2029b'];

  it('same EngineData for hard text, null columns, negative and 2^53-1 integers, many rows, a shop filter', () => {
    const db = makeTestDb();
    seedBigData(db, { shops: 2, listings: 24, orders: 400, adEntries: 40 });
    const shop = createShop(db, { name: HARD[1], trackFrom: '2026-01-01', openingBalanceCents: -Number.MAX_SAFE_INTEGER, laborRateCents: Number.MAX_SAFE_INTEGER });
    HARD.forEach((name, i) => {
      const l = createListing(db, { shopId: shop.id, name: `${name}${i}`, unitCostCents: i % 2 ? null : 100, variations: [{ name }] });
      createOrder(db, { shopId: shop.id, etsyOrderId: i % 2 ? null : String(900000 + i), orderDate: '2026-12-01', items: [{ listingId: l.id, qty: 1, unitPriceCents: Number.MAX_SAFE_INTEGER - 5 }], note: name });
      createDeposit(db, { shopId: shop.id, depositDate: '2026-12-02', amountCents: -i, note: name });
      createOverhead(db, { shopId: shop.id, month: '2026-11', name, amountCents: 5, repeats: i % 2 === 0, chargedByEtsy: true });
    });
    for (const shopIds of [undefined, [shop.id], [1, 3]]) {
      const rows = loadEngineData(db, { shopIds, throughMonth: '2027-02', read: 'rows' });
      const json = loadEngineData(db, { shopIds, throughMonth: '2027-02', read: 'json' });
      expect(json).toEqual(rows);
      expect(JSON.stringify(json)).toBe(JSON.stringify(rows)); // key order and null vs undefined too
    }
    const loaded = loadEngineData(db, { shopIds: [shop.id], throughMonth: '2026-12' });
    expect(loaded.shops[0]).toMatchObject({ name: HARD[1], openingBalanceCents: -Number.MAX_SAFE_INTEGER });
    expect(loaded.listings.map((l) => l.name)).toEqual(HARD.map((n, i) => `${n}${i}`.trim())); // createListing trims the name
  });

  it('falls back to reading rows when SQLite has no JSON functions', () => {
    const db = makeTestDb();
    seedBigData(db, { shops: 2, listings: 12, orders: 60, adEntries: 10 });
    const real = db.values.bind(db);
    const calls: string[] = [];
    (db as { values: unknown }).values = ((q: { queryChunks?: unknown }) => {
      const text = JSON.stringify(q);
      calls.push(text.includes('json_group_array') ? 'json' : 'rows');
      if (text.includes('json_group_array')) throw new Error('no such function: json_group_array');
      return (real as (x: unknown) => unknown)(q);
    }) as never;
    const out = loadEngineData(db, { throughMonth: '2026-12' });
    expect(calls.filter((c) => c === 'json')).toHaveLength(11);
    expect(calls.filter((c) => c === 'rows')).toHaveLength(11);
    expect(out.orders).toHaveLength(60);
    expect(out).toEqual(loadEngineData(db, { throughMonth: '2026-12', read: 'rows' }));
  });
});

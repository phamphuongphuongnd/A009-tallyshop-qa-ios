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
    expect(all.orders.find((o) => o.etsyOrderId === '100020')).toMatchObject({ offsite: true, shippingCents: 499, labelCents: null, procFeeActualCents: 140, source: 'csv' });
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

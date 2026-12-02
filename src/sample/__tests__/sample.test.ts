import { getSetting, updateSettings } from '../../db/repos/settings';
import { createListing, resolveUnitCost } from '../../db/repos/listings';
import { createOrder } from '../../db/repos/orders';
import { createShop, listShops } from '../../db/repos/shops';
import { makeTestDb, makeTestFiles } from '../../db/testing/testDb';
import { loadEngineData } from '../../db/toEngine';
import type { EngineData } from '@/engine/types';
import { hasSampleShops, listSampleShops, loadSampleShops, removeSampleShops } from '..';

/**
 * product.md §8.3, every column the order's own data decides (cents):
 * [order, revenue, tax, txn, proc, renew, offsite, label, cost, refundNet, profitBeforeAds, payout].
 */
const TABLE_8_3: [string, number, number, number, number, number, number, number, number, number, number, number][] = [
  ['3401', 2899, 203, 188, 118, 20, 0, 480, 650, 0, 1443, 2093],
  ['3402', 3400, 238, 221, 134, 20, 510, 740, 1150, 0, 625, 1775],
  ['3403', 5299, 371, 344, 195, 40, 0, 480, 1300, 0, 2940, 4240],
  ['3404', 3400, 238, 221, 134, 20, 0, 740, 1150, 0, 1135, 2285],
  ['3405', 3900, 273, 254, 150, 20, 0, 610, 700, 0, 2166, 2866],
  ['3406', 4099, 287, 266, 157, 40, 0, 610, 890, 0, 2136, 3026],
  ['3407', 3400, 238, 221, 134, 20, 0, 740, 1150, 0, 1135, 2285],
  ['3408', 5200, 364, 338, 192, 20, 780, 610, 1200, 748, 1312, 3260],
  ['3409', 3060, 214, 199, 123, 20, 0, 740, 1150, 0, 828, 1978],
  ['3410', 2899, 203, 188, 118, 20, 0, 480, 650, 0, 1443, 2093],
  ['3411', 3400, 238, 221, 134, 20, 510, 740, 1150, 0, 625, 1775],
  ['3412', 2400, 168, 156, 102, 40, 0, 420, 480, 0, 1202, 1682],
  ['3413', 5200, 364, 338, 192, 20, 0, 610, 1200, 0, 2840, 4040],
  ['3414', 3400, 238, 221, 134, 20, 0, 740, 1150, 0, 1135, 2285],
  ['3415', 2899, 203, 188, 118, 20, 0, 480, 650, 0, 1443, 2093],
  ['3416', 3400, 238, 221, 134, 20, 0, 740, 1150, 0, 1135, 2285],
  ['8801', 4800, 336, 312, 179, 20, 0, 1150, 1200, 0, 1939, 3139],
  ['8802', 3600, 252, 234, 141, 20, 432, 890, 800, 0, 1083, 1883],
  ['8803', 6400, 448, 416, 230, 20, 0, 1280, 1500, 0, 2954, 4454],
  ['8804', 3399, 238, 221, 134, 20, 0, 520, 500, 0, 2004, 2504],
  ['8805', 6400, 448, 416, 230, 40, 0, 1150, 1300, 0, 3264, 4564],
  ['8806', 4800, 336, 312, 179, 20, 0, 1150, 1200, 3109, -1170, 3139],
];

/** Half-up to the cent (positive amounts only here). */
const bp = (cents: number, rate: number) => Math.floor((cents * rate + 5000) / 10000);
const ratio = (x: number, num: number, den: number) => Math.floor((x * num * 2 + den) / (2 * den));

/**
 * A deliberately small re-statement of §3.3 for ONE order — only to prove the stored sample values are the §8 ones.
 * The real calculation is the engine's (1B); this never ships.
 */
function orderNumbers(d: EngineData, orderId: number | string) {
  const o = d.orders.find((x) => x.id === orderId)!;
  const items = d.orderItems.filter((i) => i.orderId === o.id);
  const fee = d.feeSchedules.filter((f) => f.shopId === o.shopId && (f.effectiveFrom === null || f.effectiveFrom <= o.orderDate)).at(-1)!;
  const revenue = items.reduce((s, i) => s + i.unitPriceCents * i.qty - i.itemDiscountCents, 0) - o.couponCents + o.shippingCents - o.shippingDiscountCents + o.giftWrapCents;
  const txn = bp(revenue, fee.txnBp);
  const proc = o.procFeeActualCents ?? bp(revenue + o.salesTaxCents, fee.procBp) + fee.procFixedCents;
  const renew = fee.renewalOn ? fee.renewalCents * items.reduce((s, i) => s + i.qty, 0) : 0;
  const offsite = o.offsite ? Math.min(bp(revenue, fee.offsiteBp), fee.offsiteCapCents) : 0;
  const label = o.labelCents ?? Math.max(...items.map((i) => d.listings.find((l) => l.id === i.listingId)!.defaultLabelCents));
  const cost = items.reduce((s, i) => s + i.qty * (resolveUnitCost(d.unitCosts.filter((u) => u.listingId === i.listingId) as never, i.variationId as number | null, o.orderDate) ?? 0), 0);
  const r = d.refunds.find((x) => x.orderId === o.id);
  let refundNet = 0;
  if (r) {
    const R = r.amountCents;
    const credits = (fee.refundTxn ? ratio(txn, R, revenue) : 0) + (fee.refundProc ? ratio(proc, R, revenue) : 0) + (fee.refundOffsite ? ratio(offsite, R, revenue) : 0);
    refundNet = R - credits - (r.restockable ? cost : 0) + r.returnLabelCents;
  }
  const fees = txn + proc + renew + offsite;
  return [o.etsyOrderId, revenue, o.salesTaxCents, txn, proc, renew, offsite, label, cost, refundNet, revenue - fees - label - cost - refundNet, revenue - fees - (o.labelOnEtsy ? label : 0)];
}

describe('sample shops (product.md §8) — load → read → toEngine', () => {
  const db = makeTestDb();
  const ids = loadSampleShops(db);
  const data = loadEngineData(db, { throughMonth: '2026-11' });
  const shopOf = (name: string) => data.shops.find((s) => s.name === name)!;
  const ww = () => shopOf('Willow & Wick');
  const sb = () => shopOf('Second Bloom Vintage');

  it('loads every row of §8, flagged as sample', () => {
    expect(ids).toHaveLength(2);
    expect(listSampleShops(db).every((s) => s.isSample)).toBe(true);
    expect({
      shops: data.shops.length,
      feeSchedules: data.feeSchedules.length,
      listings: data.listings.length,
      variations: data.variations.length,
      unitCosts: data.unitCosts.length,
      orders: data.orders.length,
      orderItems: data.orderItems.length,
      refunds: data.refunds.length,
      adEntries: data.adEntries.length,
      overheads: data.overheads.length,
      deposits: data.deposits.length,
    }).toEqual({ shops: 2, feeSchedules: 2, listings: 8, variations: 2, unitCosts: 10, orders: 22, orderItems: 24, refunds: 2, adEntries: 3, overheads: 2, deposits: 3 });
  });

  it('§8.1 shops: Offsite, labor, payouts start, opening balance (booleans are real booleans)', () => {
    expect(ww()).toMatchObject({ offsiteBp: 1500, offsiteOptedOut: false, laborOn: true, laborRateCents: 1800, trackFrom: '2026-11-01', openingBalanceCents: 0, archivedAt: null });
    expect(sb()).toMatchObject({ offsiteBp: 1200, offsiteOptedOut: false, laborOn: false, trackFrom: '2026-11-01', openingBalanceCents: 0 });
    expect(typeof ww().laborOn).toBe('boolean');
  });

  it('§3.2 US standard fee schedule from the beginning, Offsite per shop', () => {
    const common = { effectiveFrom: null, txnBp: 650, procBp: 300, procFixedCents: 25, renewalCents: 20, renewalOn: true, offsiteCapCents: 10000, refundTxn: true, refundProc: true, refundOffsite: true, label: 'US standard' };
    expect(data.feeSchedules.find((f) => f.shopId === ww().id)).toEqual({ id: expect.any(Number), shopId: ww().id, offsiteBp: 1500, ...common });
    expect(data.feeSchedules.find((f) => f.shopId === sb().id)).toEqual({ id: expect.any(Number), shopId: sb().id, offsiteBp: 1200, ...common });
  });

  it('§8.2 listings: unit cost, default label, labor minutes, L4 variations with their own cost', () => {
    const byName = (n: string) => data.listings.find((l) => l.name === n)!;
    const cost = (n: string, v: string | null = null) => {
      const l = byName(n);
      const vid = v === null ? null : data.variations.find((x) => x.listingId === l.id && x.name === v)!.id;
      return resolveUnitCost(data.unitCosts.filter((u) => u.listingId === l.id) as never, vid as number | null, '2026-11-15');
    };
    const table: [string, number, number, number][] = [
      ['Lavender Soy Candle 8 oz', 650, 480, 15],
      ['Cedar & Smoke Candle 12 oz', 1150, 740, 20],
      ['Wax Melt Sampler', 240, 420, 5],
      ['Custom Name Candle', 700, 610, 25],
      ['1970s Pyrex Mixing Bowl', 1200, 1150, 0],
      ['Brass Candlestick Pair', 800, 890, 0],
      ['Mid-century Ceramic Vase', 1500, 1280, 0],
      ['Vintage Linen Napkins, set of 4', 500, 520, 0],
    ];
    for (const [name, unit, label, labor] of table) {
      expect([name, cost(name), byName(name).defaultLabelCents, byName(name).laborMinutes]).toEqual([name, unit, label, labor]);
    }
    expect(cost('Custom Name Candle', 'Small 8 oz')).toBe(700);
    expect(cost('Custom Name Candle', 'Large 16 oz')).toBe(1200);
    expect(data.listings.filter((l) => l.shopId === ww().id)).toHaveLength(4);
    expect(data.listings.every((l) => l.needsCost === false)).toBe(true);
  });

  it('§8.3 every order line matches to the cent (revenue, tax, fees, label, cost, refund net, profit, payout)', () => {
    const got = data.orders.map((o) => orderNumbers(data, o.id)).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    expect(got).toEqual(TABLE_8_3);
  });

  it('§8.3 order details: dates, Offsite flags, label overrides, labels on Etsy, refunds', () => {
    const byNo = (n: string) => data.orders.find((o) => o.etsyOrderId === n)!;
    expect(data.orders.filter((o) => o.offsite).map((o) => o.etsyOrderId).sort()).toEqual(['3402', '3408', '3411', '8802']);
    expect(data.orders.filter((o) => o.labelCents !== null).map((o) => [o.etsyOrderId, o.labelCents])).toEqual([
      ['3406', 610],
      ['8805', 1150],
    ]);
    expect(data.orders.every((o) => o.labelOnEtsy && o.procFeeActualCents === null && o.source === 'manual')).toBe(true);
    expect(byNo('3412')).toMatchObject({ orderDate: '2026-11-18', shippingCents: 499, shippingDiscountCents: 499 });
    expect(byNo('3409').couponCents).toBe(340);
    const refundOf = (n: string) => data.refunds.find((r) => r.orderId === byNo(n).id);
    expect(refundOf('3408')).toEqual({ id: expect.any(Number), orderId: byNo('3408').id, refundDate: '2026-11-15', amountCents: 1000, restockable: false, returnLabelCents: 0, returnLabelOnEtsy: false });
    expect(refundOf('8806')).toMatchObject({ refundDate: '2026-11-29', amountCents: 4800, restockable: true });
    // Item order kept (the earlier line gets the odd cent when splitting).
    const items3406 = data.orderItems.filter((i) => i.orderId === byNo('3406').id).map((i) => data.listings.find((l) => l.id === i.listingId)!.name);
    expect(items3406).toEqual(['Wax Melt Sampler', 'Lavender Soy Candle 8 oz']);
  });

  it('§8.5 revenue per shop and All shops', () => {
    const rev = (shopId: number | string) => data.orders.filter((o) => o.shopId === shopId).reduce((s, o) => s + (orderNumbers(data, o.id)[1] as number), 0);
    expect(rev(ww().id)).toBe(58255);
    expect(rev(sb().id)).toBe(29399);
  });

  it('§8.4 ad entries, §8.1 overheads, §8.5 deposits', () => {
    const L = (n: string) => data.listings.find((l) => l.name.startsWith(n))!.id;
    expect(data.adEntries.map(({ id: _id, ...a }) => a)).toEqual([
      { shopId: ww().id, listingId: L('Cedar'), fromDate: '2026-11-01', toDate: '2026-11-30', spendCents: 10900, adRevenueCents: 20400, adOrders: 6 },
      { shopId: ww().id, listingId: L('Lavender'), fromDate: '2026-11-01', toDate: '2026-11-30', spendCents: 1800, adRevenueCents: 4800, adOrders: 2 },
      { shopId: ww().id, listingId: null, fromDate: '2026-11-16', toDate: '2026-11-30', spendCents: 1500, adRevenueCents: 3400, adOrders: 1 },
    ]);
    expect(data.overheads.map(({ id: _id, ...o }) => o)).toEqual([
      { shopId: ww().id, month: '2026-11', name: 'Etsy Plus', amountCents: 1000, repeats: true, chargedByEtsy: true },
      { shopId: ww().id, month: '2026-11', name: 'Wax & wicks bulk order', amountCents: 8600, repeats: false, chargedByEtsy: false },
    ]);
    expect(data.deposits.map((d) => [d.shopId, d.depositDate, d.amountCents])).toEqual([
      [ww().id, '2026-11-10', 9000],
      [sb().id, '2026-11-17', 8000],
      [ww().id, '2026-11-24', 12000],
    ]);
  });

  it('repeating overheads expand one row per month through `throughMonth`; ids lead back to the row', () => {
    const later = loadEngineData(db, { throughMonth: '2027-01' });
    expect(later.overheads.map((o) => [o.id.toString().includes('@'), o.month, o.name])).toEqual([
      [false, '2026-11', 'Etsy Plus'],
      [false, '2026-11', 'Wax & wicks bulk order'],
      [true, '2026-12', 'Etsy Plus'],
      [true, '2027-01', 'Etsy Plus'],
    ]);
  });

  it('one shop only (switcher on Willow & Wick) loads only its rows', () => {
    const one = loadEngineData(db, { shopIds: [ww().id as number], throughMonth: '2026-11' });
    expect([one.shops.length, one.listings.length, one.orders.length, one.orderItems.length, one.refunds.length, one.deposits.length, one.variations.length]).toEqual([1, 4, 16, 17, 1, 2, 2]);
    expect(loadEngineData(db, { shopIds: [], throughMonth: '2026-11' }).orders).toEqual([]);
  });

  it('loading twice adds nothing', () => {
    expect(loadSampleShops(db)).toEqual(ids);
    expect(loadEngineData(db, { throughMonth: '2026-11' }).orders).toHaveLength(22);
  });
});

describe('remove sample shops', () => {
  it('removes only is_sample shops and everything under them; the seller’s shop and data stay', () => {
    const db = makeTestDb();
    const mine = createShop(db, { name: 'My Real Shop', trackFrom: '2026-11-01' });
    const l = createListing(db, { shopId: mine.id, name: 'Mug', unitCostCents: 500 });
    createOrder(db, { shopId: mine.id, orderDate: '2026-11-03', items: [{ listingId: l.id, qty: 1, unitPriceCents: 2000 }] });
    const ids = loadSampleShops(db);
    updateSettings(db, { currentShop: ids[0] });
    const files = makeTestFiles(['listings/999.jpg']);
    expect(removeSampleShops(db, files)).toBe(2);
    expect(hasSampleShops(db)).toBe(false);
    const left = loadEngineData(db, { throughMonth: '2026-11' });
    expect(left.shops.map((s) => s.name)).toEqual(['My Real Shop']);
    expect([left.listings.length, left.orders.length, left.orderItems.length, left.refunds.length, left.adEntries.length, left.overheads.length, left.deposits.length, left.feeSchedules.length, left.unitCosts.length, left.variations.length]).toEqual([1, 1, 1, 0, 0, 0, 0, 1, 1, 0]);
    expect(getSetting(db, 'currentShop')).toBe('all');
    expect(files.files.size).toBe(1);
    expect(removeSampleShops(db, files)).toBe(0);
  });

  it('a real shop with a sample name: the sample one is renamed, never merged', () => {
    const db = makeTestDb();
    createShop(db, { name: 'Willow & Wick', trackFrom: '2026-10-01' });
    loadSampleShops(db);
    expect(listShops(db).map((s) => [s.name, s.isSample])).toEqual([
      ['Willow & Wick', false],
      ['Willow & Wick (sample)', true],
      ['Second Bloom Vintage', true],
    ]);
    removeSampleShops(db, makeTestFiles());
    expect(listShops(db).map((s) => s.name)).toEqual(['Willow & Wick']);
  });
});

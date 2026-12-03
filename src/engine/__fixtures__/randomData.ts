/**
 * Seeded random EngineData for regression checks: every engine feature at once (variations, cost history, two fee
 * schedule versions, coupons, item discounts, gift wrap, offsite, label overrides, real proc fees, partial / full /
 * restocked refunds with return labels, listing and whole-shop ad entries, overheads, deposits, two shops).
 */
import { addDays } from '../dates';
import { defaultFeeSchedule } from '../feeSchedule';
import type { EngineData } from '../types';

/** mulberry32: small, fast, deterministic. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomData(orderCount: number, seed: number, listingCount = 300): EngineData {
  const r = rng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const shops: EngineData['shops'] = [
    { id: 1, name: 'A', offsiteBp: 1500, offsiteOptedOut: false, laborOn: true, laborRateCents: 1850, trackFrom: '2026-02-01', openingBalanceCents: 12345 },
    { id: 2, name: 'B', offsiteBp: 1200, offsiteOptedOut: false, laborOn: false, laborRateCents: 0, trackFrom: null, openingBalanceCents: 0 },
  ];
  const feeSchedules: EngineData['feeSchedules'] = [
    defaultFeeSchedule(shops[0], 1),
    { ...defaultFeeSchedule(shops[0], 2, '2026-07-01'), txnBp: 700, procFixedCents: 30, refundProc: false },
    defaultFeeSchedule(shops[1], 3),
    { ...defaultFeeSchedule(shops[1], 4, '2026-10-15'), renewalOn: false, offsiteCapCents: 5000 },
  ];
  const listings: EngineData['listings'] = [];
  const variations: EngineData['variations'] = [];
  const unitCosts: EngineData['unitCosts'] = [];
  let vid = 1;
  let cid = 1;
  for (let i = 0; i < listingCount; i++) {
    const shopId = i % 3 === 0 ? 2 : 1;
    listings.push({ id: i + 1, shopId, name: `L${i + 1}`, defaultLabelCents: int(300, 1400), laborMinutes: int(0, 40) });
    if (i % 7 !== 6) unitCosts.push({ id: cid++, listingId: i + 1, variationId: null, effectiveFrom: null, costCents: int(100, 2500) });
    if (i % 5 === 0) unitCosts.push({ id: cid++, listingId: i + 1, variationId: null, effectiveFrom: addDays('2026-01-01', int(30, 300)), costCents: int(100, 2500) });
    if (i % 4 === 0) {
      for (let k = 0; k < 2; k++) {
        variations.push({ id: vid, listingId: i + 1, name: `V${vid}` });
        if (k === 0) unitCosts.push({ id: cid++, listingId: i + 1, variationId: vid, effectiveFrom: k === 0 && i % 8 === 0 ? '2026-05-01' : null, costCents: int(100, 3000) });
        vid++;
      }
    }
  }
  const varsOf = new Map<number, number[]>();
  for (const v of variations) {
    const arr = varsOf.get(v.listingId as number) ?? [];
    arr.push(v.id as number);
    varsOf.set(v.listingId as number, arr);
  }
  const byShop = (s: number) => listings.filter((l) => l.shopId === s).map((l) => l.id as number);
  const shopListings = new Map([1, 2].map((s) => [s, byShop(s)] as const));

  const orders: EngineData['orders'] = [];
  const orderItems: EngineData['orderItems'] = [];
  const refunds: EngineData['refunds'] = [];
  let iid = 1;
  for (let o = 1; o <= orderCount; o++) {
    const shopId = r() < 0.65 ? 1 : 2;
    const date = addDays('2026-01-01', int(0, 364));
    const n = r() < 0.6 ? 1 : int(2, 4);
    let gross = 0;
    for (let k = 0; k < n; k++) {
      const listingId = pick(shopListings.get(shopId)!);
      const vs = varsOf.get(listingId);
      const qty = r() < 0.8 ? 1 : int(2, 5);
      const price = r() < 0.02 ? 0 : int(300, 9000);
      const disc = r() < 0.1 ? int(0, Math.floor((qty * price) / 4)) : 0;
      gross += qty * price - disc;
      orderItems.push({ id: iid++, orderId: o, listingId, variationId: vs && r() < 0.7 ? pick(vs) : null, qty, unitPriceCents: price, itemDiscountCents: disc });
    }
    const ship = r() < 0.5 ? int(0, 1500) : 0;
    const coupon = r() < 0.15 ? int(0, Math.floor(gross / 3)) : 0;
    orders.push({
      id: o,
      shopId,
      etsyOrderId: r() < 0.97 ? String(int(1000, 999999)) : null,
      orderDate: date,
      shippingCents: ship,
      shippingDiscountCents: ship > 0 && r() < 0.1 ? ship : 0,
      couponCents: coupon,
      giftWrapCents: r() < 0.05 ? 500 : 0,
      salesTaxCents: int(0, 900),
      offsite: r() < 0.12,
      labelCents: r() < 0.3 ? int(0, 1500) : null,
      labelOnEtsy: r() < 0.8,
      procFeeActualCents: r() < 0.25 ? int(0, 400) : null,
    });
    const revenueApprox = gross - coupon + ship;
    if (revenueApprox > 0 && r() < 0.06) {
      const full = r() < 0.4;
      refunds.push({
        id: o,
        orderId: o,
        refundDate: addDays(date, int(0, 20)),
        amountCents: full ? revenueApprox : int(1, revenueApprox),
        restockable: full && r() < 0.5,
        returnLabelCents: r() < 0.3 ? int(100, 900) : 0,
        returnLabelOnEtsy: r() < 0.5,
      });
    }
  }
  const adEntries: EngineData['adEntries'] = [];
  for (let i = 1; i <= 60; i++) {
    const shopId = r() < 0.7 ? 1 : 2;
    const from = addDays('2026-01-01', int(0, 350));
    adEntries.push({
      id: i,
      shopId,
      listingId: r() < 0.6 ? pick(shopListings.get(shopId)!) : null,
      fromDate: from,
      toDate: addDays(from, int(0, 45)),
      spendCents: int(0, 30000),
      adRevenueCents: int(0, 60000),
      adOrders: int(0, 20),
    });
  }
  const overheads: EngineData['overheads'] = [];
  for (let m = 1; m <= 12; m++) {
    const month = `2026-${String(m).padStart(2, '0')}`;
    overheads.push({ id: m, shopId: 1, month, name: 'Etsy Plus', amountCents: 1000, chargedByEtsy: true });
    if (m % 2 === 0) overheads.push({ id: 100 + m, shopId: 2, month, name: 'Supplies', amountCents: int(500, 9000), chargedByEtsy: r() < 0.5 });
  }
  const deposits: EngineData['deposits'] = [];
  for (let i = 1; i <= 40; i++) {
    deposits.push({ id: i, shopId: r() < 0.6 ? 1 : 2, depositDate: addDays('2026-01-01', int(0, 364)), amountCents: int(1000, 200000) });
  }
  return { shops, feeSchedules, listings, variations, unitCosts, orders, orderItems, refunds, adEntries, overheads, deposits };
}

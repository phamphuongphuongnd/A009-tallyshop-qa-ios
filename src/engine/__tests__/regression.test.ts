/**
 * Regression lock for performance work: every engine output on seeded random data (5k and 20k orders) is reduced to a
 * digest recorded from the engine before optimisation (commit 4f6718f). Any change of any cent anywhere fails.
 */
import { randomData } from '../__fixtures__/randomData';
import {
  allShopsInPeriod,
  buildModel,
  buildReport,
  monthPeriod,
  payoutsForShop,
  type EngineModel,
  type ListingPeriodResult,
  type Period,
  type ShopTotals,
} from '..';

/** FNV-1a over a stream of numbers / strings. */
class Digest {
  private h = 0x811c9dc5;
  count = 0;
  add(v: number | string | boolean | null | undefined) {
    const s = v === null || v === undefined ? '~' : String(v);
    for (let i = 0; i < s.length; i++) {
      this.h ^= s.charCodeAt(i);
      this.h = Math.imul(this.h, 0x01000193) >>> 0;
    }
    this.h ^= 0x2c;
    this.h = Math.imul(this.h, 0x01000193) >>> 0;
    this.count++;
  }
  get hex() {
    return this.h.toString(16).padStart(8, '0');
  }
}

const TOTAL_KEYS: (keyof ShopTotals)[] = [
  'revenue', 'etsyFees', 'txnFee', 'procFee', 'renewalFee', 'offsiteFee', 'labels', 'unitCosts', 'refunds',
  'profitBeforeAds', 'adSpendCents', 'adRevenueCents', 'shopLevelAdSpendCents', 'listingsNet', 'overheads', 'shopNet',
  'labor', 'profitAfterLabor', 'salesTax', 'orders', 'units', 'estimatedLabelOrders', 'estimatedProcFeeOrders', 'refundedOrders',
];
const LISTING_KEYS: (keyof ListingPeriodResult)[] = [
  'listingId', 'units', 'orders', 'revenue', 'etsyFees', 'txnFee', 'procFee', 'offsiteFee', 'renewalFee', 'label', 'unitCost',
  'refunds', 'profitBeforeAds', 'adSpendCents', 'adRevenueCents', 'adOrders', 'netProfit', 'labor', 'profitAfterLabor',
  'costMissing', 'estimatedLabelOrders', 'refundedOrders', 'roasHundredths', 'breakEvenHundredths', 'status',
];

function digestModel(m: EngineModel): { orders: string; views: string; payouts: string } {
  const d1 = new Digest();
  for (const shopId of [1, 2]) {
    for (const o of m.ordersByShop.get(shopId) ?? []) {
      d1.add(o.order.id);
      for (const v of [o.revenue, o.orderTotal, o.txnFee, o.procFee, o.renewalFee, o.offsiteFee, o.label, o.unitCost, o.credits, o.refundNet, o.refundDebit, o.profitBeforeAds, o.estimatedPayout, o.labor]) d1.add(v);
      d1.add(o.labelEstimated);
      d1.add(o.procFeeEstimated);
      d1.add(o.feeScheduleId);
      for (const it of o.items) {
        for (const v of [it.couponShare, it.itemNet, it.revenue, it.txnFee, it.procFee, it.offsiteFee, it.renewalFee, it.label, it.unitCost, it.refundNet, it.profitBeforeAds, it.labor]) d1.add(v);
      }
      for (const r of o.refunds) for (const v of [r.txnCredit, r.procCredit, r.offsiteCredit, r.restockCents]) d1.add(v);
    }
  }
  const d2 = new Digest();
  const periods: Period[] = [
    { from: '2026-01-01', to: '2026-12-31' },
    { from: '2026-03-17', to: '2026-08-04' },
    ...Array.from({ length: 12 }, (_, i) => monthPeriod(`2026-${String(i + 1).padStart(2, '0')}`)),
  ];
  for (const p of periods) {
    const all = allShopsInPeriod(m, [1, 2], p);
    for (const t of [all, ...all.shops]) for (const k of TOTAL_KEYS) d2.add(t[k] as number | null);
    for (const l of all.listings) for (const k of LISTING_KEYS) d2.add(l[k] as number | string | boolean | null);
  }
  const rep = buildReport(m, [1, 2], { kind: 'year', year: 2026 });
  for (const mo of rep.months!) for (const v of Object.values(mo)) d2.add(v);
  const d3 = new Digest();
  for (const shopId of [1, 2]) {
    for (const asOf of [undefined, '2026-06-30']) {
      const p = payoutsForShop(m, shopId, asOf);
      for (const v of [p.creditsCents, p.adChargesCents, p.overheadChargesCents, p.refundDebitsCents, p.depositsCents, p.heldByEtsyCents]) d3.add(v);
      for (const o of p.orders) {
        d3.add(o.orderId);
        d3.add(o.status);
        d3.add(o.paidCents);
      }
    }
  }
  return { orders: d1.hex, views: d2.hex, payouts: d3.hex };
}

describe('regression digest (seeded random data, all outputs)', () => {
  it.each([
    [5000, 11, { orders: 'cd41889c', views: 'c4df5867', payouts: 'f541d80d' }],
    [20000, 42, { orders: 'd5667e71', views: 'd127704a', payouts: 'adda68a5' }],
  ])('%d orders, seed %d', (n, seed, expected) => {
    const got = digestModel(buildModel(randomData(n, seed)));
    expect(got).toEqual(expected);
  });
});

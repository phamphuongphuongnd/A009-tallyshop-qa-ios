/** product.md §3.8 edge cases + the rest of §3.3 – §3.7 on small hand-made data. */
import { adEntry, data, item, listing, order, refund, shop } from '../__fixtures__/builders';
import {
  adsInPeriod,
  allShopsInPeriod,
  buildModel,
  computeOrderDraft,
  defaultFeeSchedule,
  listingInPeriod,
  overheadsInPeriod,
  payoutsForShop,
  previewRefund,
  shopInPeriod,
  type EngineData,
} from '..';

const NOV = { from: '2026-11-01', to: '2026-11-30' };
const one = (d: EngineData, id: string) => buildModel(d).orderResultById.get(id)!;

describe('coupon split (largest remainder)', () => {
  it('odd cent goes to the larger remainder: 100 over 1000 : 2000 → 33 + 67', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { couponCents: 100 })], orderItems: [item('1', 'A', 1, 1000), item('1', 'B', 1, 2000)] }), '1');
    expect(o.items.map((i) => i.couponShare)).toEqual([33, 67]);
    expect(o.revenue).toBe(2900);
  });

  it('equal items: the earlier line takes the leftover cent (34 / 33 / 33)', () => {
    const d = data({
      listings: [listing('A'), listing('B'), listing('C')],
      orders: [order('1', '2026-11-05', { couponCents: 100 })],
      orderItems: [item('1', 'A', 1, 1000), item('1', 'B', 1, 1000), item('1', 'C', 1, 1000)],
    });
    expect(one(d, '1').items.map((i) => i.couponShare)).toEqual([34, 33, 33]);
  });

  it('item discount lowers itemNet before the coupon is split by gross value', () => {
    const o = one(
      data({
        orders: [order('1', '2026-11-05', { couponCents: 300 })],
        orderItems: [item('1', 'A', 2, 1000, { itemDiscountCents: 200 }), item('1', 'B', 1, 1000)],
      }),
      '1',
    );
    expect(o.items.map((i) => [i.couponShare, i.itemNet])).toEqual([
      [200, 1600],
      [100, 900],
    ]);
  });
});

describe('fees', () => {
  it('Offsite Ads fee stops at the $100 cap', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { offsite: true })], orderItems: [item('1', 'A', 1, 80000)] }), '1');
    expect(o.offsiteFee).toBe(10000);
    const under = one(data({ orders: [order('1', '2026-11-05', { offsite: true })], orderItems: [item('1', 'A', 1, 66000)] }), '1');
    expect(under.offsiteFee).toBe(9900);
  });

  it('Offsite 12% shop and no fee when the order is not an Offsite Ads order', () => {
    const s = shop({ offsiteBp: 1200 });
    const o = one(data({ shops: [s], orders: [order('1', '2026-11-05', { offsite: true })], orderItems: [item('1', 'A', 1, 3600)] }), '1');
    expect(o.offsiteFee).toBe(432);
    const n = one(data({ orders: [order('1', '2026-11-05')], orderItems: [item('1', 'A', 1, 3600)] }), '1');
    expect(n.offsiteFee).toBe(0);
  });

  it('processing fee is on Order total (sales tax included); txn fee is not', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { salesTaxCents: 700 })], orderItems: [item('1', 'A', 1, 10000)] }), '1');
    expect(o.txnFee).toBe(650);
    expect(o.procFee).toBe(bp(10700, 300) + 25);
    expect(o.orderTotal).toBe(10700);
  });

  it('gift wrap counts in Revenue; renewal is $0.20 × quantity', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { giftWrapCents: 500 })], orderItems: [item('1', 'A', 3, 1000)] }), '1');
    expect(o.revenue).toBe(3500);
    expect(o.renewalFee).toBe(60);
  });

  it('renewal switched off → 0', () => {
    const s = shop();
    const fs = { ...defaultFeeSchedule(s, 'f'), renewalOn: false };
    const o = one(data({ feeSchedules: [fs], orders: [order('1', '2026-11-05')], orderItems: [item('1', 'A', 2, 1000)] }), '1');
    expect(o.renewalFee).toBe(0);
  });

  it('real processing fee from the Orders CSV replaces the estimate', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { procFeeActualCents: 99 })], orderItems: [item('1', 'A', 1, 2000)] }), '1');
    expect(o.procFee).toBe(99);
    expect(o.procFeeEstimated).toBe(false);
  });

  it('fee schedule changes mid-period: each order uses the version in force on its date', () => {
    const s = shop();
    const v1 = defaultFeeSchedule(s, 'v1');
    const v2 = { ...defaultFeeSchedule(s, 'v2', '2026-11-15'), txnBp: 700 };
    const d = data({
      feeSchedules: [v2, v1],
      orders: [order('1', '2026-11-14'), order('2', '2026-11-15'), order('3', '2026-11-20')],
      orderItems: [item('1', 'A', 1, 1000), item('2', 'A', 1, 1000), item('3', 'A', 1, 1000)],
    });
    const m = buildModel(d);
    expect(['1', '2', '3'].map((id) => m.orderResultById.get(id)!.txnFee)).toEqual([65, 70, 70]);
    expect(m.orderResultById.get('1')!.feeScheduleId).toBe('v1');
    const l = listingInPeriod(m, 'A', NOV)!;
    expect(l.txnFee).toBe(205);
  });

  it('half-up rounding once per fee: 188.435 → 188, 0.5 → 1', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { shippingCents: 499 })], orderItems: [item('1', 'A', 1, 2400)] }), '1');
    expect(o.txnFee).toBe(188);
    const h = one(data({ orders: [order('1', '2026-11-05')], orderItems: [item('1', 'A', 1, 1000)] }), '1');
    expect(h.txnFee).toBe(65);
  });
});

function bp(a: number, b: number) {
  return Math.floor((2 * a * b + 10000) / 20000);
}

describe('label', () => {
  it('default = largest default label of the listings in the order, marked est.', () => {
    const d = data({
      listings: [listing('A', { defaultLabelCents: 300 }), listing('B', { defaultLabelCents: 700 })],
      orders: [order('1', '2026-11-05')],
      orderItems: [item('1', 'A', 1, 1000), item('1', 'B', 1, 1000)],
    });
    const o = one(d, '1');
    expect(o.label).toBe(700);
    expect(o.labelEstimated).toBe(true);
    expect(o.items.map((i) => i.label)).toEqual([350, 350]);
  });

  it('override $0 (free shipping by hand) is used and is not est.', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { labelCents: 0 })], orderItems: [item('1', 'A', 1, 1000)] }), '1');
    expect(o.label).toBe(0);
    expect(o.labelEstimated).toBe(false);
  });

  it('label not bought on Etsy is not taken from the payout', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { labelOnEtsy: false })], orderItems: [item('1', 'A', 1, 1000)] }), '1');
    expect(o.estimatedPayout).toBe(o.revenue - o.etsyFees);
  });
});

describe('unit cost', () => {
  it('Variation without a cost of its own uses the Listing cost', () => {
    const d = data({
      variations: [{ id: 'v', listingId: 'A', name: 'Blue' }],
      orders: [order('1', '2026-11-05')],
      orderItems: [item('1', 'A', 2, 1000, { variationId: 'v' })],
    });
    expect(one(d, '1').unitCost).toBe(1000);
  });

  it('Variation cost overrides; a Variation cost that starts later falls back to the Listing cost', () => {
    const d = data({
      variations: [{ id: 'v', listingId: 'A', name: 'Large' }],
      unitCosts: [
        { id: 'c1', listingId: 'A', variationId: null, effectiveFrom: null, costCents: 500 },
        { id: 'c2', listingId: 'A', variationId: 'v', effectiveFrom: '2026-11-10', costCents: 900 },
      ],
      orders: [order('1', '2026-11-05'), order('2', '2026-11-10')],
      orderItems: [item('1', 'A', 1, 1000, { variationId: 'v' }), item('2', 'A', 1, 1000, { variationId: 'v' })],
    });
    const m = buildModel(d);
    expect(m.orderResultById.get('1')!.unitCost).toBe(500);
    expect(m.orderResultById.get('2')!.unitCost).toBe(900);
  });

  it('cost history: the cost in force on the order date', () => {
    const d = data({
      unitCosts: [
        { id: 'c2', listingId: 'A', variationId: null, effectiveFrom: '2026-11-15', costCents: 700 },
        { id: 'c1', listingId: 'A', variationId: null, effectiveFrom: null, costCents: 500 },
      ],
      orders: [order('1', '2026-11-14'), order('2', '2026-11-15')],
      orderItems: [item('1', 'A', 1, 1000), item('2', 'A', 1, 1000)],
    });
    const m = buildModel(d);
    expect([m.orderResultById.get('1')!.unitCost, m.orderResultById.get('2')!.unitCost]).toEqual([500, 700]);
  });

  it('no cost at all → $0 and flagged costMissing ("Needs unit cost")', () => {
    const d = data({ unitCosts: [], orders: [order('1', '2026-11-05')], orderItems: [item('1', 'A', 1, 1000)] });
    const m = buildModel(d);
    expect(m.orderResultById.get('1')!.costMissing).toBe(true);
    expect(listingInPeriod(m, 'A', NOV)!.costMissing).toBe(true);
  });
});

describe('refunds', () => {
  const base = (r: ReturnType<typeof refund>[], fsOver = {}) => {
    const s = shop();
    return data({
      feeSchedules: [{ ...defaultFeeSchedule(s, 'f'), ...fsOver }],
      orders: [order('1', '2026-11-05')],
      orderItems: [item('1', 'A', 1, 4000)],
      refunds: r,
    });
  };

  it('100% refund + restockable: loss is renewal + label only', () => {
    const o = one(base([refund('1', 4000, { restockable: true })]), '1');
    expect([o.txnFee, o.procFee]).toEqual([260, 145]);
    expect(o.credits).toBe(405);
    expect(o.refundNet).toBe(4000 - 405 - 500);
    expect(o.profitBeforeAds).toBe(-(20 + 500));
    expect(o.refundDebit).toBe(3595);
    expect(o.items[0].refundNet).toBe(o.refundNet);
  });

  it('100% refund, not restockable: unit cost is lost too', () => {
    const o = one(base([refund('1', 4000)]), '1');
    expect(o.profitBeforeAds).toBe(-(20 + 500 + 500));
  });

  it('partial refund with a return label bought on Etsy', () => {
    const o = one(base([refund('1', 1000, { returnLabelCents: 300, returnLabelOnEtsy: true })]), '1');
    expect([o.refunds[0].txnCredit, o.refunds[0].procCredit]).toEqual([65, 36]);
    expect(o.refundNet).toBe(1000 - 101 + 300);
    expect(o.refundDebit).toBe(1000 - 101 + 300);
    expect(o.fullyRefunded).toBe(false);
  });

  it('return label not bought on Etsy: in RefundNet, not in RefundDebit', () => {
    const o = one(base([refund('1', 1000, { returnLabelCents: 300 })]), '1');
    expect(o.refundNet).toBe(1199);
    expect(o.refundDebit).toBe(899);
  });

  it('credits switched off in the fee schedule are not credited', () => {
    const o = one(base([refund('1', 4000)], { refundProc: false }), '1');
    expect(o.credits).toBe(260);
  });

  it('two partial refunds are each credited by their own ratio', () => {
    const o = one(base([refund('1', 1000, { id: 'a' }), refund('1', 1000, { id: 'b' })]), '1');
    expect(o.credits).toBe(202);
    expect(o.refundAmount).toBe(2000);
  });

  it('multi-item restock: each line gets back its own unit cost', () => {
    const d = data({
      unitCosts: [
        { id: 'a', listingId: 'A', variationId: null, effectiveFrom: null, costCents: 300 },
        { id: 'b', listingId: 'B', variationId: null, effectiveFrom: null, costCents: 900 },
      ],
      orders: [order('1', '2026-11-05')],
      orderItems: [item('1', 'A', 1, 1000), item('1', 'B', 1, 3000)],
      refunds: [refund('1', 4000, { restockable: true })],
    });
    const o = one(d, '1');
    expect(o.items.reduce((a, i) => a + i.refundNet, 0)).toBe(o.refundNet);
    expect(o.items.reduce((a, i) => a + i.profitBeforeAds, 0)).toBe(o.profitBeforeAds);
    // Restock never makes a line's unit cost disappear twice.
    expect(o.items.map((i) => i.unitCost - (i.revenue - i.etsyFees - i.label - i.refundNet - i.profitBeforeAds))).toEqual([0, 0]);
  });

  it('S-13 preview: credits and profit before → after', () => {
    const d = base([]);
    const m = buildModel(d);
    const p = previewRefund(m, '1', refund('1', 1000))!;
    expect([p.txnCredit, p.procCredit, p.offsiteCredit]).toEqual([65, 36, 0]);
    expect(p.profitBeforeAdsBefore).toBe(m.orderResultById.get('1')!.profitBeforeAds);
    expect(p.profitBeforeAdsAfter).toBe(p.profitBeforeAdsBefore - (1000 - 101));
    expect(p.maxAmountCents).toBe(4000);
    expect(previewRefund(m, 'nope', refund('nope', 1))).toBeUndefined();
  });
});

describe('special orders', () => {
  it('$0 order (gift / 100% coupon): no txn or processing fee, renewal and label still cost', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { couponCents: 1000 })], orderItems: [item('1', 'A', 1, 1000)] }), '1');
    expect(o.revenue).toBe(0);
    expect([o.txnFee, o.procFee, o.renewalFee]).toEqual([0, 0, 20]);
    expect(o.profitBeforeAds).toBe(-(20 + 500 + 500));
    expect(o.estimatedPayout).toBe(-520);
    expect(o.items[0].revenue).toBe(0);
  });

  it('order with no items is safe', () => {
    const o = one(data({ orders: [order('1', '2026-11-05', { shippingCents: 500 })] }), '1');
    expect(o.revenue).toBe(500);
    expect(o.label).toBe(0);
    expect(o.items).toEqual([]);
  });

  it('draft preview (S-11) uses the same rules', () => {
    const m = buildModel(data());
    const r = computeOrderDraft(m, order('new', '2026-11-05'), [item('new', 'A', 1, 2000)], []);
    expect(r.txnFee).toBe(130);
    expect(r.feeScheduleId).toBe('fs-S');
  });
});

describe('labor', () => {
  it('minutes × qty × rate / 60, rounded per line; only when labor is on', () => {
    const d = data({
      shops: [shop({ laborOn: true, laborRateCents: 1850 })],
      listings: [listing('A', { laborMinutes: 7 })],
      orders: [order('1', '2026-11-05')],
      orderItems: [item('1', 'A', 1, 2000)],
    });
    const m = buildModel(d);
    expect(m.orderResultById.get('1')!.labor).toBe(216);
    const l = listingInPeriod(m, 'A', NOV)!;
    expect(l.labor).toBe(216);
    expect(l.profitAfterLabor).toBe(l.netProfit - 216);
    const off = listingInPeriod(buildModel(data({ listings: [listing('A', { laborMinutes: 7 })] })), 'A', NOV)!;
    expect(off.labor).toBeNull();
  });
});

describe('ads', () => {
  it('period cuts an ad entry: pro-rated by overlapping days, rounded per entry', () => {
    const d = data({
      orders: [order('1', '2026-11-20')],
      orderItems: [item('1', 'A', 1, 3000)],
      adEntries: [adEntry('e', '2026-11-16', '2026-12-15', 'A', 3000, 6000)],
    });
    const m = buildModel(d);
    const a = listingInPeriod(m, 'A', NOV)!;
    expect(a.adSpendCents).toBe(1500);
    expect(a.adRevenueCents).toBe(3000);
    expect(a.adLines[0]).toMatchObject({ overlapDays: 15, entryDays: 30 });
    const half = buildModel(data({ adEntries: [adEntry('e', '2026-11-16', '2026-12-15', 'A', 1001)] }));
    expect(listingInPeriod(half, 'A', NOV)!.adSpendCents).toBe(501);
    expect(listingInPeriod(half, 'A', { from: '2026-12-01', to: '2026-12-31' })!.adSpendCents).toBe(501);
  });

  it('entry outside the period counts nothing', () => {
    const m = buildModel(data({ adEntries: [adEntry('e', '2026-10-01', '2026-10-31', 'A', 3000)] }));
    expect(adsInPeriod(m, 'S', NOV).entries).toEqual([]);
  });

  it('whole-shop ad with no sales in its range → shop-level ads, only in shop profit', () => {
    const m = buildModel(data({ adEntries: [adEntry('e', '2026-11-01', '2026-11-30', null, 1500, 2000)] }));
    const s = shopInPeriod(m, 'S', NOV);
    expect(s.shopLevelAdSpendCents).toBe(1500);
    expect(s.listings.every((l) => l.adSpendCents === 0 && l.status === 'noSales')).toBe(true);
    expect(s.listingsNet).toBe(-1500);
    expect(s.adSpendCents).toBe(1500);
    expect(s.roasHundredths).toBe(133);
    expect(s.status).toBe('losingMoney');
  });

  it('whole-shop split uses revenue in the entry range, not in the viewed period', () => {
    const d = data({
      orders: [order('1', '2026-10-20'), order('2', '2026-11-05')],
      orderItems: [item('1', 'A', 1, 3000), item('2', 'B', 1, 1000)],
      adEntries: [adEntry('e', '2026-10-16', '2026-11-14', null, 3000)],
    });
    const m = buildModel(d);
    const nov = shopInPeriod(m, 'S', NOV);
    // Nov share = 3000 × 14/30 = 1400, split 3000 : 1000 → A 1050, B 350.
    expect(nov.listings.map((l) => l.adSpendCents)).toEqual([1050, 350]);
    expect(nov.listings[0].status).toBe('losingMoney');
  });

  it('a Listing with ad spend but no sales is "Losing money", not "No sales"', () => {
    const m = buildModel(data({ adEntries: [adEntry('e', '2026-11-01', '2026-11-30', 'A', 500)] }));
    const a = listingInPeriod(m, 'A', NOV)!;
    expect(a.netProfit).toBe(-500);
    expect(a.status).toBe('losingMoney');
    expect(a.margin).toBeNull();
  });
});

describe('status chip and break-even', () => {
  it('ProfitBeforeAds ≤ 0 → break-even n/a, "Loses money before ads", any ads are below break-even', () => {
    const d = data({
      unitCosts: [{ id: 'c', listingId: 'A', variationId: null, effectiveFrom: null, costCents: 2000 }],
      orders: [order('1', '2026-11-05')],
      orderItems: [item('1', 'A', 1, 1000)],
      adEntries: [adEntry('e', '2026-11-01', '2026-11-30', 'A', 100, 1000)],
    });
    const a = listingInPeriod(buildModel(d), 'A', NOV)!;
    expect(a.profitBeforeAds).toBeLessThan(0);
    expect(a.breakEvenRoas).toBeNull();
    expect(a.breakEvenHundredths).toBeNull();
    expect(a.status).toBe('losesBeforeAds');
    expect(a.belowBreakEven).toBe(true);
  });

  it('Net ≥ 0 but ROAS below break-even → "Below break-even"', () => {
    const d = data({
      orders: [order('1', '2026-11-05')],
      orderItems: [item('1', 'A', 1, 10000)],
      adEntries: [adEntry('e', '2026-11-01', '2026-11-30', 'A', 1000, 1100)],
    });
    const a = listingInPeriod(buildModel(d), 'A', NOV)!;
    expect(a.netProfit).toBeGreaterThan(0);
    expect(a.status).toBe('belowBreakEven');
  });

  it('ROAS ≥ break-even → "Profitable"; no ads → "No ads"; nothing sold → "No sales"', () => {
    const d = data({
      orders: [order('1', '2026-11-05')],
      orderItems: [item('1', 'A', 1, 10000)],
      adEntries: [adEntry('e', '2026-11-01', '2026-11-30', 'A', 100, 5000)],
    });
    const s = shopInPeriod(buildModel(d), 'S', NOV);
    expect(s.listings.map((l) => l.status)).toEqual(['profitable', 'noSales']);
    const noAds = shopInPeriod(buildModel(data({ orders: [order('1', '2026-11-05')], orderItems: [item('1', 'A', 1, 10000)] })), 'S', NOV);
    expect(noAds.listings[0].status).toBe('noAds');
  });
});

describe('overheads and All shops', () => {
  it('monthly overhead pro-rated by days of the period inside its month', () => {
    const d = data({
      overheads: [
        { id: 'o1', shopId: 'S', month: '2026-11', name: 'Etsy Plus', amountCents: 3000, chargedByEtsy: true },
        { id: 'o2', shopId: 'S', month: '2026-12', name: 'Tools', amountCents: 3100, chargedByEtsy: false },
      ],
    });
    const m = buildModel(d);
    expect(overheadsInPeriod(m, 'S', { from: '2026-11-01', to: '2026-11-15' }).map((o) => o.amountCents)).toEqual([1500]);
    expect(overheadsInPeriod(m, 'S', { from: '2026-11-10', to: '2026-12-09' }).map((o) => o.amountCents)).toEqual([2100, 900]);
    expect(shopInPeriod(m, 'S', NOV).shopNet).toBe(-3000);
  });

  it('repeats is ignored: each Overhead row counts for its own month only (the DB expands repeats)', () => {
    const m = buildModel(
      data({ overheads: [{ id: 'o', shopId: 'S', month: '2026-11', name: 'Etsy Plus', amountCents: 1000, repeats: true, chargedByEtsy: true }] }),
    );
    expect(overheadsInPeriod(m, 'S', { from: '2026-12-01', to: '2026-12-31' })).toEqual([]);
    expect(shopInPeriod(m, 'S', NOV).overheads).toBe(1000);
    expect(payoutsForShop(m, 'S').overheadChargesCents).toBe(1000);
  });

  it('All shops adds shops; listings carry their shop', () => {
    const s2 = shop({ id: 'T', name: 'Two' });
    const d = data({
      shops: [shop(), s2],
      listings: [listing('A'), listing('X', { shopId: 'T' })],
      orders: [order('1', '2026-11-05'), order('2', '2026-11-06', { shopId: 'T' })],
      orderItems: [item('1', 'A', 1, 1000), item('2', 'X', 1, 2000)],
    });
    const all = allShopsInPeriod(buildModel(d), ['S', 'T'], NOV);
    expect(all.revenue).toBe(3000);
    expect(all.listings.map((l) => [l.listingId, l.shopId])).toEqual([
      ['A', 'S'],
      ['X', 'T'],
    ]);
    expect(all.labor).toBeNull();
    expect(all.shops).toHaveLength(2);
  });
});

describe('payouts', () => {
  const twoOrders = (over: Partial<EngineData> = {}, shopOver = {}) =>
    data({
      shops: [shop({ trackFrom: '2026-11-01', ...shopOver })],
      orders: [order('1', '2026-10-30'), order('2', '2026-11-05'), order('3', '2026-11-06')],
      orderItems: [item('1', 'A', 1, 1000), item('2', 'A', 1, 1000), item('3', 'A', 1, 1000)],
      ...over,
    });

  it('only orders from "Track payouts from" count', () => {
    const p = payoutsForShop(buildModel(twoOrders()), 'S');
    expect(p.orders.map((o) => o.orderId)).toEqual(['2', '3']);
    expect(p.estimatedPayoutsCents).toBe(2 * (1000 - 65 - 55 - 20 - 500));
  });

  it('Held < 0 when deposits exceed what the app knows → heldNegative', () => {
    const p = payoutsForShop(buildModel(twoOrders({ deposits: [{ id: 'd', shopId: 'S', depositDate: '2026-11-10', amountCents: 5000 }] })), 'S');
    expect(p.heldByEtsyCents).toBe(720 - 5000);
    expect(p.heldNegative).toBe(true);
    expect(p.orders.every((o) => o.status === 'paidOut')).toBe(true);
  });

  it('opening balance is paid out first (FIFO), ads charged by their "to" date', () => {
    const d = twoOrders(
      {
        deposits: [{ id: 'd', shopId: 'S', depositDate: '2026-11-10', amountCents: 1000 }],
        adEntries: [adEntry('e1', '2026-10-01', '2026-10-31', 'A', 999), adEntry('e2', '2026-11-01', '2026-11-30', 'A', 100)],
      },
      { openingBalanceCents: 1000 },
    );
    const p = payoutsForShop(buildModel(d), 'S');
    expect(p.adChargesCents).toBe(100);
    expect(p.creditsCents).toBe(1720);
    expect(p.heldByEtsyCents).toBe(1720 - 100 - 1000);
    // consumed by orders = charges 100 + deposits 1000 − opening 1000 = 100.
    expect(p.orders.map((o) => [o.status, o.paidCents])).toEqual([
      ['partly', 100],
      ['held', 0],
    ]);
  });

  it('asOf limits orders, refunds and deposits to that date', () => {
    const d = twoOrders({
      refunds: [refund('3', 1000, { refundDate: '2026-11-20' })],
      deposits: [{ id: 'd', shopId: 'S', depositDate: '2026-11-25', amountCents: 300 }],
    });
    const m = buildModel(d);
    expect(payoutsForShop(m, 'S', '2026-11-05').orders).toHaveLength(1);
    expect(payoutsForShop(m, 'S', '2026-11-19').refundDebitsCents).toBe(0);
    expect(payoutsForShop(m, 'S', '2026-11-20').refundDebitsCents).toBe(1000 - 65 - 55);
    expect(payoutsForShop(m, 'S').depositsCents).toBe(300);
  });

  it('no Track-from date → every order; unknown shop → empty', () => {
    const m = buildModel(twoOrders({}, { trackFrom: null }));
    expect(payoutsForShop(m, 'S').orders).toHaveLength(3);
    expect(payoutsForShop(m, 'nope').orders).toEqual([]);
  });
});

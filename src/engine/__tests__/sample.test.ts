/** product.md §8.3 – §8.5: every line must match to the cent (= docs/sample-reference.js). */
import {
  EXPECTED_LISTINGS,
  EXPECTED_ORDERS,
  EXPECTED_SHOPS,
  EXPECTED_SPLIT,
  SAMPLE_PERIOD,
  sampleData,
} from '../__fixtures__/sample';
import {
  adsInPeriod,
  allShopsInPeriod,
  buildModel,
  estimatedSplit,
  formatRoas,
  listingInPeriod,
  listingWaterfallInput,
  payoutsForShop,
  payoutsForShops,
  perSale,
  shopInPeriod,
  waterfall,
  worstListings,
} from '..';

const model = buildModel(sampleData());

describe('§8.3 orders', () => {
  it.each(EXPECTED_ORDERS)(
    'order %s',
    (id, tax, rev, txn, proc, renew, off, label, cost, refundNet, pba, payout) => {
      const o = model.orderResultById.get(id)!;
      expect({
        tax: o.salesTax,
        rev: o.revenue,
        txn: o.txnFee,
        proc: o.procFee,
        renew: o.renewalFee,
        off: o.offsiteFee,
        label: o.label,
        cost: o.unitCost,
        refundNet: o.refundNet,
        pba: o.profitBeforeAds,
        payout: o.estimatedPayout,
      }).toEqual({ tax, rev, txn, proc, renew, off, label, cost, refundNet, pba, payout });
      // Order-item shares add back up to the order.
      const s = (f: (i: (typeof o.items)[number]) => number) => o.items.reduce((a, i) => a + f(i), 0);
      expect(s((i) => i.revenue)).toBe(o.revenue);
      expect(s((i) => i.etsyFees)).toBe(o.etsyFees);
      expect(s((i) => i.label)).toBe(o.label);
      expect(s((i) => i.unitCost)).toBe(o.unitCost);
      expect(s((i) => i.refundNet)).toBe(o.refundNet);
      expect(s((i) => i.profitBeforeAds)).toBe(o.profitBeforeAds);
    },
  );

  it('3408 partial refund: credits 65 + 37 + 150 = 252, RefundDebit 748', () => {
    const r = model.orderResultById.get('3408')!.refunds[0];
    expect([r.txnCredit, r.procCredit, r.offsiteCredit, r.credits]).toEqual([65, 37, 150, 252]);
    expect(r.refundNet).toBe(748);
    expect(r.refundDebit).toBe(748);
  });

  it('8806 full refund, restockable: credits 491, RefundNet 3109, RefundDebit 4309, loss = renewal + label', () => {
    const o = model.orderResultById.get('8806')!;
    expect(o.credits).toBe(491);
    expect(o.refunds[0].restockCents).toBe(1200);
    expect(o.refundDebit).toBe(4309);
    expect(o.fullyRefunded).toBe(true);
    expect(o.profitBeforeAds).toBe(-(20 + 1150));
  });

  it('default label is "est.", override is not', () => {
    expect(model.orderResultById.get('3401')!.labelEstimated).toBe(true);
    expect(model.orderResultById.get('3406')!.labelEstimated).toBe(false);
    expect(model.orderResultById.get('3401')!.procFeeEstimated).toBe(true);
  });
});

describe('§8.4 Etsy Ads split and listing results (Nov 1–30)', () => {
  it('whole-shop entry Nov 16–30 splits by revenue in range', () => {
    const split = estimatedSplit(model, 'WW', '2026-11-16', '2026-11-30', 1500, 3400)!;
    const by = Object.fromEntries(split.map((s) => [s.listingId, s]));
    for (const k of ['L1', 'L2', 'L3', 'L4'] as const) {
      expect(by[k].revenueInRange).toBe(EXPECTED_SPLIT.revenue[k]);
      expect(by[k].spendCents).toBe(EXPECTED_SPLIT.spend[k]);
      expect(by[k].adRevenueCents).toBe(EXPECTED_SPLIT.adRevenue[k]);
    }
  });

  it('S-07 line: L2 shop-wide Nov 16–30 (estimated split) $7.39', () => {
    const ads = adsInPeriod(model, 'WW', SAMPLE_PERIOD);
    const l2 = ads.byListing.get('L2')!;
    expect(l2.lines.map((l) => [l.kind, l.spendCents])).toEqual([
      ['listing', 10900],
      ['split', 739],
    ]);
    expect(ads.shopLevel.spendCents).toBe(0);
    expect(ads.spendCents).toBe(14200);
  });

  const all = allShopsInPeriod(model, ['WW', 'SB'], SAMPLE_PERIOD);
  it.each(EXPECTED_LISTINGS)('listing $id', (e) => {
    const l = all.listings.find((x) => x.listingId === e.id)!;
    expect({
      units: l.units,
      revenue: l.revenue,
      fees: l.etsyFees,
      label: l.label,
      cost: l.unitCost,
      refunds: l.refunds,
      pba: l.profitBeforeAds,
      ad: l.adSpendCents,
      net: l.netProfit,
      marginPct: ((l.margin as number) * 100).toFixed(1),
      roas: formatRoas(l.roasHundredths),
      be: formatRoas(l.breakEvenHundredths, 'n/a'),
      chip: l.status,
      labor: l.labor,
      afterLabor: l.profitAfterLabor,
    }).toEqual({ ...e, id: undefined, marginPct: e.marginPct });
  });

  it('L4 is profitable by a hair: ROAS 854/377 ≥ break-even 14300/6318', () => {
    const l4 = all.listings.find((x) => x.listingId === 'L4')!;
    expect(l4.belowBreakEven).toBe(false);
    expect(l4.roas! - l4.breakEvenRoas!).toBeGreaterThan(0);
    expect(l4.roas! - l4.breakEvenRoas!).toBeLessThan(0.01);
  });

  it('L2 loses $50.21 because ROAS 1.90× < 3.54×', () => {
    const l2 = all.listings.find((x) => x.listingId === 'L2')!;
    expect(l2.netProfit).toBe(-5021);
    expect(l2.belowBreakEven).toBe(true);
    expect(l2.losing).toBe(true);
    expect(worstListings(all.listings).map((l) => l.listingId)).toEqual(['L2']);
  });

  it('S-07 "Per sale" for Cedar & Smoke: $33.51 · $5.16 · $7.40 · $11.50 · $16.63 · −$7.17', () => {
    const l2 = listingInPeriod(model, 'L2', SAMPLE_PERIOD)!;
    const ps = perSale(listingWaterfallInput(l2))!;
    expect([ps.avgPrice, ps.etsyFees, ps.label, ps.unitCost, ps.ads, ps.net]).toEqual([3351, 516, 740, 1150, 1663, -717]);
    expect(ps.afterLabor).toBe(-1317);
  });

  it('waterfall for L2 ends at Net profit', () => {
    const l2 = listingInPeriod(model, 'L2', SAMPLE_PERIOD)!;
    const w = waterfall(listingWaterfallInput(l2));
    expect(w.map((s) => s.key)).toEqual(['revenue', 'etsyFees', 'labels', 'unitCosts', 'refunds', 'etsyAds', 'netProfit']);
    expect(w[5].endCents).toBe(-5021);
    expect(w[6]).toEqual({ key: 'netProfit', amountCents: -5021, startCents: 0, endCents: -5021 });
  });

  it('V1 lists 2 orders, newest first, one refunded', () => {
    const v1 = listingInPeriod(model, 'V1', SAMPLE_PERIOD)!;
    expect(v1.orderIds).toEqual(['8806', '8801']);
    expect(v1.refundedOrders).toBe(1);
  });
});

describe('§8.5 shops, All shops, payouts (Nov 2026)', () => {
  const ww = shopInPeriod(model, 'WW', SAMPLE_PERIOD);
  const sb = shopInPeriod(model, 'SB', SAMPLE_PERIOD);
  const all = allShopsInPeriod(model, ['WW', 'SB'], SAMPLE_PERIOD);
  const pick = (s: typeof ww | typeof all, held: number) => ({
    revenue: s.revenue,
    pba: s.profitBeforeAds,
    ad: s.adSpendCents,
    listingsNet: s.listingsNet,
    overheads: s.overheads,
    shopNet: s.shopNet,
    roas: formatRoas(s.roasHundredths),
    be: formatRoas(s.breakEvenHundredths, 'n/a'),
    held,
  });

  it('Willow & Wick', () => {
    expect(pick(ww, payoutsForShop(model, 'WW').heldByEtsyCents)).toEqual(EXPECTED_SHOPS.WW);
  });
  it('Second Bloom Vintage', () => {
    expect(pick(sb, payoutsForShop(model, 'SB').heldByEtsyCents)).toEqual(EXPECTED_SHOPS.SB);
  });
  it('All shops', () => {
    expect(pick(all, payoutsForShops(model, ['WW', 'SB']).heldByEtsyCents)).toEqual(EXPECTED_SHOPS.ALL);
  });

  it('Willow & Wick payouts: Credits 40061 − Ads 14200 − Etsy Plus 1000 − Refund 748 − Deposits 21000', () => {
    const p = payoutsForShop(model, 'WW');
    expect([p.creditsCents, p.adChargesCents, p.overheadChargesCents, p.refundDebitsCents, p.depositsCents]).toEqual([
      40061, 14200, 1000, 748, 21000,
    ]);
    const st = Object.fromEntries(p.orders.map((o) => [o.orderId, o]));
    for (const id of ['3401', '3405', '3408', '3414']) expect(st[id].status).toBe('paidOut');
    expect(st['3415']).toMatchObject({ status: 'partly', paidCents: 1265, payoutCents: 2093, leftCents: 828 });
    expect(st['3416']).toMatchObject({ status: 'held', paidCents: 0, leftCents: 2285 });
    expect(p.notPaidOut.map((o) => o.orderId)).toEqual(['3415', '3416']);
    expect(p.heldNegative).toBe(false);
  });

  it('Second Bloom payouts: FIFO 8805 partly (329 of 4564), 8806 held + refunded', () => {
    const p = payoutsForShop(model, 'SB');
    expect([p.creditsCents, p.refundDebitsCents, p.depositsCents, p.heldByEtsyCents]).toEqual([19683, 4309, 8000, 7374]);
    const st = Object.fromEntries(p.orders.map((o) => [o.orderId, o]));
    expect(st['8804'].status).toBe('paidOut');
    expect(st['8805']).toMatchObject({ status: 'partly', paidCents: 329, payoutCents: 4564 });
    expect(st['8806']).toMatchObject({ status: 'held', refunded: true });
  });

  it('shop extras: sales tax apart, fee breakdown adds up, labor after listings net', () => {
    expect(ww.txnFee + ww.procFee + ww.renewalFee + ww.offsiteFee).toBe(ww.etsyFees);
    expect(ww.etsyFees).toBe(8234);
    expect(ww.labels).toBe(9960);
    expect(ww.unitCosts).toBe(15770);
    expect(ww.salesTax).toBe(4078);
    expect(ww.orders).toBe(16);
    expect(ww.labor).toBe(9600);
    expect(ww.profitAfterLabor).toBe(9343 - 9600);
    expect(sb.labor).toBeNull();
    expect(ww.estimatedLabelOrders).toBe(15);
    expect(ww.status).toBe('belowBreakEven');
    expect(all.listings).toHaveLength(8);
  });
});

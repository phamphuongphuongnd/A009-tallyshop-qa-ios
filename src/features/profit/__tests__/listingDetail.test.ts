import { buildListingDetail, costSinceText } from '../listingDetail';
import { DEC, NOV, TODAY, sampleFixture } from '../testing/sampleModel';

const fx = sampleFixture();

describe('S-07 Listing detail — Cedar & Smoke Nov 2026 (product.md §8.4)', () => {
  const d = buildListingDetail(fx.model, fx.listingId('Cedar'), NOV, TODAY, 'Willow & Wick');
  if (!d) throw new Error('missing detail');

  it('hero: Net −$50.21, margin −21.4%, after labor −$92.21', () => {
    expect(d.hero).toMatchObject({ netCents: -5021, marginPct: -21.4, afterLaborCents: -9221 });
    expect(d.name).toBe('Cedar & Smoke Candle 12 oz');
    expect(d.shopName).toBe('Willow & Wick');
    expect(d.noSales).toBe(false);
  });

  it('ROAS 1.90× vs break-even 3.54×, chip Losing money', () => {
    expect(d.roas).toMatchObject({ roasHundredths: 190, breakEvenHundredths: 354, status: 'losingMoney' });
  });

  it('waterfall and Per sale "Avg. price $33.51 · Etsy fees $5.16 · Label $7.40 · Unit cost $11.50 · Ads $16.63 · Net −$7.17"', () => {
    expect(d.waterfall.map((s) => s.amountCents)).toEqual([23460, -3612, -5180, -8050, 0, -11639, -5021]);
    expect(d.perSale).toMatchObject({ avgPrice: 3351, etsyFees: 516, label: 740, unitCost: 1150, ads: 1663, net: -717, labor: 600, afterLabor: -1317 });
  });

  it('5 latest orders of the period, newest first, "See all" for 7', () => {
    expect(d.orders.map((o) => [o.etsyOrderId, o.orderDate, o.qty, o.profitBeforeAdsCents, o.offsite])).toEqual([
      ['3416', '2026-11-26', 1, 1135, false],
      ['3414', '2026-11-22', 1, 1135, false],
      ['3411', '2026-11-17', 1, 625, true],
      ['3409', '2026-11-12', 1, 828, false],
      ['3407', '2026-11-09', 1, 1135, false],
    ]);
    expect(d.ordersTotal).toBe(7);
  });

  it('Etsy Ads: own entry + estimated split row', () => {
    expect(d.ads.map((a) => [a.kind, a.text])).toEqual([
      ['listing', 'Nov 1–30 · $109.00 spent · $204.00 ad revenue · 6 orders'],
      ['split', 'Shop-wide Nov 16–30 (estimated split) · $7.39'],
    ]);
  });

  it('costs: unit cost, default label, labor minutes', () => {
    expect(d.costs.unitCost).toMatchObject({ costCents: 1150, since: null });
    expect(costSinceText(d.costs.unitCost)).toBe('$11.50');
    expect(costSinceText({ ...d.costs.unitCost, since: '2026-11-01' })).toBe('$11.50 since Nov 1, 2026');
    expect(d.costs.defaultLabelCents).toBe(740);
    expect(d.costs.laborMinutes).toBe(20);
  });
});

describe('S-07 other listings', () => {
  it('Custom Name: variations with their own costs; refund row in the waterfall', () => {
    const d = buildListingDetail(fx.model, fx.listingId('Custom Name'), NOV, TODAY);
    expect(d?.costs.variations.map((v) => [v.name, v.costCents, v.inherited])).toEqual([
      ['Small 8 oz', 700, false],
      ['Large 16 oz', 1200, false],
    ]);
    expect(d?.waterfall.find((s) => s.key === 'refunds')?.amountCents).toBe(-748);
    expect(d?.hero.netCents).toBe(5941);
    expect(d?.orders.find((o) => o.etsyOrderId === '3408')).toMatchObject({ refunded: true, fullyRefunded: false, offsite: true });
  });

  it('Pyrex (Second Bloom, labor off): full refund restockable, no ads, no labor', () => {
    const d = buildListingDetail(fx.model, fx.listingId('1970s'), NOV, TODAY);
    expect(d?.hero).toMatchObject({ netCents: 769, marginPct: 8, afterLaborCents: null });
    expect(d?.roas).toMatchObject({ roasHundredths: null, breakEvenHundredths: 1248, status: 'noAds' });
    expect(d?.ads).toEqual([]);
    expect(d?.costs.laborMinutes).toBeNull();
    expect(d?.orders[0]).toMatchObject({ etsyOrderId: '8806', refunded: true, fullyRefunded: true });
  });

  it('no sales in the period: "No sales in Dec 2026", costs still there, no Per sale', () => {
    const d = buildListingDetail(fx.model, fx.listingId('Cedar'), DEC, TODAY);
    expect(d?.noSales).toBe(true);
    expect(d?.noSalesText).toBe('No sales in Dec 2026');
    expect(d?.perSale).toBeNull();
    expect(d?.orders).toEqual([]);
    expect(d?.costs.unitCost.costCents).toBe(1150);
  });

  it('unknown listing → undefined', () => {
    expect(buildListingDetail(fx.model, 99999, NOV, TODAY)).toBeUndefined();
  });
});

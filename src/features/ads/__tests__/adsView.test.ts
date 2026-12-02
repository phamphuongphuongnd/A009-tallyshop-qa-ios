import { createAdEntries } from '@/db/repos/entries';
import { allShopsInPeriod } from '@/engine';

import { DEC, NOV, TODAY, sampleFixture } from '../../profit/testing/sampleModel';
import { buildAdsView, sortAdsRows, type AdsListingRow } from '../adsView';

describe('S-15 Ads — Willow & Wick Nov 2026 (product.md §8.4)', () => {
  const fx = sampleFixture();
  const vm = buildAdsView(fx.model, allShopsInPeriod(fx.model, [fx.ww], NOV), { today: TODAY });

  it('hero: $142.00, ROAS 2.01× vs break-even 2.47×, Below break-even', () => {
    expect(vm.hero).toMatchObject({ adSpendCents: 14200, adRevenueCents: 28600, roasHundredths: 201, breakEvenHundredths: 247, status: 'belowBreakEven', shopLevelCents: 0 });
  });

  it('listings with ads, worst first (ROAS − break-even): Cedar, Custom Name, Wax Melt, Lavender', () => {
    expect(vm.rows.map((r) => [r.name.split(' ')[0], r.spendCents, r.adRevenueCents, r.roasHundredths, r.breakEvenHundredths, r.netCents])).toEqual([
      ['Cedar', 11639, 22076, 190, 354, -5021],
      ['Custom', 377, 854, 227, 226, 5941],
      ['Wax', 174, 394, 226, 192, 1790],
      ['Lavender', 2010, 5276, 262, 194, 6633],
    ]);
  });

  it('entries grouped by range: By listing (2 listings, $127.00) and Whole shop $15.00 (estimated split)', () => {
    expect(vm.groups.map((g) => [g.kind, g.text, g.entryIds.length])).toEqual([
      ['byListing', 'Nov 1–30 · By listing · 2 listings · $127.00', 2],
      ['wholeShop', 'Nov 16–30 · Whole shop · $15.00 (estimated split)', 1],
    ]);
  });

  it('first-time help card until closed; no gap in Nov; not empty', () => {
    expect(vm.showHelp).toBe(true);
    expect(vm.helpText).toBe('Copy Spend, Revenue and Orders from Etsy → Shop Manager → Marketing → Etsy Ads, using the same date range.');
    expect(buildAdsView(fx.model, allShopsInPeriod(fx.model, [fx.ww], NOV), { today: TODAY, helpSeen: true }).showHelp).toBe(false);
    expect(vm.gap).toBeNull();
    expect(vm.empty).toBe(false);
    expect(vm.periodLabel).toBe('Nov 2026');
  });
});

describe('S-15 other states', () => {
  it('Second Bloom: empty "No Etsy Ads entered for Nov 2026"', () => {
    const fx = sampleFixture();
    const vm = buildAdsView(fx.model, allShopsInPeriod(fx.model, [fx.sb], NOV), { today: TODAY });
    expect(vm.empty).toBe(true);
    expect(vm.emptyTitle).toBe('No Etsy Ads entered for Nov 2026');
    expect(vm.rows).toEqual([]);
    expect(vm.hero.status).toBe('noAds');
  });

  it('Dec: gap reminder after Nov entries; whole-shop entry with no sales → shop-level ads', () => {
    const fx = sampleFixture('2026-12');
    createAdEntries(fx.db, [{ shopId: fx.sb, listingId: null, fromDate: '2026-12-01', toDate: '2026-12-02', spendCents: 500, adRevenueCents: 0, adOrders: 0 }]);
    fx.reload();
    const ww = buildAdsView(fx.model, allShopsInPeriod(fx.model, [fx.ww], DEC), { today: TODAY });
    expect(ww.gapText).toBe('No ad spend entered for Dec 1–2');
    expect(ww.empty).toBe(true);
    const sb = buildAdsView(fx.model, allShopsInPeriod(fx.model, [fx.sb], DEC), { today: TODAY });
    expect(sb.groups.map((g) => [g.text, g.shopLevel])).toEqual([['Dec 1–2 · Whole shop · $5.00 (no sales in range — shop-level ads)', true]]);
    expect(sb.hero.shopLevelCents).toBe(500);
    expect(sb.rows).toEqual([]);
  });

  it('All shops: shop names on rows and groups', () => {
    const fx = sampleFixture();
    const vm = buildAdsView(fx.model, allShopsInPeriod(fx.model, [fx.ww, fx.sb], NOV), { today: TODAY, showShop: true, shops: fx.shops });
    expect(vm.rows[0].shopName).toBe('Willow & Wick');
    expect(vm.groups.every((g) => g.shopName === 'Willow & Wick')).toBe(true);
  });

  it('break-even n/a (loses money before ads) sorts first', () => {
    const r = (name: string, roas: number, breakEven: number | null) => ({ name, roas, breakEven, netCents: 0 }) as AdsListingRow;
    expect(sortAdsRows([r('ok', 3, 2), r('na', 5, null), r('bad', 1, 2)]).map((x) => x.name)).toEqual(['na', 'bad', 'ok']);
  });
});

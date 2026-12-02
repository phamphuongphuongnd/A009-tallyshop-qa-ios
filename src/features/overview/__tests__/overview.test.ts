import { allShopsInPeriod } from '@/engine';

import { adGapsForShop, latestAdGap } from '../../ads/adGaps';
import { DEC, NOV, OCT, TODAY, sampleFixture } from '../../profit/testing/sampleModel';
import { buildOverview, dismissCard, isDismissed, localDateOf, type OverviewOptions } from '../overview';

const fx = sampleFixture();
const opts = (o: Partial<OverviewOptions> = {}): OverviewOptions => ({ today: TODAY, previous: OCT, isAll: false, shops: fx.shops, ...o });

describe('S-04 Overview — Willow & Wick Nov 2026 (product.md §8.5)', () => {
  const vm = buildOverview(fx.model, allShopsInPeriod(fx.model, [fx.ww], NOV), opts());

  it('hero = Listings net $93.43, After overheads −$2.57, After labor −$2.57; no Oct data → no delta', () => {
    expect(vm.periodLabel).toBe('Nov 2026');
    expect(vm.hero).toEqual({ netCents: 9343, deltaCents: null, deltaText: null, deltaVs: null, afterOverheadsCents: -257, afterLaborCents: -257 });
    expect(vm.empty).toBe(false);
  });

  it('waterfall Revenue → Net profit with labels and one-sentence explanations', () => {
    expect(vm.waterfall.map((s) => [s.label, s.amountCents])).toEqual([
      ['Revenue', 58255],
      ['Etsy fees', -8234],
      ['Labels', -9960],
      ['Unit costs', -15770],
      ['Refunds', -748],
      ['Etsy Ads', -14200],
      ['Net profit', 9343],
    ]);
    expect(vm.waterfall[1].explain).toBe('Etsy fees: transaction 6.5%, processing 3% + $0.25, renewals, Offsite Ads.');
  });

  it('tiles: revenue 19 sold (§8.4 units; mockup shows 22), fees 14.1%, ad spend 3 entries, ROAS 2.01× vs break-even 2.47× below break-even', () => {
    expect(vm.tiles).toMatchObject({
      revenueCents: 58255,
      units: 19,
      etsyFeesCents: 8234,
      etsyFeesPct: 14.1,
      adSpendCents: 14200,
      adEntries: 3,
      roasHundredths: 201,
      breakEvenHundredths: 247,
      status: 'belowBreakEven',
    });
  });

  it('Held by Etsy $31.13, 2 orders not paid out (3415 partly, 3416 held)', () => {
    expect(vm.held).toEqual({ heldCents: 3113, notPaidOut: 2, text: '2 orders not paid out yet', negative: false });
  });

  it('Losing money: only Cedar & Smoke −$50.21, ROAS 1.90× · break-even 3.54×', () => {
    expect(vm.losing).toEqual([
      expect.objectContaining({ name: 'Cedar & Smoke Candle 12 oz', shopName: 'Willow & Wick', netCents: -5021, roasHundredths: 190, breakEvenHundredths: 354 }),
    ]);
    expect(vm.noLosersText).toBeNull();
    expect(vm.shopRows).toEqual([]);
  });

  it('reminders: 15 orders with estimated labels; no ad gap in Nov (entries cover Nov 1–30)', () => {
    expect(vm.reminders.map((r) => r.text)).toEqual(['15 orders use estimated label costs']);
    expect(vm.reminders[0].actionLabel).toBe('Review');
  });
});

describe('S-04 Overview — other views', () => {
  it('All shops Nov: hero $194.17, after overheads $98.17, held $104.87, one row per shop', () => {
    const vm = buildOverview(fx.model, allShopsInPeriod(fx.model, [fx.ww, fx.sb], NOV), opts({ isAll: true }));
    expect(vm.hero.netCents).toBe(19417);
    expect(vm.hero.afterOverheadsCents).toBe(9817);
    expect(vm.held.heldCents).toBe(10487);
    expect(vm.held.notPaidOut).toBe(4);
    expect(vm.shopRows.map((r) => [r.name, r.listingsNetCents, r.roasHundredths, r.breakEvenHundredths])).toEqual([
      ['Willow & Wick', 9343, 201, 247],
      ['Second Bloom Vintage', 10074, null, 292],
    ]);
    expect(vm.tiles.breakEvenHundredths).toBe(261);
  });

  it('Second Bloom Nov: no labor / overhead lines, green card "No listing lost money in Nov 2026."', () => {
    const vm = buildOverview(fx.model, allShopsInPeriod(fx.model, [fx.sb], NOV), opts());
    expect(vm.hero.afterOverheadsCents).toBeNull();
    expect(vm.hero.afterLaborCents).toBeNull();
    expect(vm.losing).toEqual([]);
    expect(vm.noLosersText).toBe('No listing lost money in Nov 2026.');
    expect(vm.tiles.status).toBe('noAds');
  });

  it('Dec (today Dec 2): empty state, delta vs Nov, ad gap Dec 1–2 after the Nov entries', () => {
    const fxDec = sampleFixture('2026-12');
    const vm = buildOverview(fxDec.model, allShopsInPeriod(fxDec.model, [fxDec.ww], DEC), opts({ previous: NOV }));
    expect(vm.empty).toBe(true);
    expect(vm.emptyTitle).toBe('No orders in Dec 2026');
    expect(vm.hero.deltaCents).toBe(-9343);
    expect(vm.hero.deltaText).toBe('▼ $93.43 vs Nov');
    expect(vm.hero.deltaVs).toBe('vs Nov');
    expect(vm.noLosersText).toBeNull();
    const gap = vm.reminders.find((r) => r.kind === 'adGap');
    expect(gap?.text).toBe('No ad spend entered for Dec 1–2');
    expect(gap?.gap).toEqual({ shopId: fxDec.ww, from: '2026-12-01', to: '2026-12-02' });
    // Dec overheads (Etsy Plus repeats monthly) → After overheads shown.
    expect(vm.hero.afterOverheadsCents).toBe(-1000);
    // Held as of Dec 2 already counts Dec's Etsy Plus ($10 charged by Etsy).
    expect(vm.held.heldCents).toBe(2113);
  });

  it('import + backup reminders, ✕ hides a card for 7 days', () => {
    const view = allShopsInPeriod(fx.model, [fx.sb], NOV);
    const vm = buildOverview(fx.model, view, opts({ lastImportAt: '2026-11-03T05:00:00Z', backup: { daysAgo: 34 } }));
    expect(vm.reminders.map((r) => r.text)).toEqual([
      '5 orders use estimated label costs',
      'Back up your data — last backup 34 days ago',
      'Import your latest Etsy CSV — last import Nov 3',
    ]);
    expect(buildOverview(fx.model, view, opts({ lastImportAt: '2026-11-28T05:00:00Z' })).reminders.map((r) => r.kind)).toEqual(['estimatedLabels']);
    const dismissed = dismissCard({ old: '2026-11-01' }, 'import', TODAY);
    expect(dismissed).toEqual({ import: '2026-12-09' });
    expect(isDismissed(dismissed, 'import', '2026-12-08')).toBe(true);
    expect(isDismissed(dismissed, 'import', '2026-12-09')).toBe(false);
    const hidden = buildOverview(fx.model, view, opts({ lastImportAt: '2026-11-03T05:00:00Z', dismissed }));
    expect(hidden.reminders.map((r) => r.kind)).toEqual(['estimatedLabels']);
    expect(localDateOf('2026-11-03T05:00:00Z')).toBe('2026-11-03');
  });
});

describe('ad gaps ("No ad spend entered for Nov 17–30")', () => {
  const e = (id: number, fromDate: string, toDate: string, listingId: number | null = 1) => ({
    id,
    shopId: 1,
    listingId,
    fromDate,
    toDate,
    spendCents: 100,
    adRevenueCents: 0,
    adOrders: 0,
  });

  it('days after the last entry up to today', () => {
    expect(adGapsForShop(1, [e(1, '2026-11-01', '2026-11-16')], NOV, TODAY)).toEqual([{ shopId: 1, from: '2026-11-17', to: '2026-11-30' }]);
    expect(adGapsForShop(1, [e(1, '2026-11-01', '2026-11-16')], NOV, '2026-11-20')).toEqual([{ shopId: 1, from: '2026-11-17', to: '2026-11-20' }]);
  });

  it('holes between entries; whole-shop entries cover too; overlaps merge', () => {
    const entries = [e(1, '2026-11-01', '2026-11-10'), e(2, '2026-11-05', '2026-11-12', null), e(3, '2026-11-20', '2026-11-30')];
    expect(adGapsForShop(1, entries, NOV, TODAY)).toEqual([{ shopId: 1, from: '2026-11-13', to: '2026-11-19' }]);
  });

  it('nothing before the first entry, nothing without entries, nothing for a future period', () => {
    expect(adGapsForShop(1, [e(1, '2026-11-20', '2026-11-30')], NOV, TODAY)).toEqual([]);
    expect(adGapsForShop(1, [], NOV, TODAY)).toEqual([]);
    expect(adGapsForShop(1, [e(1, '2026-11-01', '2026-11-16')], { from: '2027-01-01', to: '2027-01-31' }, TODAY)).toEqual([]);
  });

  it('latest gap over shops', () => {
    const byShop = new Map([
      [1, [e(1, '2026-11-01', '2026-11-16')]],
      [2, [{ ...e(2, '2026-11-01', '2026-11-25'), shopId: 2 }]],
    ]);
    expect(latestAdGap(byShop, [1, 2], NOV, TODAY)).toEqual({ shopId: 1, from: '2026-11-17', to: '2026-11-30' });
  });
});

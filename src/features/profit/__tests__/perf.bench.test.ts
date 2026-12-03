/**
 * B-11 / B-12 / B-14 benchmark: engine model + each 2C tab's view-model on large data (5k / 20k orders, 300 listings,
 * ~1,000 ad entries, 3 shops), All shops, period "This year" and "This month". Jest runs number loops several times
 * slower than Hermes/V8 outside the sandbox — compare runs with each other, not with the device. Budgets are loose
 * guards against regressions (the device run is the real check).
 */
import { allShopsInPeriod, buildModel, payoutsForShops, previousPeriod, type EngineModel, type Period } from '@/engine';

import { memoForModel, sharedEngineModel } from '@/state/engineCache';
import { sharedThroughMonth } from '@/state/shopAndPeriod';

import { buildAdsView } from '../../ads/adsView';
import { buildOverview } from '../../overview/overview';
import { buildListingTable } from '../listingTable';
import { bigData } from '../testing/bigData';

const TODAY = '2026-12-02';
const YEAR: Period = { from: '2026-01-01', to: '2026-12-31' };
const MONTH: Period = { from: '2026-12-01', to: '2026-12-31' };
const SHOPS = [1, 2, 3];
const META = SHOPS.map((id) => ({ id, name: `Shop ${id}`, color: 'moss' }));

function time<T>(fn: () => T): { ms: number; value: T } {
  const t0 = performance.now();
  const value = fn();
  return { ms: performance.now() - t0, value };
}

function heapMb() {
  return process.memoryUsage().heapUsed / 1048576;
}

function run(label: string, orders: number) {
  const data = bigData(orders);
  const h0 = heapMb();
  const build = time(() => buildModel(data));
  const model: EngineModel = build.value;
  const h1 = heapMb();
  const out: Record<string, number> = { build: build.ms };
  for (const [pname, period] of [
    ['year', YEAR],
    ['month', MONTH],
  ] as const) {
    const view = time(() => allShopsInPeriod(model, SHOPS, period));
    out[`view.${pname}`] = view.ms;
    out[`overview.${pname}`] = time(() =>
      buildOverview(model, view.value, { today: TODAY, previous: previousPeriod(period), isAll: true, shops: META }),
    ).ms;
    out[`listings.${pname}`] = time(() => buildListingTable(view.value.listings, period, { showShop: true, shops: META })).ms;
    out[`ads.${pname}`] = time(() => buildAdsView(model, view.value, { today: TODAY, showShop: true, shops: META })).ms;
  }
  // Perf round 4: a scope switch (All shops → shop 1 → shop 2) and a period change that reuses the same ad entries.
  out['year.shop1'] = time(() => allShopsInPeriod(model, [1], YEAR)).ms;
  out['year.shop2'] = time(() => allShopsInPeriod(model, [2], YEAR)).ms;
  out['last30'] = time(() => allShopsInPeriod(model, SHOPS, { from: '2026-11-03', to: '2026-12-02' })).ms;
  out.payouts = time(() => payoutsForShops(model, SHOPS, TODAY)).ms;
  out.heapModelMb = h1 - h0;
  console.log(`[perf ${label}] ${Object.entries(out).map(([k, v]) => `${k} ${v.toFixed(k.endsWith('Mb') ? 1 : 0)}`).join(' · ')}`);
  return out;
}

describe('2C performance on large data (Jest timings)', () => {
  it('5,000 orders', () => {
    const r = run('5k', 5000);
    expect(r['overview.year'] + r['listings.year'] + r['ads.year']).toBeLessThan(15000);
  });

  it('20,000 orders', () => {
    const r = run('20k', 20000);
    expect(r['ads.year']).toBeLessThan(30000);
  });
});

describe('shared model (B-14 / B-15): builds when the user moves around', () => {
  it('20k: shop / scope / period changes reuse one model; a revisited tab reuses its view-model', () => {
    const data = bigData(20000);
    let builds = 0;
    const load = () => {
      builds++;
      return data;
    };
    // Before f8ded2a: key = (shopIds, throughMonth) → shop 1, All shops, shop 2, S-03 'all' scope = 4 builds.
    // Now: Overview (shop 1, Dec) → Listings → All shops → shop 2 → period "This year" → S-03 (all) = 1 build.
    const visits: [number[], Period][] = [
      [[1], MONTH],
      [[1], MONTH],
      [SHOPS, MONTH],
      [[2], MONTH],
      [[2], YEAR],
      [SHOPS, YEAR],
    ];
    const t0 = performance.now();
    const models = visits.map(([, period]) => sharedEngineModel(sharedThroughMonth(period, TODAY), 'v1', load));
    const total = performance.now() - t0;
    expect(builds).toBe(1);
    expect(new Set(models).size).toBe(1);
    const m = models[0];
    const view = allShopsInPeriod(m, SHOPS, YEAR);
    const first = time(() => memoForModel(m, 'ads|year', () => buildAdsView(m, view, { today: TODAY, showShop: true, shops: META })));
    const again = time(() => memoForModel(m, 'ads|year', () => buildAdsView(m, view, { today: TODAY, showShop: true, shops: META })));
    expect(again.value).toBe(first.value);
    console.log(`[perf shared 20k] 6 visits: ${builds} build, ${total.toFixed(0)} ms · Ads view first ${first.ms.toFixed(0)} ms, revisit ${again.ms.toFixed(2)} ms`);
  });
});

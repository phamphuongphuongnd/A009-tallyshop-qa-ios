/**
 * Phase 1 merge check: sample shops loaded into the DB (1C) → loadEngineData → engine (1B) must give product.md §8.5.
 */
import { makeTestDb } from '@/db/testing/testDb';
import { loadEngineData } from '@/db/toEngine';
import { allShopsInPeriod, buildModel, payoutsForShop, shopInPeriod } from '@/engine';
import { loadSampleShops } from '@/sample';

const NOV = { from: '2026-11-01', to: '2026-11-30' };

describe('sample shops end to end (DB → engine), product.md §8.5', () => {
  const db = makeTestDb();
  loadSampleShops(db);
  const data = loadEngineData(db, { throughMonth: '2026-11' });
  const model = buildModel(data);
  const idOf = (name: string) => {
    const shop = data.shops.find((s) => s.name === name);
    if (!shop) throw new Error(`missing shop ${name}`);
    return shop.id;
  };
  const ww = idOf('Willow & Wick');
  const sb = idOf('Second Bloom Vintage');

  it('Willow & Wick Nov 2026', () => {
    const r = shopInPeriod(model, ww, NOV);
    expect([r.revenue, r.profitBeforeAds, r.adSpendCents, r.listingsNet, r.overheads, r.shopNet]).toEqual([
      58255, 23543, 14200, 9343, 9600, -257,
    ]);
    const cedar = r.listings.find((l) => l.listingId === data.listings.find((x) => x.name.startsWith('Cedar'))?.id);
    expect(cedar?.netProfit).toBe(-5021);
  });

  it('Second Bloom Vintage Nov 2026', () => {
    const r = shopInPeriod(model, sb, NOV);
    expect([r.revenue, r.profitBeforeAds, r.adSpendCents, r.listingsNet, r.overheads, r.shopNet]).toEqual([
      29399, 10074, 0, 10074, 0, 10074,
    ]);
  });

  it('All shops Nov 2026', () => {
    const r = allShopsInPeriod(model, [ww, sb], NOV);
    expect([r.revenue, r.profitBeforeAds, r.adSpendCents, r.listingsNet, r.shopNet]).toEqual([87654, 33617, 14200, 19417, 9817]);
  });

  it('Held by Etsy', () => {
    expect(payoutsForShop(model, ww).heldByEtsyCents).toBe(3113);
    expect(payoutsForShop(model, sb).heldByEtsyCents).toBe(7374);
  });
});

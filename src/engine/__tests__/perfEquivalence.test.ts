/**
 * Perf round 4 (A13: allShopsInPeriod 642 ms, allocate 331 ms self): the faster allocate / estimatedSplit /
 * adsInPeriod / memoised shopInPeriod must give exactly the numbers of the straightforward versions kept here.
 */
import { allocate, allocateMany, allShopsInPeriod, worstListings, buildModel, compareOrders, estimatedSplit, shopInPeriod, type EngineData, type ListingPeriodResult } from '..';
import { bigData } from '@/features/profit/testing/bigData';

/** The previous allocate(): one leftover cent at a time to the current largest remainder (earlier index on ties). */
function allocateReference(total: number, weights: readonly number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (total < 0) return allocateReference(-total, weights).map((v) => -v);
  if (n === 1) return [total];
  const out = new Array<number>(n).fill(0);
  if (total === 0) return out;
  let W = 0;
  for (let i = 0; i < n; i++) if (weights[i] > 0) W += weights[i];
  if (W === 0) {
    out[0] = total;
    return out;
  }
  const rem = new Array<number>(n);
  let left = total;
  for (let i = 0; i < n; i++) {
    const w = weights[i] > 0 ? weights[i] : 0;
    const p = total * w;
    const base = Math.floor(p / W);
    out[i] = base;
    rem[i] = p - base * W;
    left -= base;
  }
  while (left > 0) {
    let best = 0;
    for (let i = 1; i < n; i++) if (rem[i] > rem[best]) best = i;
    out[best]++;
    rem[best] = -1;
    left--;
  }
  return out;
}

/** Deterministic pseudo-random numbers (no flaky tests). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('allocate (leftover cents by sorting instead of rescanning)', () => {
  it('equals the previous implementation on random weights, ties, zeros and negative totals', () => {
    const rand = rng(42);
    for (let k = 0; k < 3000; k++) {
      const n = 1 + Math.floor(rand() * 60);
      const tieHeavy = rand() < 0.4;
      const weights = Array.from({ length: n }, () => (rand() < 0.25 ? 0 : tieHeavy ? 1 + Math.floor(rand() * 3) : Math.floor(rand() * 50000)));
      if (rand() < 0.05) weights[Math.floor(rand() * n)] = -5;
      const total = Math.floor(rand() * 200000) - (rand() < 0.15 ? 5000 : 0);
      expect(allocate(total, weights)).toEqual(allocateReference(total, weights));
    }
  });

  it('keeps the documented cases', () => {
    expect(allocate(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(allocate(1500, [2899, 10200, 2400, 5200])).toEqual([210, 739, 174, 377]);
    expect(allocate(5, [0, 0])).toEqual([5, 0]);
    const big = Array.from({ length: 40 }, () => 1);
    expect(allocate(7, big).slice(0, 8)).toEqual([1, 1, 1, 1, 1, 1, 1, 0]);
  });
});

describe('allocateMany (one pass for several totals, leftover by one native sort)', () => {
  it('equals allocate / the previous implementation per total, on many parts, ties and huge weights', () => {
    const rand = rng(7);
    for (let k = 0; k < 1500; k++) {
      const n = 1 + Math.floor(rand() * (k % 10 === 0 ? 400 : 40));
      const mode = k % 4;
      const weights = Array.from({ length: n }, () =>
        rand() < 0.2 ? 0 : mode === 0 ? 1 + Math.floor(rand() * 3) : mode === 1 ? Math.floor(rand() * 1e9) : Math.floor(rand() * 90000),
      );
      if (rand() < 0.05) weights[Math.floor(rand() * n)] = -3;
      const totals = [Math.floor(rand() * 500000), Math.floor(rand() * 500000), Math.floor(rand() * 40), rand() < 0.2 ? -Math.floor(rand() * 9000) : 0];
      const got = allocateMany(totals, weights);
      totals.forEach((t, i) => {
        expect(got[i]).toEqual(allocateReference(t, weights));
        expect(got[i]).toEqual(allocate(t, weights));
      });
    }
  });

  it('fractional weights (no exact encoding) still give the previous result', () => {
    const rand = rng(11);
    for (let k = 0; k < 300; k++) {
      const n = 9 + Math.floor(rand() * 50);
      const weights = Array.from({ length: n }, () => rand() * 100);
      const total = 1 + Math.floor(rand() * 5000);
      expect(allocate(total, weights)).toEqual(allocateReference(total, weights));
    }
  });
});

describe('worstListings (insertion instead of sorting every loser)', () => {
  it('equals filter + stable sort + slice, ties keep input order', () => {
    const rand = rng(5);
    for (let k = 0; k < 500; k++) {
      const n = Math.floor(rand() * 30);
      const rows = Array.from({ length: n }, (_, i) => ({ listingId: i, netProfit: Math.floor(rand() * 9) * (rand() < 0.5 ? -100 : 100) }) as unknown as ListingPeriodResult);
      for (const take of [1, 3, 5]) {
        const want = rows
          .filter((l) => l.netProfit < 0)
          .sort((a, b) => a.netProfit - b.netProfit)
          .slice(0, take);
        expect(worstListings(rows, take)).toEqual(want);
        want.forEach((w, i) => expect(worstListings(rows, take)[i]).toBe(w));
      }
    }
  });
});

describe('estimatedSplit / shopInPeriod on the 5k data set', () => {
  const data: EngineData = bigData(5000);
  const YEAR = { from: '2026-01-01', to: '2026-12-31' };

  it('split shares equal a plain allocate over the shop listings by revenue in the range', () => {
    const model = buildModel(data);
    for (const [from, to, spend, adRev, orders] of [
      ['2026-03-01', '2026-03-14', 10900, 20400, 6],
      ['2026-06-10', '2026-06-10', 5, 0, 0],
      ['2026-12-01', '2026-12-31', 123457, 99999, 13],
      ['2025-01-01', '2025-01-05', 100, 100, 1], // no sales in range
    ] as const) {
      for (const shop of [1, 2, 3]) {
        const got = estimatedSplit(model, shop, from, to, spend, adRev, orders);
        const listings = model.listingsByShop.get(shop) ?? [];
        const revenue = listings.map((l) => {
          let r = 0;
          for (const o of model.ordersByShop.get(shop) ?? []) {
            if (o.order.orderDate < from || o.order.orderDate > to) continue;
            for (const it of o.items) if (it.listingId === l.id) r += it.revenue;
          }
          return r;
        });
        if (!revenue.some((r) => r > 0)) {
          expect(got).toBeNull();
          continue;
        }
        const sp = allocateReference(spend, revenue);
        const ar = allocateReference(adRev, revenue);
        const ao = allocateReference(orders, revenue);
        const want = listings.flatMap((l, i) => (revenue[i] > 0 ? [{ listingId: l.id, revenueInRange: revenue[i], spendCents: sp[i], adRevenueCents: ar[i], adOrders: ao[i] }] : []));
        expect(got).toEqual(want);
        // Asked again (memoised): same numbers.
        expect(estimatedSplit(model, shop, from, to, spend, adRev, orders)).toEqual(want);
      }
    }
  });

  it('a shop period result is computed once per model and equals a fresh model\'s', () => {
    const a = buildModel(data);
    const first = shopInPeriod(a, 1, YEAR);
    expect(shopInPeriod(a, 1, YEAR)).toBe(first);
    const all = allShopsInPeriod(a, [1, 2, 3], YEAR);
    expect(all.shops[0]).toBe(first);
    const fresh = allShopsInPeriod(buildModel(data), [1, 2, 3], YEAR);
    expect(JSON.parse(JSON.stringify(all))).toEqual(JSON.parse(JSON.stringify(fresh)));
  });
});

describe('buildModel order sort (bucket by day) equals the comparator sort', () => {
  const sequences = (data: EngineData, shopId: number) => buildModel(data).ordersByShop.get(shopId)?.map((r) => r.order.id);

  function shuffledOrders(seed: number, mode: 'iso' | 'mixed') {
    const rand = rng(seed);
    const base = bigData(1500);
    const orders = base.orders.map((o) => {
      const day = 1 + Math.floor(rand() * 20); // few days → many same-day ties
      const pick = rand();
      const etsy = pick < 0.5 ? String(1000 + Math.floor(rand() * 30)) : pick < 0.6 ? null : pick < 0.8 ? `ZZ${Math.floor(rand() * 20)}` : String(Math.floor(rand() * 5));
      const date = mode === 'mixed' && rand() < 0.05 ? `2026/12/${day}` : `2026-12-${String(day).padStart(2, '0')}`;
      return { ...o, orderDate: date, etsyOrderId: etsy };
    });
    // Shuffle the input order too.
    for (let i = orders.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [orders[i], orders[j]] = [orders[j], orders[i]];
    }
    return { ...base, orders };
  }

  for (const mode of ['iso', 'mixed'] as const) {
    it(`same sequence per shop as sorting with compareOrders (${mode} dates, ties, text / null order numbers)`, () => {
      const data = shuffledOrders(7, mode);
      for (const shop of [1, 2, 3]) {
        const want = data.orders.filter((o) => o.shopId === shop).sort(compareOrders).map((o) => o.id);
        expect(sequences(data, shop)).toEqual(want);
      }
    });
  }
});

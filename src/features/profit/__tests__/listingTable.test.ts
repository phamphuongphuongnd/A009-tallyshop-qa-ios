import { archiveListing, createListing } from '@/db/repos/listings';
import { allShopsInPeriod } from '@/engine';

import { buildListingTable, sortListingRows, type ListingRow, type ListingSort } from '../listingTable';
import { NOV, sampleFixture } from '../testing/sampleModel';

describe('S-06 Listings — Willow & Wick Nov 2026 (product.md §8.4)', () => {
  const fx = sampleFixture();
  const listings = () => allShopsInPeriod(fx.model, [fx.ww], NOV).listings;

  it('default sort Net profit low → high: Cedar & Smoke −$50.21 first with chip Losing money', () => {
    const t = buildListingTable(listings(), NOV);
    expect(t.sort).toBe('netAsc');
    expect(t.rows.map((r) => [r.name, r.netCents, r.marginPct, r.roasHundredths, r.breakEvenHundredths, r.status])).toEqual([
      ['Cedar & Smoke Candle 12 oz', -5021, -21.4, 190, 354, 'losingMoney'],
      ['Wax Melt Sampler', 1790, 47.5, 226, 192, 'profitable'],
      ['Custom Name Candle', 5941, 41.5, 227, 226, 'profitable'],
      ['Lavender Soy Candle 8 oz', 6633, 39.6, 262, 194, 'profitable'],
    ]);
    expect(t.rows[0]).toMatchObject({ units: 7, revenueCents: 23460, shopName: null, noSales: false });
  });

  it('filter chips and counts', () => {
    const t = buildListingTable(listings(), NOV, { filter: 'losing' });
    expect(t.rows.map((r) => r.name)).toEqual(['Cedar & Smoke Candle 12 oz']);
    expect(t.counts).toEqual({ all: 4, losing: 1, belowBreakEven: 1, noAds: 0, archived: 0, needsCost: 0 });
    expect(buildListingTable(listings(), NOV, { filter: 'belowBreakEven' }).rows.map((r) => r.name)).toEqual(['Cedar & Smoke Candle 12 oz']);
  });

  it('no match → "No listings match \'No ads\' in Nov 2026."', () => {
    const t = buildListingTable(listings(), NOV, { filter: 'noAds' });
    expect(t.empty).toBe('noMatch');
    expect(t.emptyText).toBe("No listings match 'No ads' in Nov 2026.");
    const s = buildListingTable(listings(), NOV, { query: 'zzz' });
    expect(s.emptyText).toBe("No listings match 'zzz' in Nov 2026.");
  });

  it('search by name (case, extra spaces)', () => {
    expect(buildListingTable(listings(), NOV, { query: '  CEDAR  &  smoke ' }).rows.map((r) => r.name)).toEqual(['Cedar & Smoke Candle 12 oz']);
  });

  it('sorts: high → low, revenue, margin, ROAS, name', () => {
    const names = (sort: ListingSort) =>
      buildListingTable(listings(), NOV, { sort }).rows.map((r) => r.name.split(' ')[0]);
    expect(names('netDesc')).toEqual(['Lavender', 'Custom', 'Wax', 'Cedar']);
    expect(names('revenue')).toEqual(['Cedar', 'Lavender', 'Custom', 'Wax']);
    expect(names('margin')).toEqual(['Wax', 'Custom', 'Lavender', 'Cedar']);
    expect(names('roas')).toEqual(['Lavender', 'Custom', 'Wax', 'Cedar']);
    expect(names('name')).toEqual(['Cedar', 'Custom', 'Lavender', 'Wax']);
  });

  it('a listing without sales shows "No sales", last whatever the sort; archived only under Archived', () => {
    createListing(fx.db, { shopId: fx.ww, name: 'Beeswax Taper Pair', defaultLabelCents: 400, unitCostCents: 300 });
    archiveListing(fx.db, fx.listingId('Wax Melt'), '2026-12-01');
    fx.reload();
    const t = buildListingTable(listings(), NOV);
    expect(t.rows.map((r) => [r.name.split(' ')[0], r.status, r.noSales])).toEqual([
      ['Cedar', 'losingMoney', false],
      ['Custom', 'profitable', false],
      ['Lavender', 'profitable', false],
      ['Beeswax', 'noSales', true],
    ]);
    expect(buildListingTable(listings(), NOV, { sort: 'name' }).rows.at(-1)?.name).toBe('Beeswax Taper Pair');
    const arch = buildListingTable(listings(), NOV, { filter: 'archived' });
    expect(arch.rows.map((r) => r.name)).toEqual(['Wax Melt Sampler']);
    expect(arch.counts.archived).toBe(1);
  });
});

describe('S-06 "Needs unit cost"', () => {
  it('a listing without a unit cost (or flagged by CSV import) is tagged and filtered', () => {
    const fx = sampleFixture();
    createListing(fx.db, { shopId: fx.ww, name: 'Tin Candle', unitCostCents: null });
    fx.reload();
    const costedIds = new Set(fx.model.data.unitCosts.filter((c) => c.variationId === null).map((c) => c.listingId));
    const listings = allShopsInPeriod(fx.model, [fx.ww], NOV).listings;
    const t = buildListingTable(listings, NOV, { filter: 'needsCost', costedIds });
    expect(t.rows.map((r) => [r.name, r.needsCost])).toEqual([['Tin Candle', true]]);
    expect(t.counts.needsCost).toBe(1);
    expect(buildListingTable(listings, NOV, { costedIds }).rows.find((r) => r.name.startsWith('Cedar'))?.needsCost).toBe(false);
  });
});

describe('S-06 Listings — Second Bloom and All shops', () => {
  const fx = sampleFixture();

  it('Second Bloom: No ads chips; Pyrex refund keeps it at $7.69', () => {
    const t = buildListingTable(allShopsInPeriod(fx.model, [fx.sb], NOV).listings, NOV, { filter: 'noAds' });
    expect(t.rows.map((r) => [r.name.split(' ')[0], r.netCents, r.breakEvenHundredths, r.status])).toEqual([
      ['1970s', 769, 1248, 'noAds'],
      ['Brass', 2853, 252, 'noAds'],
      ['Mid-century', 2954, 217, 'noAds'],
      ['Vintage', 3498, 177, 'noAds'],
    ]);
  });

  it('All shops: shop name on rows, 8 listings', () => {
    const t = buildListingTable(allShopsInPeriod(fx.model, [fx.ww, fx.sb], NOV).listings, NOV, { showShop: true, shops: fx.shops });
    expect(t.rows).toHaveLength(8);
    expect(t.rows[0]).toMatchObject({ name: 'Cedar & Smoke Candle 12 oz', shopName: 'Willow & Wick', shopColor: 'moss' });
    expect(t.rows.find((r) => r.name.startsWith('1970s'))?.shopName).toBe('Second Bloom Vintage');
  });

  it('no listings at all → "No listings yet"', () => {
    expect(buildListingTable([], NOV)).toMatchObject({ empty: 'noListings', emptyText: 'No listings yet', rows: [] });
  });

  it('ties keep name order; null ROAS / margin go last', () => {
    const row = (name: string, netCents: number, roas: number | null): ListingRow =>
      ({ name, netCents, roas, margin: null, revenueCents: 0, noSales: false }) as ListingRow;
    expect(sortListingRows([row('b', 1, null), row('a', 1, 2), row('c', 1, 3)], 'roas').map((r) => r.name)).toEqual(['c', 'a', 'b']);
    expect(sortListingRows([row('b', 1, null), row('a', 1, 2)], 'netAsc').map((r) => r.name)).toEqual(['a', 'b']);
  });

  it('B-12: name order = localeCompare(en, base) without calling it (Hermes builds a collator per call)', () => {
    const names = ['banana', 'Apple', 'éclair', 'Eclair', 'apple', 'Zebra 2', 'zebra 10', 'Ünique', 'cherry', 'Banana'];
    const row = (name: string, noSales: boolean): ListingRow => ({ name, netCents: 0, roas: null, margin: null, revenueCents: 0, noSales }) as ListingRow;
    const rows = names.map((n, i) => row(n, i % 3 === 0));
    const spy = jest.spyOn(String.prototype, 'localeCompare');
    const got = sortListingRows(rows, 'name').map((r) => r.name);
    const gotNet = sortListingRows(rows, 'netAsc').map((r) => r.name);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    // Reference: the previous comparator (sales first, then name, then input order).
    const ref = rows
      .map((r, i) => ({ r, i }))
      .sort((x, y) => (x.r.noSales !== y.r.noSales ? (x.r.noSales ? 1 : -1) : x.r.name.localeCompare(y.r.name, 'en', { sensitivity: 'base' }) || x.i - y.i))
      .map((x) => x.r.name);
    expect(got).toEqual(ref);
    expect(gotNet).toEqual(ref);
  });
});

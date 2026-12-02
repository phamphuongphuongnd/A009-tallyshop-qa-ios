import { listAdEntries } from '@/db/repos/entries';

import { TODAY, sampleFixture } from '../../profit/testing/sampleModel';
import {
  addRow,
  adDraftTotals,
  adDraftWarnings,
  deleteAdEntries,
  draftFromEntries,
  newAdDraft,
  removeRow,
  restoreAdEntries,
  saveAdDraft,
  splitPreview,
  validateAdDraft,
  type AdDraft,
} from '../adDraft';

const fx = sampleFixture();
const cedar = fx.listingId('Cedar');
const lavender = fx.listingId('Lavender');

const byListing = (over: Partial<AdDraft> = {}): AdDraft => {
  const d = newAdDraft({ shopId: fx.ww, today: TODAY, listingId: cedar, from: '2026-11-10', to: '2026-11-20' });
  return { ...d, rows: [{ ...d.rows[0], spendCents: 2000, adRevenueCents: 3000, adOrders: 1 }], ...over };
};

describe('S-16 checks', () => {
  it('new form: this month up to today, By listing, listing prefilled', () => {
    const d = newAdDraft({ shopId: fx.ww, today: TODAY, listingId: cedar });
    expect(d).toMatchObject({ from: '2026-12-01', to: '2026-12-02', mode: 'byListing', editingIds: [] });
    expect(d.rows[0]).toMatchObject({ listingId: cedar, spendCents: null });
  });

  it('dates: to ≥ from, at most 93 days', () => {
    expect(validateAdDraft(byListing()).ok).toBe(true);
    expect(validateAdDraft(byListing({ from: '2026-11-21' })).to).toBe("The end date can't be before the start date.");
    expect(validateAdDraft(byListing({ from: '2026-11-01', to: '2027-02-01' })).ok).toBe(true); // 93 days
    expect(validateAdDraft(byListing({ from: '2026-11-01', to: '2027-02-02' })).to).toBe('Choose 93 days or less — the longest range Etsy Ads shows.');
    expect(validateAdDraft(byListing({ from: '2026-11-31' })).from).toBe('Choose a date.');
  });

  it('rows: listing required, once each; spend required; whole numbers for orders', () => {
    let d = addRow(byListing());
    let v = validateAdDraft(d);
    expect(v.ok).toBe(false);
    expect(v.rows[d.rows[1].key]).toEqual({ spend: 'Enter the spend (0 is fine).', listing: 'Choose a listing.' });
    d = { ...d, rows: [d.rows[0], { ...d.rows[1], listingId: cedar, spendCents: 0, adOrders: 1.5 }] };
    v = validateAdDraft(d);
    expect(v.rows[d.rows[1].key]).toEqual({ listing: 'This listing is already in the list.', adOrders: 'Enter a whole number of 0 or more.' });
    expect(removeRow(d, d.rows[1].key).rows).toHaveLength(1);
    const whole: AdDraft = { ...byListing(), mode: 'wholeShop', whole: { spendCents: -1, adRevenueCents: null, adOrders: null } };
    expect(validateAdDraft(whole).whole).toEqual({ spend: 'Enter an amount of $0.00 or more.' });
  });

  it('totals', () => {
    const d = { ...addRow(byListing()) };
    d.rows[1] = { ...d.rows[1], listingId: lavender, spendCents: 500, adRevenueCents: null, adOrders: 2 };
    expect(adDraftTotals(d)).toEqual({ spendCents: 2500, adRevenueCents: 3000, adOrders: 3 });
  });
});

describe('S-16 warnings and preview (product.md §8.4 entries)', () => {
  it('overlap with the Nov 1–30 Cedar entry: "will be counted twice"', () => {
    const w = adDraftWarnings(fx.model, byListing());
    expect(w.overlaps.map((o) => o.text)).toEqual(['Overlaps Nov 1–30 for Cedar & Smoke Candle 12 oz — the spend will be counted twice.']);
    expect(w.revenue).toEqual([]);
  });

  it('editing that entry itself is no overlap', () => {
    const own = fx.model.data.adEntries.filter((e) => e.listingId === cedar);
    const d = draftFromEntries(own);
    expect(d.mode).toBe('byListing');
    expect(adDraftWarnings(fx.model, d).overlaps).toEqual([]);
  });

  it('whole shop overlapping the Nov 16–30 whole-shop entry', () => {
    const d: AdDraft = { ...byListing(), mode: 'wholeShop', whole: { spendCents: 100, adRevenueCents: 0, adOrders: 0 } };
    expect(adDraftWarnings(fx.model, d).overlaps.map((o) => o.text)).toEqual(['Overlaps Nov 16–30 for the whole shop — the spend will be counted twice.']);
  });

  it('ad revenue above the listing revenue in the range → yellow warning', () => {
    const d = byListing();
    d.rows[0] = { ...d.rows[0], adRevenueCents: 999_999 };
    expect(adDraftWarnings(fx.model, d).revenue.map((r) => r.text)).toEqual(['Etsy counts ad revenue differently; check the dates.']);
  });

  it('Estimated split preview Nov 16–30 $15.00: Cedar $7.39 · Custom $3.77 · Lavender $2.10 · Wax $1.74', () => {
    const d: AdDraft = { ...byListing({ from: '2026-11-16', to: '2026-11-30' }), mode: 'wholeShop', whole: { spendCents: 1500, adRevenueCents: 3400, adOrders: 1 } };
    const p = splitPreview(fx.model, d);
    expect(p?.rows.map((r) => [r.name.split(' ')[0], r.spendCents, r.adRevenueCents])).toEqual([
      ['Cedar', 739, 1676],
      ['Custom', 377, 854],
      ['Lavender', 210, 476],
      ['Wax', 174, 394],
    ]);
    expect(p?.text).toBe('Estimated split by revenue in this range: Cedar & Smoke Candle 12 oz $7.39 · Custom Name Candle $3.77 · Lavender Soy Candle 8 oz $2.10 · Wax Melt Sampler $1.74');
  });

  it('no sales in range → "No sales in this range — counted as shop-level ads."', () => {
    const d: AdDraft = { ...byListing({ from: '2026-12-01', to: '2026-12-02' }), mode: 'wholeShop', whole: { spendCents: 500, adRevenueCents: 0, adOrders: 0 } };
    expect(splitPreview(fx.model, d)).toEqual({ noSales: true, rows: [], text: 'No sales in this range — counted as shop-level ads.' });
    expect(splitPreview(fx.model, { ...d, to: '2026-11-01' })).toBeNull();
  });
});

describe('S-16 save, S-15 delete + Undo', () => {
  it('creates, edits a group (update kept row, delete removed row), deletes and restores', () => {
    const f = sampleFixture();
    const c = f.listingId('Cedar');
    const l = f.listingId('Lavender');
    const before = listAdEntries(f.db, { shopIds: [f.ww] }).length;

    const created = saveAdDraft(f.db, {
      ...newAdDraft({ shopId: f.ww, today: TODAY, listingId: c, from: '2026-12-01', to: '2026-12-02' }),
      rows: [
        { key: 'a', listingId: c, spendCents: 300, adRevenueCents: 600, adOrders: 1 },
        { key: 'b', listingId: l, spendCents: 200, adRevenueCents: null, adOrders: null },
      ],
    });
    expect(created.created.map((e) => [e.listingId, e.spendCents, e.adRevenueCents, e.adOrders])).toEqual([
      [c, 300, 600, 1],
      [l, 200, 0, 0],
    ]);
    expect(listAdEntries(f.db, { shopIds: [f.ww] })).toHaveLength(before + 2);

    const edit = draftFromEntries(created.created);
    const kept = edit.rows.find((r) => r.listingId === c);
    if (!kept) throw new Error('row');
    const res = saveAdDraft(f.db, { ...edit, to: '2026-12-03', rows: [{ ...kept, spendCents: 350 }] });
    expect(res.updatedIds).toEqual([kept.entryId]);
    expect(res.deleted.map((e) => e.listingId)).toEqual([l]);
    expect(res.created).toEqual([]);
    const dec = listAdEntries(f.db, { shopIds: [f.ww], from: '2026-12-01' });
    expect(dec.map((e) => [e.listingId, e.spendCents, e.toDate])).toEqual([[c, 350, '2026-12-03']]);

    // Switching the group to Whole shop replaces its entries.
    const sw = saveAdDraft(f.db, { ...draftFromEntries(dec), mode: 'wholeShop', whole: { spendCents: 900, adRevenueCents: 0, adOrders: 0 } });
    expect(sw.deleted).toHaveLength(1);
    expect(sw.created.map((e) => [e.listingId, e.spendCents])).toEqual([[null, 900]]);

    const gone = deleteAdEntries(f.db, [sw.created[0].id]);
    expect(listAdEntries(f.db, { shopIds: [f.ww], from: '2026-12-01' })).toEqual([]);
    restoreAdEntries(f.db, gone);
    expect(listAdEntries(f.db, { shopIds: [f.ww], from: '2026-12-01' }).map((e) => e.id)).toEqual([sw.created[0].id]);
  });

  it('refuses an invalid draft', () => {
    expect(() => saveAdDraft(fx.db, { ...byListing(), from: 'x' })).toThrow('not valid');
  });
});

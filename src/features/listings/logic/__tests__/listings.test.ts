import { countListingOrders, createListing, getListing, listUnitCosts, listVariations, unitCostOn } from '@/db/repos/listings';
import { createOrder } from '@/db/repos/orders';
import { createShop, updateShop } from '@/db/repos/shops';
import { makeTestDb, makeTestFiles } from '@/db/testing/testDb';
import type { AppDb } from '@/db/types';
import { loadSampleShops } from '@/sample';

import {
  addVariationDraft,
  costSnapshotOf,
  rebaseCosts,
  listingFormOf,
  listingWarnings,
  newListingForm,
  removeVariationDraft,
  undoRemoveVariation,
  updateVariationDraft,
  validateListingForm,
  type ListingForm,
} from '../listingForm';
import {
  applyPhotoChange,
  archiveListingAction,
  deleteListingAction,
  listingCosts,
  listingDeleteInfo,
  listingRows,
  matchesListingSearch,
  planListingSave,
  saveListing,
  saveListingWithPhoto,
  showLaborField,
  undoArchiveListing,
  type PhotoFiles,
} from '../listingService';
import { addCostRow, deleteCostRow, newCostRowForm, undoDeleteCostRow, unitCostRows } from '../unitCostService';
import { sameForm } from '../../../shops/logic/common';

const TODAY = '2026-12-02';

function setup() {
  const db = makeTestDb();
  const shop = createShop(db, { name: 'A', trackFrom: '2026-01-01' });
  return { db, shopId: shop.id };
}

function form(patch: Partial<ListingForm> = {}): ListingForm {
  return { ...newListingForm(), name: 'Lavender Candle', unitCostCents: 650, ...patch };
}

function create(db: AppDb, shopId: number, patch: Partial<ListingForm> = {}) {
  const r = saveListing(db, form(patch), { shopId, today: TODAY });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value.listing;
}

const order = (db: AppDb, shopId: number, listingId: number, date: string, variationId: number | null = null) =>
  createOrder(db, { shopId, orderDate: date, items: [{ listingId, variationId, qty: 1, unitPriceCents: 2400 }] });

describe('S-08 validation', () => {
  it('name required, ≤ 140; unit cost required; $0 only warns', () => {
    const { db, shopId } = setup();
    expect(validateListingForm(db, newListingForm(), { shopId })).toEqual({
      name: { code: 'listingNameRequired' },
      unitCostCents: { code: 'unitCostRequired' },
    });
    expect(validateListingForm(db, form({ name: 'x'.repeat(141) }), { shopId }).name).toEqual({ code: 'listingNameTooLong', params: { max: 140 } });
    expect(validateListingForm(db, form({ name: 'x'.repeat(140), unitCostCents: 0 }), { shopId })).toEqual({});
    expect(listingWarnings(form({ unitCostCents: 0 }))).toEqual({ unitCostCents: { code: 'unitCostZero' } });
    expect(listingWarnings(form())).toEqual({});
    expect(validateListingForm(db, form({ unitCostCents: -1, priceCents: -1, defaultLabelCents: -1 }), { shopId })).toEqual({
      unitCostCents: { code: 'amountNegative' },
      priceCents: { code: 'amountNegative' },
      defaultLabelCents: { code: 'amountNegative' },
    });
  });

  it('Etsy ID digits only and unique within the shop (another shop may reuse it)', () => {
    const { db, shopId } = setup();
    const l = create(db, shopId, { etsyListingId: '1234567890' });
    expect(validateListingForm(db, form({ etsyListingId: '12-34' }), { shopId }).etsyListingId?.code).toBe('etsyIdDigits');
    expect(validateListingForm(db, form({ etsyListingId: ' 1234567890 ' }), { shopId }).etsyListingId?.code).toBe('etsyIdTaken');
    expect(validateListingForm(db, form({ etsyListingId: '1234567890' }), { shopId, id: l.id })).toEqual({});
    const other = createShop(db, { name: 'B', trackFrom: TODAY });
    expect(validateListingForm(db, form({ etsyListingId: '1234567890' }), { shopId: other.id })).toEqual({});
  });

  it('labor minutes whole 0–6000; variation names required + unique; cost date valid', () => {
    const { db, shopId } = setup();
    let f = addVariationDraft(addVariationDraft(form({ laborMinutes: 1.5, costFrom: '2026-13-01' })));
    const [a, b] = f.variations;
    f = updateVariationDraft(updateVariationDraft(f, a.key, { name: 'Small' }), b.key, { name: ' small ', unitCostCents: -2 });
    expect(validateListingForm(db, f, { shopId })).toEqual({
      laborMinutes: { code: 'laborMinutesInvalid', params: { max: 6000 } },
      costFrom: { code: 'dateInvalid' },
      [`variation.${b.key}.name`]: { code: 'variationNameTaken' },
      [`variation.${b.key}.unitCostCents`]: { code: 'amountNegative' },
    });
    f = updateVariationDraft(f, a.key, { name: '' });
    expect(validateListingForm(db, f, { shopId })[`variation.${a.key}.name`]?.code).toBe('variationNameRequired');
  });
});

describe('S-08 CSV listing "Needs unit cost"', () => {
  it('warns on BOTH unit cost and default label while either is missing', () => {
    const msg = { code: 'needsCostAndLabel' };
    expect(listingWarnings(form({ unitCostCents: null, defaultLabelCents: 0 }), { needsCost: true })).toEqual({ unitCostCents: msg, defaultLabelCents: msg });
    expect(listingWarnings(form({ unitCostCents: 650, defaultLabelCents: null }), { needsCost: true })).toEqual({ defaultLabelCents: msg });
    expect(listingWarnings(form({ unitCostCents: 650, defaultLabelCents: 480 }), { needsCost: true })).toEqual({});
    expect(listingWarnings(form({ unitCostCents: null, defaultLabelCents: 0 }))).toEqual({});
  });

  it('the first cost covers every order without asking and clears the flag', () => {
    const { db, shopId } = setup();
    const l = createListing(db, { shopId, name: 'From CSV', unitCostCents: null });
    expect(getListing(db, l.id)?.needsCost).toBe(true);
    order(db, shopId, l.id, '2026-11-05');
    order(db, shopId, l.id, '2026-11-20');
    const f = { ...listingFormOf(db, l, TODAY), unitCostCents: 900, defaultLabelCents: 450 };
    expect(planListingSave(db, l.id, f, TODAY)).toEqual({ needsCostChoice: false, orders: 2 });
    const r = saveListing(db, f, { shopId, id: l.id, today: TODAY });
    expect(r.ok && r.value.recalculated).toBe(2);
    expect(getListing(db, l.id)).toMatchObject({ needsCost: false, defaultLabelCents: 450 });
    expect(unitCostOn(db, l.id, null, '2026-11-05')).toBe(900);
  });
});

describe('B-32: S-09 saves a row while S-08 is open', () => {
  function scenario() {
    const { db, shopId } = setup();
    const l = create(db, shopId, { unitCostCents: 500 });
    for (const d of ['2026-11-10', '2026-11-20', '2026-11-25', '2026-12-01']) order(db, shopId, l.id, d);
    const opened = listingFormOf(db, l, TODAY); // S-08 opened: Unit cost $5.00
    const added = addCostRow(db, l.id, { from: '2026-11-15', costCents: 900, variationId: null }); // S-09 "Add cost"
    expect(added.ok && added.value.recalculated).toBe(3);
    const history = () => listUnitCosts(db, l.id).map((c) => [c.effectiveFrom, c.costCents]);
    return { db, shopId, l, opened, history };
  }

  it.each(['allOrders', 'fromToday'] as const)('Save with the field untouched keeps the history (%s)', (choice) => {
    const { db, shopId, l, opened, history } = scenario();
    expect(planListingSave(db, l.id, opened, TODAY, opened)).toEqual({ needsCostChoice: false, orders: 4 });
    const r = saveListing(db, { ...opened, name: 'Renamed' }, { shopId, id: l.id, today: TODAY, costApply: choice, baseline: opened });
    expect(r.ok && r.value.recalculated).toBe(0);
    expect(history()).toEqual([
      [null, 500],
      ['2026-11-15', 900],
    ]);
    expect(unitCostOn(db, l.id, null, '2026-11-20')).toBe(900);
  });

  it('re-base: untouched fields take the new cost; an edited field keeps the seller value', () => {
    const { db, l, opened } = scenario();
    const now = costSnapshotOf(listingFormOf(db, getListing(db, l.id)!, TODAY));
    expect(now).toMatchObject({ unitCostCents: 900, costFrom: '2026-11-15' });
    const a = rebaseCosts(opened, opened, now);
    expect(a.form).toMatchObject({ unitCostCents: 900, costFrom: '2026-11-15' });
    expect(a.baseline).toMatchObject({ unitCostCents: 900, costFrom: '2026-11-15' });
    const b = rebaseCosts({ ...opened, unitCostCents: 1100 }, opened, now);
    expect(b.form.unitCostCents).toBe(1100);
    expect(b.baseline.unitCostCents).toBe(900);
  });

  it('a real edit after S-09 still asks, and "from today" only adds today’s row', () => {
    const { db, shopId, l, opened, history } = scenario();
    const base = rebaseCosts(opened, opened, costSnapshotOf(listingFormOf(db, getListing(db, l.id)!, TODAY))).baseline;
    const f = { ...base, unitCostCents: 1100 };
    expect(planListingSave(db, l.id, f, TODAY, base).needsCostChoice).toBe(true);
    saveListing(db, f, { shopId, id: l.id, today: TODAY, costApply: 'fromToday', baseline: base });
    expect(history()).toEqual([
      [null, 500],
      ['2026-11-15', 900],
      [TODAY, 1100],
    ]);
  });
});

describe('S-08 save', () => {
  it('create: listing, cost from the beginning, variations with optional own cost, hidden kept', () => {
    const { db, shopId } = setup();
    let f = addVariationDraft(addVariationDraft(form({ etsyListingId: '42', sku: ' LAV-8 ', priceCents: 2400, defaultLabelCents: 480 })));
    const [a, b] = f.variations;
    f = updateVariationDraft(f, a.key, { name: 'Small 8 oz' });
    f = updateVariationDraft(f, b.key, { name: 'Large 16 oz', unitCostCents: 1200, hidden: true });
    const r = saveListing(db, f, { shopId, today: TODAY });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ recalculated: 0, listing: { name: 'Lavender Candle', etsyListingId: '42', sku: 'LAV-8', priceCents: 2400, defaultLabelCents: 480, needsCost: false } });
    const vars = listVariations(db, r.value.listing.id, { includeHidden: true });
    expect(vars.map((v) => [v.name, v.hidden])).toEqual([
      ['Small 8 oz', false],
      ['Large 16 oz', true],
    ]);
    expect(unitCostOn(db, r.value.listing.id, vars[0].id, TODAY)).toBe(650);
    expect(unitCostOn(db, r.value.listing.id, vars[1].id, TODAY)).toBe(1200);
  });

  it('an untouched edit form is not dirty', () => {
    const { db, shopId } = setup();
    const l = create(db, shopId);
    expect(sameForm(listingFormOf(db, l, TODAY), listingFormOf(db, getListing(db, l.id)!, TODAY))).toBe(true);
  });

  it('cost change without orders: no question, "Cost applies from" kept', () => {
    const { db, shopId } = setup();
    const l = create(db, shopId);
    const f = { ...listingFormOf(db, l, TODAY), unitCostCents: 700 };
    expect(planListingSave(db, l.id, f, TODAY)).toEqual({ needsCostChoice: false, orders: 0 });
    const r = saveListing(db, f, { shopId, id: l.id, today: TODAY });
    expect(r.ok && r.value.recalculated).toBe(0);
    expect(listUnitCosts(db, l.id).map((c) => [c.effectiveFrom, c.costCents])).toEqual([[null, 700]]);
  });

  it('cost change with orders asks "Apply the new cost to"; from today keeps old orders', () => {
    const { db, shopId } = setup();
    const l = create(db, shopId);
    order(db, shopId, l.id, '2026-11-05');
    order(db, shopId, l.id, TODAY);
    const f = { ...listingFormOf(db, l, TODAY), unitCostCents: 800 };
    expect(planListingSave(db, l.id, f, TODAY)).toEqual({ needsCostChoice: true, orders: 2 });
    expect(saveListing(db, f, { shopId, id: l.id, today: TODAY })).toEqual({ ok: false, errors: { costApply: { code: 'costApplyRequired', params: { count: 2 } } } });
    const r = saveListing(db, f, { shopId, id: l.id, today: TODAY, costApply: 'fromToday' });
    expect(r.ok && r.value.recalculated).toBe(1);
    expect(unitCostOn(db, l.id, null, '2026-11-05')).toBe(650);
    expect(unitCostOn(db, l.id, null, TODAY)).toBe(800);
  });

  it('… all orders: the history becomes one cost', () => {
    const { db, shopId } = setup();
    const l = create(db, shopId);
    order(db, shopId, l.id, '2026-11-05');
    order(db, shopId, l.id, TODAY);
    const r = saveListing(db, { ...listingFormOf(db, l, TODAY), unitCostCents: 900 }, { shopId, id: l.id, today: TODAY, costApply: 'allOrders' });
    expect(r.ok && r.value.recalculated).toBe(2);
    expect(listUnitCosts(db, l.id).map((c) => [c.effectiveFrom, c.costCents])).toEqual([[null, 900]]);
  });

  it('variation cost: from today / clear back to the listing cost', () => {
    const { db, shopId } = setup();
    let f = addVariationDraft(form());
    f = updateVariationDraft(f, f.variations[0].key, { name: 'Large', unitCostCents: 1200 });
    const l = create(db, shopId, f);
    const v = listVariations(db, l.id)[0];
    order(db, shopId, l.id, '2026-11-05', v.id);
    let edit = listingFormOf(db, l, TODAY);
    expect(edit.variations[0]).toMatchObject({ id: v.id, unitCostCents: 1200, orders: 1 });
    edit = updateVariationDraft(edit, edit.variations[0].key, { unitCostCents: 1300 });
    expect(planListingSave(db, l.id, edit, TODAY).needsCostChoice).toBe(true);
    const r = saveListing(db, edit, { shopId, id: l.id, today: TODAY, costApply: 'fromToday' });
    expect(r.ok && r.value.recalculated).toBe(0);
    expect(unitCostOn(db, l.id, v.id, '2026-11-05')).toBe(1200);
    expect(unitCostOn(db, l.id, v.id, TODAY)).toBe(1300);
    edit = listingFormOf(db, getListing(db, l.id)!, TODAY);
    const cleared = saveListing(db, updateVariationDraft(edit, edit.variations[0].key, { unitCostCents: null }), { shopId, id: l.id, today: TODAY });
    expect(cleared.ok && cleared.value.recalculated).toBe(1);
    expect(unitCostOn(db, l.id, v.id, '2026-11-05')).toBe(650);
  });

  it('variation with orders: remove refused (hide instead); without orders: remove + Undo, deleted on Save', () => {
    const { db, shopId } = setup();
    let f = addVariationDraft(addVariationDraft(form()));
    f = updateVariationDraft(f, f.variations[0].key, { name: 'Small' });
    f = updateVariationDraft(f, f.variations[1].key, { name: 'Large' });
    const l = create(db, shopId, f);
    const [small, large] = listVariations(db, l.id);
    order(db, shopId, l.id, '2026-11-05', small.id);
    let edit = listingFormOf(db, l, TODAY);
    expect(removeVariationDraft(edit, `v${small.id}`)).toEqual({ ok: false, error: { code: 'variationHasOrders', params: { count: 1 } } });
    const rm = removeVariationDraft(edit, `v${large.id}`);
    expect(rm.ok).toBe(true);
    if (!rm.ok) return;
    expect(undoRemoveVariation(rm.form, rm.removed).variations.map((v) => v.name)).toEqual(['Small', 'Large']);
    edit = updateVariationDraft(rm.form, `v${small.id}`, { hidden: true, name: 'Small 8 oz' });
    expect(saveListing(db, edit, { shopId, id: l.id, today: TODAY }).ok).toBe(true);
    expect(listVariations(db, l.id, { includeHidden: true }).map((v) => [v.name, v.hidden])).toEqual([['Small 8 oz', true]]);
    expect(listVariations(db, l.id)).toEqual([]);
  });

  it('Etsy ID clash on edit becomes a field error', () => {
    const { db, shopId } = setup();
    create(db, shopId, { etsyListingId: '1' });
    const b = create(db, shopId, { name: 'B' });
    expect(saveListing(db, { ...listingFormOf(db, b, TODAY), etsyListingId: '1' }, { shopId, id: b.id, today: TODAY })).toEqual({
      ok: false,
      errors: { etsyListingId: { code: 'etsyIdTaken' } },
    });
  });
});

describe('S-08 photo, archive, delete', () => {
  function fakeFiles() {
    const stored = new Set<string>();
    const files: PhotoFiles = {
      saveListingPhoto: async (id: number) => {
        stored.add(`listings/${id}.jpg`);
        return { path: `listings/${id}.jpg`, width: 512, height: 512 };
      },
      deleteFile: (p: string) => void stored.delete(p),
    };
    return { files, stored };
  }

  it('photo saved after the listing (needs its id) and removed on "Remove"', async () => {
    const { db, shopId } = setup();
    const { files, stored } = fakeFiles();
    const r = await saveListingWithPhoto(db, files, form({ photo: { uri: 'file:///cache/pick.jpg' } }), { shopId, today: TODAY });
    expect(r.ok && r.value).toMatchObject({ photoFailed: false, listing: { photoPath: expect.stringMatching(/^listings\/\d+\.jpg$/) } });
    if (!r.ok) return;
    expect(stored.size).toBe(1);
    await applyPhotoChange(db, files, r.value.listing.id, 'remove');
    expect(getListing(db, r.value.listing.id)?.photoPath).toBeNull();
    expect(stored.size).toBe(0);
  });

  it('a failed photo keeps the saved listing', async () => {
    const { db, shopId } = setup();
    const files: PhotoFiles = { saveListingPhoto: () => Promise.reject(new Error('disk full')), deleteFile: () => {} };
    const r = await saveListingWithPhoto(db, files, form({ photo: { uri: 'x' } }), { shopId, today: TODAY });
    expect(r.ok && r.value.photoFailed).toBe(true);
    expect(r.ok && r.value.listing.photoPath).toBeNull();
  });

  it('archive + Undo; archived rows only under the "Archived" chip', () => {
    const { db, shopId } = setup();
    const l = create(db, shopId);
    expect(archiveListingAction(db, l.id).ok).toBe(true);
    expect(listingRows(db, { shopIds: [shopId] })).toEqual([]);
    expect(listingRows(db, { shopIds: [shopId], archived: true }).map((r) => r.listing.id)).toEqual([l.id]);
    undoArchiveListing(db, l.id);
    expect(listingRows(db, { shopIds: [shopId] }).map((r) => [r.listing.id, r.shopName, r.initial])).toEqual([[l.id, 'A', 'L']]);
  });

  it('delete only without orders: "Archive instead — this listing has 7 orders."', () => {
    const { db, shopId } = setup();
    const l = create(db, shopId);
    const files = makeTestFiles();
    for (let i = 1; i <= 7; i++) order(db, shopId, l.id, `2026-11-0${i}`);
    expect(listingDeleteInfo(db, l.id)).toEqual({ name: 'Lavender Candle', orders: 7, canDelete: false });
    expect(deleteListingAction(db, files, l.id)).toEqual({ ok: false, errors: { form: { code: 'listingHasOrders', params: { count: 7 } } } });
    const free = create(db, shopId, { name: 'Free' });
    expect(listingDeleteInfo(db, free.id)?.canDelete).toBe(true);
    expect(deleteListingAction(db, files, free.id)).toEqual({ ok: true, value: null });
    expect(getListing(db, free.id)).toBeUndefined();
  });

  it('search by name ignores case and extra spaces', () => {
    expect(matchesListingSearch('Cedar & Smoke Candle 12 oz', '  smoke   CANDLE')).toBe(true);
    expect(matchesListingSearch('Cedar & Smoke Candle 12 oz', 'pyrex')).toBe(false);
    expect(matchesListingSearch('Anything', '  ')).toBe(true);
  });
});

describe('S-07 Costs + labor (F-14)', () => {
  it('current cost "since", variations with own / inherited cost, label, labor only when the shop counts it', () => {
    const db = makeTestDb();
    const [willow] = loadSampleShops(db);
    const custom = createListing(db, { shopId: willow, name: 'Probe', unitCostCents: 700, variations: [{ name: 'S' }, { name: 'L', unitCostCents: 1200 }], defaultLabelCents: 480, laborMinutes: 20 });
    addCostRow(db, custom.id, { from: '2026-11-01', costCents: 750, variationId: null });
    const c = listingCosts(db, custom.id, TODAY)!;
    expect(c.unitCost).toEqual({ cents: 750, from: '2026-11-01', fromText: 'Nov 1, 2026' });
    expect(c.variations.map((v) => [v.variation.name, v.ownCents, v.effectiveCents])).toEqual([
      ['S', null, 750],
      ['L', 1200, 1200],
    ]);
    expect(c.defaultLabelCents).toBe(480);
    const laborOn = c.showLabor;
    expect(c.laborMinutes).toBe(laborOn ? 20 : null);
    updateShop(db, willow, { laborOn: !laborOn });
    expect(listingCosts(db, custom.id, TODAY)!.laborMinutes).toBe(laborOn ? null : 20);
    expect(showLaborField(db, willow)).toBe(!laborOn);
  });
});

describe('S-09 unit cost history', () => {
  it('rows; add a dated cost → "Recalculated N orders."; base row not deletable; delete + Undo', () => {
    const { db, shopId } = setup();
    let f = addVariationDraft(form());
    f = updateVariationDraft(f, f.variations[0].key, { name: 'Large', unitCostCents: 1200 });
    const l = create(db, shopId, f);
    const v = listVariations(db, l.id)[0];
    for (const d of ['2026-10-10', '2026-11-02', '2026-11-20']) order(db, shopId, l.id, d);
    order(db, shopId, l.id, '2026-11-21', v.id);
    expect(newCostRowForm(TODAY)).toEqual({ from: TODAY, costCents: null, variationId: null });
    expect(addCostRow(db, l.id, { from: '2026-02-30', costCents: null, variationId: 999 })).toEqual({
      ok: false,
      errors: { from: { code: 'dateInvalid' }, costCents: { code: 'amountRequired' }, variationId: { code: 'notFound' } },
    });
    const add = addCostRow(db, l.id, { from: '2026-11-01', costCents: 920, variationId: null });
    // The variation order keeps its own $12.00.
    expect(add.ok && add.value.recalculated).toBe(2);
    const rows = unitCostRows(db, l.id);
    expect(rows.map((r) => [r.costCents, r.fromText, r.variationName, r.canDelete])).toEqual([
      [650, null, null, false],
      [920, 'Nov 1, 2026', null, true],
      [1200, null, 'Large', true],
    ]);
    expect(deleteCostRow(db, rows[0].row.id)).toEqual({ ok: false, errors: { form: { code: 'baseCostRow' } } });
    const del = deleteCostRow(db, rows[2].row.id);
    expect(del.ok && del.value.recalculated).toBe(1);
    expect(unitCostOn(db, l.id, v.id, '2026-11-21')).toBe(920);
    if (del.ok) expect(undoDeleteCostRow(db, del.value.undo)).toEqual({ recalculated: 1 });
    expect(unitCostOn(db, l.id, v.id, '2026-11-21')).toBe(1200);
    expect(countListingOrders(db, l.id)).toBe(4);
  });
});

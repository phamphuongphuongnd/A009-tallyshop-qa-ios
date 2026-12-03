import { listOverheads } from '@/db/repos/entries';
import { createShop } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import { loadEngineData } from '@/db/toEngine';
import type { AppDb } from '@/db/types';
import { buildModel, monthPeriod, payoutsForShop, shopInPeriod } from '@/engine';
import { loadSampleShops } from '@/sample';

import {
  applySuggestion,
  deleteOverheadAction,
  newOverheadForm,
  OVERHEAD_SUGGESTIONS,
  overheadFormOf,
  overheadMonths,
  saveOverhead,
  undoDeleteOverhead,
  validateOverheadForm,
  type OverheadForm,
} from '../overheadService';

function setup() {
  const db = makeTestDb();
  return { db, shopId: createShop(db, { name: 'A', trackFrom: '2026-01-01' }).id };
}

function add(db: AppDb, shopId: number, f: Partial<OverheadForm>) {
  const r = saveOverhead(db, shopId, { ...newOverheadForm('2026-11'), name: 'X', amountCents: 100, ...f });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
}

describe('S-19 list', () => {
  it('§8 sample: "Nov 2026 · $96.00" with Etsy Plus repeating into Dec', () => {
    const db = makeTestDb();
    const [willow] = loadSampleShops(db);
    const months = overheadMonths(db, willow, '2026-12');
    expect(months.map((m) => [m.label, m.totalCents, m.items.map((i) => [i.overhead.name, i.repeating, i.isRepeat])])).toEqual([
      ['Dec 2026', 1000, [['Etsy Plus', true, true]]],
      [
        'Nov 2026',
        9600,
        [
          ['Etsy Plus', true, false],
          ['Wax & wicks bulk order', false, false],
        ],
      ],
    ]);
  });

  it('B-33: a series switched off reads "repeated until" on its months, not "repeats monthly"', () => {
    const { db, shopId } = setup();
    const o = add(db, shopId, { name: 'Etsy Plus', amountCents: 1000, repeats: true, month: '2026-09' });
    saveOverhead(db, shopId, { ...overheadFormOf(o), repeats: false }, { id: o.id, viewedMonth: '2026-10' });
    const months = overheadMonths(db, shopId, '2026-12');
    expect(months.map((m) => [m.month, m.items[0].repeating, m.items[0].repeatedUntil])).toEqual([
      ['2026-10', false, '2026-10'],
      ['2026-09', false, '2026-10'],
    ]);
  });

  it('empty shop → no months ("No overheads")', () => {
    const { db, shopId } = setup();
    expect(overheadMonths(db, shopId, '2026-12')).toEqual([]);
  });
});

describe('S-19a editor', () => {
  it('validates name, amount, month', () => {
    expect(validateOverheadForm(newOverheadForm('2026-13'))).toEqual({
      name: { code: 'overheadNameRequired' },
      amountCents: { code: 'amountRequired' },
      month: { code: 'monthInvalid' },
    });
    expect(validateOverheadForm({ ...newOverheadForm('2026-11'), name: 'x'.repeat(61), amountCents: -1 })).toEqual({
      name: { code: 'overheadNameTooLong', params: { max: 60 } },
      amountCents: { code: 'amountNegative' },
    });
  });

  it('quick picks fill name, amount, repeats, charged by Etsy', () => {
    const f = newOverheadForm('2026-11');
    expect(applySuggestion(f, 'etsyPlus')).toEqual({ name: 'Etsy Plus', amountCents: 1000, month: '2026-11', repeats: true, chargedByEtsy: true });
    expect(applySuggestion(f, 'pattern')).toMatchObject({ name: 'Pattern', amountCents: 1500, repeats: true, chargedByEtsy: true });
    expect(applySuggestion({ ...f, amountCents: 4200 }, 'packaging')).toMatchObject({ name: 'Packaging supplies', amountCents: 4200, repeats: false });
    expect(OVERHEAD_SUGGESTIONS.map((s) => s.key)).toEqual(['etsyPlus', 'pattern', 'packaging', 'tools']);
  });

  it('repeats off while viewing a later month ends the series there; off in its first month → one-off', () => {
    const { db, shopId } = setup();
    const o = add(db, shopId, { name: 'Etsy Plus', amountCents: 1000, repeats: true, month: '2026-09' });
    expect(overheadMonths(db, shopId, '2026-12').map((m) => m.month)).toEqual(['2026-12', '2026-11', '2026-10', '2026-09']);
    saveOverhead(db, shopId, { ...overheadFormOf(o), repeats: false }, { id: o.id, viewedMonth: '2026-10' });
    expect(overheadMonths(db, shopId, '2026-12').map((m) => m.month)).toEqual(['2026-10', '2026-09']);
    // An ended series shows the switch off; saving it untouched keeps the end.
    const ended = listOverheads(db, { shopIds: [shopId] })[0];
    expect(overheadFormOf(ended).repeats).toBe(false);
    saveOverhead(db, shopId, { ...overheadFormOf(ended), name: 'Etsy Plus plan' }, { id: o.id, viewedMonth: '2026-09' });
    expect(listOverheads(db, { shopIds: [shopId] })[0]).toMatchObject({ name: 'Etsy Plus plan', repeats: true, endMonth: '2026-10' });
    // Switched back on: runs again.
    saveOverhead(db, shopId, { ...overheadFormOf(ended), repeats: true }, { id: o.id, viewedMonth: '2026-09' });
    expect(listOverheads(db, { shopIds: [shopId] })[0]).toMatchObject({ repeats: true, endMonth: null });
    saveOverhead(db, shopId, { ...overheadFormOf(ended), repeats: false }, { id: o.id, viewedMonth: '2026-09' });
    expect(listOverheads(db, { shopIds: [shopId] })[0]).toMatchObject({ repeats: false, endMonth: null });
  });

  it('delete + Undo restores the same row', () => {
    const { db, shopId } = setup();
    const o = add(db, shopId, { name: 'Tools', amountCents: 2500 });
    const r = deleteOverheadAction(db, o.id);
    expect(r.ok).toBe(true);
    expect(listOverheads(db, { shopIds: [shopId] })).toEqual([]);
    if (r.ok) undoDeleteOverhead(db, r.value);
    expect(listOverheads(db, { shopIds: [shopId] })).toEqual([o]);
    expect(deleteOverheadAction(db, 999)).toEqual({ ok: false, errors: { form: { code: 'notFound' } } });
  });

  it('overheads reduce shop net only; charged by Etsy lowers Held by Etsy', () => {
    const { db, shopId } = setup();
    const model = () => buildModel(loadEngineData(db, { throughMonth: '2026-12' }));
    const nov = monthPeriod('2026-11');
    const held0 = payoutsForShop(model(), shopId, '2026-11-30').heldByEtsyCents;
    add(db, shopId, { name: 'Etsy Plus', amountCents: 1000, repeats: true, chargedByEtsy: true });
    add(db, shopId, { name: 'Wax', amountCents: 8600 });
    const s = shopInPeriod(model(), shopId, nov);
    expect([s.listingsNet, s.overheads, s.shopNet]).toEqual([0, 9600, -9600]);
    expect(payoutsForShop(model(), shopId, '2026-11-30').heldByEtsyCents).toBe(held0 - 1000);
  });
});

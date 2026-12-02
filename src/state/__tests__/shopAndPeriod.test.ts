import { makeTestDb } from '@/db/testing/testDb';
import { archiveShop, createShop, listShops } from '@/db/repos/shops';
import { updateSettings } from '@/db/repos/settings';
import { loadEngineData } from '@/db/toEngine';
import { loadSampleShops } from '@/sample';

import { LruCache, cachedEngineModel, cachedPeriodView, clearEngineCache } from '../engineCache';
import {
  DEFAULT_PERIOD,
  maxCustomTo,
  parsePeriodChoice,
  resolvePeriod,
  resolveShopSelection,
  samePeriodChoice,
  throughMonthFor,
  validateCustomRange,
} from '../shopAndPeriod';
import {
  readDismissedCards,
  readPeriodChoice,
  readShopSelection,
  saveDismissedCards,
  savePeriodChoice,
  saveShopSelection,
} from '../shopAndPeriodStore';
import { todayIso } from '../today';

const TODAY = '2026-12-02';

describe('period choice (S-05)', () => {
  it('defaults to This month and resolves presets against today', () => {
    expect(DEFAULT_PERIOD).toEqual({ kind: 'preset', preset: 'thisMonth' });
    expect(resolvePeriod(DEFAULT_PERIOD, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(resolvePeriod({ kind: 'preset', preset: 'lastMonth' }, TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(resolvePeriod({ kind: 'preset', preset: 'last30' }, TODAY)).toEqual({ from: '2026-11-03', to: '2026-12-02' });
    expect(resolvePeriod({ kind: 'preset', preset: 'thisQuarter' }, TODAY)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(resolvePeriod({ kind: 'preset', preset: 'lastYear' }, TODAY)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });

  it('custom range: to ≥ from, at most 3 years, real dates', () => {
    expect(validateCustomRange('2026-11-01', '2026-11-01')).toBeNull();
    expect(validateCustomRange('2026-11-02', '2026-11-01')).toBe('toBeforeFrom');
    expect(validateCustomRange('2026-02-30', '2026-03-01')).toBe('invalidDate');
    expect(maxCustomTo('2024-01-01')).toBe('2026-12-31');
    expect(validateCustomRange('2024-01-01', '2026-12-31')).toBeNull();
    expect(validateCustomRange('2024-01-01', '2027-01-01')).toBe('tooLong');
    expect(maxCustomTo('2024-02-29')).toBe('2027-02-28');
    expect(resolvePeriod({ kind: 'custom', from: '2026-11-16', to: '2026-11-30' }, TODAY)).toEqual({ from: '2026-11-16', to: '2026-11-30' });
    // A broken saved range never reaches the engine.
    expect(resolvePeriod({ kind: 'custom', from: '2026-11-30', to: '2026-11-01' }, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('parses saved JSON defensively', () => {
    expect(parsePeriodChoice({ kind: 'preset', preset: 'thisYear' })).toEqual({ kind: 'preset', preset: 'thisYear' });
    expect(parsePeriodChoice({ kind: 'preset', preset: 'nextYear' })).toEqual(DEFAULT_PERIOD);
    expect(parsePeriodChoice({ kind: 'custom', from: '2020-01-01', to: '2026-01-01' })).toEqual(DEFAULT_PERIOD);
    expect(parsePeriodChoice('thisMonth')).toEqual(DEFAULT_PERIOD);
    expect(parsePeriodChoice(undefined)).toEqual(DEFAULT_PERIOD);
    expect(samePeriodChoice({ kind: 'custom', from: '2026-11-01', to: '2026-11-02' }, { kind: 'custom', from: '2026-11-01', to: '2026-11-02' })).toBe(true);
    expect(samePeriodChoice(DEFAULT_PERIOD, { kind: 'preset', preset: 'lastMonth' })).toBe(false);
  });

  it('expands repeating overheads through the later of the period end and today', () => {
    expect(throughMonthFor({ from: '2026-11-01', to: '2026-11-30' }, TODAY)).toBe('2026-12');
    expect(throughMonthFor({ from: '2027-01-01', to: '2027-03-31' }, TODAY)).toBe('2027-03');
  });

  it('today is the device-local date', () => {
    expect(todayIso(new Date(2026, 11, 2, 23, 59))).toBe('2026-12-02');
    expect(todayIso(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05');
  });
});

describe('shop selection (S-03)', () => {
  const shops = [
    { id: 1, archivedAt: null },
    { id: 2, archivedAt: null },
    { id: 3, archivedAt: '2026-11-20' },
  ];

  it('null → first active shop; a chosen shop; All shops covers active shops only', () => {
    expect(resolveShopSelection(null, shops)).toMatchObject({ selection: 1, isAll: false, shopIds: [1], allShopsEnabled: true });
    expect(resolveShopSelection(2, shops)).toMatchObject({ selection: 2, shopIds: [2] });
    expect(resolveShopSelection('all', shops)).toMatchObject({ selection: 'all', isAll: true, shop: null, shopIds: [1, 2] });
  });

  it('deleted or archived shop falls back to the first active one; All shops needs 2 active shops', () => {
    expect(resolveShopSelection(9, shops).shopIds).toEqual([1]);
    expect(resolveShopSelection(3, shops).shopIds).toEqual([1]);
    const one = [{ id: 5, archivedAt: null }];
    expect(resolveShopSelection('all', one)).toMatchObject({ selection: 5, isAll: false, shopIds: [5], allShopsEnabled: false });
    expect(resolveShopSelection(null, [])).toMatchObject({ selection: 'all', shop: null, shopIds: [] });
    expect(resolveShopSelection(null, [{ id: 7, archivedAt: 'x' }]).shopIds).toEqual([7]);
  });
});

describe('saved in the settings table (kept after closing the app)', () => {
  it('round-trips period, shop and dismissed cards; bad JSON → defaults', () => {
    const db = makeTestDb();
    expect(readPeriodChoice(db)).toEqual(DEFAULT_PERIOD);
    expect(readShopSelection(db)).toBeNull();
    savePeriodChoice(db, { kind: 'custom', from: '2026-11-16', to: '2026-11-30' });
    saveShopSelection(db, 'all');
    expect(readPeriodChoice(db)).toEqual({ kind: 'custom', from: '2026-11-16', to: '2026-11-30' });
    expect(readShopSelection(db)).toBe('all');
    saveShopSelection(db, 4);
    expect(readShopSelection(db)).toBe(4);
    updateSettings(db, { period: 'garbage' as never });
    expect(readPeriodChoice(db)).toEqual(DEFAULT_PERIOD);
    saveDismissedCards(db, { adGap: '2026-12-09' });
    expect(readDismissedCards(db)).toEqual({ adGap: '2026-12-09' });
    updateSettings(db, { currentShop: null });
    expect(readShopSelection(db)).toBeNull();
  });

  it('works with real shops: archived current shop falls back', () => {
    const db = makeTestDb();
    const a = createShop(db, { name: 'A', trackFrom: '2026-11-01' });
    const b = createShop(db, { name: 'B', trackFrom: '2026-11-01' });
    saveShopSelection(db, b.id);
    archiveShop(db, b.id, '2026-12-01');
    const r = resolveShopSelection(readShopSelection(db), listShops(db, { includeArchived: true }));
    expect(r.shopIds).toEqual([a.id]);
    expect(r.allShopsEnabled).toBe(false);
  });
});

describe('engine cache', () => {
  it('LRU keeps the newest entries', () => {
    const c = new LruCache<number>(2);
    let made = 0;
    const mk = (v: number) => () => (made++, v);
    c.get('a', mk(1));
    c.get('b', mk(2));
    c.get('a', mk(9)); // hit, now newest
    c.get('c', mk(3)); // evicts b
    expect(c.length).toBe(2);
    expect(c.get('a', mk(9))).toBe(1);
    expect(c.get('b', mk(5))).toBe(5);
    expect(made).toBe(4);
  });

  it('builds the model once per data version and the period view once per model + period', () => {
    clearEngineCache();
    const db = makeTestDb();
    const ids = loadSampleShops(db);
    const load = jest.fn(() => loadEngineData(db, { shopIds: ids, throughMonth: '2026-12' }));
    const m1 = cachedEngineModel(ids, '2026-12', 'v1', load);
    const m2 = cachedEngineModel(ids, '2026-12', 'v1', load);
    expect(m1).toBe(m2);
    expect(load).toHaveBeenCalledTimes(1);
    const m3 = cachedEngineModel(ids, '2026-12', 'v2', load);
    expect(m3).not.toBe(m1);
    const nov = { from: '2026-11-01', to: '2026-11-30' };
    const v1 = cachedPeriodView(m1, ids, nov);
    expect(cachedPeriodView(m1, ids, nov)).toBe(v1);
    expect(v1.listingsNet).toBe(19417);
    expect(v1.shopNet).toBe(9817);
  });
});

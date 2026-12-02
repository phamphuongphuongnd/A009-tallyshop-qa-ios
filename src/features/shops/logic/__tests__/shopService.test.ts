import { listFeeSchedules } from '@/db/repos/feeSchedules';
import { createListing, updateListing } from '@/db/repos/listings';
import { createOrder } from '@/db/repos/orders';
import { getSetting, updateSettings } from '@/db/repos/settings';
import { getShop, listShops } from '@/db/repos/shops';
import { makeTestDb, makeTestFiles } from '@/db/testing/testDb';
import type { AppDb } from '@/db/types';
import { monthPeriod } from '@/engine';
import { loadSampleShops } from '@/sample';

import { sameForm } from '../common';
import {
  archiveShopAction,
  canAddOrders,
  canFlagOffsite,
  deleteNameMatches,
  deleteShopConfirmed,
  newShopForm,
  offsiteChoiceOf,
  reorderShopsAction,
  saveShop,
  shopDeleteInfo,
  shopFormOf,
  undoArchiveShop,
  validateShopForm,
  type ShopForm,
} from '../shopService';
import { loadSwitcherData, throughMonthFor } from '../switcher';

const TODAY = '2026-12-02';

function addShop(db: AppDb, name: string, patch: Partial<ShopForm> = {}) {
  const r = saveShop(db, { ...newShopForm(db, TODAY), name, ...patch }, { today: TODAY });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value.shop;
}

describe('S-02 shop form', () => {
  it('new form: today, $0.00, labor off at $18.00, 15% offsite, first free colour', () => {
    const db = makeTestDb();
    const f = newShopForm(db, TODAY);
    expect(f).toMatchObject({ name: '', trackFrom: TODAY, openingBalanceCents: 0, laborOn: false, laborRateCents: 1800, offsite: 'under10k', color: 'moss' });
    addShop(db, 'A');
    expect(newShopForm(db, TODAY).color).toBe('clay');
  });

  it('validates name required, ≤ 40, unique (case / spaces ignored)', () => {
    const db = makeTestDb();
    addShop(db, 'Willow & Wick');
    const f = newShopForm(db, TODAY);
    expect(validateShopForm(db, { ...f, name: '   ' }).name?.code).toBe('shopNameRequired');
    expect(validateShopForm(db, { ...f, name: 'x'.repeat(41) }).name).toEqual({ code: 'shopNameTooLong', params: { max: 40 } });
    expect(validateShopForm(db, { ...f, name: 'x'.repeat(40) }).name).toBeUndefined();
    expect(validateShopForm(db, { ...f, name: ' willow  &  wick ' }).name?.code).toBe('shopNameTaken');
    const saved = listShops(db)[0];
    expect(validateShopForm(db, { ...shopFormOf(saved) }, saved.id)).toEqual({});
  });

  it('validates track-from date and the hourly rate only while labor is on', () => {
    const db = makeTestDb();
    const f = { ...newShopForm(db, TODAY), name: 'A' };
    expect(validateShopForm(db, { ...f, trackFrom: '2026-02-30' }).trackFrom?.code).toBe('dateInvalid');
    expect(validateShopForm(db, { ...f, laborRateCents: null })).toEqual({});
    expect(validateShopForm(db, { ...f, laborOn: true, laborRateCents: null }).laborRateCents?.code).toBe('hourlyRateRequired');
    expect(validateShopForm(db, { ...f, laborOn: true, laborRateCents: -1 }).laborRateCents?.code).toBe('amountNegative');
  });

  it('save returns field errors without writing', () => {
    const db = makeTestDb();
    const r = saveShop(db, newShopForm(db, TODAY), { today: TODAY });
    expect(r).toEqual({ ok: false, errors: { name: { code: 'shopNameRequired' } } });
    expect(listShops(db)).toHaveLength(0);
  });

  it('create: trims, negative opening balance allowed, labor + offsite saved, base fee schedule made', () => {
    const db = makeTestDb();
    const shop = addShop(db, '  Second   Bloom ', { openingBalanceCents: -1250, laborOn: true, laborRateCents: 2000, offsite: 'over10k', etsyShop: ' ' });
    expect(shop).toMatchObject({ name: 'Second Bloom', openingBalanceCents: -1250, laborOn: true, laborRateCents: 2000, offsiteBp: 1200, offsiteOptedOut: false, etsyShop: null });
    const versions = listFeeSchedules(db, shop.id);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ effectiveFrom: null, offsiteBp: 1200 });
  });

  it('an untouched edit form is not dirty (every key present)', () => {
    const db = makeTestDb();
    const shop = addShop(db, 'A');
    expect(sameForm(shopFormOf(shop), shopFormOf(getShop(db, shop.id)!))).toBe(true);
    expect(sameForm(shopFormOf(shop), { ...shopFormOf(shop), etsyShop: 'x' })).toBe(false);
  });

  it('opted out: no Offsite flag; keeps 15%', () => {
    const db = makeTestDb();
    const shop = addShop(db, 'A', { offsite: 'optedOut' });
    expect(shop).toMatchObject({ offsiteOptedOut: true, offsiteBp: 1500 });
    expect(offsiteChoiceOf(shop)).toBe('optedOut');
    expect(canFlagOffsite(shop)).toBe(false);
  });

  it('changing Offsite on edit adds a version from today; old versions untouched; same rate adds nothing', () => {
    const db = makeTestDb();
    const shop = addShop(db, 'A');
    const r = saveShop(db, { ...shopFormOf(shop), offsite: 'over10k' }, { id: shop.id, today: TODAY });
    expect(r.ok && r.value.feeVersionFrom).toBe(TODAY);
    const v = listFeeSchedules(db, shop.id);
    expect(v.map((x) => [x.effectiveFrom, x.offsiteBp])).toEqual([
      [null, 1500],
      [TODAY, 1200],
    ]);
    const again = saveShop(db, { ...shopFormOf(getShop(db, shop.id)!), name: 'B' }, { id: shop.id, today: TODAY });
    expect(again.ok && again.value.feeVersionFrom).toBeNull();
    expect(listFeeSchedules(db, shop.id)).toHaveLength(2);
    // Opting out from 12% goes back to 15% from today (replaces today's version).
    saveShop(db, { ...shopFormOf(getShop(db, shop.id)!), offsite: 'optedOut' }, { id: shop.id, today: TODAY });
    expect(listFeeSchedules(db, shop.id).map((x) => x.offsiteBp)).toEqual([1500, 1500]);
  });

  it('edit keeps its own name (not "taken") and rejects another shop’s name', () => {
    const db = makeTestDb();
    const a = addShop(db, 'A');
    addShop(db, 'B');
    expect(saveShop(db, { ...shopFormOf(a), name: 'a' }, { id: a.id, today: TODAY }).ok).toBe(true);
    expect(saveShop(db, { ...shopFormOf(a), name: 'b' }, { id: a.id, today: TODAY })).toEqual({ ok: false, errors: { name: { code: 'shopNameTaken' } } });
  });
});

describe('S-02 archive / delete', () => {
  it('archive hides from the switcher, moves the switcher to All shops, Undo restores both', () => {
    const db = makeTestDb();
    const a = addShop(db, 'A');
    const b = addShop(db, 'B');
    updateSettings(db, { currentShop: b.id });
    const r = archiveShopAction(db, b.id);
    expect(r.ok).toBe(true);
    expect(listShops(db).map((s) => s.id)).toEqual([a.id]);
    expect(getSetting(db, 'currentShop')).toBe('all');
    expect(canAddOrders(getShop(db, b.id)!)).toBe(false);
    if (r.ok) undoArchiveShop(db, r.value);
    expect(listShops(db).map((s) => s.id)).toEqual([a.id, b.id]);
    expect(getSetting(db, 'currentShop')).toBe(b.id);
  });

  it('the last active shop cannot be archived', () => {
    const db = makeTestDb();
    const a = addShop(db, 'A');
    expect(archiveShopAction(db, a.id)).toEqual({ ok: false, errors: { form: { code: 'lastActiveShop' } } });
  });

  it('delete info counts orders, listings, ads, deposits; only shop → canDelete false', () => {
    const db = makeTestDb();
    const [willow] = loadSampleShops(db);
    expect(shopDeleteInfo(db, willow)).toMatchObject({ name: 'Willow & Wick', canDelete: true, listings: 4 });
    expect(shopDeleteInfo(db, willow)!.orders).toBeGreaterThan(0);
    const solo = makeTestDb();
    const s = addShop(solo, 'Solo');
    expect(shopDeleteInfo(solo, s.id)?.canDelete).toBe(false);
    expect(deleteShopConfirmed(solo, makeTestFiles(), s.id, 'Solo')).toEqual({ ok: false, errors: { form: { code: 'lastShop' } } });
  });

  it('delete needs the exact name typed; deletes rows and photos', () => {
    const db = makeTestDb();
    addShop(db, 'Keep');
    const s = addShop(db, 'Willow & Wick');
    const l = createListing(db, { shopId: s.id, name: 'Candle', unitCostCents: 100 });
    const files = makeTestFiles([`listings/${l.id}.jpg`]);
    updateListing(db, l.id, { photoPath: `listings/${l.id}.jpg` });
    createOrder(db, { shopId: s.id, orderDate: '2026-11-02', items: [{ listingId: l.id, qty: 1, unitPriceCents: 2000 }] });
    expect(deleteNameMatches('Willow & Wick', ' Willow & Wick ')).toBe(true);
    expect(deleteNameMatches('Willow & Wick', 'willow & wick')).toBe(false);
    expect(deleteShopConfirmed(db, files, s.id, 'Willow')).toEqual({ ok: false, errors: { confirm: { code: 'deleteNameMismatch' } } });
    expect(deleteShopConfirmed(db, files, s.id, 'Willow & Wick')).toEqual({ ok: true, value: null });
    expect(getShop(db, s.id)).toBeUndefined();
    expect(files.files.size).toBe(0);
  });

  it('reorder keeps archived shops after the active ones', () => {
    const db = makeTestDb();
    const a = addShop(db, 'A');
    const b = addShop(db, 'B');
    const c = addShop(db, 'C');
    archiveShopAction(db, a.id);
    reorderShopsAction(db, [c.id, b.id]);
    expect(listShops(db, { includeArchived: true }).map((s) => s.name)).toEqual(['C', 'B', 'A']);
  });
});

describe('S-03 switcher', () => {
  const nov = monthPeriod('2026-11');

  it('§8.5 Net profit per shop and All shops for Nov 2026', () => {
    const db = makeTestDb();
    const [willow, bloom] = loadSampleShops(db);
    const d = loadSwitcherData(db, { period: nov, today: TODAY, current: willow });
    expect(d.shops.map((r) => [r.shop.id, r.netProfitCents, r.selected])).toEqual([
      [willow, 9343, true],
      [bloom, 10074, false],
    ]);
    expect(d.allShops).toEqual({ netProfitCents: 19417, enabled: true, selected: false });
    expect(loadSwitcherData(db, { period: nov, today: TODAY, current: 'all' }).allShops.selected).toBe(true);
  });

  it('archived shops listed apart and left out of All shops', () => {
    const db = makeTestDb();
    const [willow, bloom] = loadSampleShops(db);
    archiveShopAction(db, bloom);
    const d = loadSwitcherData(db, { period: nov, today: TODAY, current: null });
    expect(d.shops.map((r) => r.shop.id)).toEqual([willow]);
    expect(d.shops[0].selected).toBe(true);
    expect(d.archived.map((r) => [r.shop.id, r.netProfitCents])).toEqual([[bloom, 10074]]);
    // One active shop: All shops dimmed.
    expect(d.allShops).toEqual({ netProfitCents: 9343, enabled: false, selected: false });
  });

  it('a shop without orders shows $0.00', () => {
    const db = makeTestDb();
    addShop(db, 'Empty');
    const d = loadSwitcherData(db, { period: nov, today: TODAY, current: null });
    expect(d.shops[0].netProfitCents).toBe(0);
  });

  it('throughMonth is the later of the period month and this month', () => {
    expect(throughMonthFor(nov, TODAY)).toBe('2026-12');
    expect(throughMonthFor(monthPeriod('2027-01'), TODAY)).toBe('2027-01');
  });
});

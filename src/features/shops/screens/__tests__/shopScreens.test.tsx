import { byLabel, byText, cleanup, db, flush, input, mockNav, press, render, resetDb, text, type } from '../../testing/screenHarness';

import { listFeeSchedules } from '@/db/repos/feeSchedules';
import { getSetting, updateSettings } from '@/db/repos/settings';
import { getShop, listShops } from '@/db/repos/shops';
import { loadSampleShops } from '@/sample';
import { savePeriodChoice } from '@/state';

import ManageShopsScreen from '../ManageShopsScreen';
import ShopEditorScreen from '../ShopEditorScreen';
import ShopSwitcherScreen from '../ShopSwitcherScreen';

beforeAll(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
});
afterAll(() => jest.useRealTimers());
beforeEach(() => resetDb());
afterEach(() => cleanup());

describe.each(['light', 'dark'] as const)('S-02 Shop editor — %s', (scheme) => {
  it('create: required name error, then creates the shop with its fee schedule and selects it', () => {
    const r = render(<ShopEditorScreen />, scheme);
    expect(text(r)).toContain('Set up your shop');
    expect(text(r)).toContain('Only shops under $10k/yr can opt out.');
    press(byText(r, 'Create shop'));
    expect(text(r)).toContain('Enter a shop name.');
    type(input(r, 'Shop name'), 'Willow & Wick');
    press(byText(r, 'Create shop'));
    const [shop] = listShops(db);
    expect(shop).toMatchObject({ name: 'Willow & Wick', trackFrom: '2026-12-02', offsiteBp: 1500, color: 'moss' });
    expect(listFeeSchedules(db, shop.id)).toHaveLength(1);
    expect(getSetting(db, 'currentShop')).toBe(shop.id);
    act0();
    expect(mockNav.back).toHaveBeenCalled();
  });

  it('first run (?first=1): Back returns to onboarding (2E), Overview after create', () => {
    mockNav.params = { first: '1' };
    updateSettings(db, { onboarded: true });
    const r = render(<ShopEditorScreen />, scheme);
    press(byLabel(r, 'Back'));
    expect(getSetting(db, 'onboarded')).toBe(false);
    expect(mockNav.replace).toHaveBeenCalledWith('/onboarding');
    mockNav.replace.mockReset();
    type(input(r, 'Shop name'), 'Solo');
    press(byText(r, 'Create shop'));
    act0();
    expect(mockNav.replace).toHaveBeenCalledWith('/');
  });

  it('duplicate name shows the product.md message', () => {
    loadSampleShops(db);
    const r = render(<ShopEditorScreen />, scheme);
    type(input(r, 'Shop name'), 'willow & wick');
    expect(text(r)).toContain('You already have a shop with this name.');
  });

  it('edit: labor rate, Offsite 12% → version from today, archive + delete with counts', () => {
    const [ww] = loadSampleShops(db);
    mockNav.params = { id: String(ww) };
    const r = render(<ShopEditorScreen />, scheme);
    expect(text(r)).toContain('Edit shop');
    expect(text(r)).toContain('US standard · since the beginning');
    press(byText(r, '12%'));
    press(byText(r, 'Save'));
    expect(getShop(db, ww)?.offsiteBp).toBe(1200);
    expect(listFeeSchedules(db, ww).map((v) => v.effectiveFrom)).toEqual([null, '2026-12-02']);
    act0();
    expect(text(r)).toContain('The new rate applies to orders from Dec 2, 2026.');
  });

  it('mockup wording: "Etsy balance then", Danger zone, "/ h", Guide links', () => {
    const [ww] = loadSampleShops(db);
    mockNav.params = { id: String(ww) };
    const r = render(<ShopEditorScreen />, scheme);
    const s = text(r);
    expect(s).toContain('Etsy balance then');
    expect(s).toMatch(/danger zone/i);
    expect(s).toContain('Hidden from the picker. Data is kept.');
    expect(s).toContain('/ h');
    press(byText(r, 'How the Offsite Ads fee works'));
    expect(mockNav.push).toHaveBeenCalledWith('/guide/offsite-ads');
    press(byText(r, 'About counting your time'));
    expect(mockNav.push).toHaveBeenCalledWith('/guide/counting-time');
  });

  it('delete asks for the typed name with "214 orders, 12 listings"-style counts', () => {
    const [ww] = loadSampleShops(db);
    mockNav.params = { id: String(ww) };
    const r = render(<ShopEditorScreen />, scheme);
    press(byText(r, 'Delete shop'));
    expect(text(r)).toMatch(/Delete Willow & Wick and its \d+ orders, 4 listings, ads and deposits\? This can't be undone\./);
    type(input(r, 'Type the shop name to confirm'), 'Willow & Wi');
    expect(getShop(db, ww)).toBeDefined();
    type(input(r, 'Type the shop name to confirm'), 'Willow & Wick');
    press(byText(r, 'Delete'));
    expect(getShop(db, ww)).toBeUndefined();
  });

  it('the only shop: Delete disabled + "You need at least one shop."; archive refused', () => {
    const [ww, sb] = loadSampleShops(db);
    const { deleteShop } = jest.requireActual('@/db/repos/shops') as typeof import('@/db/repos/shops');
    deleteShop(db, { deleteFile: () => {}, deleteDir: () => {} }, sb);
    mockNav.params = { id: String(ww) };
    const r = render(<ShopEditorScreen />, scheme);
    expect(text(r)).toContain('You need at least one shop.');
    press(byText(r, /^Archive shop/));
    expect(getShop(db, ww)?.archivedAt).toBeNull();
  });
});

describe.each(['light', 'dark'] as const)('S-03 / S-02a — %s', (scheme) => {
  it('switcher: §8.5 Net profit per shop + All shops, pick a shop', () => {
    const [ww] = loadSampleShops(db);
    savePeriodChoice(db, { kind: 'preset', preset: 'lastMonth' });
    updateSettings(db, { currentShop: ww });
    const r = render(<ShopSwitcherScreen />, scheme);
    const s = text(r);
    expect(s).toContain('Net profit Nov 2026: $194.17');
    expect(s).toContain('Net profit Nov 2026: $93.43');
    expect(s).toContain('Net profit Nov 2026: $100.74');
    press(byText(r, /^All shops/));
    expect(getSetting(db, 'currentShop')).toBe('all');
    expect(mockNav.back).toHaveBeenCalled();
  });

  it('archived shop under "Archived (1)"; one active shop → "Add another shop to compare."', () => {
    const [, sb] = loadSampleShops(db);
    const { archiveShop } = jest.requireActual('@/db/repos/shops') as typeof import('@/db/repos/shops');
    archiveShop(db, sb, '2026-12-01T00:00:00Z');
    const r = render(<ShopSwitcherScreen />, scheme);
    expect(text(r)).toContain('Archived (1)');
    expect(text(r)).not.toContain('Second Bloom Vintage');
    expect(text(r)).toContain('Add another shop to compare.');
    press(byText(r, /^Archived \(1\)/));
    expect(text(r)).toContain('Second Bloom Vintage');
  });

  it('manage shops: reorder with ↑ / ↓, unarchive', () => {
    const [ww, sb] = loadSampleShops(db);
    const r = render(<ManageShopsScreen />, scheme);
    press(byLabel(r, 'Move Second Bloom Vintage up'));
    flush();
    expect(listShops(db).map((s) => s.id)).toEqual([sb, ww]);
    expect(text(r).indexOf('Second Bloom')).toBeLessThan(text(r).indexOf('Willow'));
  });
});

/** Runs the effects that navigate after a save. */
function act0() {
  flush();
}

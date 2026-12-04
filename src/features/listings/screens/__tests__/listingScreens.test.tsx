import { byLabel, byText, cleanup, db, flush, input, mockNav, press, render, resetDb, text, type } from '@/features/shops/testing/screenHarness';

import * as ImagePicker from 'expo-image-picker';
import { act } from 'react';
import { Linking } from 'react-native';

import { createListing, getListing, listListings, listUnitCosts, listVariations, unitCostOn } from '@/db/repos/listings';
import { createOrder } from '@/db/repos/orders';
import { addCostRow } from '@/features/listings/logic/unitCostService';
import { createShop, updateShop } from '@/db/repos/shops';
import { updateSettings } from '@/db/repos/settings';
import { loadSampleShops } from '@/sample';

import ListingEditorScreen from '../ListingEditorScreen';
import UnitCostHistoryScreen from '../UnitCostHistoryScreen';

beforeAll(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
});
afterAll(() => jest.useRealTimers());
beforeEach(() => resetDb());
afterEach(() => cleanup());

async function settle() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  flush();
}

function shopWithListing(orders = 0) {
  const shop = createShop(db, { name: 'A', trackFrom: '2026-01-01', laborOn: true });
  updateSettings(db, { currentShop: shop.id });
  const l = createListing(db, { shopId: shop.id, name: 'Cedar & Smoke Candle 12 oz', unitCostCents: 1150, defaultLabelCents: 740, laborMinutes: 20 });
  for (let i = 0; i < orders; i++) createOrder(db, { shopId: shop.id, orderDate: `2026-11-0${i + 1}`, items: [{ listingId: l.id, qty: 1, unitPriceCents: 3400 }] });
  return { shopId: shop.id, listingId: l.id };
}

describe.each(['light', 'dark'] as const)('S-08 Listing editor — %s', (scheme) => {
  it('new: required errors, $0 warning, saves with a variation', async () => {
    const { shopId } = shopWithListing();
    const r = render(<ListingEditorScreen />, scheme);
    expect(text(r)).toContain('New listing');
    expect(text(r)).toContain('Materials and packaging for one unit. Price is only a reference — orders use the real price.');
    expect(text(r)).toContain('Labor minutes per unit');
    press(byText(r, 'Save'));
    expect(text(r)).toContain('Enter a listing name.');
    expect(text(r)).toContain('Enter a unit cost.');
    type(input(r, 'Listing name'), 'Lavender Soy Candle 8 oz');
    type(input(r, 'Unit cost'), '0');
    expect(text(r)).toContain('Profit will look higher than it is.');
    type(input(r, 'Etsy listing ID'), '12a');
    expect(text(r)).toContain('Use numbers only.');
    type(input(r, 'Etsy listing ID'), '123');
    press(byText(r, /Add variation/));
    type(input(r, 'Name'), 'Small 8 oz');
    press(byText(r, 'Done'));
    press(byText(r, 'Save'));
    await settle();
    const l = listListings(db, { shopIds: [shopId] }).find((x) => x.name === 'Lavender Soy Candle 8 oz');
    expect(l).toMatchObject({ etsyListingId: '123' });
    expect(listVariations(db, l!.id).map((v) => v.name)).toEqual(['Small 8 oz']);
    expect(mockNav.back).toHaveBeenCalled();
  });

  it('edit with orders: cost change asks "Apply the new cost to", from today keeps old orders, toast', async () => {
    const { listingId } = shopWithListing(7);
    mockNav.params = { id: String(listingId) };
    const r = render(<ListingEditorScreen />, scheme);
    expect(text(r)).toContain('Archive instead — this listing has 7 orders.');
    expect(() => byText(r, /^Delete$/)).toThrow();
    type(input(r, 'Unit cost'), '12.00');
    press(byText(r, 'Save'));
    expect(text(r)).toContain('This listing already has 7 orders.');
    press(byLabel(r, 'All orders'));
    press(byText(r, 'Apply'));
    await settle();
    expect(unitCostOn(db, listingId, null, '2026-11-01')).toBe(1200);
    expect(text(r)).toContain('Recalculated 7 orders.');
  });

  it('variation with orders can only be hidden; without orders: Delete with confirmation', async () => {
    const { shopId, listingId } = shopWithListing();
    const v = createListing(db, { shopId, name: 'Custom Name Candle', unitCostCents: 700, variations: [{ name: 'Small 8 oz' }, { name: 'Large 16 oz', unitCostCents: 1200 }] });
    const [small] = listVariations(db, v.id);
    createOrder(db, { shopId, orderDate: '2026-11-03', items: [{ listingId: v.id, variationId: small.id, qty: 1, unitPriceCents: 2600 }] });
    mockNav.params = { id: String(v.id) };
    const r = render(<ListingEditorScreen />, scheme);
    expect(text(r)).toContain('Unit cost $12.00');
    expect(text(r)).toContain('Uses listing cost');
    press(byLabel(r, 'Edit Small 8 oz'));
    expect(text(r)).toContain('This variation has orders. Rename or hide it instead.');
    expect(() => byText(r, /Remove variation/)).toThrow();
    press(byText(r, 'Done'));
    cleanup();

    mockNav.params = { id: String(listingId) };
    const r2 = render(<ListingEditorScreen />, scheme);
    press(byText(r2, /^Delete$/));
    expect(text(r2)).toContain("Delete Cedar & Smoke Candle 12 oz? This can't be undone.");
    const buttons = r2.container.queryAll((n) => typeof n.props.onClick === 'function' && JSON.stringify(n.toJSON()).includes('"Delete"'));
    press(buttons[buttons.length - 1]);
    flush();
    expect(getListing(db, listingId)).toBeUndefined();
  });

  it('CSV listing ("Needs unit cost"): both fields highlighted, Save clears the flag', async () => {
    const { shopId } = shopWithListing();
    const csv = createListing(db, { shopId, name: 'From CSV', unitCostCents: null });
    mockNav.params = { id: String(csv.id) };
    const r = render(<ListingEditorScreen />, scheme);
    const msg = 'Add a unit cost and a label cost — profit looks higher without them.';
    expect(text(r).split(msg).length - 1).toBe(2);
    type(input(r, 'Unit cost'), '9');
    type(input(r, 'Default label cost'), '4.50');
    expect(text(r)).not.toContain(msg);
    press(byText(r, 'Save'));
    await settle();
    expect(getListing(db, csv.id)).toMatchObject({ needsCost: false, defaultLabelCents: 450 });
  });

  it('B-32: S-09 adds a cost while the editor is open → field follows, Save keeps the history (no question)', async () => {
    const { listingId } = shopWithListing(3);
    mockNav.params = { id: String(listingId) };
    const r = render(<ListingEditorScreen />, scheme);
    expect(input(r, 'Unit cost').props.value).toBe('11.50');
    addCostRow(db, listingId, { from: '2026-11-02', costCents: 900, variationId: null });
    flush();
    expect(input(r, 'Unit cost').props.value).toBe('9.00');
    press(byText(r, 'Save'));
    await settle();
    expect(text(r)).not.toContain('This listing already has');
    expect(listUnitCosts(db, listingId).map((c) => [c.effectiveFrom, c.costCents])).toEqual([
      [null, 1150],
      ['2026-11-02', 900],
    ]);
  });

  it('an added but empty variation is dropped when its sheet closes', () => {
    const { listingId } = shopWithListing();
    mockNav.params = { id: String(listingId) };
    const r = render(<ListingEditorScreen />, scheme);
    press(byText(r, /Add variation/));
    press(byText(r, 'Done'));
    expect(text(r)).not.toContain('New variation');
  });

  it('labor field hidden when the shop does not count labor', () => {
    const { shopId, listingId } = shopWithListing();
    updateShop(db, shopId, { laborOn: false });
    mockNav.params = { id: String(listingId) };
    const r = render(<ListingEditorScreen />, scheme);
    expect(text(r)).not.toContain('Labor minutes per unit');
  });

  it('photo: choose → stored after save', async () => {
    const { listingId } = shopWithListing();
    mockNav.params = { id: String(listingId) };
    const r = render(<ListingEditorScreen />, scheme);
    press(byText(r, 'Choose photo'));
    await settle();
    press(byText(r, 'Save'));
    await settle();
    expect(getListing(db, listingId)?.photoPath).toBe(`listings/${listingId}.jpg`);
  });

  // B-38: a refused camera permission used to do nothing at all (no message, no way to Settings).
  it.each([
    ['asked once, can ask again', true],
    ['blocked for good (denied twice)', false],
  ])('photo: camera refused (%s) → message + Settings button, nothing is picked', async (_n, canAskAgain) => {
    const { listingId } = shopWithListing();
    mockNav.params = { id: String(listingId) };
    (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false, canAskAgain });
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const r = render(<ListingEditorScreen />, scheme);
    press(byText(r, 'Take photo'));
    await settle();
    expect(text(r)).toContain('Camera access is off — allow it in Settings to take a photo.');
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
    press(byText(r, /open settings/i));
    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });

  it('photo: library access refused → message + Settings button', async () => {
    const { listingId } = shopWithListing();
    mockNav.params = { id: String(listingId) };
    (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false, canAskAgain: false });
    const r = render(<ListingEditorScreen />, scheme);
    press(byText(r, 'Choose photo'));
    await settle();
    expect(text(r)).toContain('Photo access is off — allow it in Settings to choose a photo.');
  });
});

describe.each(['light', 'dark'] as const)('S-09 Unit cost history — %s', (scheme) => {
  it('§8 sample rows, add a dated cost with toast, base row locked, delete + Undo', () => {
    const [ww] = loadSampleShops(db);
    const cedar = listListings(db, { shopIds: [ww] }).find((l) => l.name.startsWith('Cedar'))!;
    mockNav.params = { id: String(cedar.id) };
    const r = render(<UnitCostHistoryScreen />, scheme);
    expect(text(r)).toContain('$11.50');
    expect(text(r)).toContain('from the beginning');
    expect(r.container.queryAll((n) => n.props.accessibilityLabel === "The first cost can't be deleted").length).toBeGreaterThan(0);
    type(input(r, 'Unit cost'), '12.00');
    press(byText(r, 'Add cost'));
    flush();
    expect(text(r)).toContain('from Dec 2, 2026');
    expect(listUnitCosts(db, cedar.id)).toHaveLength(2);
    press(byLabel(r, 'Delete $12.00 from Dec 2, 2026'));
    flush();
    expect(listUnitCosts(db, cedar.id)).toHaveLength(1);
    press(byLabel(r, 'Undo'));
    flush();
    expect(listUnitCosts(db, cedar.id)).toHaveLength(2);
  });
});

import { byLabel, byText, cleanup, db, flush, input, mockNav, press, render, resetDb, text, type } from '@/features/shops/testing/screenHarness';

import { listOverheads } from '@/db/repos/entries';
import { createShop } from '@/db/repos/shops';
import { updateSettings } from '@/db/repos/settings';
import { loadSampleShops } from '@/sample';

import OverheadEditorScreen from '../OverheadEditorScreen';
import OverheadsScreen from '../OverheadsScreen';

beforeAll(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
});
afterAll(() => jest.useRealTimers());
beforeEach(() => resetDb());
afterEach(() => cleanup());

describe.each(['light', 'dark'] as const)('S-19 / S-19a — %s', (scheme) => {
  it('§8 sample by month: "Nov 2026 $96.00", Etsy Plus repeating into Dec', () => {
    const [ww] = loadSampleShops(db);
    updateSettings(db, { currentShop: ww });
    const r = render(<OverheadsScreen />, scheme);
    const s = text(r);
    expect(s).toContain('Nov 2026');
    expect(s).toContain('$96.00');
    expect(s).toContain('Dec 2026');
    expect(s).toContain('Charged by Etsy · repeats monthly');
    expect(s).toContain('Wax & wicks bulk order');
    expect(s).toContain('One-off');
  });

  it('empty → "No overheads"; add with a quick pick', () => {
    const shop = createShop(db, { name: 'A', trackFrom: '2026-01-01' });
    updateSettings(db, { currentShop: shop.id });
    const r = render(<OverheadsScreen />, scheme);
    expect(text(r)).toContain('No overheads');
    expect(text(r)).toContain("Costs that don't belong to one listing, like Etsy Plus or bulk supplies. They only reduce shop profit.");
    press(byText(r, 'Add overhead'));
    press(byText(r, 'Pattern ($15/mo)'));
    press(byText(r, 'Save'));
    flush();
    expect(listOverheads(db, { shopIds: [shop.id] })).toEqual([
      expect.objectContaining({ name: 'Pattern', amountCents: 1500, month: '2026-12', repeats: true, chargedByEtsy: true }),
    ]);
    expect(text(r)).toContain('Dec 2026');
  });

  it('validation, then repeats off from a later month ends the series there', () => {
    const [ww] = loadSampleShops(db);
    updateSettings(db, { currentShop: ww });
    const r = render(<OverheadsScreen />, scheme);
    press(byText(r, 'Add'));
    press(byText(r, 'Save'));
    expect(text(r)).toContain('Enter a name.');
    expect(text(r)).toContain('Enter an amount.');
    cleanup();

    const r2 = render(<OverheadsScreen />, scheme);
    const rows = r2.container.queryAll((n) => typeof n.props.onClick === 'function' && n.props.accessibilityHint === 'Edit Etsy Plus');
    press(rows[0]); // Dec 2026 row (newest month first)
    press(byLabel(r2, 'Repeats monthly'));
    press(byText(r2, 'Save'));
    flush();
    expect(listOverheads(db, { shopIds: [ww] }).find((o) => o.name === 'Etsy Plus')).toMatchObject({ repeats: true, endMonth: '2026-12' });
    expect(text(r2)).toContain('Charged by Etsy · Repeated until Dec 2026');
    expect(text(r2)).not.toContain('repeats monthly');
  });

  it('delete + Undo', () => {
    const [ww] = loadSampleShops(db);
    updateSettings(db, { currentShop: ww });
    const r = render(<OverheadsScreen />, scheme);
    press(byText(r, /^Wax & wicks bulk order/));
    press(byText(r, 'Delete'));
    flush();
    expect(listOverheads(db, { shopIds: [ww] }).map((o) => o.name)).toEqual(['Etsy Plus']);
    press(byLabel(r, 'Undo'));
    flush();
    expect(listOverheads(db, { shopIds: [ww] })).toHaveLength(2);
  });

  it('route sheet (deep link) creates in the given month', () => {
    const shop = createShop(db, { name: 'A', trackFrom: '2026-01-01' });
    mockNav.params = { shopId: String(shop.id), month: '2026-10' };
    const r = render(<OverheadEditorScreen />, scheme);
    type(input(r, 'Name'), 'Tools');
    type(input(r, 'Amount'), '42');
    press(byText(r, 'Save'));
    flush();
    expect(listOverheads(db, { shopIds: [shop.id] })[0]).toMatchObject({ name: 'Tools', amountCents: 4200, month: '2026-10' });
    expect(mockNav.back).toHaveBeenCalled();
  });
});

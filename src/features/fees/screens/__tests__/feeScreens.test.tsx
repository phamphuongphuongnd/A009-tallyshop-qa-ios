import { byText, cleanup, db, flush, input, mockNav, press, render, resetDb, text, type } from '@/features/shops/testing/screenHarness';

import { listFeeSchedules } from '@/db/repos/feeSchedules';
import { updateSettings } from '@/db/repos/settings';
import { loadSampleShops } from '@/sample';

import FeeScheduleEditorScreen from '../FeeScheduleEditorScreen';
import FeeSchedulesScreen from '../FeeSchedulesScreen';

beforeAll(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
});
afterAll(() => jest.useRealTimers());
beforeEach(() => resetDb());
afterEach(() => cleanup());

describe.each(['light', 'dark'] as const)('S-20 / S-20a — %s', (scheme) => {
  it('versions list + base rates; editing the base asks "Recalculate N orders?"', () => {
    const [ww] = loadSampleShops(db);
    updateSettings(db, { currentShop: ww });
    mockNav.params = { shopId: String(ww) };
    const r = render(<FeeSchedulesScreen />, scheme);
    expect(text(r)).toContain('US standard');
    expect(text(r)).toContain('from the beginning');
    expect(text(r)).toContain('Etsy Fees & Payments Policy');
    type(input(r, 'Transaction fee'), '7');
    press(byText(r, 'Save'));
    expect(text(r)).toMatch(/Recalculate \d+ orders\?/);
    press(byText(r, 'Recalculate'));
    flush();
    expect(listFeeSchedules(db, ww)[0]).toMatchObject({ txnBp: 700, label: 'Custom' });
    expect(text(r)).toMatch(/Recalculated \d+ orders\./);
  });

  it('reset to US defaults fills the form back; percent out of range is refused', () => {
    const [ww] = loadSampleShops(db);
    mockNav.params = { shopId: String(ww) };
    const r = render(<FeeSchedulesScreen />, scheme);
    type(input(r, 'Payment processing'), '101');
    press(byText(r, 'Save'));
    expect(text(r)).toContain('Enter a percent from 0 to 100.');
    press(byText(r, 'Reset to US defaults (Oct 2026)'));
    press(byText(r, 'Save'));
    expect(listFeeSchedules(db, ww)[0].procBp).toBe(300);
  });

  it('new version from a date: starts today, no orders after → saved without asking', () => {
    const [ww] = loadSampleShops(db);
    mockNav.params = { shopId: String(ww) };
    const r = render(<FeeScheduleEditorScreen />, scheme);
    expect(text(r)).toContain('New fee schedule version');
    expect(text(r)).toContain('Dec 2, 2026');
    type(input(r, 'Offsite Ads'), '12');
    press(byText(r, 'Save'));
    flush();
    expect(listFeeSchedules(db, ww).map((v) => [v.effectiveFrom, v.offsiteBp])).toEqual([
      [null, 1500],
      ['2026-12-02', 1200],
    ]);
    expect(mockNav.back).toHaveBeenCalled();
  });
});

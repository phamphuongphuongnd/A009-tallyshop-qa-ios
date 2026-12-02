/** Wiring of the screen hooks (state → engine → view-models) on the §8 sample, with an in-memory DB. */
import { act } from 'react';
import { createRoot } from 'test-renderer';

import { listAdEntries } from '@/db/repos/entries';
import { saveShopSelection, savePeriodChoice } from '@/state/shopAndPeriodStore';
import { markTablesChanged } from '@/db/useLive';
import type { AppDb } from '@/db/types';
import { loadSampleShops } from '@/sample';

import { newAdDraft } from '../../ads/adDraft';
import { useAdEditor, useAdsView } from '../../ads/useAds';
import { usePeriodPicker } from '../../period/usePeriodPicker';
import { useListingDetail, useListingTable } from '../../profit/useProfit';
import { useOverview } from '../useOverview';

jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb() };
});

// eslint-disable-next-line import/first
import { db as mockedDb } from '@/db/client';

const db = mockedDb as AppDb;

function flush(tables: Parameters<typeof markTablesChanged>[0]) {
  act(() => {
    markTablesChanged(tables);
    jest.advanceTimersByTime(20);
  });
}

describe('screen hooks', () => {
  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
  });
  afterAll(() => jest.useRealTimers());

  it('S-04 / S-05 / S-06 / S-07 / S-15 / S-16 follow the shared shop + period', () => {
    const [ww] = loadSampleShops(db);
    savePeriodChoice(db, { kind: 'preset', preset: 'lastMonth' });
    saveShopSelection(db, ww);
    const cedar = Number(listAdEntries(db, { shopIds: [ww] }).find((e) => e.spendCents === 10900)?.listingId);

    const out: Record<string, unknown> = {};
    let editor: ReturnType<typeof useAdEditor> | undefined;
    let overview: ReturnType<typeof useOverview> | undefined;
    function Probe() {
      overview = useOverview();
      out.picker = usePeriodPicker();
      out.table = useListingTable({ filter: 'losing' }).table;
      out.detail = useListingDetail(cedar).detail;
      out.ads = useAdsView().vm;
      editor = useAdEditor(() => newAdDraft({ shopId: ww, today: '2026-12-02', listingId: cedar, from: '2026-11-10', to: '2026-11-20' }));
      return null;
    }
    const root = createRoot();
    act(() => root.render(<Probe />));

    expect(overview?.vm.hero.netCents).toBe(9343);
    expect(overview?.vm.hero.afterOverheadsCents).toBe(-257);
    expect((out.picker as ReturnType<typeof usePeriodPicker>).label).toBe('Nov 2026');
    expect((out.table as { rows: { name: string; netCents: number }[] }).rows.map((r) => [r.name, r.netCents])).toEqual([['Cedar & Smoke Candle 12 oz', -5021]]);
    expect((out.detail as { hero: { netCents: number } }).hero.netCents).toBe(-5021);
    expect((out.ads as { hero: { adSpendCents: number } }).hero.adSpendCents).toBe(14200);
    expect(editor?.errors.ok).toBe(false); // spend empty
    expect(editor?.warnings.overlaps).toHaveLength(1);

    // ✕ on the estimated-labels card hides it.
    expect(overview?.vm.reminders.map((r) => r.kind)).toEqual(['estimatedLabels']);
    act(() => overview?.dismiss('estimatedLabels'));
    flush(['settings']);
    expect(overview?.vm.reminders).toEqual([]);

    // S-16 save with "Save anyway" → S-15 and S-04 recompute after the write.
    act(() => editor?.setDraft((d) => ({ ...d, rows: [{ ...d.rows[0], spendCents: 1000, adRevenueCents: 0, adOrders: 0 }] })));
    expect(editor?.save()).toMatchObject({ status: 'overlap' });
    let saved: unknown;
    act(() => {
      saved = editor?.save({ ignoreOverlap: true });
    });
    expect(saved).toMatchObject({ status: 'saved' });
    flush(['ad_entries']);
    expect((out.ads as { hero: { adSpendCents: number } }).hero.adSpendCents).toBe(15200);
    expect(overview?.vm.hero.netCents).toBe(8343);

    // S-05 select → every hook follows.
    act(() => (out.picker as ReturnType<typeof usePeriodPicker>).select({ kind: 'preset', preset: 'thisMonth' }));
    flush(['settings']);
    expect((out.picker as ReturnType<typeof usePeriodPicker>).label).toBe('Dec 2026');
    expect(overview?.vm.empty).toBe(true);
    act(() => root.unmount());
  });
});

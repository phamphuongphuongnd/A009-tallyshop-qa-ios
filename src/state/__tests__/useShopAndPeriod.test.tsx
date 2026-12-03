import { act } from 'react';
import { createRoot } from 'test-renderer';

import { markTablesChanged } from '@/db/useLive';
import { loadSampleShops } from '@/sample';
import type { AppDb } from '@/db/types';

import { useEngineModel, useEngineModelFor, usePeriodView, useShopAndPeriod, type ShopAndPeriod } from '../useShopAndPeriod';
import type { AllShopsPeriodResult, EngineModel } from '@/engine';

jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb() };
});

// eslint-disable-next-line import/first
import { db as mockedDb } from '@/db/client';

const db = mockedDb as AppDb;

describe('useShopAndPeriod / usePeriodView', () => {
  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
  });
  afterAll(() => jest.useRealTimers());

  it('follows the saved choice; setShop / setPeriod are seen after the settings write', () => {
    const [ww, sb] = loadSampleShops(db);
    let sp: ShopAndPeriod | undefined;
    let view: AllShopsPeriodResult | undefined;
    const models: EngineModel[] = [];
    function Probe() {
      sp = useShopAndPeriod();
      view = usePeriodView().view;
      // B-14: one model for every scope and shop.
      models.push(useEngineModel('selected').model, useEngineModel('all').model, useEngineModelFor([sb]).model);
      return null;
    }
    const root = createRoot();
    act(() => root.render(<Probe />));
    expect(sp?.selection).toBe(ww);
    expect(sp?.period).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(sp?.previous).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(sp?.allShopsEnabled).toBe(true);
    expect(view?.orders).toBe(0);

    act(() => {
      sp?.setPeriod({ kind: 'preset', preset: 'lastMonth' });
      markTablesChanged(['settings']); // the real DB change listener is mocked out
      jest.advanceTimersByTime(20);
    });
    expect(sp?.period).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(view?.listingsNet).toBe(9343);

    act(() => {
      sp?.setShop('all');
      markTablesChanged(['settings']);
      jest.advanceTimersByTime(20);
    });
    expect(sp?.isAll).toBe(true);
    expect(sp?.shopIds).toEqual([ww, sb]);
    expect(view?.listingsNet).toBe(19417);
    // Changing period (inside this year) and shop never built a second model.
    expect(new Set(models).size).toBe(1);
    act(() => root.unmount());
  });
});

import { act } from 'react';
import { createRoot } from 'test-renderer';

import { stampOf } from '@/db/useLive';
import { loadSampleShops } from '@/sample';
import type { AppDb } from '@/db/types';
import type { EngineModel } from '@/engine';

import { clearEngineCache, peekPeriodView, peekSharedModel } from '../engineCache';
import { prefetchStartupModel, resetPrefetchForTests } from '../prefetch';
import { ENGINE_TABLES, usePeriodView } from '../useShopAndPeriod';

jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb() };
});

// eslint-disable-next-line import/first
import { db as mockedDb } from '@/db/client';

const db = mockedDb as AppDb;

describe('prefetchStartupModel (B-20, 5C)', () => {
  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
    loadSampleShops(db);
  });
  afterAll(() => jest.useRealTimers());

  it('builds the model and period view under the keys the first screen reads (the hook gets the same objects)', () => {
    clearEngineCache();
    resetPrefetchForTests();
    expect(peekSharedModel('2026-12', stampOf(ENGINE_TABLES))).toBeUndefined();

    prefetchStartupModel();
    const prefetched = peekSharedModel('2026-12', stampOf(ENGINE_TABLES));
    expect(prefetched).toBeDefined();

    let model: EngineModel | undefined;
    let sp: ReturnType<typeof usePeriodView>['sp'] | undefined;
    function Probe() {
      const r = usePeriodView();
      model = r.model;
      sp = r.sp;
      return null;
    }
    const root = createRoot();
    act(() => root.render(<Probe />));
    expect(model).toBe(prefetched);
    expect(peekPeriodView(prefetched as EngineModel, sp?.shopIds ?? [], sp?.period ?? { from: '', to: '' })).toBeDefined();
  });

  it('runs once per process and never throws', () => {
    clearEngineCache();
    resetPrefetchForTests();
    prefetchStartupModel();
    clearEngineCache();
    expect(() => prefetchStartupModel()).not.toThrow();
    expect(peekSharedModel('2026-12', stampOf(ENGINE_TABLES))).toBeUndefined(); // the second call did nothing
  });
});

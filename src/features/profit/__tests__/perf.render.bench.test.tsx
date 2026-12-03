/**
 * Perf round 2 / B-19: tab first-open cost on a real (in-memory) DB with 5,000 orders, All shops, "This year" — the
 * Overview → Listings → Orders → Ads → Orders → S-07 path of the A13 run. Logs per screen: the first commit (what the
 * tap shows first), the total after the deferred frames, engine model builds and `buildOrderRows` calls (B-19).
 * Jest renders React in dev mode, several times slower than release Hermes: compare runs with each other.
 */
import 'react-native-gesture-handler/jestSetup';

import React, { act, type ComponentType } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';

import { savePeriodChoice, saveShopSelection } from '@/state/shopAndPeriodStore';
import { markTablesChanged } from '@/db/useLive';
import type { AppDb } from '@/db/types';
import { seedBigData } from '@/db/testing/bigData';
import { ThemeProvider } from '@/theme';

const mockParams: { current: Record<string, string> } = { current: {} };
const mockCounts = { load: 0, orders: 0, ordersMs: 0, tables: 0, overviews: 0, views: 0 };
jest.mock('lucide-react-native', () => {
  const stub = () => null;
  return new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? target[key as '__esModule'] : stub) });
});
jest.mock('@shopify/flash-list', () => ({ FlashList: jest.requireActual('react-native').FlatList }));
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb() };
});
jest.mock('@/db/toEngine', () => {
  const real = jest.requireActual('@/db/toEngine');
  return {
    ...real,
    loadEngineData: (...a: unknown[]) => {
      mockCounts.load++;
      return real.loadEngineData(...a);
    },
  };
});
jest.mock('@/features/overview/overview', () => {
  const real = jest.requireActual('@/features/overview/overview');
  return {
    ...real,
    buildOverview: (...a: unknown[]) => {
      mockCounts.overviews++;
      return real.buildOverview(...a);
    },
  };
});
jest.mock('@/engine', () => {
  const real = jest.requireActual('@/engine');
  return {
    ...real,
    allShopsInPeriod: (...a: unknown[]) => {
      mockCounts.views++;
      return real.allShopsInPeriod(...a);
    },
  };
});
jest.mock('@/features/profit/listingTable', () => {
  const real = jest.requireActual('@/features/profit/listingTable');
  return {
    ...real,
    buildListingTable: (...a: unknown[]) => {
      mockCounts.tables++;
      return real.buildListingTable(...a);
    },
  };
});
jest.mock('@/features/orders/ordersList', () => {
  const real = jest.requireActual('@/features/orders/ordersList');
  return {
    ...real,
    // B-19 (2B): the screen keeps buildOrderRows per (model, shops, period); ordersListView only filters those rows.
    buildOrderRows: (...a: unknown[]) => {
      mockCounts.orders++;
      const t0 = performance.now();
      const v = real.buildOrderRows(...a);
      mockCounts.ordersMs += performance.now() - t0;
      return v;
    },
  };
});
jest.mock('@/services/router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), useLocalSearchParams: () => mockParams.current, useFocusEffect: () => undefined }));
jest.mock('@/ui/Overlays', () => ({ ...jest.requireActual('@/ui/Overlays'), useSnackbarOffset: () => undefined, useDiscardGuard: () => null }));

/* eslint-disable import/first */
import { db as mockedDb } from '@/db/client';
import OverviewScreen from '../../overview/screens/OverviewScreen';
import ListingsScreen from '../../listings/screens/ListingsScreen';
import ListingDetailScreen from '../../listings/screens/ListingDetailScreen';
import AdsScreen from '../../ads/screens/AdsScreen';
import OrdersScreen from '../../orders/screens/OrdersScreen';
/* eslint-enable import/first */

const db = mockedDb as AppDb;
const METRICS = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

beforeAll(() => seedBigData(db, { orders: 5000 }));

type Step = { name: string; Screen: ComponentType; params?: Record<string, string> };
const PATH: Step[] = [
  { name: 'overview', Screen: OverviewScreen },
  { name: 'listings', Screen: ListingsScreen },
  { name: 'orders', Screen: OrdersScreen },
  { name: 'ads', Screen: AdsScreen },
  { name: 'orders again', Screen: OrdersScreen },
  { name: 's07', Screen: ListingDetailScreen, params: { id: '1' } },
  { name: 's07 other', Screen: ListingDetailScreen, params: { id: '2' } },
];

it('tab first open on 5,000 orders: first frame light, model built once, Orders view once per model', async () => {
  jest.useFakeTimers({ doNotFake: ['performance'] });
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
  await act(async () => {
    saveShopSelection(db, 'all');
    savePeriodChoice(db, { kind: 'preset', preset: 'thisYear' });
    markTablesChanged(['settings']);
    jest.advanceTimersByTime(20);
  });
  const lines: string[] = [];
  const result: Record<string, { first: number; commits: number[]; orders: number; tables: number; tablesIdle: number }> = {};
  for (const { name, Screen, params } of PATH) {
    mockParams.current = params ?? {};
    const c0 = { ...mockCounts };
    const commits: number[] = [];
    const root = createRoot();
    const t0 = performance.now();
    await act(async () => {
      root.render(
        <SafeAreaProvider initialMetrics={METRICS}>
          <ThemeProvider preference="light">
            <React.Profiler id={name} onRender={(_id, _phase, ms) => commits.push(Math.round(ms))}>
              <Screen />
            </React.Profiler>
          </ThemeProvider>
        </SafeAreaProvider>,
      );
    });
    const first = performance.now() - t0;
    for (let k = 0; k < 3; k++) {
      await act(async () => {
        jest.advanceTimersByTime(50);
      });
    }
    const total = performance.now() - t0;
    const tables = mockCounts.tables - c0.tables;
    // The user looks at the screen a moment (Overview computes the Listings table ahead in that time, B-12).
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    result[name] = { first, commits, orders: mockCounts.orders - c0.orders, tables, tablesIdle: mockCounts.tables - c0.tables - tables };
    lines.push(
      `${name}: first ${first.toFixed(0)} · total ${total.toFixed(0)} ms · commits [${commits.join(', ')}] · builds ${mockCounts.load - c0.load} · listing tables ${result[name].tables}+${result[name].tablesIdle} idle` +
        (mockCounts.orders > c0.orders ? ` · buildOrderRows ×${mockCounts.orders - c0.orders} ${(mockCounts.ordersMs - c0.ordersMs).toFixed(0)} ms` : ''),
    );
    await act(async () => root.unmount());
  }
  console.log(`[perf render 5k]\n${lines.join('\n')}`);
  jest.useRealTimers();
  expect(mockCounts.load).toBe(1);
  // B-12: Overview computes the default Listings table while idle; the Listings tab opens without computing it.
  expect(result.overview.tablesIdle).toBe(1);
  expect(result.listings.tables).toBe(0);
  // Cold start: the skeleton frame comes before the model (commit 1 light, the numbers in commit 2).
  expect(result.overview.commits.length).toBeGreaterThanOrEqual(2);
  // B-19: the second Orders visit reuses the memoised list view.
  expect(result['orders again'].orders).toBe(0);
  // S-07: head + hero first, the lower sections one frame later.
  expect(result.s07.commits.length).toBeGreaterThanOrEqual(2);
}, 180000);

it('period change on Overview (This month → This year → Last month → This year), 5,000 orders', async () => {
  jest.useFakeTimers({ doNotFake: ['performance'] });
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
  const setPeriod = async (preset: 'thisMonth' | 'thisYear' | 'lastMonth') =>
    act(async () => {
      savePeriodChoice(db, { kind: 'preset', preset });
      markTablesChanged(['settings']);
      jest.advanceTimersByTime(20);
    });
  await act(async () => {
    saveShopSelection(db, 'all');
  });
  await setPeriod('thisMonth');
  const commits: number[] = [];
  const root = createRoot();
  await act(async () => {
    root.render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider preference="light">
          <React.Profiler id="period" onRender={(_id, _phase, ms) => commits.push(Math.round(ms))}>
            <OverviewScreen />
          </React.Profiler>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  const settle = async (ms: number) => {
    for (let k = 0; k < Math.ceil(ms / 50); k++) {
      await act(async () => {
        jest.advanceTimersByTime(50);
      });
    }
  };
  const v0 = mockCounts.views;
  const o0 = mockCounts.overviews;
  await settle(3000); // the user reads Overview: idle work runs here
  const idleLine = `idle on Overview (3 s): ${mockCounts.views - v0} period views + ${mockCounts.overviews - o0} Overviews worked out ahead (This month / Last month / This year only)`;
  const lines: string[] = [];
  const out: Record<string, number> = {};
  let computed = 0;
  for (const preset of ['thisYear', 'lastMonth', 'thisYear'] as const) {
    commits.length = 0;
    const c0 = { ...mockCounts };
    const t0 = performance.now();
    await setPeriod(preset);
    const first = performance.now() - t0;
    await settle(150);
    const total = performance.now() - t0;
    out[preset] = total;
    lines.push(
      `→ ${preset}: first ${first.toFixed(0)} · total ${total.toFixed(0)} ms · commits [${commits.join(', ')}] · period views ${mockCounts.views - c0.views} · overviews ${mockCounts.overviews - c0.overviews}`,
    );
    computed += mockCounts.views - c0.views + mockCounts.overviews - c0.overviews;
    await settle(3000);
  }
  console.log(['[perf period change 5k]', idleLine, ...lines].join(String.fromCharCode(10)));
  await act(async () => root.unmount());
  jest.useRealTimers();
  // Perf round 3: preset views + Overviews were computed while idle → a period change computes nothing.
  expect(computed).toBe(0);
  expect(out.thisYear).toBeGreaterThan(0);
}, 180000);

it('Listings filter change (All → Losing → All, route param), 5,000 orders This year', async () => {
  jest.useFakeTimers({ doNotFake: ['performance'] });
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
  await act(async () => {
    saveShopSelection(db, 'all');
    savePeriodChoice(db, { kind: 'preset', preset: 'thisYear' });
    markTablesChanged(['settings']);
    jest.advanceTimersByTime(20);
  });
  mockParams.current = {};
  const commits: number[] = [];
  const root = createRoot();
  const el = () => (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider preference="light">
        <React.Profiler id="chips" onRender={(_id, _phase, ms) => commits.push(Math.round(ms))}>
          <ListingsScreen />
        </React.Profiler>
      </ThemeProvider>
    </SafeAreaProvider>
  );
  await act(async () => root.render(el()));
  for (let k = 0; k < 20; k++) {
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
  }
  const lines: string[] = [];
  for (const filter of ['losing', 'all', 'losing'] as const) {
    commits.length = 0;
    const c0 = { ...mockCounts };
    mockParams.current = { filter };
    const t0 = performance.now();
    await act(async () => root.render(el()));
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    lines.push(`→ ${filter}: ${(performance.now() - t0).toFixed(0)} ms · commits [${commits.join(', ')}] · tables ${mockCounts.tables - c0.tables}`);
  }
  console.log(`[perf listings filter 5k]\n${lines.join('\n')}`);
  await act(async () => root.unmount());
  mockParams.current = {};
  jest.useRealTimers();
}, 180000);

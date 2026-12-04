/**
 * 2C screens render on the product.md §8 sample (in-memory DB): S-04, S-05, S-06, S-07, S-15, S-16, light + dark.
 * lucide icons are stubbed (ESM only in Jest); navigation-only hooks are stubbed; the rest is the real code.
 */
import 'react-native-gesture-handler/jestSetup';

import { act, type ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';

import { savePeriodChoice, saveShopSelection } from '@/state/shopAndPeriodStore';
import { markTablesChanged } from '@/db/useLive';
import type { AppDb } from '@/db/types';
import { loadSampleShops } from '@/sample';
import { ThemeProvider, type ThemePreference } from '@/theme';
import { WORD_JOINER } from '@/ui/format';

jest.mock('lucide-react-native', () => {
  const stub = () => null;
  return new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? target[key as '__esModule'] : stub) });
});
// FlashList ships ESM only (not transformed by jest-expo); FlatList renders the same rows here.
jest.mock('@shopify/flash-list', () => ({ FlashList: jest.requireActual('react-native').FlatList }));
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb() };
});
jest.mock('@/services/router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
const mockParams: { current: Record<string, string> } = { current: {} };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => mockParams.current,
  useFocusEffect: () => undefined,
  useNavigation: () => ({ addListener: () => () => undefined }),
}));
jest.mock('@/ui/Overlays', () => ({
  ...jest.requireActual('@/ui/Overlays'),
  useSnackbarOffset: () => undefined,
  useDiscardGuard: () => null,
}));

// eslint-disable-next-line import/first
import { db as mockedDb } from '@/db/client';
// eslint-disable-next-line import/first
import OverviewScreen from '../../overview/screens/OverviewScreen';
// eslint-disable-next-line import/first
import PeriodPickerScreen from '../../period/screens/PeriodPickerScreen';
// eslint-disable-next-line import/first
import ListingsScreen from '../../listings/screens/ListingsScreen';
// eslint-disable-next-line import/first
import ListingDetailScreen from '../../listings/screens/ListingDetailScreen';
// eslint-disable-next-line import/first
import AdsScreen from '../../ads/screens/AdsScreen';
// eslint-disable-next-line import/first
import AdSpendEditorScreen from '../../ads/screens/AdSpendEditorScreen';
// eslint-disable-next-line import/first
import { listAdEntries } from '@/db/repos/entries';
// eslint-disable-next-line import/first
import { listListings } from '@/db/repos/listings';
// eslint-disable-next-line import/first
import { SwipeRow } from '../components/SwipeRow';
// eslint-disable-next-line import/first
import { Text } from 'react-native';

const db = mockedDb as AppDb;
let ww = 0;
let sb = 0;

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const mounted: ReturnType<typeof createRoot>[] = [];

async function render(el: ReactElement, preference: ThemePreference = 'light') {
  const root = createRoot();
  mounted.push(root);
  await act(async () => {
    root.render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider preference={preference}>{el}</ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  // Perf round 2: the numbers / lower sections come one frame after the header + skeleton (`useAfterFrame`);
  // B-21: S-07's lower part after the push animation (fallback 650 ms here, no navigator).
  await act(async () => {
    jest.advanceTimersByTime(50);
  });
  await act(async () => {
    jest.advanceTimersByTime(700);
  });
  return root;
}

function texts(node: unknown): string {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(texts).join('|');
  if (!node || typeof node !== 'object') return '';
  const n = node as { children?: unknown[] };
  return (n.children ?? []).map(texts).join('');
}

const textOf = (r: ReturnType<typeof createRoot>) => texts(r.container.toJSON());

async function setState(shop: number | 'all', preset: 'lastMonth' | 'thisMonth' = 'lastMonth') {
  await act(async () => {
    saveShopSelection(db, shop);
    savePeriodChoice(db, { kind: 'preset', preset });
    markTablesChanged(['settings']);
    jest.advanceTimersByTime(20);
  });
}

beforeAll(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
  [ww, sb] = loadSampleShops(db);
});
afterAll(() => jest.useRealTimers());
afterEach(async () => {
  await act(async () => {
    for (const r of mounted.splice(0)) r.unmount();
  });
});

describe.each<ThemePreference>(['light', 'dark'])('S-04 Overview — %s', (scheme) => {
  it('Willow & Wick Nov 2026: hero $93.43, after overheads −$2.57, tiles, held, Cedar losing', async () => {
    await setState(ww);
    const s = textOf(await render(<OverviewScreen />, scheme));
    expect(s).toContain('Net profit · Nov 2026');
    expect(s).toContain('$93.43');
    expect(s).toContain('After overheads');
    expect(s).toContain('−$2.57');
    expect(s).toContain('$582.55');
    expect(s).toContain('14.1% of revenue');
    expect(s).toContain('3 entries');
    expect(s).toContain('2.01×');
    expect(s).toContain('Break-even 2.47×');
    // Held as of today (Dec 2): Dec's Etsy Plus is already charged (coordinator decision) → $21.13, not §8.5's $31.13.
    expect(s).toContain('$21.13');
    expect(s).toContain('1 order not paid out yet');
    expect(s).toContain('Losing money');
    expect(s).toContain('Cedar & Smoke Candle 12 oz');
    expect(s).toContain('−$50.21');
    expect(s).toContain('15 orders use estimated label costs');
    expect(s).toContain('Just math — not financial or tax advice.');
    expect(s).toContain('How Tallyshop calculates profit');
  });
});

describe('S-04 Overview — other states', () => {
  it('All shops: $194.17 and one row per shop', async () => {
    await setState('all');
    const s = textOf(await render(<OverviewScreen />));
    expect(s).toContain('Net profit · All shops');
    expect(s).toContain('$194.17');
    expect(s).toContain('Second Bloom Vintage');
    expect(s).toContain('$100.74');
    expect(s).toContain('$94.87');
  });

  it('Second Bloom: green card', async () => {
    await setState(sb);
    expect(textOf(await render(<OverviewScreen />))).toContain('No listing lost money in Nov 2026.');
  });

  it('no orders this month: empty state', async () => {
    await setState(ww, 'thisMonth');
    const s = textOf(await render(<OverviewScreen />));
    expect(s).toContain('No orders in Dec 2026');
    expect(s).toContain('Import your Etsy CSV or add an order to see your profit.');
    expect(s).toContain('No ad spend entered for Dec 1–2');
  });
});

const listingIdOf = (prefix: string) => {
  const l = listListings(db, { includeArchived: true }).find((x) => x.name.startsWith(prefix));
  if (!l) throw new Error(prefix);
  return l.id;
};

describe('S-05 Period picker', () => {
  it('presets with dates, the saved one checked', async () => {
    await setState(ww, 'lastMonth');
    const s = textOf(await render(<PeriodPickerScreen />));
    for (const w of ['Period', 'This month', 'Dec 2026', 'Last month', 'Nov 2026', 'Last 30 days', 'Nov 3 – Dec 2, 2026', 'This quarter', 'Q4 2026', 'This year', 'Last year', '2025', 'Custom range…', 'Done', 'Shared by Overview, Listings, Orders and Ads.']) {
      expect(s).toContain(w);
    }
  });
});

describe.each<ThemePreference>(['light', 'dark'])('S-06 Listings — %s', (scheme) => {
  it('Cedar & Smoke first (Net low → high), chip Losing money, filters, sort caption', async () => {
    await setState(ww);
    mockParams.current = {};
    const s = textOf(await render(<ListingsScreen />, scheme));
    expect(s).toContain('Sorted by Net profit (low → high)');
    for (const w of ['All', 'Losing money', 'Below break-even', 'No ads', 'Archived']) expect(s).toContain(w);
    const cedar = s.indexOf('Cedar & Smoke Candle 12 oz');
    expect(cedar).toBeGreaterThan(-1);
    expect(cedar).toBeLessThan(s.indexOf('Wax Melt Sampler'));
    expect(s).toContain('7 sold · $234.60 revenue');
    expect(s).toContain('−$50.21');
    expect(s).toContain('−21.4%');
  });
});

describe('S-06 Listings — ?filter=needs_cost (2B links here)', () => {
  it('shows the chip and "Nothing here" when every listing has a cost', async () => {
    await setState(ww);
    mockParams.current = { filter: 'needs_cost' };
    const s = textOf(await render(<ListingsScreen />));
    expect(s).toContain('Needs unit cost');
    expect(s).toContain("No listings match 'Needs unit cost' in Nov 2026.");
    mockParams.current = {};
  });
});

describe('S-06 Listings — B-114 header at the largest text', () => {
  const headerOf = (root: Awaited<ReturnType<typeof render>>) => {
    const node = root.container.queryAll((i) => i.type === 'Text' && /Cedar/.test(texts(i.toJSON())))[0];
    let f = node.unstable_fiber as { memoizedProps?: Record<string, unknown>; return?: unknown } | null;
    while (f) {
      if (f.memoizedProps && 'keyExtractor' in f.memoizedProps && Array.isArray(f.memoizedProps.data)) return f.memoizedProps.ListHeaderComponent;
      f = (f.return as typeof f) ?? null;
    }
    throw new Error('no list');
  };
  it('AX3 on iOS: search, chips and "Sorted by" are the list header; at default size they stay above', async () => {
    await setState(ww);
    const RN = jest.requireActual('react-native') as typeof import('react-native');
    const dims = jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 375, height: 667, fontScale: 2.35, scale: 2 });
    try {
      const big = await render(<ListingsScreen />);
      expect(headerOf(big)).toBeDefined();
      expect(textOf(big)).toContain('Sorted by');
      dims.mockReturnValue({ width: 375, height: 667, fontScale: 1, scale: 2 });
      const normal = await render(<ListingsScreen />);
      expect(headerOf(normal)).toBeUndefined();
      expect(textOf(normal)).toContain('Sorted by');
    } finally {
      dims.mockRestore();
    }
  });
});

describe('S-06 Listings — route filter + no match', () => {
  it('?filter=no_ads on Willow & Wick → "Nothing here" + Clear filter', async () => {
    await setState(ww);
    mockParams.current = { filter: 'no_ads' };
    const s = textOf(await render(<ListingsScreen />));
    expect(s).toContain('Nothing here');
    expect(s).toContain("No listings match 'No ads' in Nov 2026.");
    expect(s).toContain('Clear filter');
    mockParams.current = {};
  });
});

describe.each<ThemePreference>(['light', 'dark'])('S-07 Listing detail — %s', (scheme) => {
  it('Cedar & Smoke Nov 2026', async () => {
    await setState(ww);
    mockParams.current = { id: String(listingIdOf('Cedar')) };
    const raw = textOf(await render(<ListingDetailScreen />, scheme));
    // B-39: the hero line keeps the minus glued to the number with a word joiner (invisible; no break after "−").
    expect(raw).toContain(`Margin −${WORD_JOINER}21.4% · After labor −${WORD_JOINER}$92.21`);
    const s = raw.split(WORD_JOINER).join('');
    for (const w of [
      'Cedar & Smoke Candle 12 oz',
      'Willow & Wick',
      'Net profit · Nov 2026',
      '−$50.21',
      '−21.4%',
      '−$92.21',
      '1.90×',
      '3.54×',
      'Below break-even means the ads cost more than the profit they brought in.',
      'Where the money went',
      '$234.60',
      '#3416 · Nov 26',
      'See all 7',
      'Nov 1–30 · $109.00 spent',
      '$204.00 ad revenue · 6 orders',
      'Shop-wide Nov 16–30',
      '$7.39',
      'Unit cost',
      '$11.50',
      'Default label $7.40',
      'Labor 20 min',
      'ROAS and break-even ROAS',
    ]) {
      expect(s).toContain(w);
    }
    mockParams.current = {};
  });
});

describe('S-07 bisect switch (?hide=…, trace builds)', () => {
  it('hides only the named blocks; the rest renders as before', async () => {
    await setState(ww);
    mockParams.current = { id: String(listingIdOf('Cedar')), hide: 'waterfall,ads,orders,costs,photo' };
    const s = textOf(await render(<ListingDetailScreen />));
    expect(s).toContain('Where the money went');
    expect(s).toContain('Net profit · Nov 2026');
    for (const w of ['#3416 · Nov 26', 'Nov 1–30 · $109.00 spent', 'Default label $7.40', 'ROAS and break-even ROAS']) {
      if (w === 'ROAS and break-even ROAS') expect(s).toContain(w);
      else expect(s).not.toContain(w);
    }
    mockParams.current = { id: String(listingIdOf('Cedar')), hide: 'rows' };
    const rows = textOf(await render(<ListingDetailScreen />));
    expect(rows).toContain('#3416 · Nov 26');
    expect(rows).not.toContain('$204.00 ad revenue · 6 orders');
    mockParams.current = { id: String(listingIdOf('Cedar')), hide: 'lower' };
    const lower = textOf(await render(<ListingDetailScreen />));
    expect(lower).not.toContain('Where the money went');
    mockParams.current = {};
  });
});

describe('S-07 other states', () => {
  it('no sales this month; unknown id', async () => {
    await setState(ww, 'thisMonth');
    mockParams.current = { id: String(listingIdOf('Cedar')) };
    expect(textOf(await render(<ListingDetailScreen />))).toContain('No sales in Dec 2026');
    mockParams.current = { id: '99999' };
    expect(textOf(await render(<ListingDetailScreen />))).toContain('This listing doesn’t exist anymore.'.replace('’', "'"));
    mockParams.current = {};
  });
});

describe.each<ThemePreference>(['light', 'dark'])('S-15 Ads — %s', (scheme) => {
  it('Willow & Wick Nov: $142.00, listings worst first, entries', async () => {
    await setState(ww);
    const s = textOf(await render(<AdsScreen />, scheme));
    expect(s).toContain('Ad spend · Nov 2026');
    expect(s).toContain('$142.00');
    expect(s).toContain('Below break-even');
    expect(s).toContain('Listings with ads');
    expect(s.indexOf('Cedar & Smoke')).toBeLessThan(s.indexOf('Custom Name'));
    expect(s.indexOf('Custom Name')).toBeLessThan(s.indexOf('Lavender'));
    expect(s).toContain('$116.39 spent · $220.76 ad rev.');
    expect(s).toContain('Nov 1–30 · By listing');
    expect(s).toContain('2 listings');
    expect(s).toContain('$127.00');
    expect(s).toContain('Nov 16–30 · Whole shop');
    expect(s).toContain('Copy Spend, Revenue and Orders from Etsy');
    expect(s).toContain('Entering Etsy Ads spend');
  });
});

describe('S-15 Ads — empty', () => {
  it('Second Bloom: "No Etsy Ads entered for Nov 2026"', async () => {
    await setState(sb);
    const s = textOf(await render(<AdsScreen />));
    expect(s).toContain('No Etsy Ads entered for Nov 2026');
    expect(s).toContain('Not running Etsy Ads? You can skip this.');
  });
});

describe('S-16 Ad spend editor', () => {
  it('edit the whole-shop entry: dates, Whole shop, split preview Cedar $7.39', async () => {
    await setState(ww);
    const whole = listAdEntries(db, { shopIds: [ww] }).find((e) => e.listingId === null);
    mockParams.current = { id: String(whole?.id) };
    const s = textOf(await render(<AdSpendEditorScreen />));
    for (const w of ['Edit ad spend', 'Nov 16, 2026', 'Nov 30, 2026', 'Estimated split by revenue in this range', 'Cedar & Smoke Candle 12 oz', '$7.39', '$3.77', 'Delete']) {
      expect(s).toContain(w);
    }
    mockParams.current = {};
  });

  it('new from S-07: listing prefilled, this month to today', async () => {
    await setState(ww);
    mockParams.current = { shopId: String(ww), listingId: String(listingIdOf('Cedar')) };
    const s = textOf(await render(<AdSpendEditorScreen />));
    for (const w of ['Ad spend', 'Dec 1, 2026', 'Dec 2, 2026', 'Cedar & Smoke Candle 12 oz', 'Add listing']) expect(s).toContain(w);
    // B-04: a valid range shows the help line only, not the 93-day error.
    expect(s).toContain('Up to 93 days — the longest range Etsy Ads shows.');
    expect(s).not.toContain('Choose 93 days or less');
    mockParams.current = {};
  });

  it('All shops without a shop: "Which shop?"', async () => {
    await setState('all');
    mockParams.current = {};
    const s = textOf(await render(<AdSpendEditorScreen />));
    expect(s).toContain('Which shop?');
    expect(s).toContain('Second Bloom Vintage');
  });
});

describe('SwipeRow (B-01)', () => {
  it('row slides on a solid background; the action panel is hidden at rest', async () => {
    const r = await render(
      <SwipeRow actionLabel="Delete deposit" destructive onAction={() => undefined}>
        <Text>Row</Text>
      </SwipeRow>,
      'dark',
    );
    const json = JSON.stringify(r.container.toJSON());
    expect(json).toContain('"opacity":0');
    expect(json).toMatch(/"backgroundColor":"#[0-9A-Fa-f]{6}"/);
  });
});

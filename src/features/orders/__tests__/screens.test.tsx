/**
 * Render tests of S-10 Orders, S-11 Order editor, S-12 Order detail and S-13 Refund with the §8 sample shops
 * (test-renderer; lucide icons, expo-router and the router service stubbed — screens are checked on the A13 too).
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { DeviceEventEmitter, Keyboard } from 'react-native';

import { sql } from 'drizzle-orm';

import type { AppDb } from '@/db/types';
import { getOrderFull, findOrderByEtsyId } from '@/db/repos/orders';
import { markTablesChanged } from '@/db/useLive';
import { loadSampleShops } from '@/sample';
import { savePeriodChoice, saveShopSelection } from '@/state';

import OrderDetailScreen from '../screens/OrderDetailScreen';
import OrderEditorScreen from '../screens/OrderEditorScreen';
import OrdersScreen from '../screens/OrdersScreen';
import RefundScreen from '@/features/refunds/screens/RefundScreen';
import { change, labels, press, render, screenText, unmountAll } from '../testing/render';

const textOf = (n: unknown): string => (typeof n === 'string' ? n : n && typeof n === 'object' ? ((n as { children?: unknown[] }).children ?? []).map(textOf).join('') : '');

jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb() };
});
jest.mock('lucide-react-native', () => {
  const stub = () => null;
  return new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? target[key as '__esModule'] : stub) });
});
const mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  Redirect: () => null,
  usePreventRemove: () => undefined,
  useFocusEffect: () => undefined,
}));
jest.mock('@/services/router', () => ({
  router: {
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    dismissAll: jest.fn(),
    canGoBack: () => true,
    canDismiss: () => true,
  },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null, DateTimePickerAndroid: { open: jest.fn() } }));

// eslint-disable-next-line import/first
import { db as mockedDb } from '@/db/client';
// eslint-disable-next-line import/first
import { router } from '@/services/router';

const db = mockedDb as AppDb;
const setParams = (p: Record<string, string>) => {
  for (const k of Object.keys(mockParams)) delete mockParams[k];
  Object.assign(mockParams, p);
};
let ww = 0;
const idOf = (num: string) => findOrderByEtsyId(db, ww, num)!.id;
function settings(write: () => void) {
  write();
  markTablesChanged(['settings']);
  jest.advanceTimersByTime(20);
}

beforeAll(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
  [ww] = loadSampleShops(db);
  settings(() => savePeriodChoice(db, { kind: 'preset', preset: 'lastMonth' }));
});
afterAll(() => jest.useRealTimers());
afterEach(async () => {
  await unmountAll();
  jest.clearAllMocks();
  setParams({});
});

describe('S-10 Orders', () => {
  it('Willow & Wick, Nov 2026: day groups, rows with profit, revenue and chips', async () => {
    const r = await render(<OrdersScreen />);
    const text = screenText(r);
    for (const s of ['Willow & Wick', 'Nov 2026', 'NOV 26', '#3416', '$11.35', '$34.00 rev.', 'Held', 'Partly paid out', 'Offsite', 'est. label']) {
      expect(text).toContain(s);
    }
    expect(text).toContain('Custom Name Candle · Large 16 oz');
    expect(text).toContain('Wax Melt Sampler × 2');
    // B-19: only the first screenful is mounted (12 list items = 6 days + 6 orders); the rest comes while scrolling.
    expect(text).not.toContain('#3401');
    await change(r, 'Search order # or listing', 'onChangeText', '3408');
    expect(screenText(r)).toContain('Refunded $10.00');
    // B-103: the row's screen-reader label carries its chips.
    expect(labels(r).find((l) => l.startsWith('#3408'))).toBe(
      '#3408, Custom Name Candle · Large 16 oz, revenue $52.00, profit before ads $13.12, Offsite, Refunded $10.00, est. label, Paid out',
    );
  });

  it('r7: 40 orders first, the next 40 when the list reaches its end (rows are built for the page on screen only)', async () => {
    const insert = (n: number) =>
      db.run(sql.raw(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ${n})
        INSERT INTO orders (shop_id, etsy_order_id, order_date, offsite, source) SELECT ${ww}, CAST(90000 + n AS TEXT), '2026-11-27', 0, 'manual' FROM seq`));
    insert(60); // 16 + 60 = 76 orders in Nov
    await act(async () => {
      markTablesChanged(['orders']);
      jest.advanceTimersByTime(20);
    });
    try {
      const r = await render(<OrdersScreen />);
      const listProps = () => {
        const node = r.container.queryAll((i) => i.type === 'Text' && /^#9/.test(textOf(i.toJSON())))[0];
        let f = node.unstable_fiber as { memoizedProps?: Record<string, unknown>; return?: unknown } | null;
        while (f) {
          if (f.memoizedProps && 'onEndReached' in f.memoizedProps && Array.isArray(f.memoizedProps.data)) return f.memoizedProps as { onEndReached?: () => void; data: unknown[] };
          f = (f.return as typeof f) ?? null;
        }
        throw new Error('no list');
      };
      const rowsOf = () => listProps().data.filter((x) => (x as { kind: string }).kind === 'order').length;
      expect(rowsOf()).toBe(40);
      await act(async () => listProps().onEndReached?.());
      expect(rowsOf()).toBe(76);
      expect(listProps().onEndReached).toBeUndefined(); // everything is shown
      // A search starts again at the first page and still finds an order beyond it.
      await change(r, 'Search order # or listing', 'onChangeText', '3401');
      expect(screenText(r)).toContain('#3401');
    } finally {
      await unmountAll();
      db.run(sql`DELETE FROM orders WHERE etsy_order_id >= '90000'`);
      markTablesChanged(['orders']);
      jest.advanceTimersByTime(20);
    }
  });

  it('B-109: at large text (AX3, 320 dp) the order number is never cut — own line, amounts below', async () => {
    const RN = jest.requireActual('react-native') as typeof import('react-native');
    const dims = jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 320, height: 568, fontScale: 2.35, scale: 2 });
    try {
      const r = await render(<OrdersScreen />);
      const title = r.container.queryAll((i) => i.type === 'Text' && i.props.children === '#3416')[0];
      expect(title).toBeDefined();
      expect(title.props.numberOfLines).toBeUndefined();
    } finally {
      dims.mockRestore();
    }
  });

  it('B-114: at AX3 (iOS) the search + filter chips sit INSIDE the list (scroll away), at default size they stay above it', async () => {
    const RN = jest.requireActual('react-native') as typeof import('react-native');
    const listHeader = (r: Awaited<ReturnType<typeof render>>) => {
      const node = r.container.queryAll((i) => i.type === 'Text' && /^#3416/.test(textOf(i.toJSON())))[0];
      let f = node.unstable_fiber as { memoizedProps?: Record<string, unknown>; return?: unknown } | null;
      while (f) {
        if (f.memoizedProps && 'keyExtractor' in f.memoizedProps && Array.isArray(f.memoizedProps.data)) return f.memoizedProps.ListHeaderComponent;
        f = (f.return as typeof f) ?? null;
      }
      throw new Error('no list');
    };
    const dims = jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 375, height: 667, fontScale: 2.35, scale: 2 });
    try {
      const big = await render(<OrdersScreen />);
      expect(listHeader(big)).toBeDefined();
      expect(labels(big)).toContain('Search order # or listing');
      await unmountAll();
      dims.mockReturnValue({ width: 375, height: 667, fontScale: 1, scale: 2 });
      const normal = await render(<OrdersScreen />);
      expect(listHeader(normal)).toBeUndefined();
      expect(labels(normal)).toContain('Search order # or listing');
    } finally {
      dims.mockRestore();
    }
  });

  it('filter chip "Offsite Ads" and search', async () => {
    const r = await render(<OrdersScreen />);
    await press(r, 'Offsite Ads');
    let text = screenText(r);
    expect(text).toContain('#3411');
    expect(text).not.toContain('#3416');
    await press(r, 'All');
    await change(r, 'Search order # or listing', 'onChangeText', 'wax');
    text = screenText(r);
    expect(text).toContain('#3412');
    expect(text).not.toContain('#3402');
    await change(r, 'Search order # or listing', 'onChangeText', 'zzz');
    expect(screenText(r)).toContain('No orders match “zzz”.');
  });

  it('a row opens S-12; the import icon opens S-14a for the shop', async () => {
    const r = await render(<OrdersScreen />);
    await press(r, labels(r).find((l) => l.startsWith('#3416'))!);
    expect(router.push).toHaveBeenCalledWith(`/orders/${idOf('3416')}`);
    await press(r, 'Import CSV');
    expect(router.push).toHaveBeenCalledWith(`/import?shopId=${ww}`);
  });

  it('route filter (Overview "Held" link) preselects the chip', async () => {
    setParams({ filter: 'held' });
    const r = await render(<OrdersScreen />);
    const text = screenText(r);
    expect(text).toContain('#3416');
    expect(text).not.toContain('#3401');
  });

  it('empty month: "No orders in Dec 2026" with Import CSV / Add order', async () => {
    settings(() => savePeriodChoice(db, { kind: 'preset', preset: 'thisMonth' }));
    const r = await render(<OrdersScreen />);
    const text = screenText(r);
    expect(text).toContain('No orders in Dec 2026');
    expect(text).toContain('Import the Order Items CSV from Etsy, or type an order in.');
    await press(r, 'Add order');
    expect(router.push).toHaveBeenCalledWith(`/orders/new?shopId=${ww}`);
    settings(() => savePeriodChoice(db, { kind: 'preset', preset: 'lastMonth' }));
  });

  it('All shops: both shops, shop name on rows; Import CSV without a shop (S-14a asks)', async () => {
    settings(() => saveShopSelection(db, 'all'));
    const r = await render(<OrdersScreen />);
    const text = screenText(r);
    expect(text).toContain('All shops');
    expect(text).toContain('Second Bloom Vintage · 1970s Pyrex Mixing Bowl');
    await press(r, 'Import CSV');
    expect(router.push).toHaveBeenCalledWith('/import');
    settings(() => saveShopSelection(db, ww));
  });
});

describe('gap review: listing chip, guide links, data errors', () => {
  it('S-10 opened from S-07 "See all": "Orders of: …" chip; ✕ clears it', async () => {
    const { listListings } = jest.requireActual('@/db/repos/listings') as typeof import('@/db/repos/listings');
    const cedar = listListings(db, { shopIds: [ww] }).find((l) => l.name.startsWith('Cedar'))!;
    setParams({ listingId: String(cedar.id) });
    const r = await render(<OrdersScreen />);
    let text = screenText(r);
    expect(text).toContain('Orders of: Cedar & Smoke Candle 12 oz');
    expect(text).toContain('#3416');
    expect(text).not.toContain('#3415');
    await press(r, 'Clear the filter: orders of Cedar & Smoke Candle 12 oz');
    text = screenText(r);
    expect(text).not.toContain('Orders of:');
    expect(text).toContain('#3415');
  });

  it('S-11 links the Offsite Ads guide; S-13 links the refunds guide', async () => {
    const r = await render(<OrderEditorScreen />);
    const link = labels(r).find((l) => l.startsWith('Guide: '))!;
    expect(link).toBeDefined();
    await press(r, link);
    expect(router.push).toHaveBeenCalledWith('/guide/offsite-ads');
    setParams({ id: String(idOf('3408')) });
    const r2 = await render(<RefundScreen />);
    await press(r2, labels(r2).find((l) => l.startsWith('Guide: '))!);
    expect(router.push).toHaveBeenCalledWith('/guide/refunds-credits');
  });

  it('a data error shows "Something went wrong reading your data." with Try again (DataBoundary)', async () => {
    const mod = jest.requireActual('../orderDetail') as typeof import('../orderDetail');
    const spy = jest.spyOn(mod, 'getOrderDetail').mockImplementation(() => {
      throw new Error('disk I/O error');
    });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const err = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    setParams({ id: String(idOf('3408')) });
    const r = await render(<OrderDetailScreen />);
    expect(screenText(r)).toContain('Something went wrong reading your data.');
    spy.mockRestore();
    await press(r, 'Try again');
    expect(screenText(r)).toContain('#3408 · Nov 11, 2026');
    warn.mockRestore();
    err.mockRestore();
  });
});

describe('S-12 Order detail', () => {
  it('3408: heading, source, items, money table with est. and credits', async () => {
    setParams({ id: String(idOf('3408')) });
    const r = await render(<OrderDetailScreen />);
    const text = screenText(r);
    for (const s of ['#3408 · Nov 11, 2026', 'Willow & Wick · Added by you', 'Custom Name Candle', 'Large 16 oz · 1 × $52.00', '$52.00', '−$3.38', '−$1.92', '−$7.80', '−$6.10', '−$12.00', '−$10.00', '+$2.52', '$13.12', '$32.60', 'Edit refund', 'Remove refund', 'Delete order']) {
      expect(text).toContain(s);
    }
  });

  it('Delete order → confirm → deleted, back to the list', async () => {
    const id = idOf('3401');
    const before = getOrderFull(db, id)!;
    setParams({ id: String(id) });
    const r = await render(<OrderDetailScreen />);
    await press(r, 'Delete order');
    expect(screenText(r)).toContain('Delete order #3401?');
    await press(r, 'Delete order', 1);
    expect(getOrderFull(db, id)).toBeUndefined();
    expect(router.back).toHaveBeenCalled();
    // put it back for the next tests (Undo is covered in ordersList.test.ts)
    const { restoreOrder } = jest.requireActual('@/db/repos/orders') as typeof import('@/db/repos/orders');
    restoreOrder(db, before);
  });

  it('a deleted / unknown order shows "This order was deleted."', async () => {
    setParams({ id: '999999' });
    const r = await render(<OrderDetailScreen />);
    expect(screenText(r)).toContain('This order was deleted.');
  });
});

describe('S-11 Order editor', () => {
  it('new order: Save with no item → "Add at least one item." + "Fix 1 field…"', async () => {
    const r = await render(<OrderEditorScreen />);
    expect(screenText(r)).toContain('Add order');
    await press(r, 'Save order');
    const text = screenText(r);
    expect(text).toContain('Add at least one item.');
    expect(text).toContain('Fix 1 field to save this order.');
  });

  it('duplicate number on leaving the field → "Order #3416 is already in Tallyshop." + Open it', async () => {
    const r = await render(<OrderEditorScreen />);
    await change(r, 'Etsy order number', 'onChangeText', '3416');
    await change(r, 'Etsy order number', 'onBlur', undefined);
    expect(screenText(r)).toContain('Order #3416 is already in Tallyshop.');
    await press(r, 'Open it');
    expect(router.push).toHaveBeenCalledWith(`/orders/${idOf('3416')}`);
  });

  it('edit 3408: values loaded, live summary from the engine', async () => {
    setParams({ id: String(idOf('3408')) });
    const r = await render(<OrderEditorScreen />);
    const text = screenText(r);
    for (const s of ['Edit order', 'Custom Name Candle', 'Large 16 oz', 'Live summary', '$52.00', '−$13.30', '$13.12', '$32.60']) expect(text).toContain(s);
  });

  it('B-18: item discount $999 → the live summary shows "—" and a hint, no negative numbers', async () => {
    setParams({ id: String(idOf('3409')) });
    const r = await render(<OrderEditorScreen />);
    await change(r, 'Item discount', 'onChangeCents', 99900);
    const text = screenText(r);
    expect(text).toContain('Fix the amounts marked in red to see the numbers.');
    expect(text).not.toMatch(/−\$9\d\d/);
    expect(text).toContain('Profit before ads|—');
  });

  it('B-102: keyboard up → summary + Save scroll with the form, "Done" bar hides the keyboard (iOS)', async () => {
    const r = await render(<OrderEditorScreen />);
    expect(labels(r)).not.toContain('Done');
    expect(labels(r)).not.toContain('Save');
    await act(async () => {
      DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: 400, width: 375, height: 260 } });
    });
    expect(labels(r)).toContain('Done');
    expect(screenText(r)).toContain('Save order');
    // B-107: "Save" in the header while the keyboard is up.
    expect(labels(r)).toContain('Save');
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    await press(r, 'Done');
    expect(dismiss).toHaveBeenCalled();
    await act(async () => {
      DeviceEventEmitter.emit('keyboardWillHide', { endCoordinates: { screenX: 0, screenY: 667, width: 375, height: 0 } });
    });
    expect(labels(r)).not.toContain('Done');
    expect(labels(r)).not.toContain('Save');
    dismiss.mockRestore();
  });

  it('All shops: "Which shop?" first, no items until a shop is chosen', async () => {
    settings(() => saveShopSelection(db, 'all'));
    const r = await render(<OrderEditorScreen />);
    expect(screenText(r)).toContain('Which shop?');
    await press(r, 'Save order');
    expect(screenText(r)).toContain('Choose a shop.');
    settings(() => saveShopSelection(db, ww));
  });
});

describe('S-13 Refund', () => {
  it('3408 partial $10: credits preview; more than Revenue → "Can\'t refund more than $52.00."', async () => {
    setParams({ id: String(idOf('3408')) });
    const r = await render(<RefundScreen />);
    let text = screenText(r);
    expect(text).toContain('Refund #3408');
    expect(text).toContain('Etsy credits back: transaction $0.65 · processing $0.37 · Offsite $1.50');
    expect(text).toContain('Profit before ads changes: $13.12 → $13.12');
    await change(r, 'Amount refunded', 'onChangeText', '60');
    await press(r, 'Save refund');
    text = screenText(r);
    expect(text).toContain("Can't refund more than $52.00.");
    expect(getOrderFull(db, idOf('3408'))!.refund!.amountCents).toBe(1000);
  });

  it('Full refund: whole revenue, restockable switch enabled; saved', async () => {
    const id = idOf('3409');
    setParams({ id: String(id) });
    const r = await render(<RefundScreen />);
    expect(screenText(r)).toContain('Refunds the whole revenue: $30.60.');
    await press(r, 'Save refund');
    expect(getOrderFull(db, id)!.refund).toMatchObject({ full: true, amountCents: 3060 });
    expect(router.back).toHaveBeenCalled();
  });
});

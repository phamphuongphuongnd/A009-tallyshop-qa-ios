/**
 * Render tests of S-14a–d with the 1B fixture CSVs: choose → preview → match → done, file errors, All shops.
 * The phone's file picker is replaced by a fake source; expo-router and the router service are stubbed.
 */
import 'react-native-gesture-handler/jestSetup';

import fs from 'fs';
import path from 'path';

import { listListings } from '@/db/repos/listings';
import { listOrdersFull } from '@/db/repos/orders';
import { createShop } from '@/db/repos/shops';
import type { AppDb } from '@/db/types';
import { markTablesChanged } from '@/db/useLive';
import { press, render, screenText, unmountAll } from '@/features/orders/testing/render';
import { saveShopSelection } from '@/state';

import ImportChooseScreen from '../screens/ImportChooseScreen';
import ImportDoneScreen from '../screens/ImportDoneScreen';
import ImportMatchScreen from '../screens/ImportMatchScreen';
import ImportPreviewScreen from '../screens/ImportPreviewScreen';

const FIX = path.join(__dirname, '../../../csv/__fixtures__');
const read = (f: string) => fs.readFileSync(path.join(FIX, f), 'utf8');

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
  Redirect: ({ href }: { href: string }) => `redirect:${href}`,
  usePreventRemove: () => undefined,
  useFocusEffect: () => undefined,
}));
jest.mock('@/services/router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissAll: jest.fn(), canGoBack: () => true, canDismiss: () => true },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
const mockFile = { text: '', name: 'EtsySoldOrderItems2026-11.csv' };
jest.mock('../expoCsvFiles', () => ({
  expoCsvFiles: {
    pick: async () => ({ uri: 'file:///cache/x.csv', name: mockFile.name, size: mockFile.text.length }),
    readText: async () => mockFile.text,
  },
}));

// eslint-disable-next-line import/first
import { db as mockedDb } from '@/db/client';
// eslint-disable-next-line import/first
import { router } from '@/services/router';

const db = mockedDb as AppDb;
let shopId = 0;
let other = 0;

beforeAll(() => {
  jest.useFakeTimers({ advanceTimers: true }); // the import waits a frame for its spinner (doImport)
  jest.setSystemTime(new Date(2026, 11, 2, 10, 0));
  shopId = createShop(db, { name: 'Willow & Wick', trackFrom: '2026-11-01' }).id;
  other = createShop(db, { name: 'Second shop', trackFrom: '2026-11-01' }).id;
  saveShopSelection(db, shopId);
  markTablesChanged(['shops', 'settings']);
  jest.advanceTimersByTime(20);
});
afterAll(() => jest.useRealTimers());
afterEach(async () => {
  await unmountAll();
  jest.clearAllMocks();
});

describe('S-14 import flow', () => {
  it('a wrong file → "This doesn\'t look like an Etsy Order Items CSV." + "Missing column: Item Name." + Choose another file', async () => {
    mockFile.text = read('willow-wick-orders-2026-11.csv');
    const r = await render(<ImportChooseScreen />);
    await press(r, 'Choose CSV file');
    const text = screenText(r);
    expect(text).toContain("This doesn't look like an Etsy Order Items CSV.");
    expect(text).toContain('Missing column: Item Name.');
    expect(text).toContain('Choose another file');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('a → b → c → d with the Order Items fixture into a shop with no listings', async () => {
    mockFile.text = read('willow-wick-order-items-2026-11.csv');
    const a = await render(<ImportChooseScreen />);
    let text = screenText(a);
    for (const s of ['Which file?', 'Order Items', 'Recommended', 'Orders', 'Deposits', 'Which shop?', 'How to download from Etsy', 'Guide: ']) expect(text).toContain(s);
    await press(a, 'Choose CSV file');
    expect(router.push).toHaveBeenCalledWith('/import/preview');

    const b = await render(<ImportPreviewScreen />);
    text = screenText(b);
    for (const s of ['Order Items · Nov 2026', 'EtsySoldOrderItems2026-11.csv · 21 rows', '16 new orders', "4 rows can't be read", 'Row 19: Currency is EUR — only USD shops are supported.', 'Buyer names and addresses are ignored and never saved.']) {
      expect(text).toContain(s);
    }
    await press(b, 'Continue');
    expect(router.push).toHaveBeenCalledWith('/import/match');

    const c = await render(<ImportMatchScreen />);
    text = screenText(c);
    expect(text).toContain("4 item names from the CSV aren't in Tallyshop yet.");
    expect(text).toContain('“Lavender Soy Candle 8 oz”');
    expect(text).toContain('Price from CSV: $24.00');
    expect(text).toContain('Needs unit cost and label cost');
    await press(c, 'Import');
    expect(router.replace).toHaveBeenCalledWith('/import/done');
    expect(listOrdersFull(db, { shopIds: [shopId] })).toHaveLength(16);
    expect(listListings(db, { shopIds: [shopId] }).every((l) => l.needsCost)).toBe(true);

    const d = await render(<ImportDoneScreen />);
    text = screenText(d);
    expect(text).toContain('Imported 16 orders and 4 new listings.');
    expect(text).toContain('4 listings need a unit cost and label cost');
    await press(d, 'Add costs');
    expect(router.dismissAll).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/listings?filter=needs_cost');
  });

  it('Orders fixture after it: 16 updated (refund info), no S-14c → straight to done', async () => {
    mockFile.text = read('willow-wick-orders-2026-11.csv');
    const a = await render(<ImportChooseScreen />);
    await press(a, 'Orders');
    await press(a, 'Choose CSV file');
    const b = await render(<ImportPreviewScreen />);
    expect(screenText(b)).toContain('16 orders updated (refund info)');
    await press(b, 'Continue');
    expect(router.replace).toHaveBeenCalledWith('/import/done');
    const d = await render(<ImportDoneScreen />);
    expect(screenText(d)).toContain('16 orders updated.');
  });

  it('Deposits fixture into the other shop chosen on S-14a', async () => {
    mockFile.text = read('willow-wick-deposits-2026-11.csv');
    const a = await render(<ImportChooseScreen />);
    await press(a, 'Deposits');
    await press(a, 'Second shop');
    await press(a, 'Choose CSV file');
    const b = await render(<ImportPreviewScreen />);
    expect(screenText(b)).toContain('2 new deposits');
    await press(b, 'Continue');
    const d = await render(<ImportDoneScreen />);
    expect(screenText(d)).toContain('Imported 2 deposits.');
    const { listDeposits } = jest.requireActual('@/db/repos/entries') as typeof import('@/db/repos/entries');
    expect(listDeposits(db, { shopIds: [other] })).toHaveLength(2);
  });

  it('All shops: no shop yet → "Choose CSV file" disabled until "Which shop?"', async () => {
    saveShopSelection(db, 'all');
    markTablesChanged(['settings']);
    jest.advanceTimersByTime(20);
    mockFile.text = read('willow-wick-deposits-2026-11.csv');
    const a = await render(<ImportChooseScreen />);
    await press(a, 'Deposits');
    await press(a, 'Choose CSV file');
    expect(router.push).not.toHaveBeenCalled();
    await press(a, 'Willow & Wick');
    await press(a, 'Choose CSV file');
    expect(router.push).toHaveBeenCalledWith('/import/preview');
    saveShopSelection(db, shopId);
    markTablesChanged(['settings']);
    jest.advanceTimersByTime(20);
  });

  it('preview / match / done opened without a session go back to S-14a', async () => {
    const { startImportSession } = jest.requireActual('../hooks') as typeof import('../hooks');
    startImportSession({ shopId });
    for (const S of [ImportPreviewScreen, ImportMatchScreen, ImportDoneScreen]) {
      const r = await render(<S />);
      expect(JSON.stringify(r.container.toJSON())).toContain('redirect:/import');
    }
  });
});

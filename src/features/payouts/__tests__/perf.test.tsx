/**
 * B-11 (S-17 first open with 5k / 20k orders): view-model + render cost in Jest (test-renderer). Jest is ~10× slower
 * than the phone's Hermes for number loops, so the numbers are for before / after comparison only; the guard is the
 * number of rows mounted, which is what blocked the JS thread on the device.
 * Measured (Jest, this PC) before the fix: 5k orders → 4,872 rows, view 394 ms + render 6,002 ms; 20k → 19,845 rows,
 * 1,179 ms + 24,774 ms. After: 20 rows, 5k 18 + 134 ms, 20k 24 + 83 ms.
 */
import { buildModel } from '@/engine';
import { perfData } from '@/engine/__fixtures__/perfData';

import { render, texts, unmountAll } from '../__fixtures__/render';
import { PayoutsBody } from '../components/PayoutsBody';
import { payoutsView, type ShopPayoutsView } from '../payoutsView';

jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb() };
});
jest.mock('lucide-react-native', () => {
  const stub = () => null;
  return new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? target[key as '__esModule'] : stub) });
});

afterEach(unmountAll);

const ms = (t0: number) => Math.round(performance.now() - t0);

describe.each([5000, 20000])('S-17 with %i orders', (n) => {
  const model = buildModel(perfData(n));

  it('view-model + first render stay bounded', async () => {
    let t0 = performance.now();
    const view = payoutsView(model, [1], { asOf: '2026-12-31', today: '2026-12-31' }) as ShopPayoutsView;
    const tView = ms(t0);
    t0 = performance.now();
    const r = await render(<PayoutsBody view={view} onOrderPress={() => {}} onDepositPress={() => {}} onShowMoreOrders={() => {}} />);
    const tRender = ms(t0);
    const rows = r.container.queryAll((i) => typeof i.props.accessibilityLabel === 'string' && i.props.accessibilityLabel.startsWith('Order ')).length;
    console.log(`[B-11] ${n} orders: notPaidOut ${view.notPaidOutCount}, rows mounted ${rows}, view ${tView} ms, render ${tRender} ms`);
    expect(view.notPaidOutCount).toBeGreaterThan(100);
    expect(rows).toBeLessThanOrEqual(20);
    expect(texts(r.container.toJSON())).toContain(`Show 50 more (of ${view.notPaidOutCount})`);
    // "Show more" builds 50 more rows, never the whole list.
    const more = payoutsView(model, [1], { asOf: '2026-12-31', ordersLimit: 70 }) as ShopPayoutsView;
    expect(more.notPaidOut).toHaveLength(70);
  });
});

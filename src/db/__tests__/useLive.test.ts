jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));

// eslint-disable-next-line import/first
import { markTablesChanged, stampOf, subscribe } from '../useLive';

describe('useLive change tracking', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('a burst of writes notifies each subscriber once, only for its tables, and bumps their stamp', () => {
    const orders = jest.fn();
    const deposits = jest.fn();
    const offOrders = subscribe(['orders', 'order_items'], orders);
    subscribe(['deposits'], deposits);
    const before = stampOf(['orders', 'order_items']);
    markTablesChanged(['orders']);
    markTablesChanged(['order_items', 'orders']);
    expect(orders).not.toHaveBeenCalled(); // coalesced until the next frame
    jest.advanceTimersByTime(20);
    expect(orders).toHaveBeenCalledTimes(1);
    expect(deposits).not.toHaveBeenCalled();
    expect(stampOf(['orders', 'order_items'])).not.toBe(before);
    offOrders();
    markTablesChanged(['orders']);
    jest.advanceTimersByTime(20);
    expect(orders).toHaveBeenCalledTimes(1);
  });
});

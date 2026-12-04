/** S-10 Orders list and S-12 Order detail on the §8 sample shops (product.md §5, §8.3, §8.5). */
import { getOrderFull, setRefund } from '@/db/repos/orders';
import { updateShop } from '@/db/repos/shops';

import {
  centsToInput,
  deleteConfirmTitle,
  deleteOrderWithUndo,
  emptyText,
  filterOrders,
  formatDay,
  formatFullDate,
  formatMonth,
  formatUsd,
  getOrderDetail,
  flattenGroups,
  groupByDay,
  isIsoDay,
  nowLocalIso,
  orderChips,
  buildOrderRows,
  orderResultsNewestFirst,
  ordersListView,
  ordersPage,
  parseMoneyInput,
  payoutStatusByOrder,
  removeRefundWithUndo,
  todayIso,
  type OrderRow,
} from '..';
import { NOV, sampleDb } from '../testing/sampleDb';

describe('format', () => {
  it('money as shown: "$52.21", "−$50.21", thousands', () => {
    expect([formatUsd(5221), formatUsd(-5021), formatUsd(123456), formatUsd(0), formatUsd(5)]).toEqual(['$52.21', '−$50.21', '$1,234.56', '$0.00', '$0.05']);
  });
  it('dates: "Nov 26", "Nov 11, 2026", "Nov 2026"; local today, no UTC shift', () => {
    expect([formatDay('2026-11-26'), formatFullDate('2026-11-11'), formatMonth('2026-11-30')]).toEqual(['Nov 26', 'Nov 11, 2026', 'Nov 2026']);
    const late = new Date(2026, 10, 30, 23, 59, 30);
    expect(todayIso(late)).toBe('2026-11-30');
    expect(nowLocalIso(late)).toBe('2026-11-30T23:59:30');
    expect([isIsoDay('2026-02-29'), isIsoDay('2028-02-29'), isIsoDay('2026-13-01'), isIsoDay('11/02/2026')]).toEqual([false, true, false, false]);
  });
  it('money typed in a field → cents; empty = null; junk / negative refused', () => {
    expect(parseMoneyInput('$1,234.56')).toEqual({ ok: true, cents: 123456 });
    expect(parseMoneyInput('12.5')).toEqual({ ok: true, cents: 1250 });
    expect(parseMoneyInput(' 7 ')).toEqual({ ok: true, cents: 700 });
    expect(parseMoneyInput('.5')).toEqual({ ok: true, cents: 50 });
    expect(parseMoneyInput('')).toEqual({ ok: true, cents: null });
    for (const bad of ['-5', '1.234', 'abc', '.', '1.2.3', '100000000']) expect(parseMoneyInput(bad)).toEqual({ ok: false });
    expect([centsToInput(1250), centsToInput(5), centsToInput(0)]).toEqual(['12.50', '0.05', '0.00']);
  });
});

describe('S-10 Orders', () => {
  const s = sampleDb();
  const model = s.model();
  const view = (shopIds: number[], filter: Parameters<typeof ordersListView>[1]['filter'] = 'all', query = '') =>
    ordersListView(model, { shopIds, period: NOV, filter, query });
  const ids = (rows: OrderRow[]) => rows.map((r) => r.etsyOrderId);

  it('newest first, grouped by day, with §8.3 revenue and profit before ads', () => {
    const v = view([s.ww]);
    expect(v.totalInPeriod).toBe(16);
    expect(ids(v.rows)).toEqual(['3416', '3415', '3414', '3413', '3412', '3411', '3410', '3409', '3408', '3407', '3406', '3405', '3404', '3403', '3402', '3401']);
    const r3416 = v.rows[0];
    expect([r3416.title, r3416.firstItem, r3416.moreItems, r3416.revenueCents, r3416.profitBeforeAdsCents]).toEqual(['#3416 · Nov 26', 'Cedar & Smoke Candle 12 oz', 0, 3400, 1135]);
    const r3406 = v.rows.find((r) => r.etsyOrderId === '3406')!;
    expect([r3406.firstItem, r3406.moreItems, r3406.revenueCents, r3406.profitBeforeAdsCents, r3406.labelEstimated]).toEqual(['Wax Melt Sampler', 1, 4099, 2136, false]);
    expect(v.groups[0]).toMatchObject({ date: '2026-11-26', label: 'Nov 26' });
    expect(v.groups).toHaveLength(16);
  });

  it('All shops: both shops, 22 orders; same-day orders keep a stable order', () => {
    const v = view([s.ww, s.sb]);
    expect(v.totalInPeriod).toBe(22);
    const nov3 = v.groups.find((g) => g.date === '2026-11-03')!;
    expect(nov3.rows.map((r) => [r.etsyOrderId, r.shopName])).toEqual([
      ['3402', 'Willow & Wick'],
      ['8801', 'Second Bloom Vintage'],
    ]);
  });

  it('chips: Offsite · Refunded $10.00 · est. label · Paid out / Partly / Held (FIFO §8.5)', () => {
    const rows = view([s.ww, s.sb]).rows;
    const chips = (id: string) => orderChips(rows.find((r) => r.etsyOrderId === id)!).map((c) => c.text);
    expect(chips('3408')).toEqual(['Offsite', 'Refunded $10.00', 'est. label', 'Paid out']);
    expect(chips('3406')).toEqual(['Paid out']);
    expect(chips('3415')).toEqual(['est. label', 'Partly paid out']);
    expect(chips('3416')).toEqual(['est. label', 'Held']);
    expect(chips('8806')).toEqual(['Refunded $48.00', 'est. label', 'Held']);
    const r3415 = rows.find((r) => r.etsyOrderId === '3415')!;
    expect([r3415.payoutPaidCents, r3415.payoutCents]).toEqual([1265, 2093]);
  });

  it('filters: Offsite Ads · Refunded · Estimated label · Held by Etsy', () => {
    expect(ids(view([s.ww], 'offsite').rows)).toEqual(['3411', '3408', '3402']);
    expect(ids(view([s.ww, s.sb], 'refunded').rows)).toEqual(['8806', '3408']);
    expect(ids(view([s.ww], 'estLabel').rows)).toHaveLength(15);
    expect(ids(view([s.ww, s.sb], 'held').rows)).toEqual(['3416', '8806', '3415', '8805']);
  });

  it('search by order number (with or without #, part of it) or listing name (any case)', () => {
    expect(ids(view([s.ww], 'all', '#3416').rows)).toEqual(['3416']);
    expect(ids(view([s.ww], 'all', '341').rows)).toHaveLength(7);
    expect(ids(view([s.ww], 'all', '  wax   MELT ').rows)).toEqual(['3412', '3406']);
    expect(ids(view([s.ww], 'offsite', 'cedar').rows)).toEqual(['3411', '3402']);
    expect(filterOrders(view([s.ww]).rows, 'all', 'pyrex')).toEqual([]);
  });

  it('empty states: no orders in the period, nothing for a search, nothing for a filter', () => {
    const dec = ordersListView(model, { shopIds: [s.ww], period: { from: '2026-12-01', to: '2026-12-31' }, filter: 'all', query: '' });
    expect(dec.totalInPeriod).toBe(0);
    expect(emptyText({ periodLabel: 'Dec 2026', filter: 'all', query: '', totalInPeriod: 0 })).toBe('No orders in Dec 2026');
    expect(emptyText({ periodLabel: 'Nov 2026', filter: 'all', query: 'zzz', totalInPeriod: 16 })).toBe('No orders match “zzz”.');
    expect(emptyText({ periodLabel: 'Nov 2026', filter: 'refunded', query: '', totalInPeriod: 16 })).toBe('No orders match this filter.');
    expect(groupByDay([])).toEqual([]);
  });

  it('orders before "Track payouts from" have no payout chip', () => {
    const db2 = sampleDb();
    updateShop(db2.db, db2.ww, { trackFrom: '2026-11-15' });
    const rows = ordersListView(db2.model([db2.ww]), { shopIds: [db2.ww], period: NOV, filter: 'all', query: '' }).rows;
    expect(rows.find((r) => r.etsyOrderId === '3401')!.payout).toBeNull();
    expect(rows.find((r) => r.etsyOrderId === '3416')!.payout).not.toBeNull();
  });
});

describe('S-12 Order detail', () => {
  it('3408: heading, chips, items, money table with est. / from Etsy, refund and credits (§8.3)', () => {
    const s = sampleDb();
    const d = getOrderDetail(s.db, s.model(), s.orderId('3408'))!;
    expect(d.heading).toBe('#3408 · Nov 11, 2026');
    expect(d.shopName).toBe('Willow & Wick');
    expect(d.source).toBe('Added by you');
    expect(d.chips.map((c) => c.text)).toEqual(['Offsite', 'Refunded $10.00', 'Paid out']);
    expect(d.items).toEqual([
      expect.objectContaining({ listingName: 'Custom Name Candle', variationName: 'Large 16 oz', qty: 1, qtyPrice: '1 × $52.00', discount: null }),
    ]);
    expect(d.money.map((m) => [m.key, m.cents, m.note ?? ''])).toEqual([
      ['revenue', 5200, ''],
      ['salesTax', 364, 'not yours'],
      ['transaction', 338, ''],
      ['processing', 192, 'est.'],
      ['renewal', 20, ''],
      ['offsite', 780, ''],
      ['label', 610, 'est.'],
      ['unitCost', 1200, ''],
      ['refund', -1000, ''],
      ['feeCredits', 252, ''],
      ['profitBeforeAds', 1312, ''],
      ['estimatedPayout', 3260, ''],
    ]);
    expect(d.refundActions).toEqual(['editRefund', 'removeRefund']);
  });

  it('order without refund: "Refund" action, no refund rows, no Offsite row', () => {
    const s = sampleDb();
    const d = getOrderDetail(s.db, s.model(), s.orderId('3409'))!;
    expect(d.refundActions).toEqual(['refund']);
    expect(d.money.map((m) => m.key)).not.toContain('refund');
    expect(d.money.map((m) => m.key)).not.toContain('offsite');
    expect(d.money.find((m) => m.key === 'profitBeforeAds')!.cents).toBe(828);
  });

  it('delete → gone from the list → Undo puts the same order back (items + refund)', () => {
    const s = sampleDb();
    const id = s.orderId('3408');
    const before = getOrderFull(s.db, id);
    expect(deleteConfirmTitle('3408')).toBe('Delete order #3408?');
    const u = deleteOrderWithUndo(s.db, id)!;
    expect(getOrderFull(s.db, id)).toBeUndefined();
    expect(getOrderDetail(s.db, s.model(), id)).toBeUndefined();
    expect(ordersListView(s.model(), { shopIds: [s.ww], period: NOV, filter: 'all', query: '' }).totalInPeriod).toBe(15);
    u.undo();
    u.undo(); // a second tap does nothing
    expect(getOrderFull(s.db, id)).toEqual(before);
    expect(deleteOrderWithUndo(s.db, 999999)).toBeUndefined();
  });

  it('remove refund → Undo restores it', () => {
    const s = sampleDb();
    const id = s.orderId('8806');
    const r = getOrderFull(s.db, id)!.refund!;
    const u = removeRefundWithUndo(s.db, id)!;
    expect(getOrderFull(s.db, id)!.refund).toBeNull();
    expect(getOrderDetail(s.db, s.model(), id)!.money.find((m) => m.key === 'profitBeforeAds')!.cents).toBe(4800 - 312 - 179 - 20 - 1150 - 1200);
    u.undo();
    expect(getOrderFull(s.db, id)!.refund).toMatchObject({ full: true, amountCents: r.amountCents, restockable: true, refundDate: r.refundDate });
    expect(getOrderDetail(s.db, s.model(), id)!.money.find((m) => m.key === 'profitBeforeAds')!.cents).toBe(-1170);
    expect(removeRefundWithUndo(s.db, s.orderId('3401'))).toBeUndefined();
  });

  it('partial refund saved again replaces the old one (one per order)', () => {
    const s = sampleDb();
    const id = s.orderId('3408');
    setRefund(s.db, id, { refundDate: '2026-11-20', full: false, amountCents: 2000 });
    expect(getOrderDetail(s.db, s.model(), id)!.chips.map((c) => c.text)).toContain('Refunded $20.00');
  });
});

describe('B-19: S-10 list items', () => {
  it('flattenGroups: a day heading, then its orders with first / last for the card corners', () => {
    const row = (orderId: number, orderDate: string) => ({ orderId, orderDate }) as OrderRow;
    const groups = groupByDay([row(3, '2026-11-26'), row(2, '2026-11-26'), row(1, '2026-11-24')]);
    expect(flattenGroups(groups).map((i) => (i.kind === 'day' ? i.label : `${i.row.orderId}${i.first ? 'F' : ''}${i.last ? 'L' : ''}`))).toEqual([
      'Nov 26',
      '3F',
      '2L',
      'Nov 24',
      '1FL',
    ]);
  });
});

describe('S-10 pages (r7: rows are built for the page on screen only)', () => {
  const s = sampleDb();
  const model = s.model();
  const both = [s.ww, s.sb];
  const results = orderResultsNewestFirst(model, both, NOV);
  const payouts = payoutStatusByOrder(model, both);

  it('the newest-first walk is the old sort: date desc, shop, order number desc (shops merged)', () => {
    const rows = buildOrderRows(model, both, NOV);
    expect(rows.map((r) => r.orderId)).toEqual(results.map((r) => Number(r.order.id)));
    const sorted = [...results].sort((a, b) =>
      a.order.orderDate !== b.order.orderDate ? (a.order.orderDate < b.order.orderDate ? 1 : -1) : Number(a.shopId) - Number(b.shopId) || Number(b.order.id) - Number(a.order.id),
    );
    expect(results.map((r) => r.order.id)).toEqual(sorted.map((r) => r.order.id));
  });

  it('a page = the first `limit` matches; hasMore says whether the next page has any', () => {
    const all = ordersPage(model, { filter: 'all', query: '', limit: 1000 }, results, payouts);
    expect(all.rows).toHaveLength(22);
    expect(all.hasMore).toBe(false);
    const first = ordersPage(model, { filter: 'all', query: '', limit: 5 }, results, payouts);
    expect([first.rows.length, first.hasMore, first.totalInPeriod]).toEqual([5, true, 22]);
    expect(first.rows.map((r) => r.orderId)).toEqual(all.rows.slice(0, 5).map((r) => r.orderId));
    expect(ordersPage(model, { filter: 'all', query: '', limit: 22 }, results, payouts).hasMore).toBe(false);
  });

  it('filter + search + listing on the results give what filtering the rows gives', () => {
    const rows = buildOrderRows(model, both, NOV);
    const listingId = rows.find((r) => r.listingIds.length > 0)!.listingIds[0];
    for (const filter of ['all', 'offsite', 'refunded', 'estLabel', 'held'] as const) {
      for (const query of ['', 'cedar', '  CEDAR  smoke', '3406', '#34', 'zzz', '88']) {
        for (const listing of [null, listingId]) {
          const base = listing ? rows.filter((r) => r.listingIds.includes(listing)) : rows;
          const want = filterOrders(base, filter, query).map((r) => r.orderId);
          const got = ordersPage(model, { filter, query, listingId: listing, limit: Infinity }, results, payouts).rows.map((r) => r.orderId);
          expect({ filter, query, listing, got }).toEqual({ filter, query, listing, got: want });
        }
      }
    }
  });
});

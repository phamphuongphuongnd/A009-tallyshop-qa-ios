/**
 * S-10 Orders (product.md §5): orders of the chosen shops in the period, newest first, grouped by day; search by order
 * number or listing name; filter chips; row chips "Offsite" · "Refunded $10.00" · "est. label" · "Paid out" / "Held".
 * Pure: takes the engine model (all orders of `shopIds`), returns plain rows. Shop and period come from the caller.
 */
import { normalizeName } from '@/csv';
import { payoutsForShop, sliceByDate, type EngineModel, type Id, type OrderResult, type PayoutStatus, type Period } from '@/engine';
import { t } from '@/i18n';

import { formatDay, formatUsd } from './format';

export type OrderFilter = 'all' | 'offsite' | 'refunded' | 'estLabel' | 'held';
export const ORDER_FILTERS: readonly OrderFilter[] = ['all', 'offsite', 'refunded', 'estLabel', 'held'];

export interface OrderRow {
  orderId: number;
  shopId: number;
  shopName: string;
  etsyOrderId: string | null;
  orderDate: string;
  /** "#3416 · Nov 26" */
  title: string;
  /** First item's listing ("Cedar & Smoke Candle 12 oz"), + "and 1 more". */
  firstItem: string;
  moreItems: number;
  /** Every listing name of the order, for search. */
  listingNames: string[];
  listingIds: number[];
  revenueCents: number;
  profitBeforeAdsCents: number;
  offsite: boolean;
  /** Σ refunded (0 = no refund). */
  refundedCents: number;
  labelEstimated: boolean;
  costMissing: boolean;
  /** FIFO payout status (§3.7); null = the order is before "Track payouts from". */
  payout: PayoutStatus | null;
  payoutPaidCents: number;
  payoutCents: number;
}

export interface OrderChip {
  key: 'offsite' | 'refunded' | 'estLabel' | 'paidOut' | 'partly' | 'held' | 'needsCost';
  text: string;
}

export interface OrderDayGroup {
  date: string;
  /** "Nov 26" */
  label: string;
  rows: OrderRow[];
}

/** FIFO status of every tracked order of the shops (all time, like the Payouts tab). */
export function payoutStatusByOrder(model: EngineModel, shopIds: readonly Id[]) {
  const map = new Map<Id, { status: PayoutStatus; paid: number; payout: number }>();
  for (const id of shopIds) {
    for (const o of payoutsForShop(model, id).orders) map.set(o.orderId, { status: o.status, paid: o.paidCents, payout: o.payoutCents });
  }
  return map;
}

export function orderTitle(etsyOrderId: string | null | undefined, date: string): string {
  return etsyOrderId ? t('orders:s10.rowTitle', { number: etsyOrderId, date: formatDay(date) }) : t('orders:s10.rowTitleNoNumber', { date: formatDay(date) });
}

function rowOf(model: EngineModel, r: OrderResult, payouts: ReturnType<typeof payoutStatusByOrder>): OrderRow {
  const names = r.items.map((it) => model.listingById.get(it.listingId)?.name ?? t('orders:s10.unknownListing'));
  const p = payouts.get(r.order.id);
  // "Custom Name Candle · Large 16 oz", "Wax Melt Sampler × 2" (mockup S-10).
  const first = r.items[0];
  const variation = first && first.variationId !== null ? model.variationById.get(first.variationId)?.name : undefined;
  const firstItem = first ? `${names[0]}${variation ? ` · ${variation}` : ''}${first.qty > 1 ? ` × ${first.qty}` : ''}` : '';
  return {
    orderId: Number(r.order.id),
    shopId: Number(r.shopId),
    shopName: model.shopById.get(r.shopId)?.name ?? '',
    etsyOrderId: r.order.etsyOrderId ?? null,
    orderDate: r.order.orderDate,
    title: orderTitle(r.order.etsyOrderId, r.order.orderDate),
    firstItem,
    moreItems: Math.max(0, names.length - 1),
    listingNames: names,
    listingIds: r.items.map((it) => Number(it.listingId)),
    revenueCents: r.revenue,
    profitBeforeAdsCents: r.profitBeforeAds,
    offsite: r.order.offsite,
    refundedCents: r.refundAmount,
    labelEstimated: r.labelEstimated,
    costMissing: r.costMissing,
    payout: p ? p.status : null,
    payoutPaidCents: p ? p.paid : 0,
    payoutCents: p ? p.payout : r.estimatedPayout,
  };
}

/** Orders of the shops dated in the period, newest first (same day: higher order number first). */
export function buildOrderRows(model: EngineModel, shopIds: readonly Id[], period: Period): OrderRow[] {
  const payouts = payoutStatusByOrder(model, shopIds);
  const rows: OrderRow[] = [];
  for (const id of shopIds) for (const r of sliceByDate(model.ordersByShop.get(id) ?? [], period)) rows.push(rowOf(model, r, payouts));
  // The engine sorts oldest first (date, then order number); reverse that, shops merged.
  const rank = new Map<number, number>();
  for (const id of shopIds) (model.ordersByShop.get(id) ?? []).forEach((r, i) => rank.set(Number(r.order.id), i));
  return rows.sort((a, b) => {
    if (a.orderDate !== b.orderDate) return a.orderDate < b.orderDate ? 1 : -1;
    if (a.shopId !== b.shopId) return a.shopId - b.shopId;
    return (rank.get(b.orderId) ?? 0) - (rank.get(a.orderId) ?? 0);
  });
}

export function matchesFilter(row: OrderRow, filter: OrderFilter): boolean {
  switch (filter) {
    case 'offsite':
      return row.offsite;
    case 'refunded':
      return row.refundedCents > 0;
    case 'estLabel':
      return row.labelEstimated;
    case 'held':
      return row.payout === 'held' || row.payout === 'partly';
    default:
      return true;
  }
}

/** Search: order number ("3416", "#3416", part of it) or listing name (case and extra spaces ignored). */
export function matchesQuery(row: OrderRow, query: string): boolean {
  const q = normalizeName(query);
  if (q === '') return true;
  const digits = q.replace(/^#/, '');
  if (/^\d+$/.test(digits) && row.etsyOrderId?.includes(digits)) return true;
  return row.listingNames.some((n) => normalizeName(n).includes(q));
}

export function filterOrders(rows: readonly OrderRow[], filter: OrderFilter, query: string): OrderRow[] {
  return rows.filter((r) => matchesFilter(r, filter) && matchesQuery(r, query));
}

/** Rows (already newest first) grouped by day. */
export function groupByDay(rows: readonly OrderRow[]): OrderDayGroup[] {
  const out: OrderDayGroup[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.date === r.orderDate) last.rows.push(r);
    else out.push({ date: r.orderDate, label: formatDay(r.orderDate), rows: [r] });
  }
  return out;
}

/** Row chips, always icon + text on screen (§5.0). */
export function orderChips(row: OrderRow): OrderChip[] {
  const chips: OrderChip[] = [];
  if (row.offsite) chips.push({ key: 'offsite', text: t('orders:s10.chips.offsite') });
  if (row.refundedCents > 0) chips.push({ key: 'refunded', text: t('orders:s10.chips.refunded', { amount: formatUsd(row.refundedCents) }) });
  if (row.labelEstimated) chips.push({ key: 'estLabel', text: t('orders:s10.chips.estLabel') });
  if (row.costMissing) chips.push({ key: 'needsCost', text: t('orders:s10.chips.needsCost') });
  if (row.payout) chips.push({ key: row.payout, text: t(`orders:s10.chips.${row.payout}`) });
  return chips;
}

/** Empty state text: "No orders in Nov 2026" (period label from the caller), or why a filter / search shows nothing. */
export function emptyText(o: { periodLabel: string; filter: OrderFilter; query: string; totalInPeriod: number }): string {
  if (o.totalInPeriod === 0) return t('orders:s10.empty', { period: o.periodLabel });
  if (o.query.trim() !== '') return t('orders:s10.emptySearch', { query: o.query.trim() });
  return t('orders:s10.emptyFilter');
}

export interface OrdersListView {
  /** Orders in the period before filter / search (0 → the "No orders in …" empty state with [Import CSV] [Add order]). */
  totalInPeriod: number;
  rows: OrderRow[];
  groups: OrderDayGroup[];
}

/** Route filter (src/routes.ts) → list filter. */
export function filterFromRoute(f: string | string[] | undefined): OrderFilter {
  const v = Array.isArray(f) ? f[0] : f;
  return v === 'estimated_label' ? 'estLabel' : v === 'offsite' || v === 'refunded' || v === 'held' ? v : 'all';
}

export function ordersListView(
  model: EngineModel,
  o: { shopIds: readonly Id[]; period: Period; filter: OrderFilter; query: string; listingId?: number | null },
): OrdersListView {
  let all = buildOrderRows(model, o.shopIds, o.period);
  // S-07 "See all" → the orders of one listing.
  if (o.listingId) all = all.filter((r) => r.listingIds.includes(o.listingId as number));
  const rows = filterOrders(all, o.filter, o.query);
  return { totalInPeriod: all.length, rows, groups: groupByDay(rows) };
}

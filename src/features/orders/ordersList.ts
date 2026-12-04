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
  /** The same names normalised once (search runs on every keystroke). */
  searchNames: string[];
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

const NUM = '';
const DAY = '';

/**
 * `orderTitle` for thousands of rows (B-19): i18next once per template, then plain string replaces — `t()` per row was
 * ~75 % of building S-10 for a year of 5,000 orders.
 */
function titleMaker() {
  const withNumber = t('orders:s10.rowTitle', { number: NUM, date: DAY });
  const noNumber = t('orders:s10.rowTitleNoNumber', { date: DAY });
  return (etsyOrderId: string | null | undefined, date: string) =>
    etsyOrderId ? withNumber.replace(NUM, etsyOrderId).replace(DAY, formatDay(date)) : noNumber.replace(DAY, formatDay(date));
}

type TitleOf = ReturnType<typeof titleMaker>;

function rowOf(model: EngineModel, r: OrderResult, payouts: ReturnType<typeof payoutStatusByOrder>, titleOf: TitleOf = orderTitle): OrderRow {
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
    title: titleOf(r.order.etsyOrderId, r.order.orderDate),
    firstItem,
    moreItems: Math.max(0, names.length - 1),
    listingNames: names,
    searchNames: names.map(normalizeName),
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

/**
 * Orders of the shops dated in the period, newest first (same day: higher order number first), as engine results — no
 * rows built (r7: building a row for each of 20,000 orders took ~0.5 s on the A13; the screen needs a screenful).
 * The engine keeps each shop oldest first, so this is a reverse walk (shops merged by date, then shop id).
 */
export function orderResultsNewestFirst(model: EngineModel, shopIds: readonly Id[], period: Period): OrderResult[] {
  const lists = shopIds
    .map((id) => {
      const s = sliceByDate(model.ordersByShop.get(id) ?? [], period);
      return { id: Number(id), s, i: s.length - 1 };
    })
    .filter((l) => l.s.length > 0);
  const out: OrderResult[] = [];
  if (lists.length === 1) {
    const { s } = lists[0];
    for (let i = s.length - 1; i >= 0; i--) out.push(s[i]);
    return out;
  }
  for (;;) {
    let best: (typeof lists)[number] | null = null;
    let bestDate = '';
    for (const l of lists) {
      if (l.i < 0) continue;
      const d = l.s[l.i].order.orderDate;
      if (best === null || d > bestDate || (d === bestDate && l.id < best.id)) {
        best = l;
        bestDate = d;
      }
    }
    if (best === null) return out;
    out.push(best.s[best.i--]);
  }
}

/** Rows for every order of the period (tests, bench; the screen builds rows for the page on screen only). */
export function buildOrderRows(model: EngineModel, shopIds: readonly Id[], period: Period): OrderRow[] {
  const payouts = payoutStatusByOrder(model, shopIds);
  const titleOf = titleMaker();
  return orderResultsNewestFirst(model, shopIds, period).map((r) => rowOf(model, r, payouts, titleOf));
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
  return row.searchNames.some((n) => n.includes(q));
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

/** S-10 list item: a day heading or one order of that day's card (`first` / `last` round the card's corners). */
export type OrderListItem = { kind: 'day'; key: string; label: string } | { kind: 'order'; key: string; row: OrderRow; first: boolean; last: boolean };

/**
 * Day groups as one flat list (B-19): FlatList then mounts only the first screenful of orders, not the first 10 days
 * with every order in them (a busy shop: 10–20 orders a day → 150+ rows built on opening the tab).
 */
export function flattenGroups(groups: readonly OrderDayGroup[]): OrderListItem[] {
  const out: OrderListItem[] = [];
  for (const g of groups) {
    out.push({ kind: 'day', key: `d${g.date}`, label: g.label });
    g.rows.forEach((row, i) => out.push({ kind: 'order', key: `o${row.orderId}`, row, first: i === 0, last: i === g.rows.length - 1 }));
  }
  return out;
}

type PayoutMap = ReturnType<typeof payoutStatusByOrder>;

/** Listing names normalised once per model (search compares them on every keystroke). */
const normalizedNames = new WeakMap<EngineModel, Map<Id, string>>();
function searchName(model: EngineModel, listingId: Id): string {
  let m = normalizedNames.get(model);
  if (!m) normalizedNames.set(model, (m = new Map()));
  let n = m.get(listingId);
  if (n === undefined) m.set(listingId, (n = normalizeName(model.listingById.get(listingId)?.name ?? t('orders:s10.unknownListing'))));
  return n;
}

/** `matchesFilter` + `matchesQuery` + the listing filter on the engine result, before any row exists. */
function resultMatcher(
  model: EngineModel,
  o: { filter: OrderFilter; query: string; listingId?: number | null },
  payouts: PayoutMap,
): ((r: OrderResult) => boolean) | null {
  const q = normalizeName(o.query);
  const digits = q.replace(/^#/, '');
  const numeric = /^\d+$/.test(digits);
  const { filter, listingId } = o;
  if (filter === 'all' && q === '' && !listingId) return null;
  return (r) => {
    if (listingId && !r.items.some((it) => Number(it.listingId) === listingId)) return false;
    switch (filter) {
      case 'offsite':
        if (!r.order.offsite) return false;
        break;
      case 'refunded':
        if (!(r.refundAmount > 0)) return false;
        break;
      case 'estLabel':
        if (!r.labelEstimated) return false;
        break;
      case 'held': {
        const s = payouts.get(r.order.id)?.status;
        if (s !== 'held' && s !== 'partly') return false;
        break;
      }
    }
    if (q === '') return true;
    if (numeric && r.order.etsyOrderId?.includes(digits)) return true;
    return r.items.some((it) => searchName(model, it.listingId).includes(q));
  };
}

export interface OrdersPage {
  /** Orders in the period before filter / search (0 → the "No orders in …" empty state with [Import CSV] [Add order]). */
  totalInPeriod: number;
  /** The first `limit` orders that match, newest first. */
  rows: OrderRow[];
  /** More matching orders after `rows` (the list asks for the next page at its end). */
  hasMore: boolean;
  groups: OrderDayGroup[];
  /** `groups` flattened for the FlatList. */
  items: OrderListItem[];
}

/** Route filter (src/routes.ts) → list filter. */
export function filterFromRoute(f: string | string[] | undefined): OrderFilter {
  const v = Array.isArray(f) ? f[0] : f;
  return v === 'estimated_label' ? 'estLabel' : v === 'offsite' || v === 'refunded' || v === 'held' ? v : 'all';
}

/**
 * One page of S-10 (r7): walks the newest-first results, keeps the first `limit` that pass the filter / search, and
 * builds rows only for those. `results` = `orderResultsNewestFirst(...)` and `payouts` = `payoutStatusByOrder(...)`,
 * both kept per model by the screen (period / filter / search changes don't recompute them).
 */
export function ordersPage(
  model: EngineModel,
  o: { filter: OrderFilter; query: string; listingId?: number | null; limit: number },
  results: readonly OrderResult[],
  payouts: PayoutMap,
): OrdersPage {
  const match = resultMatcher(model, o, payouts);
  const hits: OrderResult[] = [];
  let hasMore = false;
  for (const r of results) {
    if (match && !match(r)) continue;
    if (hits.length >= o.limit) {
      hasMore = true;
      break;
    }
    hits.push(r);
  }
  const titleOf = titleMaker();
  const rows = hits.map((r) => rowOf(model, r, payouts, titleOf));
  const groups = groupByDay(rows);
  return { totalInPeriod: results.length, rows, hasMore, groups, items: flattenGroups(groups) };
}

/** Every matching order (tests): `ordersPage` without a limit. */
export function ordersListView(
  model: EngineModel,
  o: { shopIds: readonly Id[]; period: Period; filter: OrderFilter; query: string; listingId?: number | null },
): OrdersPage {
  return ordersPage(model, { ...o, limit: Infinity }, orderResultsNewestFirst(model, o.shopIds, o.period), payoutStatusByOrder(model, o.shopIds));
}

/**
 * EngineModel: EngineData indexed once and every Order computed once (all dates). Period views
 * (listings, shop, reports) and Payouts read from it. Rebuild when data changes (< 100 ms for 5,000 orders).
 */
import { pickFeeSchedule, sortSchedules } from './feeSchedule';
import { computeOrder, type OrderContext, type OrderResult } from './order';
import type {
  AdEntry,
  Deposit,
  EngineData,
  FeeSchedule,
  Id,
  Listing,
  Order,
  OrderItem,
  Overhead,
  Period,
  Refund,
  Shop,
  Variation,
} from './types';
import { buildUnitCostLookup, type UnitCostLookup } from './unitCost';

export interface EngineModel {
  data: EngineData;
  shopById: Map<Id, Shop>;
  listingById: Map<Id, Listing>;
  variationById: Map<Id, Variation>;
  /** Listings of each shop, in the order given (sort order); ties in splits go to the earlier one. */
  listingsByShop: Map<Id, Listing[]>;
  schedulesByShop: Map<Id, FeeSchedule[]>;
  orderById: Map<Id, Order>;
  /** Computed Orders of each shop, sorted by date then Etsy order number. */
  ordersByShop: Map<Id, OrderResult[]>;
  orderResultById: Map<Id, OrderResult>;
  adEntriesByShop: Map<Id, AdEntry[]>;
  overheadsByShop: Map<Id, Overhead[]>;
  depositsByShop: Map<Id, Deposit[]>;
  itemsByOrder: Map<Id, OrderItem[]>;
  refundsByOrder: Map<Id, Refund[]>;
  unitCosts: UnitCostLookup;
  /** Results that depend only on the (immutable) model, e.g. listing revenue per ad-entry range. */
  memo: Map<string, unknown>;
}

function groupBy<T>(rows: readonly T[], key: (r: T) => Id): Map<Id, T[]> {
  const m = new Map<Id, T[]>();
  for (const r of rows) {
    const k = key(r);
    const arr = m.get(k);
    if (arr) arr.push(r);
    else m.set(k, [r]);
  }
  return m;
}

/** Oldest first; same day by Etsy order number (numeric when both are numbers), then id. */
export function compareOrders(a: Order, b: Order): number {
  if (a.orderDate !== b.orderDate) return a.orderDate < b.orderDate ? -1 : 1;
  const na = a.etsyOrderId ?? '';
  const nb = b.etsyOrderId ?? '';
  if (na !== nb) {
    const x = Number(na);
    const y = Number(nb);
    if (na !== '' && nb !== '' && Number.isFinite(x) && Number.isFinite(y)) return x - y;
    return na < nb ? -1 : 1;
  }
  const ia = String(a.id);
  const ib = String(b.id);
  return ia < ib ? -1 : ia > ib ? 1 : 0;
}

/** Index of the first order dated on or after `from` in a date-sorted list (binary search). */
export function firstOnOrAfter(sorted: readonly OrderResult[], from: string): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].order.orderDate < from) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Orders dated in the period from a date-sorted list (binary search, oldest first). */
export function sliceByDate(sorted: readonly OrderResult[], period: Period): OrderResult[] {
  const lo = firstOnOrAfter(sorted, period.from);
  const out: OrderResult[] = [];
  for (let i = lo; i < sorted.length && sorted[i].order.orderDate <= period.to; i++) out.push(sorted[i]);
  return out;
}

/** YYYYMMDD as a number for "YYYY-MM-DD" (same order as the text), NaN otherwise. */
function dateKey(d: string): number {
  if (d.length !== 10 || d.charCodeAt(4) !== 45 || d.charCodeAt(7) !== 45) return NaN;
  let k = 0;
  for (let i = 0; i < 10; i++) {
    if (i === 4 || i === 7) continue;
    const c = d.charCodeAt(i) - 48;
    if (c < 0 || c > 9) return NaN;
    k = k * 10 + c;
  }
  return k;
}

/** Number(s) when finite, NaN otherwise — plain digit strings (the usual Etsy order number) without Number(). */
function orderNumberKey(s: string): number {
  if (s === '') return NaN;
  const len = s.length;
  if (len <= 15) {
    let k = 0;
    let i = 0;
    for (; i < len; i++) {
      const c = s.charCodeAt(i) - 48;
      if (c < 0 || c > 9) break;
      k = k * 10 + c;
    }
    if (i === len) return k;
  }
  const x = Number(s);
  return Number.isFinite(x) ? x : NaN;
}

/**
 * Same order as compareOrders, with every key computed once per order and the sort run on an index array over
 * plain number arrays (no per-comparison Number() / String() or date-string compares).
 */
function sortOrders(orders: readonly Order[]): Order[] {
  const n = orders.length;
  const day = new Float64Array(n);
  const num = new Float64Array(n);
  const str: string[] = new Array(n);
  const ids: string[] = new Array(n);
  const idx: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const o = orders[i];
    day[i] = dateKey(o.orderDate);
    const s = o.etsyOrderId ?? '';
    str[i] = s;
    num[i] = orderNumberKey(s);
    ids[i] = typeof o.id === 'string' ? o.id : String(o.id);
    idx[i] = i;
  }
  // Same-day tie-break of compareOrders: Etsy order number (numeric when both are), then id.
  const sameDay = (a: number, b: number): number => {
    const sa = str[a];
    const sb = str[b];
    if (sa !== sb) {
      const xa = num[a];
      const xb = num[b];
      // NaN = empty or not a number: compare as text (exactly like compareOrders).
      if (xa === xa && xb === xb) return xa - xb;
      return sa < sb ? -1 : 1;
    }
    const ia = ids[a];
    const ib = ids[b];
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  };
  let allDays = true;
  for (let i = 0; i < n; i++) {
    if (day[i] !== day[i]) {
      allDays = false;
      break;
    }
  }
  if (allDays) {
    // Perf (r7: arrayPrototypeSort 44 ms at 20k orders): bucket by day (a few hundred / thousand distinct days), sort the
    // day keys, then only the orders of one day against each other. Same order as the full comparator sort.
    const buckets = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const b = buckets.get(day[i]);
      if (b) b.push(i);
      else buckets.set(day[i], [i]);
    }
    const days = [...buckets.keys()].sort((x, y) => x - y);
    let k = 0;
    for (const d of days) {
      const b = buckets.get(d) as number[];
      if (b.length > 1) b.sort(sameDay);
      for (let j = 0; j < b.length; j++) idx[k++] = b[j];
    }
  } else {
    idx.sort((a, b) => {
      const da = day[a];
      const db = day[b];
      if (da !== db) {
        // NaN = not a "YYYY-MM-DD" string: fall back to the text compare compareOrders uses.
        if (da === da && db === db) return da - db;
        const ta = orders[a].orderDate;
        const tb = orders[b].orderDate;
        if (ta !== tb) return ta < tb ? -1 : 1;
      }
      return sameDay(a, b);
    });
  }
  const out: Order[] = new Array(n);
  for (let i = 0; i < n; i++) out[i] = orders[idx[i]];
  return out;
}

const NO_REFUNDS: readonly Refund[] = [];
const NO_ITEMS: readonly OrderItem[] = [];

export function buildModel(data: EngineData): EngineModel {
  const shopById = new Map(data.shops.map((s) => [s.id, s] as const));
  const listingById = new Map(data.listings.map((l) => [l.id, l] as const));
  const variationById = new Map(data.variations.map((v) => [v.id, v] as const));
  const listingsByShop = groupBy(data.listings, (l) => l.shopId);
  const schedulesByShop = new Map<Id, FeeSchedule[]>();
  for (const [k, v] of groupBy(data.feeSchedules, (f) => f.shopId)) schedulesByShop.set(k, sortSchedules(v));
  // Items: the biggest table (≈ 2 per order) — grouped with a plain loop.
  const itemsByOrder = new Map<Id, OrderItem[]>();
  for (const it of data.orderItems) {
    const arr = itemsByOrder.get(it.orderId);
    if (arr) arr.push(it);
    else itemsByOrder.set(it.orderId, [it]);
  }
  const refundsByOrder = groupBy<Refund>(data.refunds, (r) => r.orderId);
  for (const arr of refundsByOrder.values()) if (arr.length > 1) arr.sort((a, b) => (a.refundDate < b.refundDate ? -1 : a.refundDate > b.refundDate ? 1 : 0));
  const unitCosts = buildUnitCostLookup(data.unitCosts);

  const orderById = new Map<Id, Order>();
  const orderResultById = new Map<Id, OrderResult>();
  const ordersByShop = new Map<Id, OrderResult[]>();
  const sortedOrders = sortOrders(data.orders);
  // One context object reused for every order (computeOrder reads it, never keeps it).
  const ctx: OrderContext = { shop: undefined, schedule: undefined, listingById, unitCosts };
  let shopId: Id | undefined;
  let shopSchedules: FeeSchedule[] = [];
  let shopArr: OrderResult[] = [];
  for (const o of sortedOrders) {
    orderById.set(o.id, o);
    if (o.shopId !== shopId) {
      shopId = o.shopId;
      ctx.shop = shopById.get(shopId);
      shopSchedules = schedulesByShop.get(shopId) ?? [];
      let arr = ordersByShop.get(shopId);
      if (!arr) {
        arr = [];
        ordersByShop.set(shopId, arr);
      }
      shopArr = arr;
    }
    ctx.schedule = pickFeeSchedule(shopSchedules, o.orderDate);
    const res = computeOrder(o, itemsByOrder.get(o.id) ?? NO_ITEMS, refundsByOrder.get(o.id) ?? NO_REFUNDS, ctx);
    orderResultById.set(o.id, res);
    shopArr.push(res);
  }

  return {
    data,
    shopById,
    listingById,
    variationById,
    listingsByShop,
    schedulesByShop,
    orderById,
    ordersByShop,
    orderResultById,
    adEntriesByShop: groupBy(data.adEntries, (a) => a.shopId),
    overheadsByShop: groupBy(data.overheads, (o) => o.shopId),
    depositsByShop: groupBy(data.deposits, (d) => d.shopId),
    itemsByOrder,
    refundsByOrder,
    unitCosts,
    memo: new Map(),
  };
}

/** Compute an Order that is not (or not yet) in the data — S-11 editor preview, S-13 refund preview. */
export function computeOrderDraft(
  model: EngineModel,
  order: Order,
  items: readonly OrderItem[],
  refunds: readonly Refund[],
): OrderResult {
  return computeOrder(order, items, refunds, {
    shop: model.shopById.get(order.shopId),
    schedule: pickFeeSchedule(model.schedulesByShop.get(order.shopId) ?? [], order.orderDate),
    listingById: model.listingById,
    unitCosts: model.unitCosts,
  });
}

export interface RefundPreview {
  txnCredit: number;
  procCredit: number;
  offsiteCredit: number;
  credits: number;
  refundNet: number;
  refundDebit: number;
  profitBeforeAdsBefore: number;
  profitBeforeAdsAfter: number;
  /** Most that can still be refunded (Revenue − refunds already saved). */
  maxAmountCents: number;
}

/** S-13: "Etsy credits back …" and "Profit before ads changes: $20.60 → $13.12" for a draft Refund. */
export function previewRefund(model: EngineModel, orderId: Id, draft: Refund): RefundPreview | undefined {
  const order = model.orderById.get(orderId);
  const before = model.orderResultById.get(orderId);
  if (!order || !before) return undefined;
  const others = (model.refundsByOrder.get(orderId) ?? []).filter((r) => r.id !== draft.id);
  const after = computeOrderDraft(model, order, model.itemsByOrder.get(orderId) ?? [], [...others, draft]);
  const r = after.refunds[after.refunds.length - 1];
  const othersAmount = others.reduce((a, x) => a + x.amountCents, 0);
  return {
    txnCredit: r.txnCredit,
    procCredit: r.procCredit,
    offsiteCredit: r.offsiteCredit,
    credits: r.credits,
    refundNet: r.refundNet,
    refundDebit: r.refundDebit,
    profitBeforeAdsBefore: before.profitBeforeAds,
    profitBeforeAdsAfter: after.profitBeforeAds,
    maxAmountCents: after.revenue - othersAmount,
  };
}

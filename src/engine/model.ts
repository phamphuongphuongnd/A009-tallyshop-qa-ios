/**
 * EngineModel: EngineData indexed once and every Order computed once (all dates). Period views
 * (listings, shop, reports) and Payouts read from it. Rebuild when data changes (< 100 ms for 5,000 orders).
 */
import { pickFeeSchedule, sortSchedules } from './feeSchedule';
import { computeOrder, type OrderResult } from './order';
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

/** Orders dated in the period from a date-sorted list (binary search, oldest first). */
export function sliceByDate(sorted: readonly OrderResult[], period: Period): OrderResult[] {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].order.orderDate < period.from) lo = mid + 1;
    else hi = mid;
  }
  const out: OrderResult[] = [];
  for (let i = lo; i < sorted.length && sorted[i].order.orderDate <= period.to; i++) out.push(sorted[i]);
  return out;
}

/** Same order as compareOrders, with the sort keys computed once (5,000 orders). */
function sortOrders(orders: readonly Order[]): Order[] {
  const keyed = orders.map((o) => {
    const n = o.etsyOrderId ?? '';
    const num = n === '' ? NaN : Number(n);
    return { o, d: o.orderDate, n, num, id: String(o.id) };
  });
  keyed.sort((a, b) => {
    if (a.d !== b.d) return a.d < b.d ? -1 : 1;
    if (a.n !== b.n) {
      if (Number.isFinite(a.num) && Number.isFinite(b.num)) return a.num - b.num;
      return a.n < b.n ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return keyed.map((k) => k.o);
}

export function buildModel(data: EngineData): EngineModel {
  const shopById = new Map(data.shops.map((s) => [s.id, s] as const));
  const listingById = new Map(data.listings.map((l) => [l.id, l] as const));
  const variationById = new Map(data.variations.map((v) => [v.id, v] as const));
  const listingsByShop = groupBy(data.listings, (l) => l.shopId);
  const schedulesByShop = new Map<Id, FeeSchedule[]>();
  for (const [k, v] of groupBy(data.feeSchedules, (f) => f.shopId)) schedulesByShop.set(k, sortSchedules(v));
  const itemsByOrder = groupBy<OrderItem>(data.orderItems, (i) => i.orderId);
  const refundsByOrder = groupBy<Refund>(data.refunds, (r) => r.orderId);
  for (const arr of refundsByOrder.values()) arr.sort((a, b) => (a.refundDate < b.refundDate ? -1 : a.refundDate > b.refundDate ? 1 : 0));
  const unitCosts = buildUnitCostLookup(data.unitCosts);

  const orderById = new Map<Id, Order>();
  const orderResultById = new Map<Id, OrderResult>();
  const ordersByShop = new Map<Id, OrderResult[]>();
  const sortedOrders = sortOrders(data.orders);
  for (const o of sortedOrders) {
    orderById.set(o.id, o);
    const schedules = schedulesByShop.get(o.shopId) ?? [];
    const res = computeOrder(o, itemsByOrder.get(o.id) ?? [], refundsByOrder.get(o.id) ?? [], {
      shop: shopById.get(o.shopId),
      schedule: pickFeeSchedule(schedules, o.orderDate),
      listingById,
      unitCosts,
    });
    orderResultById.set(o.id, res);
    const arr = ordersByShop.get(o.shopId);
    if (arr) arr.push(res);
    else ordersByShop.set(o.shopId, [res]);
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

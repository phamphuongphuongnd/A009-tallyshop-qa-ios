/** A Listing over a period (product.md §3.4): sums of its Order-item shares + its Etsy Ads. */
import { adsInPeriod, type AdLine, type ShopAdsInPeriod } from './ads';
import { metrics, type Metrics } from './metrics';
import { sliceByDate, type EngineModel } from './model';
import type { OrderResult } from './order';
import type { Id, Listing, Period } from './types';

export interface ListingPeriodResult extends Metrics {
  listingId: Id;
  shopId: Id;
  listing: Listing | undefined;
  units: number;
  /** Orders containing this Listing. */
  orders: number;
  revenue: number;
  /** txn + proc + offsite shares + renewal of this Listing. */
  etsyFees: number;
  txnFee: number;
  procFee: number;
  offsiteFee: number;
  renewalFee: number;
  label: number;
  unitCost: number;
  /** RefundNet share (restocked unit cost already taken out). */
  refunds: number;
  profitBeforeAds: number;
  adSpendCents: number;
  adRevenueCents: number;
  adOrders: number;
  netProfit: number;
  /** null when the shop has labor off. */
  labor: number | null;
  profitAfterLabor: number | null;
  /** Some unit cost was missing (counted as $0) — "Needs unit cost". */
  costMissing: boolean;
  /** Orders in the period that used a default ("est.") label. */
  estimatedLabelOrders: number;
  refundedOrders: number;
  adLines: AdLine[];
  /** Orders of this Listing in the period, newest first (S-07 "Orders"). */
  orderIds: Id[];
}

interface Acc {
  units: number;
  orders: number;
  revenue: number;
  txn: number;
  proc: number;
  off: number;
  renewal: number;
  label: number;
  cost: number;
  refunds: number;
  labor: number;
  costMissing: boolean;
  estLabel: number;
  refunded: number;
  orderIds: Id[];
}

function newAcc(): Acc {
  return {
    units: 0,
    orders: 0,
    revenue: 0,
    txn: 0,
    proc: 0,
    off: 0,
    renewal: 0,
    label: 0,
    cost: 0,
    refunds: 0,
    labor: 0,
    costMissing: false,
    estLabel: 0,
    refunded: 0,
    orderIds: [],
  };
}

/** Orders of a shop dated in the period (oldest first). */
export function ordersInPeriod(model: EngineModel, shopId: Id, period: Period): OrderResult[] {
  return sliceByDate(model.ordersByShop.get(shopId) ?? [], period);
}

/**
 * Every Listing of the shop (sold or not, archived included — the UI filters) plus any Listing id that only appears in
 * Orders, in listing order. Pass `ads` when already computed for the same shop and period.
 */
export function listingsInPeriod(
  model: EngineModel,
  shopId: Id,
  period: Period,
  ads?: ShopAdsInPeriod,
  periodOrders?: readonly OrderResult[],
): ListingPeriodResult[] {
  const shop = model.shopById.get(shopId);
  const laborOn = !!shop?.laborOn;
  const accs = new Map<Id, Acc>();
  const order: Id[] = [];
  const get = (id: Id) => {
    let a = accs.get(id);
    if (!a) {
      a = newAcc();
      accs.set(id, a);
      order.push(id);
    }
    return a;
  };
  for (const l of model.listingsByShop.get(shopId) ?? []) get(l.id);

  for (const o of periodOrders ?? ordersInPeriod(model, shopId, period)) {
    const items = o.items;
    for (let j = 0; j < items.length; j++) {
      const it = items[j];
      const a = accs.get(it.listingId) ?? get(it.listingId);
      a.units += it.qty;
      a.revenue += it.revenue;
      a.txn += it.txnFee;
      a.proc += it.procFee;
      a.off += it.offsiteFee;
      a.renewal += it.renewalFee;
      a.label += it.label;
      a.cost += it.unitCost;
      a.refunds += it.refundNet;
      a.labor += it.labor;
      if (it.costMissing) a.costMissing = true;
      // First line of this Listing in the order? (orders have a handful of lines: a scan beats a Set.)
      let first = true;
      for (let k = 0; k < j; k++) {
        if (items[k].listingId === it.listingId) {
          first = false;
          break;
        }
      }
      if (first) {
        a.orders++;
        a.orderIds.push(o.order.id);
        if (o.labelEstimated) a.estLabel++;
        if (o.refunds.length > 0) a.refunded++;
      }
    }
  }

  const adsP = ads ?? adsInPeriod(model, shopId, period);
  return order.map((id) => {
    const a = accs.get(id) as Acc;
    const ad = adsP.byListing.get(id);
    const etsyFees = a.txn + a.proc + a.off + a.renewal;
    const profitBeforeAds = a.revenue - etsyFees - a.label - a.cost - a.refunds;
    const adSpendCents = ad?.spendCents ?? 0;
    const adRevenueCents = ad?.adRevenueCents ?? 0;
    const netProfit = profitBeforeAds - adSpendCents;
    return {
      listingId: id,
      shopId,
      listing: model.listingById.get(id),
      units: a.units,
      orders: a.orders,
      revenue: a.revenue,
      etsyFees,
      txnFee: a.txn,
      procFee: a.proc,
      offsiteFee: a.off,
      renewalFee: a.renewal,
      label: a.label,
      unitCost: a.cost,
      refunds: a.refunds,
      profitBeforeAds,
      adSpendCents,
      adRevenueCents,
      adOrders: ad?.adOrders ?? 0,
      netProfit,
      labor: laborOn ? a.labor : null,
      profitAfterLabor: laborOn ? netProfit - a.labor : null,
      costMissing: a.costMissing,
      estimatedLabelOrders: a.estLabel,
      refundedOrders: a.refunded,
      adLines: ad?.lines ?? [],
      orderIds: [...a.orderIds].reverse(),
      ...metrics({ revenue: a.revenue, profitBeforeAds, adSpendCents, adRevenueCents, netProfit, units: a.units }),
    };
  });
}

/** One Listing (S-07). */
export function listingInPeriod(model: EngineModel, listingId: Id, period: Period): ListingPeriodResult | undefined {
  const l = model.listingById.get(listingId);
  if (!l) return undefined;
  return listingsInPeriod(model, l.shopId, period).find((r) => r.listingId === listingId);
}

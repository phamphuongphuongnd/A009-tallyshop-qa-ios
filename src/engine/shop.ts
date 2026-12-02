/** Shop and All shops over a period (product.md §3.6, S-04, S-15). */
import { adsInPeriod, type AdTotals } from './ads';
import { daysInclusive, monthPeriod, overlapDays } from './dates';
import { listingsInPeriod, ordersInPeriod, type ListingPeriodResult } from './listing';
import { metrics, type Metrics } from './metrics';
import { mulDivRound, sum } from './money';
import type { EngineModel } from './model';
import type { AdEntry, Id, Overhead, Period } from './types';

export interface OverheadInPeriod {
  overhead: Overhead;
  /** Pro-rated by days of its month inside the period (round per overhead). */
  amountCents: number;
}

export interface ShopTotals {
  revenue: number;
  etsyFees: number;
  txnFee: number;
  procFee: number;
  renewalFee: number;
  offsiteFee: number;
  labels: number;
  unitCosts: number;
  refunds: number;
  profitBeforeAds: number;
  /** All Etsy Ads in the period (listing entries + split + shop-level). */
  adSpendCents: number;
  adRevenueCents: number;
  /** Part of adSpend no Listing could take ("Shop-level ads (no sales in range)"). */
  shopLevelAdSpendCents: number;
  /** Σ Listing Net − shop-level ads: the "Net profit" hero. */
  listingsNet: number;
  overheads: number;
  /** listingsNet − overheads: "After overheads". */
  shopNet: number;
  /** null when no shop in the view has labor on. */
  labor: number | null;
  /** listingsNet − labor ("After labor"). */
  profitAfterLabor: number | null;
  /** Collected and paid by Etsy; shown apart, never in profit. */
  salesTax: number;
  orders: number;
  units: number;
  estimatedLabelOrders: number;
  estimatedProcFeeOrders: number;
  refundedOrders: number;
}

export interface ShopPeriodResult extends ShopTotals, Metrics {
  shopId: Id;
  period: Period;
  listings: ListingPeriodResult[];
  shopLevelAds: AdTotals;
  overheadLines: OverheadInPeriod[];
  adEntries: AdEntry[];
}

export interface AllShopsPeriodResult extends ShopTotals, Metrics {
  period: Period;
  shops: ShopPeriodResult[];
  /** Every Listing of every shop (each row carries shopId for the shop column). */
  listings: ListingPeriodResult[];
}

export function overheadsInPeriod(model: EngineModel, shopId: Id, period: Period): OverheadInPeriod[] {
  const out: OverheadInPeriod[] = [];
  for (const o of model.overheadsByShop.get(shopId) ?? []) {
    const mp = monthPeriod(o.month);
    const ov = overlapDays(mp, period);
    if (ov === 0) continue;
    out.push({ overhead: o, amountCents: mulDivRound(o.amountCents, ov, daysInclusive(mp.from, mp.to)) });
  }
  return out;
}

function withMetrics<T extends ShopTotals>(t: T): T & Metrics {
  return {
    ...t,
    ...metrics({
      revenue: t.revenue,
      profitBeforeAds: t.profitBeforeAds,
      adSpendCents: t.adSpendCents,
      adRevenueCents: t.adRevenueCents,
      netProfit: t.listingsNet,
      units: t.units,
    }),
  };
}

export function shopInPeriod(model: EngineModel, shopId: Id, period: Period): ShopPeriodResult {
  const shop = model.shopById.get(shopId);
  const ads = adsInPeriod(model, shopId, period);
  const orders = ordersInPeriod(model, shopId, period);
  const listings = listingsInPeriod(model, shopId, period, ads, orders);
  const overheadLines = overheadsInPeriod(model, shopId, period);
  const overheads = sum(overheadLines.map((o) => o.amountCents));
  const s = (f: (l: ListingPeriodResult) => number) => sum(listings.map(f));
  const listingsNet = s((l) => l.netProfit) - ads.shopLevel.spendCents;
  const labor = shop?.laborOn ? s((l) => l.labor ?? 0) : null;
  return {
    shopId,
    period,
    listings,
    shopLevelAds: ads.shopLevel,
    overheadLines,
    adEntries: ads.entries,
    ...withMetrics({
      revenue: s((l) => l.revenue),
      etsyFees: s((l) => l.etsyFees),
      txnFee: s((l) => l.txnFee),
      procFee: s((l) => l.procFee),
      renewalFee: s((l) => l.renewalFee),
      offsiteFee: s((l) => l.offsiteFee),
      labels: s((l) => l.label),
      unitCosts: s((l) => l.unitCost),
      refunds: s((l) => l.refunds),
      profitBeforeAds: s((l) => l.profitBeforeAds),
      adSpendCents: ads.spendCents,
      adRevenueCents: ads.adRevenueCents,
      shopLevelAdSpendCents: ads.shopLevel.spendCents,
      listingsNet,
      overheads,
      shopNet: listingsNet - overheads,
      labor,
      profitAfterLabor: labor === null ? null : listingsNet - labor,
      salesTax: sum(orders.map((o) => o.salesTax)),
      orders: orders.length,
      units: s((l) => l.units),
      estimatedLabelOrders: orders.filter((o) => o.labelEstimated).length,
      estimatedProcFeeOrders: orders.filter((o) => o.procFeeEstimated).length,
      refundedOrders: orders.filter((o) => o.refunds.length > 0).length,
    }),
  };
}

const SUM_KEYS = [
  'revenue',
  'etsyFees',
  'txnFee',
  'procFee',
  'renewalFee',
  'offsiteFee',
  'labels',
  'unitCosts',
  'refunds',
  'profitBeforeAds',
  'adSpendCents',
  'adRevenueCents',
  'shopLevelAdSpendCents',
  'listingsNet',
  'overheads',
  'shopNet',
  'salesTax',
  'orders',
  'units',
  'estimatedLabelOrders',
  'estimatedProcFeeOrders',
  'refundedOrders',
] as const;

/** All shops: plain sums (USD only), ROAS and break-even recomputed from the sums. */
export function allShopsInPeriod(model: EngineModel, shopIds: readonly Id[], period: Period): AllShopsPeriodResult {
  const shops = shopIds.map((id) => shopInPeriod(model, id, period));
  const totals = {} as Record<(typeof SUM_KEYS)[number], number>;
  for (const k of SUM_KEYS) totals[k] = sum(shops.map((s) => s[k]));
  const anyLabor = shops.some((s) => s.labor !== null);
  const labor = anyLabor ? sum(shops.map((s) => s.labor ?? 0)) : null;
  return {
    period,
    shops,
    listings: shops.flatMap((s) => s.listings),
    ...withMetrics({
      ...totals,
      labor,
      profitAfterLabor: labor === null ? null : totals.listingsNet - labor,
    }),
  };
}

/** S-04 "Losing money": up to `n` Listings with the most negative Net profit in the period. */
export function worstListings(listings: readonly ListingPeriodResult[], n = 3): ListingPeriodResult[] {
  return listings
    .filter((l) => l.netProfit < 0)
    .sort((a, b) => a.netProfit - b.netProfit)
    .slice(0, n);
}

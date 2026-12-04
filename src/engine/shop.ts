/** Shop and All shops over a period (product.md §3.6, S-04, S-15). */
import { adsInPeriod, type AdTotals } from './ads';
import { daysInclusive, monthPeriod, overlapDays } from './dates';
import { listingsInPeriod, ordersInPeriod, type ListingPeriodResult } from './listing';
import { boundedMemo } from './lru';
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

/** 3 shops × the 6 presets and the periods before them, plus a few custom ranges. */
const SHOP_PERIODS_KEPT = 40;

/**
 * One shop over a period, computed once per model (model never changes after buildModel): All shops reuses what a
 * single-shop view computed and the other way round, so a scope switch does not walk the orders and ads again.
 * Callers only read the result.
 */
export function shopInPeriod(model: EngineModel, shopId: Id, period: Period): ShopPeriodResult {
  const memo = boundedMemo<ShopPeriodResult>(model, 'shopInPeriod', SHOP_PERIODS_KEPT);
  const key = `${typeof shopId}:${String(shopId)}|${period.from}|${period.to}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const res = computeShopInPeriod(model, shopId, period);
  memo.set(key, res);
  return res;
}

function computeShopInPeriod(model: EngineModel, shopId: Id, period: Period): ShopPeriodResult {
  const shop = model.shopById.get(shopId);
  const ads = adsInPeriod(model, shopId, period);
  const orders = ordersInPeriod(model, shopId, period);
  const listings = listingsInPeriod(model, shopId, period, ads, orders);
  const overheadLines = overheadsInPeriod(model, shopId, period);
  const overheads = sum(overheadLines.map((o) => o.amountCents));
  // One pass over listings and one over orders (instead of a closure + array per figure).
  let revenue = 0;
  let etsyFees = 0;
  let txnFee = 0;
  let procFee = 0;
  let renewalFee = 0;
  let offsiteFee = 0;
  let labels = 0;
  let unitCosts = 0;
  let refunds = 0;
  let profitBeforeAds = 0;
  let netSum = 0;
  let laborSum = 0;
  let units = 0;
  for (const l of listings) {
    revenue += l.revenue;
    etsyFees += l.etsyFees;
    txnFee += l.txnFee;
    procFee += l.procFee;
    renewalFee += l.renewalFee;
    offsiteFee += l.offsiteFee;
    labels += l.label;
    unitCosts += l.unitCost;
    refunds += l.refunds;
    profitBeforeAds += l.profitBeforeAds;
    netSum += l.netProfit;
    laborSum += l.labor ?? 0;
    units += l.units;
  }
  let salesTax = 0;
  let estimatedLabelOrders = 0;
  let estimatedProcFeeOrders = 0;
  let refundedOrders = 0;
  for (const o of orders) {
    salesTax += o.salesTax;
    if (o.labelEstimated) estimatedLabelOrders++;
    if (o.procFeeEstimated) estimatedProcFeeOrders++;
    if (o.refunds.length > 0) refundedOrders++;
  }
  const listingsNet = netSum - ads.shopLevel.spendCents;
  const labor = shop?.laborOn ? laborSum : null;
  return {
    shopId,
    period,
    listings,
    shopLevelAds: ads.shopLevel,
    overheadLines,
    adEntries: ads.entries,
    ...withMetrics({
      revenue,
      etsyFees,
      txnFee,
      procFee,
      renewalFee,
      offsiteFee,
      labels,
      unitCosts,
      refunds,
      profitBeforeAds,
      adSpendCents: ads.spendCents,
      adRevenueCents: ads.adRevenueCents,
      shopLevelAdSpendCents: ads.shopLevel.spendCents,
      listingsNet,
      overheads,
      shopNet: listingsNet - overheads,
      labor,
      profitAfterLabor: labor === null ? null : listingsNet - labor,
      salesTax,
      orders: orders.length,
      units,
      estimatedLabelOrders,
      estimatedProcFeeOrders,
      refundedOrders,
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
  // The n smallest by insertion (no sort of every loser); ties keep the input order, like the stable sort did.
  const out: ListingPeriodResult[] = [];
  if (n <= 0) return out;
  for (const l of listings) {
    if (l.netProfit >= 0) continue;
    if (out.length === n && l.netProfit >= out[n - 1].netProfit) continue;
    let i = out.length < n ? out.length : n - 1;
    while (i > 0 && out[i - 1].netProfit > l.netProfit) {
      out[i] = out[i - 1];
      i--;
    }
    out[i] = l;
  }
  return out;
}

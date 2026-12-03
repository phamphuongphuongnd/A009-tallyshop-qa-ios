/**
 * S-07 Listing detail (F-10): hero, ROAS vs break-even, waterfall, "Per sale", 5 latest orders of the period,
 * Etsy Ads lines (own entries + estimated split rows), costs.
 */
import {
  listingInPeriod,
  listingWaterfallInput,
  perSale,
  waterfall,
  type AdLine,
  type EngineModel,
  type Id,
  type IsoDate,
  type ListingPeriodResult,
  type PerSale,
  type Period,
  type StatusChip,
  type UnitCost,
  type WaterfallStep,
} from '@/engine';
import { t } from '@/i18n';

import { formatDate, formatPeriod, formatRange } from '../period/format';
import { marginPct, money } from './format';

export const DETAIL_ORDERS = 5;

export interface DetailOrderRow {
  orderId: Id;
  /** Etsy order number ("#3416"), null for a manual order without one. */
  etsyOrderId: string | null;
  orderDate: IsoDate;
  /** Units of this listing in the order. */
  qty: number;
  /** This listing's share of the order's profit before ads. */
  profitBeforeAdsCents: number;
  offsite: boolean;
  refunded: boolean;
  fullyRefunded: boolean;
  labelEstimated: boolean;
}

export interface DetailAdLine {
  kind: 'listing' | 'split';
  entryId: Id;
  from: IsoDate;
  to: IsoDate;
  spendCents: number;
  adRevenueCents: number;
  adOrders: number;
  /** Counted only partly because the period cuts the entry. */
  partial: boolean;
  /** "Nov 1–30 · $109.00 spent · $204.00 ad revenue · 6 orders" / "Shop-wide Nov 16–30 (estimated split) · $7.39". */
  text: string;
  /** Two-line row (mockup): "Nov 1–30 · $109.00 spent" / "$204.00 ad revenue · 6 orders"; split: "Shop-wide Nov 16–30" / "Estimated split" + amount. */
  title: string;
  subtitle: string;
}

export interface CostLine {
  variationId: Id | null;
  name: string | null;
  /** Cost in force today; null = no cost entered ("Needs unit cost"). Variation without its own cost → listing's. */
  costCents: number | null;
  /** Effective date of that cost; null = from the beginning. */
  since: IsoDate | null;
  /** Variation uses the listing's cost. */
  inherited: boolean;
}

export interface ListingDetail {
  listingId: Id;
  shopId: Id;
  name: string;
  shopName: string | null;
  etsyListingId: string | null;
  archived: boolean;
  period: Period;
  periodLabel: string;
  /** Nothing sold in the period: "No sales in Nov 2026" (costs still shown). */
  noSales: boolean;
  noSalesText: string | null;
  hero: {
    netCents: number;
    margin: number | null;
    marginPct: number | null;
    /** Labor on: Net − labor. */
    afterLaborCents: number | null;
  };
  roas: {
    roas: number | null;
    breakEven: number | null;
    roasHundredths: number | null;
    breakEvenHundredths: number | null;
    status: StatusChip;
  };
  waterfall: WaterfallStep[];
  perSale: PerSale | null;
  units: number;
  orders: DetailOrderRow[];
  /** More than 5 orders in the period → "See all". */
  ordersTotal: number;
  ads: DetailAdLine[];
  costs: {
    unitCost: CostLine;
    variations: CostLine[];
    defaultLabelCents: number;
    /** null when the shop has labor off. */
    laborMinutes: number | null;
  };
  raw: ListingPeriodResult;
}

function adLineText(line: AdLine): string {
  const range = formatRange(line.entry.fromDate, line.entry.toDate);
  if (line.kind === 'split') return t('profit:s07.adSplit', { range, amount: money(line.spendCents) });
  return t('profit:s07.adLine', {
    range,
    spend: money(line.spendCents),
    revenue: money(line.adRevenueCents),
    count: line.adOrders,
  });
}

function adLineRows(line: AdLine): { title: string; subtitle: string } {
  const range = formatRange(line.entry.fromDate, line.entry.toDate);
  if (line.kind === 'split') return { title: t('profit:s07.adSplitTitle', { range }), subtitle: t('profit:s07.adSplitSub') };
  return {
    title: t('profit:s07.adLineTitle', { range, spend: money(line.spendCents) }),
    subtitle: t('profit:s07.adLineSub', { revenue: money(line.adRevenueCents), count: line.adOrders }),
  };
}

function currentCost(costs: readonly UnitCost[], variationId: Id | null, today: IsoDate): UnitCost | undefined {
  let best: UnitCost | undefined;
  for (const c of costs) {
    if (c.variationId !== variationId) continue;
    if (c.effectiveFrom !== null && c.effectiveFrom > today) continue;
    if (!best || (best.effectiveFrom ?? '') < (c.effectiveFrom ?? '')) best = c;
  }
  return best;
}

/** S-07 view-model; undefined when the listing is not in the model (deleted). */
export function buildListingDetail(
  model: EngineModel,
  listingId: Id,
  period: Period,
  today: IsoDate,
  shopName: string | null = null,
  periodResult?: ListingPeriodResult,
): ListingDetail | undefined {
  const l = periodResult ?? listingInPeriod(model, listingId, period);
  const listing = model.listingById.get(listingId);
  if (!l || !listing) return undefined;
  const shop = model.shopById.get(listing.shopId);
  const periodLabel = formatPeriod(period);

  const orders: DetailOrderRow[] = l.orderIds.slice(0, DETAIL_ORDERS).flatMap((id) => {
    const o = model.orderResultById.get(id);
    if (!o) return [];
    const mine = o.items.filter((it) => it.listingId === listingId);
    return [
      {
        orderId: id,
        etsyOrderId: o.order.etsyOrderId ?? null,
        orderDate: o.order.orderDate,
        qty: mine.reduce((s, it) => s + it.qty, 0),
        profitBeforeAdsCents: mine.reduce((s, it) => s + it.profitBeforeAds, 0),
        offsite: o.order.offsite,
        refunded: o.refunds.length > 0,
        fullyRefunded: o.fullyRefunded,
        labelEstimated: o.labelEstimated,
      },
    ];
  });

  const ads: DetailAdLine[] = l.adLines.map((line) => ({
    kind: line.kind,
    entryId: line.entry.id,
    from: line.entry.fromDate,
    to: line.entry.toDate,
    spendCents: line.spendCents,
    adRevenueCents: line.adRevenueCents,
    adOrders: line.adOrders,
    partial: line.overlapDays < line.entryDays,
    text: adLineText(line),
    ...adLineRows(line),
  }));

  const costs = model.data.unitCosts.filter((c) => c.listingId === listingId);
  const own = currentCost(costs, null, today);
  const unitCost: CostLine = {
    variationId: null,
    name: null,
    costCents: own?.costCents ?? null,
    since: own?.effectiveFrom ?? null,
    inherited: false,
  };
  const variations: CostLine[] = model.data.variations
    .filter((v) => v.listingId === listingId && !v.hidden)
    .map((v) => {
      const c = currentCost(costs, v.id, today);
      return c
        ? { variationId: v.id, name: v.name, costCents: c.costCents, since: c.effectiveFrom, inherited: false }
        : { variationId: v.id, name: v.name, costCents: unitCost.costCents, since: unitCost.since, inherited: true };
    });

  const noSales = l.orders === 0;
  return {
    listingId,
    shopId: listing.shopId,
    name: listing.name,
    shopName,
    etsyListingId: listing.etsyListingId ?? null,
    archived: !!listing.archivedAt,
    period,
    periodLabel,
    noSales,
    noSalesText: noSales ? t('profit:s07.noSales', { period: periodLabel }) : null,
    hero: {
      netCents: l.netProfit,
      margin: l.margin,
      marginPct: marginPct(l.margin),
      afterLaborCents: l.profitAfterLabor,
    },
    roas: {
      roas: l.roas,
      breakEven: l.breakEvenRoas,
      roasHundredths: l.roasHundredths,
      breakEvenHundredths: l.breakEvenHundredths,
      status: l.status,
    },
    // `+ 0` turns the engine's −0 (a zero cost) into 0.
    waterfall: waterfall(listingWaterfallInput(l)).map((s) => ({ ...s, amountCents: s.amountCents + 0, endCents: s.endCents + 0 })),
    perSale: perSale(listingWaterfallInput(l)),
    units: l.units,
    orders,
    ordersTotal: l.orderIds.length,
    ads,
    costs: {
      unitCost,
      variations,
      defaultLabelCents: listing.defaultLabelCents,
      laborMinutes: shop?.laborOn ? listing.laborMinutes : null,
    },
    raw: l,
  };
}

/** "$11.50 since Nov 1, 2026" / "$11.50" (from the beginning) / null when no cost. */
export function costSinceText(c: CostLine): string | null {
  if (c.costCents === null) return null;
  return c.since ? t('profit:s07.costSince', { amount: money(c.costCents), date: formatDate(c.since) }) : money(c.costCents);
}

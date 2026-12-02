/** Reports (S-21): month or year, a shop or All shops — totals, per Listing, per month, one row per Order item. */
import { monthPeriod, monthsInPeriod, yearPeriod } from './dates';
import { ordersInPeriod } from './listing';
import type { EngineModel } from './model';
import { allShopsInPeriod, type AllShopsPeriodResult } from './shop';
import type { Id, IsoDate, IsoMonth, Period } from './types';

export type ReportRange = { kind: 'month'; month: IsoMonth } | { kind: 'year'; year: number };

export interface ReportItemRow {
  shopId: Id;
  shopName: string;
  orderId: Id;
  etsyOrderId: string | null;
  date: IsoDate;
  listingId: Id;
  listingName: string;
  variationName: string;
  qty: number;
  revenue: number;
  txnFee: number;
  procFee: number;
  renewalFee: number;
  offsiteFee: number;
  label: number;
  unitCost: number;
  refundNet: number;
  profitBeforeAds: number;
  /** Default label or estimated processing fee was used. */
  estimated: boolean;
}

export interface ReportMonthRow {
  month: IsoMonth;
  revenue: number;
  etsyFees: number;
  labels: number;
  unitCosts: number;
  refunds: number;
  adSpendCents: number;
  overheads: number;
  listingsNet: number;
  shopNet: number;
}

export interface Report {
  range: ReportRange;
  period: Period;
  shopIds: Id[];
  summary: AllShopsPeriodResult;
  /** Year reports only. */
  months: ReportMonthRow[] | null;
  items: ReportItemRow[];
}

export function reportPeriod(range: ReportRange): Period {
  return range.kind === 'month' ? monthPeriod(range.month) : yearPeriod(range.year);
}

export function buildReport(model: EngineModel, shopIds: readonly Id[], range: ReportRange): Report {
  const period = reportPeriod(range);
  const summary = allShopsInPeriod(model, shopIds, period);
  const months =
    range.kind === 'year'
      ? monthsInPeriod(period).map((m) => {
          const s = allShopsInPeriod(model, shopIds, monthPeriod(m));
          return {
            month: m,
            revenue: s.revenue,
            etsyFees: s.etsyFees,
            labels: s.labels,
            unitCosts: s.unitCosts,
            refunds: s.refunds,
            adSpendCents: s.adSpendCents,
            overheads: s.overheads,
            listingsNet: s.listingsNet,
            shopNet: s.shopNet,
          };
        })
      : null;

  const items: ReportItemRow[] = [];
  for (const shopId of shopIds) {
    const shopName = model.shopById.get(shopId)?.name ?? '';
    for (const o of ordersInPeriod(model, shopId, period)) {
      for (const it of o.items) {
        items.push({
          shopId,
          shopName,
          orderId: o.order.id,
          etsyOrderId: o.order.etsyOrderId ?? null,
          date: o.order.orderDate,
          listingId: it.listingId,
          listingName: model.listingById.get(it.listingId)?.name ?? '',
          variationName: it.variationId === null ? '' : (model.variationById.get(it.variationId)?.name ?? ''),
          qty: it.qty,
          revenue: it.revenue,
          txnFee: it.txnFee,
          procFee: it.procFee,
          renewalFee: it.renewalFee,
          offsiteFee: it.offsiteFee,
          label: it.label,
          unitCost: it.unitCost,
          refundNet: it.refundNet,
          profitBeforeAds: it.profitBeforeAds,
          estimated: o.labelEstimated || o.procFeeEstimated,
        });
      }
    }
  }
  return { range, period, shopIds: [...shopIds], summary, months, items };
}

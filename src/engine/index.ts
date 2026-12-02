/**
 * Tallyshop engine — pure TypeScript, no I/O (product.md §3). Typical use:
 *   const model = buildModel(data);                    // once per data change
 *   allShopsInPeriod(model, shopIds, period)           // S-04 Overview, S-06 Listings, S-15 Ads
 *   listingInPeriod(model, listingId, period)          // S-07 (+ waterfall / perSale)
 *   payoutsForShop(model, shopId)                      // S-17
 *   buildReport(model, shopIds, { kind: 'month', month: '2026-11' })   // S-21
 */
export * from './types';
export { allocate, allocateMany, bpOf, compareRatio, divRound, mulDivRound, roundHalfUp, sum } from './money';
export {
  addDays,
  daysInclusive,
  inPeriod,
  isIsoDate,
  monthOf,
  monthPeriod,
  monthsInPeriod,
  overlapDays,
  periodPreset,
  previousPeriod,
  yearPeriod,
  type PeriodPreset,
} from './dates';
export { OFFSITE_BP_OVER_10K, OFFSITE_BP_UNDER_10K, US_STANDARD, defaultFeeSchedule, pickFeeSchedule, sortSchedules } from './feeSchedule';
export { buildUnitCostLookup, type UnitCostLookup } from './unitCost';
export { computeOrder, type OrderContext, type OrderItemResult, type OrderResult, type RefundResult } from './order';
export { buildModel, compareOrders, computeOrderDraft, previewRefund, sliceByDate, type EngineModel, type RefundPreview } from './model';
export { adsInPeriod, estimatedSplit, listingRevenueInRange, type AdLine, type AdTotals, type ShopAdsInPeriod, type SplitShare } from './ads';
export { STATUS_TEXT, formatRoas, metrics, type Metrics, type ProfitFigures, type StatusChip } from './metrics';
export { listingInPeriod, listingsInPeriod, ordersInPeriod, type ListingPeriodResult } from './listing';
export {
  allShopsInPeriod,
  overheadsInPeriod,
  shopInPeriod,
  worstListings,
  type AllShopsPeriodResult,
  type OverheadInPeriod,
  type ShopPeriodResult,
  type ShopTotals,
} from './shop';
export { payoutsForShop, payoutsForShops, type AllShopsPayouts, type OrderPayoutStatus, type PayoutStatus, type PayoutsResult } from './payouts';
export { listingWaterfallInput, perSale, waterfall, type PerSale, type PerSaleInput, type WaterfallInput, type WaterfallKey, type WaterfallStep } from './waterfall';
export { buildReport, reportPeriod, type Report, type ReportItemRow, type ReportMonthRow, type ReportRange } from './report';

/**
 * S-21 Reports view-model (product.md §5 S-21): one shop or All shops, a month or a year. Pure: engine model in,
 * preview lines + tables out; the CSV / PDF writers (reportFiles.ts) read the same view so the file always matches
 * the preview. Sales tax is shown apart ("collected and paid by Etsy"), never inside profit.
 */
import {
  allShopsInPeriod,
  monthPeriod,
  monthsInPeriod,
  ordersInPeriod,
  reportPeriod,
  type AllShopsPeriodResult,
  type EngineModel,
  type Id,
  type IsoMonth,
  type Period,
  type ReportItemRow,
  type ReportRange,
  type ShopTotals,
} from '@/engine';
import { t } from '@/i18n';
import { formatDeduction, formatLongDate, formatMoney, formatMonth } from '@/pdf/format';
import { cachedPeriodView, memoForModel } from '@/state/engineCache';

export type { ReportRange } from '@/engine';
/** S-21 Format: "PDF" · "CSV – orders" · "CSV – summary" — one file, one share sheet per export (PLAN 2D decision). */
export type ReportFormat = 'pdf' | 'csvOrders' | 'csvSummary';
export const REPORT_FORMATS: readonly ReportFormat[] = ['pdf', 'csvOrders', 'csvSummary'];

export type ReportLineKey =
  | 'revenue'
  | 'etsyFees'
  | 'txnFee'
  | 'procFee'
  | 'renewalFee'
  | 'offsiteFee'
  | 'labels'
  | 'unitCosts'
  | 'refunds'
  | 'profitBeforeAds'
  | 'etsyAds'
  | 'listingsNet'
  | 'overheads'
  | 'netProfit';

export interface ReportLine {
  key: ReportLineKey;
  label: string;
  /** As the money goes: revenue and profits signed, costs as a positive amount. */
  cents: number;
  /** Shown text: costs "−$82.34", revenue "$582.55", net "−$2.57". */
  text: string;
  /** Costs are printed with a "−". */
  deduction: boolean;
  /** Net profit: bold closing row. */
  total: boolean;
}

export interface ReportListingRow {
  kind: 'listing' | 'shopLevelAds';
  listingId: Id | null;
  shopId: Id;
  shopName: string;
  name: string;
  units: number;
  revenue: number;
  etsyFees: number;
  labels: number;
  unitCosts: number;
  refunds: number;
  profitBeforeAds: number;
  adSpend: number;
  net: number;
}

export interface ReportShopRow {
  shopId: Id;
  name: string;
  totals: ShopTotals;
}

export interface ReportMonth {
  month: IsoMonth;
  /** "Nov 2026" */
  label: string;
  totals: ShopTotals;
}

export interface ReportView {
  range: ReportRange;
  period: Period;
  shopIds: Id[];
  /** All shops (several shops): extra Shop column / By shop table. */
  multiShop: boolean;
  /** "Willow & Wick" / "All shops" */
  shopLabel: string;
  /** "Nov 2026" / "2026" */
  periodLabel: string;
  /** "Nov 1 – Nov 30, 2026" style range under the PDF title. */
  rangeLabel: string;
  /** "Preview · Willow & Wick · Nov 2026" */
  previewTitle: string;
  /** Revenue, Etsy fees, Labels, Unit costs, Refunds, Etsy Ads, Overheads, Net profit (S-21 preview order). */
  lines: ReportLine[];
  /** Etsy fees split by kind (transaction, processing, renewals, Offsite Ads). */
  feeLines: ReportLine[];
  salesTax: { label: string; cents: number; text: string };
  totals: ShopTotals;
  /** One row per shop (All shops only; [] for one shop). */
  shops: ReportShopRow[];
  /** Listings with sales, refunds or ads in the period, then "Shop-level ads" when some ad spend fit no listing. */
  listings: ReportListingRow[];
  /** Year reports: 12 months (zeros included). Null for a month. */
  months: ReportMonth[] | null;
  /** One row per Order item (CSV – orders only): built on first call, then kept (the preview never needs it). */
  items: () => ReportItemRow[];
  /** Some order used a default label or an estimated processing fee (PDF note). */
  hasEstimated: boolean;
  /** "By listing" rows for the preview and the PDF (top 25 + Other when long), computed once. */
  table: ListingTable;
  hasData: boolean;
  /** "tallyshop-willow-wick-2026-11" — add ".pdf", ".csv" (orders) or "-summary.csv". */
  fileBase: string;
}

/** B-13: a listing table longer than this shows the top TOP_LISTINGS by revenue + one "Other listings (n)" row. */
export const LISTINGS_CAP = 30;
export const TOP_LISTINGS = 25;

export interface ListingTable {
  rows: ReportListingRow[];
  /** Sum of the listings left out (null when every listing is shown). */
  other: (ReportListingRow & { count: number }) | null;
}

/**
 * Rows for the PDF "By listing" table and the screen preview: every listing when there are few (view order), else the
 * top TOP_LISTINGS by revenue (shop-level ads rows always kept) and one summed "Other listings (n)" row. The CSV keeps
 * every order item.
 */
export function listingTable(view: Pick<ReportView, 'listings'>, cap = LISTINGS_CAP, top = TOP_LISTINGS): ListingTable {
  const all = view.listings;
  if (all.length <= cap) return { rows: all, other: null };
  const listings = all.filter((l) => l.kind === 'listing');
  const keep = new Set([...listings].sort((a, b) => b.revenue - a.revenue || b.net - a.net).slice(0, top));
  const rows = all.filter((l) => l.kind !== 'listing' || keep.has(l));
  const rest = listings.filter((l) => !keep.has(l));
  const sum = (f: (l: ReportListingRow) => number) => rest.reduce((s, l) => s + f(l), 0);
  return {
    rows,
    other: {
      kind: 'listing',
      listingId: null,
      shopId: '',
      shopName: '',
      name: t('payouts:s21.otherListings', { count: rest.length }),
      units: sum((l) => l.units),
      revenue: sum((l) => l.revenue),
      etsyFees: sum((l) => l.etsyFees),
      labels: sum((l) => l.labels),
      unitCosts: sum((l) => l.unitCosts),
      refunds: sum((l) => l.refunds),
      profitBeforeAds: sum((l) => l.profitBeforeAds),
      adSpend: sum((l) => l.adSpend),
      net: sum((l) => l.net),
      count: rest.length,
    },
  };
}

/** "Willow & Wick" → "willow-wick"; "Café Ré" → "cafe-re"; nothing left → "shop". */
export function shopSlug(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'shop';
}

export function rangeKey(range: ReportRange): string {
  return range.kind === 'month' ? range.month : String(range.year);
}

/** "tallyshop-willow-wick-2026-11" / "tallyshop-all-shops-2026". */
export function reportFileBase(shopLabelOrName: string, range: ReportRange): string {
  return `tallyshop-${shopSlug(shopLabelOrName)}-${rangeKey(range)}`;
}

function lineOf(key: ReportLineKey, cents: number, deduction: boolean, total = false): ReportLine {
  return {
    key,
    label: t(`payouts:s21.lines.${key}`),
    cents,
    text: deduction ? formatDeduction(cents) : formatMoney(cents),
    deduction,
    total,
  };
}

/** Preview order of S-21 (mockup): Revenue … Net profit. Net profit = after ads and overheads (shop net). */
export function previewLines(s: ShopTotals): ReportLine[] {
  return [
    lineOf('revenue', s.revenue, false),
    lineOf('etsyFees', s.etsyFees, true),
    lineOf('labels', s.labels, true),
    lineOf('unitCosts', s.unitCosts, true),
    lineOf('refunds', s.refunds, true),
    lineOf('etsyAds', s.adSpendCents, true),
    lineOf('overheads', s.overheads, true),
    lineOf('netProfit', s.shopNet, false, true),
  ];
}

export function feeLines(s: ShopTotals): ReportLine[] {
  return [
    lineOf('txnFee', s.txnFee, true),
    lineOf('procFee', s.procFee, true),
    lineOf('renewalFee', s.renewalFee, true),
    lineOf('offsiteFee', s.offsiteFee, true),
  ];
}

function rangeLabel(p: Period): string {
  const from = formatLongDate(p.from);
  const to = formatLongDate(p.to);
  // "Nov 1, 2026 – Nov 30, 2026" → "Nov 1 – Nov 30, 2026" within one year.
  const sameYear = p.from.slice(0, 4) === p.to.slice(0, 4);
  return t('payouts:s21.dateRange', { from: sameYear ? from.replace(/, \d{4}$/, '') : from, to });
}

/** One row per Order item of the shops in the period (same rows as the engine's buildReport, without its months). */
export function reportItems(model: EngineModel, shopIds: readonly Id[], period: Period): ReportItemRow[] {
  const items: ReportItemRow[] = [];
  for (const shopId of shopIds) {
    const shopName = model.shopById.get(shopId)?.name ?? '';
    for (const o of ordersInPeriod(model, shopId, period)) {
      const estimated = o.labelEstimated || o.procFeeEstimated;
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
          estimated,
        });
      }
    }
  }
  return items;
}

/**
 * Perf (A13 targets: preview < 0.3 s, PDF year < 3 s): the totals come from 2C's period-view cache (a month already on
 * Overview is a cache hit), the 12 months of a year are one memo per model, and the order-item rows are only built for
 * "CSV – orders". No engine buildReport (it computed the 12 months a second time and every item row).
 */
export function reportView(model: EngineModel, shopIds: readonly Id[], range: ReportRange): ReportView {
  const period = reportPeriod(range);
  const ids = [...shopIds];
  const s: AllShopsPeriodResult = cachedPeriodView(model, ids, period);
  const multiShop = shopIds.length > 1;
  const nameOf = (id: Id) => model.shopById.get(id)?.name ?? '';
  const shopLabel = multiShop ? t('common:allShops') : nameOf(shopIds[0]);
  const periodLabel = range.kind === 'month' ? formatMonth(range.month) : String(range.year);

  const listings: ReportListingRow[] = [];
  for (const shop of s.shops) {
    const shopName = nameOf(shop.shopId);
    for (const l of shop.listings) {
      if (l.units === 0 && l.orders === 0 && l.adSpendCents === 0 && l.refunds === 0) continue;
      listings.push({
        kind: 'listing',
        listingId: l.listingId,
        shopId: shop.shopId,
        shopName,
        name: l.listing?.name ?? model.listingById.get(l.listingId)?.name ?? '',
        units: l.units,
        revenue: l.revenue,
        etsyFees: l.etsyFees,
        labels: l.label,
        unitCosts: l.unitCost,
        refunds: l.refunds,
        profitBeforeAds: l.profitBeforeAds,
        adSpend: l.adSpendCents,
        net: l.netProfit,
      });
    }
    const shopLevel = shop.shopLevelAdSpendCents;
    if (shopLevel > 0) {
      listings.push({
        kind: 'shopLevelAds',
        listingId: null,
        shopId: shop.shopId,
        shopName,
        name: t('payouts:s21.shopLevelAds'),
        units: 0,
        revenue: 0,
        etsyFees: 0,
        labels: 0,
        unitCosts: 0,
        refunds: 0,
        profitBeforeAds: 0,
        adSpend: shopLevel,
        net: -shopLevel,
      });
    }
  }

  // Full totals per month (fee split + sales tax too) so the year CSV summary has the same lines as a month's.
  // allShopsInPeriod per month via the shared cache would thrash its 6 slots: one memo for the whole year instead.
  const months =
    range.kind === 'year'
      ? memoForModel(model, `2d-months|${ids.join(',')}|${range.year}`, () =>
          monthsInPeriod(period).map((m) => ({ month: m, label: formatMonth(m), totals: allShopsInPeriod(model, ids, monthPeriod(m)) as ShopTotals })),
        )
      : null;
  let items: ReportItemRow[] | null = null;

  return {
    range,
    period,
    shopIds: ids,
    multiShop,
    shopLabel,
    periodLabel,
    rangeLabel: rangeLabel(period),
    previewTitle: t('payouts:s21.preview', { shop: shopLabel, period: periodLabel }),
    lines: previewLines(s),
    feeLines: feeLines(s),
    salesTax: { label: t('payouts:s21.salesTaxNote'), cents: s.salesTax, text: formatMoney(s.salesTax) },
    totals: s,
    shops: multiShop ? s.shops.map((x) => ({ shopId: x.shopId, name: nameOf(x.shopId), totals: x })) : [],
    listings,
    months,
    items: () => (items ??= reportItems(model, ids, period)),
    hasEstimated: s.estimatedLabelOrders + s.estimatedProcFeeOrders > 0,
    table: listingTable({ listings }),
    hasData: s.orders > 0 || s.adSpendCents > 0 || s.overheads > 0,
    fileBase: reportFileBase(shopLabel, range),
  };
}

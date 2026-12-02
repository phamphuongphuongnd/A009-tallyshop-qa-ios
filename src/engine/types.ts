/**
 * Engine input types (product.md §9, CONTEXT.md). Plain data: no DB, no UI.
 * Money is always INTEGER cents, rates are basis points (6.5% = 650 bp), dates are ISO "YYYY-MM-DD"
 * (months "YYYY-MM"). 1C maps DB rows onto these types; field names follow §9 in camelCase.
 */

/** Row id as stored (SQLite integer or text). Compared with ===, so keep one kind per table. */
export type Id = number | string;

/** ISO date "YYYY-MM-DD" (device local date, no time). */
export type IsoDate = string;
/** ISO month "YYYY-MM". */
export type IsoMonth = string;

/** Inclusive date range [from, to]. */
export interface Period {
  from: IsoDate;
  to: IsoDate;
}

export interface Shop {
  id: Id;
  name: string;
  /** Offsite Ads rate this shop pays: 1500 (< $10k/yr) or 1200 (≥ $10k/yr). Used for its default Fee schedule. */
  offsiteBp: number;
  offsiteOptedOut: boolean;
  laborOn: boolean;
  laborRateCents: number;
  /** "Track payouts from"; null = track every order. */
  trackFrom: IsoDate | null;
  openingBalanceCents: number;
  archivedAt?: string | null;
}

export interface FeeSchedule {
  id: Id;
  shopId: Id;
  /** null = "From the beginning". */
  effectiveFrom: IsoDate | null;
  txnBp: number;
  procBp: number;
  procFixedCents: number;
  renewalCents: number;
  renewalOn: boolean;
  offsiteBp: number;
  offsiteCapCents: number;
  refundTxn: boolean;
  refundProc: boolean;
  refundOffsite: boolean;
  /** Display name, e.g. "US standard" / "Custom". */
  label?: string;
}

export interface Listing {
  id: Id;
  shopId: Id;
  name: string;
  etsyListingId?: string | null;
  sku?: string | null;
  priceCents?: number | null;
  defaultLabelCents: number;
  laborMinutes: number;
  needsCost?: boolean;
  archivedAt?: string | null;
}

export interface Variation {
  id: Id;
  listingId: Id;
  name: string;
  hidden?: boolean;
}

export interface UnitCost {
  id: Id;
  listingId: Id;
  /** null = the Listing's own cost (used by Variations without a cost of their own). */
  variationId: Id | null;
  /** null = "From the beginning". */
  effectiveFrom: IsoDate | null;
  costCents: number;
}

export type OrderSource = 'manual' | 'csv';

export interface Order {
  id: Id;
  shopId: Id;
  etsyOrderId?: string | null;
  orderDate: IsoDate;
  shippingCents: number;
  shippingDiscountCents: number;
  /** Order-level coupon, split over Order items by item value (largest remainder). */
  couponCents: number;
  giftWrapCents: number;
  salesTaxCents: number;
  offsite: boolean;
  /** Actual label cost; null = default label (largest of the items' Listings), shown "est.". */
  labelCents: number | null;
  labelOnEtsy: boolean;
  /** "Card Processing Fees" from the Etsy Orders CSV; null = estimate from the Fee schedule. */
  procFeeActualCents: number | null;
  source?: OrderSource;
  editedByUser?: boolean;
  note?: string | null;
}

export interface OrderItem {
  id: Id;
  orderId: Id;
  listingId: Id;
  variationId: Id | null;
  qty: number;
  unitPriceCents: number;
  itemDiscountCents: number;
  etsyTransactionId?: string | null;
}

export interface Refund {
  id: Id;
  /* A full refund arrives with amountCents = the order's Revenue; the engine only uses amountCents (ratio = R / Revenue). */
  orderId: Id;
  refundDate: IsoDate;
  amountCents: number;
  /** Only valid on a full refund: the goods came back, their unit cost is not lost. */
  restockable: boolean;
  returnLabelCents: number;
  returnLabelOnEtsy: boolean;
}

export interface AdEntry {
  id: Id;
  shopId: Id;
  /** null = whole shop (Estimated split by Listing revenue in [fromDate, toDate]). */
  listingId: Id | null;
  fromDate: IsoDate;
  toDate: IsoDate;
  spendCents: number;
  adRevenueCents: number;
  adOrders: number;
}

export interface Overhead {
  id: Id;
  shopId: Id;
  month: IsoMonth;
  name: string;
  amountCents: number;
  /** Display only: the DB expands repeating overheads into one row per month; the engine never expands. */
  repeats?: boolean;
  chargedByEtsy: boolean;
}

export type DepositSource = 'manual' | 'csv';

export interface Deposit {
  id: Id;
  shopId: Id;
  depositDate: IsoDate;
  amountCents: number;
  note?: string | null;
  source?: DepositSource;
}

/** Everything the engine needs, as flat tables (like the DB). Any subset of shops may be passed. */
export interface EngineData {
  shops: Shop[];
  feeSchedules: FeeSchedule[];
  listings: Listing[];
  variations: Variation[];
  unitCosts: UnitCost[];
  orders: Order[];
  orderItems: OrderItem[];
  refunds: Refund[];
  adEntries: AdEntry[];
  overheads: Overhead[];
  deposits: Deposit[];
}

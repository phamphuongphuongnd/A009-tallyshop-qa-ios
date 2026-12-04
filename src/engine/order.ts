/** One Order (product.md §3.3): fees, label, unit cost, refunds, Estimated payout, split to Order items. */
import { allocate, bpOf, divRound, mulDivRound } from './money';
import type { FeeSchedule, Id, Listing, Order, OrderItem, Refund, Shop } from './types';
import type { UnitCostLookup } from './unitCost';

export interface RefundResult {
  refund: Refund;
  txnCredit: number;
  procCredit: number;
  offsiteCredit: number;
  /** Fees Etsy credits back: txn + proc + offsite (each rounded once, by R / Revenue). */
  credits: number;
  /** Unit cost not lost because the goods came back (full refund, restockable). */
  restockCents: number;
  /** R − credits − restock + return label. */
  refundNet: number;
  /** Taken from the Etsy balance: R − credits (+ return label when bought on Etsy). */
  refundDebit: number;
}

export interface OrderItemResult {
  item: OrderItem;
  listingId: Id;
  variationId: Id | null;
  qty: number;
  itemGross: number;
  couponShare: number;
  itemNet: number;
  /** Share of order Revenue (shipping and gift wrap included), split by itemNet. */
  revenue: number;
  txnFee: number;
  procFee: number;
  offsiteFee: number;
  renewalFee: number;
  /** txn + proc + offsite + renewal for this item. */
  etsyFees: number;
  label: number;
  unitCostEach: number;
  unitCost: number;
  costMissing: boolean;
  refundNet: number;
  profitBeforeAds: number;
  /** Labor cents; 0 when the shop has labor off. */
  labor: number;
}

export interface OrderResult {
  order: Order;
  shopId: Id;
  feeScheduleId: Id | null;
  itemsGross: number;
  itemsNet: number;
  revenue: number;
  salesTax: number;
  orderTotal: number;
  txnFee: number;
  procFee: number;
  /** true = procFee estimated from the Fee schedule; false = "from Etsy" (Orders CSV). */
  procFeeEstimated: boolean;
  renewalFee: number;
  offsiteFee: number;
  etsyFees: number;
  label: number;
  /** Default label used ("est."). */
  labelEstimated: boolean;
  unitCost: number;
  costMissing: boolean;
  refunds: RefundResult[];
  refundAmount: number;
  credits: number;
  refundNet: number;
  refundDebit: number;
  /** Full refund (refunded amount = Revenue). */
  fullyRefunded: boolean;
  profitBeforeAds: number;
  /** Revenue − Etsy fees − (label bought on Etsy ? label : 0); before refunds (they are debited separately). */
  estimatedPayout: number;
  labor: number;
  items: OrderItemResult[];
}

export interface OrderContext {
  shop: Pick<Shop, 'laborOn' | 'laborRateCents'> | undefined;
  schedule: FeeSchedule | undefined;
  listingById: ReadonlyMap<Id, Listing>;
  unitCosts: UnitCostLookup;
}

const ZERO_SCHEDULE: FeeSchedule = {
  id: -1,
  shopId: -1,
  effectiveFrom: null,
  txnBp: 0,
  procBp: 0,
  procFixedCents: 0,
  renewalCents: 0,
  renewalOn: false,
  offsiteBp: 0,
  offsiteCapCents: 0,
  refundTxn: false,
  refundProc: false,
  refundOffsite: false,
};

/** Shared by every order without refunds; frozen so an accidental push fails loudly. */
const NO_REFUND_RESULTS = Object.freeze([]) as unknown as RefundResult[];

// Scratch space for the six Order-item splits, reused across orders (no arrays per order). A plain number array,
// not a Float64Array: values read from a typed array are doubles, and storing them on the item objects would turn
// their integer fields into double fields (slower for every later read).
let BUF: number[] = new Array(6 * 8).fill(0);
let REM: number[] = new Array(8).fill(0);
function splitBuffer(n: number): number[] {
  if (BUF.length < 6 * n) {
    BUF = new Array(6 * n).fill(0);
    REM = new Array(n).fill(0);
  }
  return BUF;
}

/** allocate(total, weights) written into out[offset … offset + n) — same result, ties to the earlier item. */
function splitInto(total: number, weights: readonly number[], n: number, out: number[], offset: number): void {
  let W = 0;
  for (let i = 0; i < n; i++) if (weights[i] > 0) W += weights[i];
  if (total === 0 || W === 0) {
    for (let i = 0; i < n; i++) out[offset + i] = 0;
    out[offset] = total;
    return;
  }
  const neg = total < 0;
  const t = neg ? -total : total;
  let left = t;
  for (let i = 0; i < n; i++) {
    const wi = weights[i] > 0 ? weights[i] : 0;
    const p = t * wi;
    const q = p / W;
    const base = q < 2147483648 ? q | 0 : Math.floor(q);
    out[offset + i] = base;
    REM[i] = p - base * W;
    left -= base;
  }
  while (left > 0) {
    let best = 0;
    for (let i = 1; i < n; i++) if (REM[i] > REM[best]) best = i;
    out[offset + best]++;
    REM[best] = -1;
    left--;
  }
  // 0 - x, not -x: keeps a zero share +0 (an integer) instead of -0 (a double).
  if (neg) for (let i = 0; i < n; i++) out[offset + i] = 0 - out[offset + i];
}

function fillItem(
  r: OrderItemResult,
  revenue: number,
  feeShare: number,
  txn: number,
  off: number,
  label: number,
  refundShare: number,
  restocked: boolean,
): void {
  const fees = feeShare + r.renewalFee;
  const refundI = refundShare - (restocked ? r.unitCost : 0);
  r.revenue = revenue;
  r.txnFee = txn;
  r.procFee = feeShare - txn - off;
  r.offsiteFee = off;
  r.etsyFees = fees;
  r.label = label;
  r.refundNet = refundI;
  r.profitBeforeAds = revenue - fees - label - r.unitCost - refundI;
}

/**
 * 5C (B-20 / B-40): an Order's result with the per-item lines worked out only when something reads `items` (the Listings
 * view of a period, the ad split of a range, a report) — not for all 5,000 orders at startup, where only the order's own
 * totals (Revenue, fees, payout, profit) are needed for Overview and Payouts. Every other field is plain data, computed
 * eagerly exactly as before; `items` gives the same objects the eager version built.
 */
class LazyOrderResult implements OrderResult {
  order: Order;
  shopId: Id;
  feeScheduleId: Id | null = null;
  itemsGross = 0;
  itemsNet = 0;
  revenue = 0;
  salesTax = 0;
  orderTotal = 0;
  txnFee = 0;
  procFee = 0;
  procFeeEstimated = false;
  renewalFee = 0;
  offsiteFee = 0;
  etsyFees = 0;
  label = 0;
  labelEstimated = false;
  unitCost = 0;
  costMissing = false;
  refunds: RefundResult[] = NO_REFUND_RESULTS;
  refundAmount = 0;
  credits = 0;
  refundNet = 0;
  refundDebit = 0;
  fullyRefunded = false;
  profitBeforeAds = 0;
  estimatedPayout = 0;
  labor = 0;
  /** What `items` is built from (kept by reference: the model's own rows and lookups). */
  private readonly rawItems: readonly OrderItem[];
  private readonly shop: OrderContext['shop'];
  private readonly schedule: FeeSchedule | undefined;
  private readonly listingById: ReadonlyMap<Id, Listing>;
  private readonly unitCosts: UnitCostLookup;
  restocked = false;
  private built: OrderItemResult[] | null = null;

  constructor(order: Order, rawItems: readonly OrderItem[], ctx: OrderContext) {
    this.order = order;
    this.shopId = order.shopId;
    this.rawItems = rawItems;
    this.shop = ctx.shop;
    this.schedule = ctx.schedule;
    this.listingById = ctx.listingById;
    this.unitCosts = ctx.unitCosts;
  }

  get items(): OrderItemResult[] {
    let b = this.built;
    if (b === null) {
      b = buildItems(this, this.rawItems, this.shop, this.schedule, this.listingById, this.unitCosts);
      this.built = b;
    }
    return b;
  }
}

/** The per-item lines of an Order: its own numbers, coupon split, then the order-level amounts split by item net. */
function buildItems(
  r: LazyOrderResult,
  items: readonly OrderItem[],
  shop: OrderContext['shop'],
  schedule: FeeSchedule | undefined,
  listingById: ReadonlyMap<Id, Listing>,
  unitCosts: UnitCostLookup,
): OrderItemResult[] {
  const order = r.order;
  const fs = schedule ?? ZERO_SCHEDULE;
  const n = items.length;
  const laborOn = !!shop?.laborOn;
  const rate = shop?.laborRateCents ?? 0;
  const renewalEach = fs.renewalOn ? fs.renewalCents : 0;
  const itemResults: OrderItemResult[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const it = items[i];
    const qty = it.qty;
    const l = listingById.get(it.listingId);
    const c = unitCosts.costCentsOf(it.listingId, it.variationId, order.orderDate);
    const missing = c !== c; // NaN = no cost row → $0, "Needs unit cost"
    const each = missing ? 0 : c;
    itemResults[i] = {
      item: it,
      listingId: it.listingId,
      variationId: it.variationId,
      qty,
      itemGross: qty * it.unitPriceCents,
      couponShare: 0,
      itemNet: 0,
      revenue: 0,
      txnFee: 0,
      procFee: 0,
      offsiteFee: 0,
      renewalFee: renewalEach * qty,
      etsyFees: 0,
      label: 0,
      unitCostEach: each,
      unitCost: qty * each,
      costMissing: missing,
      refundNet: 0,
      profitBeforeAds: 0,
      labor: laborOn ? divRound((l?.laborMinutes ?? 0) * qty * rate, 60) : 0,
    };
  }

  // Coupon split by item value, then item net.
  let itemNet: number[] | null = null;
  if (n === 1) {
    const r0 = itemResults[0];
    r0.couponShare = order.couponCents;
    r0.itemNet = r0.itemGross - items[0].itemDiscountCents - order.couponCents;
  } else if (n > 1) {
    const gross: number[] = new Array(n);
    for (let i = 0; i < n; i++) gross[i] = itemResults[i].itemGross;
    const coupon = allocate(order.couponCents, gross);
    itemNet = new Array(n);
    for (let i = 0; i < n; i++) {
      const x = itemResults[i];
      x.couponShare = coupon[i];
      x.itemNet = x.itemGross - items[i].itemDiscountCents - coupon[i];
      itemNet[i] = x.itemNet;
    }
  }

  // Split to Order items by itemNet; renewal and unit cost already sit on their line.
  const feeTotal = r.txnFee + r.procFee + r.offsiteFee;
  const refundTotal = r.refundNet + (r.restocked ? r.unitCost : 0);
  if (n === 1) {
    // One item takes every order-level amount whole (what allocate returns, without the arrays).
    fillItem(itemResults[0], r.revenue, feeTotal, r.txnFee, r.offsiteFee, r.label, refundTotal, r.restocked);
  } else if (n > 1) {
    const w = itemNet as number[];
    const buf = splitBuffer(n);
    splitInto(r.revenue, w, n, buf, 0);
    splitInto(feeTotal, w, n, buf, n);
    splitInto(r.txnFee, w, n, buf, 2 * n);
    splitInto(r.offsiteFee, w, n, buf, 3 * n);
    splitInto(r.label, w, n, buf, 4 * n);
    splitInto(refundTotal, w, n, buf, 5 * n);
    for (let i = 0; i < n; i++) {
      fillItem(itemResults[i], buf[i], buf[n + i], buf[2 * n + i], buf[3 * n + i], buf[4 * n + i], buf[5 * n + i], r.restocked);
    }
  }
  return itemResults;
}

export function computeOrder(
  order: Order,
  items: readonly OrderItem[],
  refunds: readonly Refund[],
  ctx: OrderContext,
): OrderResult {
  const fs = ctx.schedule ?? ZERO_SCHEDULE;
  const n = items.length;
  const labelEstimated = order.labelCents === null;
  let label = labelEstimated ? 0 : (order.labelCents as number);
  const laborOn = !!ctx.shop?.laborOn;
  const rate = ctx.shop?.laborRateCents ?? 0;
  const renewalEach = fs.renewalOn ? fs.renewalCents : 0;

  // One pass over the items: the order's gross, quantity, discounts, unit cost and labor (no object per item here).
  let itemsGross = 0;
  let itemDiscounts = 0;
  let totalQty = 0;
  let unitCost = 0;
  let costMissing = false;
  let labor = 0;
  for (let i = 0; i < n; i++) {
    const it = items[i];
    const qty = it.qty;
    itemsGross += qty * it.unitPriceCents;
    itemDiscounts += it.itemDiscountCents;
    totalQty += qty;
    const l = ctx.listingById.get(it.listingId);
    if (labelEstimated && l && l.defaultLabelCents > label) label = l.defaultLabelCents;
    const c = ctx.unitCosts.costCentsOf(it.listingId, it.variationId, order.orderDate);
    if (c !== c) costMissing = true; // NaN = no cost row → $0, "Needs unit cost"
    else unitCost += qty * c;
    if (laborOn) labor += divRound((l?.laborMinutes ?? 0) * qty * rate, 60);
  }

  // The coupon is split over the items but always adds up to the coupon: item net total = gross − discounts − coupon.
  const itemsNet = n === 0 ? 0 : itemsGross - itemDiscounts - order.couponCents;
  const revenue = itemsNet + (order.shippingCents - order.shippingDiscountCents) + order.giftWrapCents;
  const orderTotal = revenue + order.salesTaxCents;

  const txnFee = bpOf(revenue, fs.txnBp);
  const procFeeEstimated = order.procFeeActualCents === null;
  // A $0 order (gift, 100% coupon) has no card payment, so no processing fee.
  const procFee = !procFeeEstimated
    ? (order.procFeeActualCents as number)
    : orderTotal > 0
      ? bpOf(orderTotal, fs.procBp) + fs.procFixedCents
      : 0;
  const renewalFee = renewalEach * totalQty;
  const offsiteFee = order.offsite ? Math.min(bpOf(revenue, fs.offsiteBp), fs.offsiteCapCents) : 0;
  const etsyFees = txnFee + procFee + renewalFee + offsiteFee;

  // Refunds
  let restocked = false;
  let refundAmount = 0;
  let credits = 0;
  let refundNet = 0;
  let refundDebit = 0;
  const refundResults: RefundResult[] = refunds.length === 0 ? NO_REFUND_RESULTS : [];
  for (let k = 0; k < refunds.length; k++) {
    const r = refunds[k];
    const R = r.amountCents;
    const txnCredit = fs.refundTxn ? mulDivRound(txnFee, R, revenue) : 0;
    const procCredit = fs.refundProc ? mulDivRound(procFee, R, revenue) : 0;
    const offsiteCredit = fs.refundOffsite ? mulDivRound(offsiteFee, R, revenue) : 0;
    const cr = txnCredit + procCredit + offsiteCredit;
    // Restock at most once per order (only a full refund can be restockable).
    const restockCents = r.restockable && !restocked ? unitCost : 0;
    if (r.restockable) restocked = true;
    const net = R - cr - restockCents + r.returnLabelCents;
    const debit = R - cr + (r.returnLabelOnEtsy ? r.returnLabelCents : 0);
    refundResults.push({ refund: r, txnCredit, procCredit, offsiteCredit, credits: cr, restockCents, refundNet: net, refundDebit: debit });
    refundAmount += R;
    credits += cr;
    refundNet += net;
    refundDebit += debit;
  }

  const res = new LazyOrderResult(order, items, ctx);
  res.feeScheduleId = ctx.schedule ? ctx.schedule.id : null;
  res.itemsGross = itemsGross;
  res.itemsNet = itemsNet;
  res.revenue = revenue;
  res.salesTax = order.salesTaxCents;
  res.orderTotal = orderTotal;
  res.txnFee = txnFee;
  res.procFee = procFee;
  res.procFeeEstimated = procFeeEstimated;
  res.renewalFee = renewalFee;
  res.offsiteFee = offsiteFee;
  res.etsyFees = etsyFees;
  res.label = label;
  res.labelEstimated = labelEstimated;
  res.unitCost = unitCost;
  res.costMissing = costMissing;
  res.refunds = refundResults;
  res.refundAmount = refundAmount;
  res.credits = credits;
  res.refundNet = refundNet;
  res.refundDebit = refundDebit;
  res.fullyRefunded = refundAmount > 0 && refundAmount >= revenue;
  res.profitBeforeAds = revenue - etsyFees - label - unitCost - refundNet;
  res.estimatedPayout = revenue - etsyFees - (order.labelOnEtsy ? label : 0);
  res.labor = labor;
  res.restocked = restocked;
  return res;
}

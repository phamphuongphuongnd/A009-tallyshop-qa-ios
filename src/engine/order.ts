/** One Order (product.md §3.3): fees, label, unit cost, refunds, Estimated payout, split to Order items. */
import { allocate, allocateMany, bpOf, divRound, mulDivRound } from './money';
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

export function computeOrder(
  order: Order,
  items: readonly OrderItem[],
  refunds: readonly Refund[],
  ctx: OrderContext,
): OrderResult {
  const fs = ctx.schedule ?? ZERO_SCHEDULE;
  const n = items.length;
  const gross = new Array<number>(n);
  let itemsGross = 0;
  let totalQty = 0;
  for (let i = 0; i < n; i++) {
    gross[i] = items[i].qty * items[i].unitPriceCents;
    itemsGross += gross[i];
    totalQty += items[i].qty;
  }
  const coupon = allocate(order.couponCents, gross);
  const itemNet = new Array<number>(n);
  let itemsNet = 0;
  for (let i = 0; i < n; i++) {
    itemNet[i] = gross[i] - items[i].itemDiscountCents - coupon[i];
    itemsNet += itemNet[i];
  }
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
  const renewalEach = fs.renewalOn ? fs.renewalCents : 0;
  const renewalFee = renewalEach * totalQty;
  const offsiteFee = order.offsite ? Math.min(bpOf(revenue, fs.offsiteBp), fs.offsiteCapCents) : 0;
  const etsyFees = txnFee + procFee + renewalFee + offsiteFee;

  const labelEstimated = order.labelCents === null;
  const listings = new Array<Listing | undefined>(n);
  let label = labelEstimated ? 0 : (order.labelCents as number);
  const costEach = new Array<number>(n);
  const costMissingAt = new Array<boolean>(n);
  const costs = new Array<number>(n);
  let unitCost = 0;
  let costMissing = false;
  for (let i = 0; i < n; i++) {
    const it = items[i];
    const l = ctx.listingById.get(it.listingId);
    listings[i] = l;
    if (labelEstimated && l && l.defaultLabelCents > label) label = l.defaultLabelCents;
    const c = ctx.unitCosts.costOf(it.listingId, it.variationId, order.orderDate);
    costEach[i] = c.costCents;
    costMissingAt[i] = c.missing;
    if (c.missing) costMissing = true;
    costs[i] = it.qty * c.costCents;
    unitCost += costs[i];
  }

  // Refunds
  let restocked = false;
  let refundAmount = 0;
  let credits = 0;
  let refundNet = 0;
  let refundDebit = 0;
  const refundResults: RefundResult[] = [];
  for (const r of refunds) {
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

  const profitBeforeAds = revenue - etsyFees - label - unitCost - refundNet;
  const estimatedPayout = revenue - etsyFees - (order.labelOnEtsy ? label : 0);

  // Split to Order items by itemNet; renewal and unit cost go straight to their line.
  // (Index access, not array destructuring: Babel turns that into a slow iterator helper.)
  const parts = allocateMany(
    [revenue, txnFee + procFee + offsiteFee, txnFee, offsiteFee, label, refundNet + (restocked ? unitCost : 0)],
    itemNet,
  );
  const revParts = parts[0];
  const feeParts = parts[1];
  const txnParts = parts[2];
  const offParts = parts[3];
  const labelParts = parts[4];
  const refundParts = parts[5];
  const laborOn = !!ctx.shop?.laborOn;
  const rate = ctx.shop?.laborRateCents ?? 0;

  const itemResults = new Array<OrderItemResult>(n);
  let labor = 0;
  for (let i = 0; i < n; i++) {
    const it = items[i];
    const renewal = renewalEach * it.qty;
    const fees = feeParts[i] + renewal;
    const refundI = refundParts[i] - (restocked ? costs[i] : 0);
    const laborI = laborOn ? divRound((listings[i]?.laborMinutes ?? 0) * it.qty * rate, 60) : 0;
    labor += laborI;
    itemResults[i] = {
      item: it,
      listingId: it.listingId,
      variationId: it.variationId,
      qty: it.qty,
      itemGross: gross[i],
      couponShare: coupon[i],
      itemNet: itemNet[i],
      revenue: revParts[i],
      txnFee: txnParts[i],
      procFee: feeParts[i] - txnParts[i] - offParts[i],
      offsiteFee: offParts[i],
      renewalFee: renewal,
      etsyFees: fees,
      label: labelParts[i],
      unitCostEach: costEach[i],
      unitCost: costs[i],
      costMissing: costMissingAt[i],
      refundNet: refundI,
      profitBeforeAds: revParts[i] - fees - labelParts[i] - costs[i] - refundI,
      labor: laborI,
    };
  }
  return {
    order,
    shopId: order.shopId,
    feeScheduleId: ctx.schedule ? ctx.schedule.id : null,
    itemsGross,
    itemsNet,
    revenue,
    salesTax: order.salesTaxCents,
    orderTotal,
    txnFee,
    procFee,
    procFeeEstimated,
    renewalFee,
    offsiteFee,
    etsyFees,
    label,
    labelEstimated,
    unitCost,
    costMissing,
    refunds: refundResults,
    refundAmount,
    credits,
    refundNet,
    refundDebit,
    fullyRefunded: refundAmount > 0 && refundAmount >= revenue,
    profitBeforeAds,
    estimatedPayout,
    labor,
    items: itemResults,
  };
}

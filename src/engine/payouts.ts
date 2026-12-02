/** Payouts — Held by Etsy and FIFO order status (product.md §3.7, S-17). */
import { monthOf } from './dates';
import { sum } from './money';
import type { EngineModel } from './model';
import type { Id, IsoDate } from './types';

export type PayoutStatus = 'paidOut' | 'partly' | 'held';

export interface OrderPayoutStatus {
  orderId: Id;
  etsyOrderId: string | null;
  orderDate: IsoDate;
  payoutCents: number;
  /** Part of the payout already settled by charges and Deposits. */
  paidCents: number;
  /** payout − paid ("$8.28 of $20.93 left"). */
  leftCents: number;
  status: PayoutStatus;
  refunded: boolean;
}

export interface PayoutsResult {
  shopId: Id;
  trackFrom: IsoDate | null;
  openingBalanceCents: number;
  /** Σ Estimated payout of tracked Orders. */
  estimatedPayoutsCents: number;
  /** estimatedPayouts + opening balance. */
  creditsCents: number;
  adChargesCents: number;
  overheadChargesCents: number;
  refundDebitsCents: number;
  /** ads + overheads charged by Etsy + refund debits. */
  chargesCents: number;
  depositsCents: number;
  heldByEtsyCents: number;
  /** Held < 0: show the yellow "Etsy may have taken more…" card. */
  heldNegative: boolean;
  orders: OrderPayoutStatus[];
  /** Orders not fully paid out (Partly + Held), oldest first. */
  notPaidOut: OrderPayoutStatus[];
}

/**
 * Held by Etsy for one shop. Counts Orders dated from "Track payouts from" (all when null) up to `asOf` (all when
 * omitted); Etsy Ads by their `to` date, Overheads "charged by Etsy" by month, refunds by refund date, Deposits by date.
 * FIFO: charges and Deposits first use up the opening balance, then settle Orders oldest first.
 */
export function payoutsForShop(model: EngineModel, shopId: Id, asOf?: IsoDate): PayoutsResult {
  const shop = model.shopById.get(shopId);
  const from = shop?.trackFrom ?? null;
  const inRange = (d: IsoDate) => (from === null || d >= from) && (asOf === undefined || d <= asOf);
  const opening = shop?.openingBalanceCents ?? 0;

  const allOrders = model.ordersByShop.get(shopId) ?? [];
  const tracked = allOrders.filter((o) => inRange(o.order.orderDate));
  const estimatedPayouts = sum(tracked.map((o) => o.estimatedPayout));

  const adCharges = sum((model.adEntriesByShop.get(shopId) ?? []).filter((e) => inRange(e.toDate)).map((e) => e.spendCents));
  const fromMonth = from === null ? null : monthOf(from);
  const asOfMonth = asOf === undefined ? null : monthOf(asOf);
  const overheadCharges = sum(
    (model.overheadsByShop.get(shopId) ?? [])
      .filter((o) => o.chargedByEtsy && (fromMonth === null || o.month >= fromMonth) && (asOfMonth === null || o.month <= asOfMonth))
      .map((o) => o.amountCents),
  );
  let refundDebits = 0;
  for (const o of allOrders) {
    for (const r of o.refunds) if (inRange(r.refund.refundDate)) refundDebits += r.refundDebit;
  }
  const deposits = sum((model.depositsByShop.get(shopId) ?? []).filter((d) => inRange(d.depositDate)).map((d) => d.amountCents));

  const charges = adCharges + overheadCharges + refundDebits;
  const credits = estimatedPayouts + opening;
  const held = credits - charges - deposits;

  const consumed = Math.max(0, charges + deposits - opening);
  let cum = 0;
  const orders: OrderPayoutStatus[] = tracked.map((o) => {
    const before = cum;
    const payout = o.estimatedPayout;
    cum += payout;
    let status: PayoutStatus;
    let paid: number;
    if (cum <= consumed) {
      status = 'paidOut';
      paid = payout;
    } else if (before >= consumed) {
      status = 'held';
      paid = 0;
    } else {
      status = 'partly';
      paid = consumed - before;
    }
    return {
      orderId: o.order.id,
      etsyOrderId: o.order.etsyOrderId ?? null,
      orderDate: o.order.orderDate,
      payoutCents: payout,
      paidCents: paid,
      leftCents: payout - paid,
      status,
      refunded: o.refunds.length > 0,
    };
  });

  return {
    shopId,
    trackFrom: from,
    openingBalanceCents: opening,
    estimatedPayoutsCents: estimatedPayouts,
    creditsCents: credits,
    adChargesCents: adCharges,
    overheadChargesCents: overheadCharges,
    refundDebitsCents: refundDebits,
    chargesCents: charges,
    depositsCents: deposits,
    heldByEtsyCents: held,
    heldNegative: held < 0,
    orders,
    notPaidOut: orders.filter((o) => o.status !== 'paidOut'),
  };
}

export interface AllShopsPayouts {
  shops: PayoutsResult[];
  heldByEtsyCents: number;
  notPaidOutCount: number;
}

export function payoutsForShops(model: EngineModel, shopIds: readonly Id[], asOf?: IsoDate): AllShopsPayouts {
  const shops = shopIds.map((id) => payoutsForShop(model, id, asOf));
  return {
    shops,
    heldByEtsyCents: sum(shops.map((s) => s.heldByEtsyCents)),
    notPaidOutCount: sum(shops.map((s) => s.notPaidOut.length)),
  };
}

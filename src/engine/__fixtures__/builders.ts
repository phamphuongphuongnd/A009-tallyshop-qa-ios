/** Small builders for engine tests: one shop "S", US standard fees, overridable fields. */
import { defaultFeeSchedule } from '../feeSchedule';
import type { AdEntry, EngineData, Listing, Order, OrderItem, Refund, Shop } from '../types';

export function shop(over: Partial<Shop> = {}): Shop {
  return {
    id: 'S',
    name: 'Test shop',
    offsiteBp: 1500,
    offsiteOptedOut: false,
    laborOn: false,
    laborRateCents: 0,
    trackFrom: null,
    openingBalanceCents: 0,
    ...over,
  };
}

export function listing(id: string, over: Partial<Listing> = {}): Listing {
  return { id, shopId: 'S', name: `Listing ${id}`, defaultLabelCents: 500, laborMinutes: 0, ...over };
}

export function order(id: string, date: string, over: Partial<Order> = {}): Order {
  return {
    id,
    shopId: 'S',
    etsyOrderId: id,
    orderDate: date,
    shippingCents: 0,
    shippingDiscountCents: 0,
    couponCents: 0,
    giftWrapCents: 0,
    salesTaxCents: 0,
    offsite: false,
    labelCents: null,
    labelOnEtsy: true,
    procFeeActualCents: null,
    ...over,
  };
}

let itemSeq = 0;
export function item(orderId: string, listingId: string, qty: number, unitPriceCents: number, over: Partial<OrderItem> = {}): OrderItem {
  itemSeq++;
  return { id: `i${itemSeq}`, orderId, listingId, variationId: null, qty, unitPriceCents, itemDiscountCents: 0, ...over };
}

export function refund(orderId: string, amountCents: number, over: Partial<Refund> = {}): Refund {
  return {
    id: `r-${orderId}-${amountCents}`,
    orderId,
    refundDate: '2026-11-20',
    amountCents,
    restockable: false,
    returnLabelCents: 0,
    returnLabelOnEtsy: false,
    ...over,
  };
}

export function adEntry(id: string, from: string, to: string, listingId: string | null, spendCents: number, adRevenueCents = 0): AdEntry {
  return { id, shopId: 'S', listingId, fromDate: from, toDate: to, spendCents, adRevenueCents, adOrders: 0 };
}

/** Minimal data: one shop with the default schedule; listings get a $5.00 cost unless costs are given. */
export function data(over: Partial<EngineData> = {}): EngineData {
  const s = over.shops ?? [shop()];
  const listings = over.listings ?? [listing('A'), listing('B')];
  return {
    shops: s,
    feeSchedules: over.feeSchedules ?? s.map((x) => defaultFeeSchedule(x, `fs-${String(x.id)}`)),
    listings,
    variations: over.variations ?? [],
    unitCosts:
      over.unitCosts ?? listings.map((l) => ({ id: `c-${String(l.id)}`, listingId: l.id, variationId: null, effectiveFrom: null, costCents: 500 })),
    orders: over.orders ?? [],
    orderItems: over.orderItems ?? [],
    refunds: over.refunds ?? [],
    adEntries: over.adEntries ?? [],
    overheads: over.overheads ?? [],
    deposits: over.deposits ?? [],
  };
}

/** Synthetic year for the performance check: 1 shop, 300 Listings, 5,000 Orders (1–3 items), refunds, 24 ad entries. */
import { addDays } from '../dates';
import { defaultFeeSchedule } from '../feeSchedule';
import type { EngineData } from '../types';

export function perfData(orderCount = 5000, listingCount = 300): EngineData {
  const listings = Array.from({ length: listingCount }, (_, i) => ({
    id: i,
    shopId: 1,
    name: `Listing ${i}`,
    defaultLabelCents: 400 + (i % 50),
    laborMinutes: 10,
  }));
  const orders: EngineData['orders'] = [];
  const orderItems: EngineData['orderItems'] = [];
  for (let o = 0; o < orderCount; o++) {
    orders.push({
      id: o,
      shopId: 1,
      etsyOrderId: String(100000 + o),
      orderDate: addDays('2026-01-01', o % 365),
      shippingCents: 499,
      shippingDiscountCents: 0,
      couponCents: o % 3 === 0 ? 250 : 0,
      giftWrapCents: 0,
      salesTaxCents: 210,
      offsite: o % 10 === 0,
      labelCents: null,
      labelOnEtsy: true,
      procFeeActualCents: null,
    });
    const n = 1 + (o % 3);
    for (let k = 0; k < n; k++) {
      orderItems.push({
        id: o * 10 + k,
        orderId: o,
        listingId: (o * 7 + k * 31) % listingCount,
        variationId: null,
        qty: 1 + (k % 2),
        unitPriceCents: 1500 + k * 700,
        itemDiscountCents: 0,
      });
    }
  }
  return {
    shops: [
      { id: 1, name: 'Big', offsiteBp: 1500, offsiteOptedOut: false, laborOn: true, laborRateCents: 1800, trackFrom: '2026-01-01', openingBalanceCents: 0 },
    ],
    feeSchedules: [defaultFeeSchedule({ id: 1, offsiteBp: 1500 }, 1)],
    listings,
    variations: [],
    unitCosts: listings.map((l) => ({ id: l.id, listingId: l.id, variationId: null, effectiveFrom: null, costCents: 600 })),
    orders,
    orderItems,
    refunds: orders
      .filter((_, i) => i % 50 === 0)
      .map((o) => ({ id: o.id, orderId: o.id, refundDate: o.orderDate, amountCents: 500, restockable: false, returnLabelCents: 0, returnLabelOnEtsy: false })),
    adEntries: Array.from({ length: 24 }, (_, i) => ({
      id: i,
      shopId: 1,
      listingId: i % 2 === 0 ? null : i,
      fromDate: addDays('2026-01-01', i * 15),
      toDate: addDays('2026-01-01', i * 15 + 14),
      spendCents: 2500,
      adRevenueCents: 6000,
      adOrders: 2,
    })),
    overheads: [{ id: 1, shopId: 1, month: '2026-11', name: 'Etsy Plus', amountCents: 1000, chargedByEtsy: true }],
    deposits: [{ id: 1, shopId: 1, depositDate: '2026-06-01', amountCents: 500000 }],
  };
}

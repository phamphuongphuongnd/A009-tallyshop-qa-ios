/**
 * Jest helper: large engine data shaped like qa/perf-data (3 shops · 300 listings · N orders over 2026 · ~1,000 ad entries
 * mixing by-listing and whole-shop ranges · 60 deposits). Pure (no DB) so the benchmark measures engine + view-models.
 */
import { addDays, defaultFeeSchedule, type EngineData } from '@/engine';

export function bigData(orderCount = 5000, listingCount = 300, adEntryCount = 999): EngineData {
  const shopIds = [1, 2, 3];
  const shopOf = (i: number) => shopIds[i % 3];
  const listings = Array.from({ length: listingCount }, (_, i) => ({
    id: i + 1,
    shopId: shopOf(i),
    name: `Listing ${String(i + 1).padStart(3, '0')}`,
    defaultLabelCents: 400 + (i % 50),
    laborMinutes: 10,
  }));
  const byShop = shopIds.map((s) => listings.filter((l) => l.shopId === s));
  const orders: EngineData['orders'] = [];
  const orderItems: EngineData['orderItems'] = [];
  for (let o = 0; o < orderCount; o++) {
    const shopId = shopOf(o);
    const pool = byShop[shopId - 1];
    orders.push({
      id: o + 1,
      shopId,
      etsyOrderId: String(100000 + o),
      orderDate: addDays('2026-01-01', Math.floor((o * 365) / orderCount)),
      shippingCents: 499,
      shippingDiscountCents: 0,
      couponCents: o % 3 === 0 ? 250 : 0,
      giftWrapCents: 0,
      salesTaxCents: 210,
      offsite: o % 10 === 0,
      labelCents: o % 4 === 0 ? 500 : null,
      labelOnEtsy: true,
      procFeeActualCents: null,
    });
    const n = 1 + (o % 3);
    for (let k = 0; k < n; k++) {
      orderItems.push({
        id: (o + 1) * 10 + k,
        orderId: o + 1,
        listingId: pool[(o * 7 + k * 31) % pool.length].id,
        variationId: null,
        qty: 1 + (k % 2),
        unitPriceCents: 1500 + k * 700,
        itemDiscountCents: 0,
      });
    }
  }
  const adEntries: EngineData['adEntries'] = Array.from({ length: adEntryCount }, (_, i) => {
    const shopId = shopOf(i);
    const pool = byShop[shopId - 1];
    const from = addDays('2026-01-01', Math.floor((i * 350) / adEntryCount));
    const days = 7 + (i % 24);
    return {
      id: i + 1,
      shopId,
      listingId: i % 5 === 0 ? null : pool[i % pool.length].id,
      fromDate: from,
      toDate: addDays(from, days - 1),
      spendCents: 500 + (i % 40) * 25,
      adRevenueCents: 1500 + (i % 30) * 40,
      adOrders: i % 4,
    };
  });
  return {
    shops: shopIds.map((id) => ({
      id,
      name: `Shop ${id}`,
      offsiteBp: 1500,
      offsiteOptedOut: false,
      laborOn: id === 1,
      laborRateCents: 1800,
      trackFrom: '2026-01-01',
      openingBalanceCents: 0,
    })),
    feeSchedules: shopIds.map((id) => defaultFeeSchedule({ id, offsiteBp: 1500 }, id)),
    listings,
    variations: [],
    unitCosts: listings.map((l) => ({ id: l.id, listingId: l.id, variationId: null, effectiveFrom: null, costCents: 600 })),
    orders,
    orderItems,
    refunds: orders
      .filter((_, i) => i % 50 === 0)
      .map((o) => ({ id: o.id, orderId: o.id, refundDate: o.orderDate, amountCents: 500, restockable: false, returnLabelCents: 0, returnLabelOnEtsy: false })),
    adEntries,
    overheads: shopIds.map((id) => ({ id, shopId: id, month: '2026-11', name: 'Etsy Plus', amountCents: 1000, chargedByEtsy: true })),
    deposits: Array.from({ length: 60 }, (_, i) => ({ id: i + 1, shopId: shopOf(i), depositDate: addDays('2026-01-05', i * 6), amountCents: 50000 })),
  };
}

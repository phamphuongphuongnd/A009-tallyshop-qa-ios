/** Test data: an Order Items CSV for a shop that already has many orders (import speed on a 20k-order database). */
import { listOrdersFull } from '@/db/repos/orders';
import type { AppDb } from '@/db/types';
import { listListings } from '@/db/repos/listings';

import { bigOrderItemsCsv } from './bigCsv';

const HEADER = bigOrderItemsCsv(0, 0).split('\n')[0];

const money = (cents: number) => (cents / 100).toFixed(2);

/**
 * `fromShop` orders of the shop as they already are in the database (same items, shipping, tax → "already in
 * Tallyshop"), then `fresh` new orders (ids 500000+) — the rows of a file that overlaps what the shop has.
 */
export function overlappingCsv(db: AppDb, shopId: number, o: { existing: number; fresh: number }): string {
  const listings = new Map(listListings(db, { shopIds: [shopId], includeArchived: true }).map((l) => [l.id, l] as const));
  const out = [HEADER];
  const have = listOrdersFull(db, { shopIds: [shopId] })
    .filter((x) => x.order.etsyOrderId && x.items.length > 0)
    .slice(0, o.existing);
  for (const { order, items } of have) {
    const [m, d, y] = [order.orderDate.slice(5, 7), order.orderDate.slice(8, 10), order.orderDate.slice(0, 4)];
    const date = `${m}/${d}/${y}`;
    for (const it of items) {
      const l = listings.get(it.listingId)!;
      const cols = [date, `"${l.name}"`, 'Jane Buyer', String(it.qty), money(it.unitPriceCents), '', '', money(it.itemDiscountCents), money(order.shippingDiscountCents), money(order.shippingCents), money(order.salesTaxCents), money(it.unitPriceCents * it.qty), 'USD', it.etsyTransactionId ?? '', l.etsyListingId ?? '', date, date];
      out.push([...cols, 'Jane Buyer', '1 Main St', '', 'Portland', 'OR', '97201', 'United States', order.etsyOrderId!, '', 'online', 'listing', 'online_cc', '', '', '', l.sku ?? ''].join(','));
    }
  }
  const news = bigOrderItemsCsv(o.fresh, o.fresh).split('\n').slice(1);
  return [...out, ...news].join('\n');
}

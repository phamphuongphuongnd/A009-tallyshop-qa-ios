import { sql } from 'drizzle-orm';

import { createShop } from '../repos/shops';
import type { AppDb } from '../types';

/**
 * Jest only: a large data set like qa/perf-data (B-11 / B-12) — `shops` shops, `listings` listings spread over them
 * (every 6th with 2 variations), `orders` orders over 2026 (1 item, every 3rd 2 items, every 20th refunded),
 * `adEntries` ad entries, monthly overheads, deposits. Generated in SQL (seconds, not minutes).
 */
export function seedBigData(db: AppDb, o: { shops?: number; listings?: number; orders: number; adEntries?: number }): void {
  const S = o.shops ?? 3;
  const L = o.listings ?? 300;
  const N = o.orders;
  const A = o.adEntries ?? 1000;
  for (let s = 1; s <= S; s++) createShop(db, { name: `Shop ${s}`, trackFrom: '2026-01-01', offsiteBp: s % 2 ? 1500 : 1200, laborOn: s === 1 });
  const seq = (n: number) => sql.raw(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ${n}) `);
  db.transaction((tx) => {
    // Listing l belongs to shop ((l - 1) % S) + 1.
    tx.run(sql`${seq(L)} INSERT INTO listings (shop_id, name, etsy_listing_id, sku, price_cents, default_label_cents, labor_minutes)
      SELECT ((n - 1) % ${S}) + 1, 'Listing ' || n, CAST(1000000000 + n AS TEXT), 'SKU-' || n, 1000 + (n % 50) * 100, 300 + (n % 9) * 60, n % 30 FROM seq`);
    tx.run(sql`INSERT INTO variations (listing_id, name, sort) SELECT id, 'Small', 0 FROM listings WHERE id % 6 = 0`);
    tx.run(sql`INSERT INTO variations (listing_id, name, sort) SELECT id, 'Large', 1 FROM listings WHERE id % 6 = 0`);
    tx.run(sql`INSERT INTO unit_costs (listing_id, variation_id, effective_from, cost_cents) SELECT id, NULL, NULL, 200 + (id % 40) * 25 FROM listings`);
    tx.run(sql`INSERT INTO unit_costs (listing_id, variation_id, effective_from, cost_cents) SELECT id, NULL, '2026-07-01', 250 + (id % 40) * 25 FROM listings WHERE id % 3 = 0`);
    tx.run(sql`INSERT INTO unit_costs (listing_id, variation_id, effective_from, cost_cents) SELECT listing_id, id, NULL, 300 + (id % 20) * 30 FROM variations WHERE name = 'Large'`);
    tx.run(sql`${seq(N)} INSERT INTO orders (shop_id, etsy_order_id, order_date, shipping_cents, shipping_discount_cents, coupon_cents, sales_tax_cents, offsite, label_cents, label_on_etsy, proc_fee_actual_cents, source, note)
      SELECT (n % ${S}) + 1, CAST(100000 + n AS TEXT), date('2026-01-01', '+' || (n % 330) || ' days'), CASE WHEN n % 2 = 0 THEN 499 ELSE 0 END,
        CASE WHEN n % 17 = 0 THEN 499 ELSE 0 END, CASE WHEN n % 11 = 0 THEN 300 ELSE 0 END, 150 + n % 200, n % 10 = 0,
        CASE WHEN n % 7 = 0 THEN 650 ELSE NULL END, 1, CASE WHEN n % 4 = 0 THEN 120 + n % 50 ELSE NULL END,
        CASE WHEN n % 4 = 0 THEN 'csv' ELSE 'manual' END, CASE WHEN n % 25 = 0 THEN 'gift' ELSE NULL END FROM seq`);
    // Items: a listing of the order's own shop.
    tx.run(sql`INSERT INTO order_items (order_id, listing_id, variation_id, qty, unit_price_cents, item_discount_cents, etsy_transaction_id)
      SELECT o.id, o.shop_id + ${S} * ((o.id * 7) % ${Math.floor(L / S)}), NULL, 1 + o.id % 3, 1500 + (o.id % 40) * 100, CASE WHEN o.id % 13 = 0 THEN 200 ELSE 0 END, CAST(5000000 + o.id AS TEXT) FROM orders o`);
    tx.run(sql`INSERT INTO order_items (order_id, listing_id, variation_id, qty, unit_price_cents, item_discount_cents)
      SELECT o.id, o.shop_id + ${S} * ((o.id * 11 + 5) % ${Math.floor(L / S)}), NULL, 1, 2200, 0 FROM orders o WHERE o.id % 3 = 0`);
    tx.run(sql`INSERT INTO refunds (order_id, refund_date, full, amount_cents, restockable, return_label_cents, return_label_on_etsy)
      SELECT id, order_date, id % 40 = 0, 1000, id % 40 = 0, 0, 0 FROM orders WHERE id % 20 = 0`);
    tx.run(sql`${seq(A)} INSERT INTO ad_entries (shop_id, listing_id, from_date, to_date, spend_cents, ad_revenue_cents, ad_orders)
      SELECT (n % ${S}) + 1, CASE WHEN n % 10 = 0 THEN NULL ELSE (n % ${S}) + 1 + ${S} * (n % ${Math.floor(L / S)}) END,
        date('2026-01-01', '+' || ((n * 7) % 330) || ' days'), date('2026-01-01', '+' || ((n * 7) % 330 + 6) || ' days'), 500 + n % 900, 900 + n % 2000, n % 5 FROM seq`);
    tx.run(sql`${seq(S * 12)} INSERT INTO overheads (shop_id, month, name, amount_cents, repeats, charged_by_etsy)
      SELECT ((n - 1) % ${S}) + 1, printf('2026-%02d', ((n - 1) / ${S}) + 1), 'Supplies ' || n, 2000 + n * 10, 0, n % 2 FROM seq`);
    tx.run(sql`${seq(S)} INSERT INTO overheads (shop_id, month, name, amount_cents, repeats, charged_by_etsy) SELECT n, '2026-01', 'Etsy Plus', 1000, 1, 1 FROM seq`);
    tx.run(sql`${seq(200)} INSERT INTO deposits (shop_id, deposit_date, amount_cents, source)
      SELECT (n % ${S}) + 1, date('2026-01-01', '+' || ((n * 5) % 330) || ' days'), 10000 + n * 7, 'csv' FROM seq`);
  });
}

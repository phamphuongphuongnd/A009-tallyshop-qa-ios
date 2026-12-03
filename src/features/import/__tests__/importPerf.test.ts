/**
 * Import speed (QA: a 1,000-row / 850-order Order Items file took ~6.7 s on the emulator; target ≤ 5 s, A13 2.5–3×
 * slower). Checks what each step asks SQLite: on the phone every statement prepared is a round trip to expo-sqlite
 * plus SQL text to parse, so the count is what the write costs there. `PERF=1 npx jest importPerf` prints the times.
 *
 * Measured in Jest (better-sqlite3), 2026-12-02 — before: parse 87 ms · preview 18 ms · write 4,065 ms (5,504
 * statements); after: write ~120 ms (12 statements, rows through prepared INSERTs).
 */
import type { AppDb } from '@/db/types';
import { willowWithoutOrders } from '@/features/orders/testing/sampleDb';

import { buildImportPreview, readCsvText, runImport } from '..';

const HEADER =
  'Sale Date,Item Name,Buyer,Quantity,Price,Coupon Code,Coupon Details,Discount Amount,Shipping Discount,Order Shipping,Order Sales Tax,Item Total,Currency,Transaction ID,Listing ID,Date Paid,Date Shipped,Ship Name,Ship Address1,Ship Address2,Ship City,Ship State,Ship Zipcode,Ship Country,Order ID,Variations,Order Type,Listings Type,Payment Type,InPerson Discount,InPerson Location,VAT Paid by Buyer,SKU';

const ITEMS: [name: string, price: string, variation: string][] = [
  ['Lavender Soy Candle 8 oz', '24.00', ''],
  ['Cedar & Smoke Candle 12 oz', '34.00', ''],
  ['Wax Melt Sampler', '12.00', ''],
  ['Custom Name Candle', '52.00', 'Size:Large 16 oz'],
  ['Custom Name Candle', '39.00', 'Size:Small 8 oz'],
];

/** `orders` orders, the first `rows - orders` of them with a 2nd item → `rows` rows. */
function bigOrderItemsCsv(orders: number, rows: number): string {
  const out = [HEADER];
  let txn = 7000000;
  for (let i = 0; i < orders; i++) {
    const date = `10/${String((i % 28) + 1).padStart(2, '0')}/2026`;
    for (let j = 0; j < (i < rows - orders ? 2 : 1); j++) {
      const [name, price, variation] = ITEMS[(i + j) % ITEMS.length];
      const cols = [date, `"${name}"`, 'Jane Buyer', '1', price, '', '', '0.00', '0.00', '4.99', '2.00', price, 'USD', String(txn++), '', date, date];
      out.push([...cols, 'Jane Buyer', '1 Main St', '', 'Portland', 'OR', '97201', 'United States', String(500000 + i), variation, 'online', 'listing', 'online_cc', '', '', '', ''].join(','));
    }
  }
  return out.join('\n');
}

/** Runs `fn`, counting the statements prepared on SQLite meanwhile. */
function measured<T>(db: AppDb, fn: () => T): { value: T; statements: number; ms: number } {
  const client = (db as unknown as { $client: { prepare: (sql: string) => unknown } }).$client;
  const prepare = client.prepare.bind(client);
  let statements = 0;
  client.prepare = (s: string) => {
    statements++;
    return prepare(s);
  };
  const t0 = performance.now();
  try {
    return { value: fn(), statements, ms: Math.round(performance.now() - t0) };
  } finally {
    client.prepare = prepare;
  }
}

describe('import speed: Order Items, 1,000 rows / 850 orders', () => {
  it('preview and write ask SQLite a fixed handful of statements, not one per row; same file again writes nothing', () => {
    const { db, shopId } = willowWithoutOrders();
    const at = { at: '2026-12-02T10:00:00', today: '2026-12-02' };
    const parse = measured(db, () => readCsvText('orderItems', bigOrderItemsCsv(850, 1000)));
    if (!parse.value.ok) throw new Error(parse.value.message);
    const read = parse.value.read;
    expect(read.rowCount).toBe(1000);

    const preview = measured(db, () => buildImportPreview(db, { shopId, fileName: 'big.csv', read }));
    expect(preview.value.summary.new).toBe(850);
    const write = measured(db, () => runImport(db, preview.value, at));
    expect(write.value.created).toBe(850);
    expect(write.statements).toBeLessThanOrEqual(20);

    const again = measured(db, () => buildImportPreview(db, { shopId, fileName: 'big.csv', read }));
    expect(again.value.summary.duplicate).toBe(850);
    const writeAgain = measured(db, () => runImport(db, again.value, at));
    expect(writeAgain.value).toMatchObject({ created: 0, skipped: 850 });
    expect(writeAgain.statements).toBeLessThanOrEqual(10);

    if (process.env.PERF) {
      const report = { parse, preview, write, previewAgain: again, writeAgain };
      console.log(Object.entries(report).map(([k, v]) => `${k}: ${v.ms} ms, ${v.statements} statements`).join('\n'));
    }
  });
});

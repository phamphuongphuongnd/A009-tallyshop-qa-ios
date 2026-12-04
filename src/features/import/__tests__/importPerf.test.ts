/**
 * Import speed (QA: a 1,000-row / 850-order Order Items file took ~6.7 s on the emulator; target ≤ 5 s, A13 2.5–3×
 * slower). Checks what each step asks SQLite: on the phone every statement prepared is a round trip to expo-sqlite
 * plus SQL text to parse, so the count is what the write costs there. `PERF=1 npx jest importPerf` prints the times.
 *
 * Measured in Jest (better-sqlite3), 2026-12-02 — before: parse 87 ms · preview 18 ms · write 4,065 ms (5,504
 * statements); prepared INSERTs: write ~120 ms but still ~1,850 executions (one native call each on the phone);
 * multi-row INSERTs (2026-12-03): ~25 executions in all.
 */
import { sql } from 'drizzle-orm';

import { seedBigData } from '@/db/testing/bigData';
import { makeTestDb } from '@/db/testing/testDb';
import type { AppDb } from '@/db/types';
import { willowWithoutOrders } from '@/features/orders/testing/sampleDb';

import { buildImportPreview, readCsvText, runImport } from '..';
import { bigOrderItemsCsv } from '../testing/bigCsv';
import { overlappingCsv } from '../testing/bigShopCsv';

/** Runs `fn`, counting statements prepared and executed on SQLite meanwhile (each execution = a native call on the phone). */
function measured<T>(db: AppDb, fn: () => T): { value: T; statements: number; runs: number; ms: number } {
  type Stmt = Record<'run' | 'get' | 'all' | 'iterate', (...a: unknown[]) => unknown>;
  const client = (db as unknown as { $client: { prepare: (sql: string) => Stmt } }).$client;
  const prepare = client.prepare.bind(client);
  let statements = 0;
  let runs = 0;
  client.prepare = (s: string) => {
    statements++;
    const st = prepare(s);
    for (const m of ['run', 'get', 'all', 'iterate'] as const) {
      const f = st[m].bind(st);
      st[m] = (...a: unknown[]) => {
        runs++;
        return f(...a);
      };
    }
    return st;
  };
  const t0 = performance.now();
  try {
    return { value: fn(), statements, runs, ms: Math.round(performance.now() - t0) };
  } finally {
    client.prepare = prepare;
  }
}

describe('import speed: Order Items, 1,000 rows / 850 orders', () => {
  it('preview and write run a fixed handful of statements, not one per row; same file again writes nothing', () => {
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
    expect(write.runs).toBeLessThanOrEqual(40);

    const again = measured(db, () => buildImportPreview(db, { shopId, fileName: 'big.csv', read }));
    expect(again.value.summary.duplicate).toBe(850);
    const writeAgain = measured(db, () => runImport(db, again.value, at));
    expect(writeAgain.value).toMatchObject({ created: 0, skipped: 850 });
    expect(writeAgain.runs).toBeLessThanOrEqual(10);

    if (process.env.PERF) {
      const report = { parse, preview, write, previewAgain: again, writeAgain };
      console.log(Object.entries(report).map(([k, v]) => `${k}: ${v.ms} ms, ${v.statements} statements, ${v.runs} runs`).join('\n'));
    }
  });
});

describe('import speed: a file against a shop that already has thousands of orders (A13 20k: preview 4.8 s, write 5.0 s)', () => {
  it('reads only the orders the file names and writes updates in batches: statements do not grow with the shop', () => {
    const db = makeTestDb();
    seedBigData(db, { orders: 6000, shops: 1 });
    const shopId = 1;
    const at = { at: '2026-12-03T10:00:00', today: '2026-12-03' };
    const read = readCsvText('orderItems', overlappingCsv(db, shopId, { existing: 150, fresh: 300 }));
    if (!read.ok) throw new Error(read.message);
    // 60 of the shop's orders differ from the file (tax) and 40 more have other items: updates.
    const numbers = [...new Set(read.read.kind === 'orderItems' ? read.read.orders.map((o) => o.etsyOrderId) : [])];
    const quoted = (a: number, b: number) => numbers.slice(a, b).map((n) => `'${n}'`).join(',');
    db.run(sql.raw(`UPDATE orders SET sales_tax_cents = sales_tax_cents + 1 WHERE shop_id = 1 AND etsy_order_id IN (${quoted(0, 60)})`));
    db.run(sql.raw(`UPDATE order_items SET qty = qty + 1 WHERE order_id IN (SELECT id FROM orders WHERE shop_id = 1 AND etsy_order_id IN (${quoted(60, 100)}))`));

    const preview = measured(db, () => buildImportPreview(db, { shopId, fileName: 'big.csv', read: read.read }));
    expect(preview.value.summary).toMatchObject({ new: 300, updated: 100, duplicate: 50 });
    expect(preview.runs).toBeLessThanOrEqual(12);
    const write = measured(db, () => runImport(db, preview.value, at));
    expect(write.value).toMatchObject({ created: 300, updated: 100, skipped: 50 });
    expect(write.runs).toBeLessThanOrEqual(45);
    if (process.env.PERF) console.log(`6,000 orders: preview ${preview.ms} ms ${preview.runs} runs · write ${write.ms} ms ${write.runs} runs`);
  });
});

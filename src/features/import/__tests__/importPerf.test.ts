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
import { bigOrderItemsCsv } from '../testing/bigCsv';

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

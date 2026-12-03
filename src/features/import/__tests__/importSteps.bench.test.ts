/** BENCH=1 npx jest importSteps.bench — S-14 steps on 1,000 / 5,000 Order Items rows (parse → preview → write). */
import { willowWithoutOrders } from '@/features/orders/testing/sampleDb';

import { buildImportPreview, readCsvText, runImport } from '..';
import { bigOrderItemsCsv } from '../testing/bigCsv';

const RUN = process.env.BENCH === '1';
function ms<T>(fn: () => T): [number, T] {
  const s = performance.now();
  const v = fn();
  return [Math.round(performance.now() - s), v];
}

(RUN ? describe : describe.skip)('S-14 steps', () => {
  for (const [orders, rows] of [
    [850, 1000],
    [4250, 5000],
  ] as const) {
    it(`${rows} rows`, () => {
      const { db, shopId } = willowWithoutOrders();
      const text = bigOrderItemsCsv(orders, rows);
      for (let warm = 0; warm < 2; warm++) readCsvText('orderItems', text);
      const [parse, r] = ms(() => readCsvText('orderItems', text));
      if (!r.ok) throw new Error(r.message);
      const [preview, p] = ms(() => buildImportPreview(db, { shopId, fileName: 'big.csv', read: r.read }));
      const [write] = ms(() => runImport(db, p, { at: '2026-12-02T10:00:00', today: '2026-12-02' }));
      // The same file again into the shop that now has its orders (duplicate check on a full shop).
      const [again] = ms(() => buildImportPreview(db, { shopId, fileName: 'big.csv', read: r.read }));
      process.stdout.write(`${rows} rows: parse ${parse} ms · preview ${preview} ms · write ${write} ms · preview on a full shop ${again} ms\n`);
    });
  }
});

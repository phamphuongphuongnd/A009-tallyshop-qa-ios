/**
 * BENCH=1 npx jest importBigShop — S-14 on a shop that already has many orders (A13, 2026-12-03: 1,000 rows on 20k
 * orders took preview 4.8 s + write 5.0 s, against 1.9 s on a small database): cost per phase.
 */
import { sql } from 'drizzle-orm';

import { seedBigData } from '@/db/testing/bigData';
import { makeTestDb } from '@/db/testing/testDb';

import { buildImportPreview, readCsvText, runImport } from '..';
import { existingOrders, shopListingMatcher } from '../importPreview';
import { overlappingCsv } from '../testing/bigShopCsv';

const RUN = process.env.BENCH === '1';
function ms<T>(fn: () => T): [number, T] {
  const s = performance.now();
  const v = fn();
  return [Math.round((performance.now() - s) * 10) / 10, v];
}

(RUN ? describe : describe.skip)('S-14 on a 20,000-order database', () => {
  it('1,000 rows, about half already there', () => {
    const db = makeTestDb();
    seedBigData(db, { orders: 20000 });
    const shopId = 1;
    const text = overlappingCsv(db, shopId, { existing: 330, fresh: 500 });
    // The file brings a different sales tax for 100 of the orders the shop has, and other items for 60 more.
    const nums = [...text.matchAll(/,(1\d{5}),/g)].map((m) => m[1]);
    const list = (a: number, b: number) => [...new Set(nums)].slice(a, b).map((n) => `'${n}'`).join(',');
    db.run(sql.raw(`UPDATE orders SET sales_tax_cents = sales_tax_cents + 1 WHERE shop_id = ${shopId} AND etsy_order_id IN (${list(0, 100)})`));
    db.run(sql.raw(`UPDATE order_items SET qty = qty + 1 WHERE order_id IN (SELECT id FROM orders WHERE shop_id = ${shopId} AND etsy_order_id IN (${list(100, 160)}))`));
    const [parse, r] = ms(() => readCsvText('orderItems', text));
    if (!r.ok) throw new Error(r.message);
    if (r.read.kind !== 'orderItems') throw new Error('kind');
    const numbers = r.read.orders.map((x) => x.etsyOrderId);
    const [existingAll] = ms(() => existingOrders(db, shopId));
    const [existing] = ms(() => existingOrders(db, shopId, numbers));
    const [matcher] = ms(() => shopListingMatcher(db, shopId));
    const [preview, p] = ms(() => buildImportPreview(db, { shopId, fileName: 'big.csv', read: r.read }));
    const [write, res] = ms(() => runImport(db, p, { at: '2026-12-03T10:00:00', today: '2026-12-03' }));
    const [again, p2] = ms(() => buildImportPreview(db, { shopId, fileName: 'big.csv', read: r.read }));
    const [writeAgain] = ms(() => runImport(db, p2, { at: '2026-12-03T10:00:01', today: '2026-12-03' }));
    process.stdout.write(
      `rows ${r.read.rowCount} · summary ${JSON.stringify(p.summary)} · result ${JSON.stringify({ c: res.created, u: res.updated, s: res.skipped })}\n` +
        `parse ${parse} · existingOrders all ${existingAll} / file's ${existing} · listing matcher ${matcher} · preview ${preview} · write ${write} · preview again ${again} · write again ${writeAgain} ms\n`,
    );
  });
});

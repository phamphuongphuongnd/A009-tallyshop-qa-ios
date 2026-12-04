/** BENCH=1 npx jest ordersList.bench — S-10 view-model cost on 5,000 / 20,000 orders (B-19, r7). */
import { seedBigData } from '@/db/testing/bigData';
import { makeTestDb } from '@/db/testing/testDb';
import { loadEngineData } from '@/db/toEngine';
import { buildModel } from '@/engine';

import { buildOrderRows, orderResultsNewestFirst, ordersListView, ordersPage, payoutStatusByOrder } from '../ordersList';

const RUN = process.env.BENCH === '1';
const time = (fn: () => unknown, runs = 5) => {
  const t: number[] = [];
  for (let i = 0; i < runs; i++) {
    const s = performance.now();
    fn();
    t.push(performance.now() - s);
  }
  return t.sort((a, b) => a - b)[Math.floor(runs / 2)].toFixed(1);
};

(RUN ? describe : describe.skip)('S-10 view-model', () => {
  for (const N of [5000, 20000]) it(`times on ${N} orders`, () => {
    const db = makeTestDb();
    seedBigData(db, { orders: N });
    const model = buildModel(loadEngineData(db, { throughMonth: '2026-12' }));
    const shopIds = [...model.shopById.keys()];
    const period = { from: '2026-11-01', to: '2026-11-30' };
    const year = { from: '2026-01-01', to: '2026-12-31' };
    const results = orderResultsNewestFirst(model, shopIds, year);
    const payouts = payoutStatusByOrder(model, shopIds);
    const lines = [
      `--- ${N} orders ---`,
      `shops ${shopIds.length}, orders ${[...model.ordersByShop.values()].reduce((n, l) => n + l.length, 0)}`,
      `payoutStatusByOrder ${time(() => payoutStatusByOrder(model, shopIds))} ms`,
      `buildOrderRows month ${time(() => buildOrderRows(model, shopIds, period))} ms · rows ${buildOrderRows(model, shopIds, period).length}`,
      `buildOrderRows year ${time(() => buildOrderRows(model, shopIds, year))} ms · rows ${buildOrderRows(model, shopIds, year).length}`,
      `ordersListView year (all rows, the pre-r7 screen) ${time(() => ordersListView(model, { shopIds, period: year, filter: 'all', query: '' }))} ms`,
      `r7: results year ${time(() => orderResultsNewestFirst(model, shopIds, year))} ms (+ payouts above, both kept per model)`,
      `r7: first page year ${time(() => ordersPage(model, { filter: 'all', query: '', limit: 40 }, results, payouts))} ms`,
      `r7: first page year, search "cand" ${time(() => ordersPage(model, { filter: 'all', query: 'cand', limit: 40 }, results, payouts))} ms`,
      `r7: first page year, filter held ${time(() => ordersPage(model, { filter: 'held', query: '', limit: 40 }, results, payouts))} ms`,
      `r7: search with no match (scans all) ${time(() => ordersPage(model, { filter: 'all', query: 'zzzz', limit: 40 }, results, payouts))} ms`,
    ];
    process.stdout.write(`${lines.join('\n')}\n`);
  });
});

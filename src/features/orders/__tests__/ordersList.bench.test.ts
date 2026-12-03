/** BENCH=1 npx jest ordersList.bench — S-10 view-model cost on 5,000 orders (B-19). */
import { seedBigData } from '@/db/testing/bigData';
import { makeTestDb } from '@/db/testing/testDb';
import { loadEngineData } from '@/db/toEngine';
import { buildModel } from '@/engine';

import { buildOrderRows, ordersListView, payoutStatusByOrder } from '../ordersList';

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

(RUN ? describe : describe.skip)('S-10 on 5,000 orders', () => {
  it('times', () => {
    const db = makeTestDb();
    seedBigData(db, { orders: 5000 });
    const model = buildModel(loadEngineData(db, { throughMonth: '2026-12' }));
    const shopIds = [...model.shopById.keys()];
    const period = { from: '2026-11-01', to: '2026-11-30' };
    const year = { from: '2026-01-01', to: '2026-12-31' };
    const lines = [
      `shops ${shopIds.length}, orders ${[...model.ordersByShop.values()].reduce((n, l) => n + l.length, 0)}`,
      `payoutStatusByOrder ${time(() => payoutStatusByOrder(model, shopIds))} ms`,
      `buildOrderRows month ${time(() => buildOrderRows(model, shopIds, period))} ms · rows ${buildOrderRows(model, shopIds, period).length}`,
      `buildOrderRows year ${time(() => buildOrderRows(model, shopIds, year))} ms · rows ${buildOrderRows(model, shopIds, year).length}`,
      `ordersListView month ${time(() => ordersListView(model, { shopIds, period, filter: 'all', query: '' }))} ms`,
      `ordersListView month query ${time(() => ordersListView(model, { shopIds, period, filter: 'all', query: 'cand' }))} ms`,
    ];
    process.stdout.write(`${lines.join('\n')}\n`);
  });
});

/** BENCH=1 npx jest orderForm.bench — S-11 work per keystroke on 5,000 orders: rules + live summary through the engine. */
import { seedBigData } from '@/db/testing/bigData';
import { makeTestDb } from '@/db/testing/testDb';
import { loadEngineData } from '@/db/toEngine';
import { buildModel } from '@/engine';

import { orderFormReducer, orderFormSummary, validateOrderForm } from '../orderForm';
import { listingChoices, loadOrderForEdit, variationChoices } from '../orderSave';

const RUN = process.env.BENCH === '1';
const median = (fn: () => unknown, runs = 21) => {
  const t: number[] = [];
  for (let i = 0; i < runs; i++) {
    const s = performance.now();
    fn();
    t.push(performance.now() - s);
  }
  return t.sort((a, b) => a - b)[Math.floor(runs / 2)].toFixed(2);
};

(RUN ? describe : describe.skip)('S-11 on 5,000 orders', () => {
  it('per keystroke', () => {
    const db = makeTestDb();
    seedBigData(db, { orders: 5000 });
    const model = buildModel(loadEngineData(db, { throughMonth: '2026-12' }));
    const data = loadOrderForEdit(db, 2500, '2026-12-02')!;
    const typed = orderFormReducer(data.values, { type: 'set', field: 'salesTax', value: '3.1' });
    const ctx = { today: '2026-12-02', orderId: 2500 };
    process.stdout.write(
      [
        `open (loadOrderForEdit) ${median(() => loadOrderForEdit(db, 2500, '2026-12-02'))} ms`,
        `validate ${median(() => validateOrderForm(typed, ctx))} ms`,
        `summary ${median(() => orderFormSummary(model, typed, data.summary))} ms`,
        `listingChoices ${median(() => listingChoices(db, typed.shopId!, { keepIds: [] }))} ms`,
        `variationChoices ${median(() => variationChoices(db, typed.items[0].listingId!))} ms`,
      ].join('\n') + '\n',
    );
  });
});

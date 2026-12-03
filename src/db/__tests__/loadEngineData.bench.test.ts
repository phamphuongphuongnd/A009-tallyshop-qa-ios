/**
 * B-11 / B-12 benchmark: `loadEngineData` and each per-table query on the real SQLite (better-sqlite3) with
 * 3 shops / 300 listings / 1,000 ad entries and 5,000 or 20,000 orders. Skipped in the normal run; run with
 *   BENCH=1 node --expose-gc node_modules/jest/bin/jest.js src/db/__tests__/loadEngineData.bench
 * Node + native SQLite is much faster than Hermes + expo-sqlite on a Galaxy A13: compare before / after, not absolutes.
 */
import { seedBigData } from '../testing/bigData';
import { makeTestDb } from '../testing/testDb';
import { ENGINE_LOADERS, engineFilter, loadEngineData } from '../toEngine';
import type { AppDb } from '../types';

const RUN = process.env.BENCH === '1';
const gc = (globalThis as { gc?: () => void }).gc;

function time<T>(fn: () => T, runs = 7): { ms: number; value: T } {
  const t: number[] = [];
  let value!: T;
  for (let i = 0; i < runs; i++) {
    const s = performance.now();
    value = fn();
    t.push(performance.now() - s);
  }
  t.sort((a, b) => a - b);
  return { ms: t[Math.floor(runs / 2)], value };
}

/** Heap kept by the result (MB), needs --expose-gc. */
function retainedMb(fn: () => unknown): number | null {
  if (!gc) return null;
  gc();
  const before = process.memoryUsage().heapUsed;
  const keep = fn();
  gc();
  const after = process.memoryUsage().heapUsed;
  void keep;
  return (after - before) / 1048576;
}

function bench(db: AppDb, label: string, shopIds?: number[]) {
  const lines: string[] = [];
  const total = time(() => loadEngineData(db, { shopIds, throughMonth: '2026-12' }));
  const mb = retainedMb(() => loadEngineData(db, { shopIds, throughMonth: '2026-12' }));
  lines.push(`${label}: loadEngineData median ${total.ms.toFixed(1)} ms · retained ${mb === null ? 'n/a' : mb.toFixed(1) + ' MB'}`);
  // Per table, through the same filter loadEngineData builds.
  const data = total.value;
  for (const k of Object.keys(ENGINE_LOADERS) as (keyof typeof ENGINE_LOADERS)[]) {
    const t = time(() => ENGINE_LOADERS[k](db, engineFilter(shopIds, '2026-12')), 5);
    lines.push(`  ${k.padEnd(13)} ${String(data[k].length).padStart(6)} rows ${t.ms.toFixed(1).padStart(7)} ms`);
  }
  process.stdout.write(`${lines.join('\n')}\n`);
  return data;
}

(RUN ? describe : describe.skip)('loadEngineData benchmark (B-11 / B-12)', () => {
  for (const n of [5000, 20000]) {
    it(`${n} orders`, () => {
      const db = makeTestDb();
      const s = performance.now();
      seedBigData(db, { orders: n });
      process.stdout.write(`seed ${n}: ${(performance.now() - s).toFixed(0)} ms\n`);
      const all = bench(db, `${n} orders, All shops`);
      expect(all.orders).toHaveLength(n);
      const one = bench(db, `${n} orders, 1 shop`, [1]);
      expect(one.orders.length).toBeGreaterThan(n / 3 - 2);
    }, 120000);
  }
});

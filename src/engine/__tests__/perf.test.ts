/**
 * product.md §3.1: recompute < 100 ms for 5,000 orders × 300 listings (rough check; strict only with PERF=1).
 * Jest's sandbox runs number-heavy loops ~10× slower than plain V8 (measured on unrelated code), so the timing runs in
 * a child `node` process on the engine transpiled to JS. Correctness of the same data is checked here in Jest.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ts from 'typescript';
import { perfData } from '../__fixtures__/perfData';
import { allShopsInPeriod, buildModel, payoutsForShop } from '..';

const ENGINE = path.join(__dirname, '..');
const YEAR = { from: '2026-01-01', to: '2026-12-31' };

function transpileEngine(outDir: string) {
  const files = [
    ...fs.readdirSync(ENGINE).filter((f) => f.endsWith('.ts')),
    ...fs.readdirSync(path.join(ENGINE, '__fixtures__')).map((f) => `__fixtures__/${f}`),
  ];
  fs.mkdirSync(path.join(outDir, '__fixtures__'), { recursive: true });
  for (const f of files) {
    const src = fs.readFileSync(path.join(ENGINE, f), 'utf8');
    const js = ts.transpileModule(src, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    fs.writeFileSync(path.join(outDir, f.replace(/\.ts$/, '.js')), js);
  }
}

const BENCH = `
const e = require('./index.js');
const { perfData } = require('./__fixtures__/perfData.js');
const d = perfData();
const year = ${JSON.stringify(YEAR)};
// Calibration: a fixed plain-JS workload (objects, Maps, sort) timed alongside the engine, so the log shows how busy
// the machine was (engine ÷ calibration stays roughly constant across machines and load).
function calibrate() {
  const xs = [];
  for (let i = 0; i < 40000; i++) xs.push({ k: (i * 7919) % 40009, v: i });
  const m = new Map();
  for (const x of xs) m.set(x.k, (m.get(x.k) || 0) + x.v);
  xs.sort((a, b) => a.k - b.k);
  return m.size + xs[0].v;
}
for (let w = 0; w < 2; w++) { e.buildModel(d); calibrate(); } // warm-up (JIT)
const runs = [];
const cal = [];
let check = null;
for (let r = 0; r < 11; r++) {
  const c0 = performance.now();
  calibrate();
  cal.push(performance.now() - c0);
  const t0 = performance.now();
  const m = e.buildModel(d);
  const all = e.allShopsInPeriod(m, [1], year);
  const p = e.payoutsForShop(m, 1);
  runs.push(performance.now() - t0);
  check = { revenue: all.revenue, net: all.listingsNet, held: p.heldByEtsyCents };
}
runs.sort((a, b) => a - b);
cal.sort((a, b) => a - b);
process.stdout.write(JSON.stringify({ min: runs[0], median: runs[5], calMedian: cal[5], check }));
`;

describe('performance', () => {
  it('same synthetic data is consistent in Jest', () => {
    const m = buildModel(perfData());
    const all = allShopsInPeriod(m, [1], YEAR);
    expect(all.orders).toBe(5000);
    expect(all.listings).toHaveLength(300);
    expect(all.listings.reduce((a, l) => a + l.revenue, 0)).toBe(all.revenue);
    expect(payoutsForShop(m, 1).orders).toHaveLength(5000);
  });

  /**
   * Strict "< 100 ms" only with PERF=1 (run it alone on a quiet machine: `PERF=1 npx jest src/engine/__tests__/perf`).
   * By default — e.g. the whole suite in parallel next to Gradle — it checks the results, logs the time and only fails
   * on a large regression (≥ 10× the target).
   */
  const STRICT = process.env.PERF === '1';
  const LIMIT_MS = STRICT ? 100 : 1000;

  it(`5,000 orders × 300 listings: build + year view + payouts, median < ${LIMIT_MS} ms in plain node${STRICT ? ' (PERF=1)' : ''}`, () => {
    const m = buildModel(perfData());
    const all = allShopsInPeriod(m, [1], YEAR);
    const expected = { revenue: all.revenue, net: all.listingsNet, held: payoutsForShop(m, 1).heldByEtsyCents };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tallyshop-perf-'));
    try {
      transpileEngine(dir);
      fs.writeFileSync(path.join(dir, 'bench.js'), BENCH);
      const out = JSON.parse(execFileSync(process.execPath, [path.join(dir, 'bench.js')], { encoding: 'utf8', timeout: 120_000 }));
      console.log(
        `engine perf (node, 11 runs): median ${out.median.toFixed(1)} ms, min ${out.min.toFixed(1)} ms · ` +
          `calibration ${out.calMedian.toFixed(1)} ms → ratio ${(out.median / out.calMedian).toFixed(2)} · limit ${LIMIT_MS} ms`,
      );
      // The transpiled engine computes the same numbers as the one under test.
      expect(out.check).toEqual(expected);
      expect(out.median).toBeLessThan(LIMIT_MS);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

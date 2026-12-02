/**
 * product.md §3.1: recompute < 100 ms for 5,000 orders × 300 listings (rough check).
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
const runs = [];
for (let r = 0; r < 7; r++) {
  const t0 = performance.now();
  const m = e.buildModel(d);
  e.allShopsInPeriod(m, [1], year);
  e.payoutsForShop(m, 1);
  runs.push(performance.now() - t0);
}
runs.sort((a, b) => a - b);
process.stdout.write(JSON.stringify({ min: runs[0], median: runs[3] }));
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

  it('5,000 orders × 300 listings: build + year view + payouts < 100 ms in plain node', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tallyshop-perf-'));
    try {
      transpileEngine(dir);
      fs.writeFileSync(path.join(dir, 'bench.js'), BENCH);
      const out = JSON.parse(execFileSync(process.execPath, [path.join(dir, 'bench.js')], { encoding: 'utf8', timeout: 60_000 }));
      console.log(`engine perf (node): min ${out.min.toFixed(1)} ms, median ${out.median.toFixed(1)} ms`);
      expect(out.median).toBeLessThan(100);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

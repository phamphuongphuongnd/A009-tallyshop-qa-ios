/**
 * B-13 (S-21 PDF, year, 5k orders × 300 listings): view-model + HTML size / rows. Jest timings are for before / after
 * comparison only (Jest is ~10× slower than Hermes for number loops); the guard is the HTML size and table rows that
 * made 18 pages and ~7 s on the emulator.
 * Before (Jest, this PC): 5k / 20k → 300 listing rows, 327 <tr>, 79 KB HTML. After: 25 + "Other", 53 <tr>, 14 KB.
 * Round 2 ("as small as possible", Jest, first call on a fresh model): year view 130 / 206 ms → ~90 / ~125 ms (no
 * engine buildReport: months computed once, totals from the shared period cache, item rows only for CSV); the same
 * view again (Format change) 1–2 ms; month view 6–15 ms; HTML 2–5 ms; "CSV – orders" 577 / 1,889 ms → ~125 / ~480 ms.
 */
import { buildModel } from '@/engine';
import { perfData } from '@/engine/__fixtures__/perfData';

import { reportHtml, reportItemsCsv } from '../reportFiles';
import { LISTINGS_CAP, TOP_LISTINGS, listingTable, reportView } from '../reportView';

const CRLF = String.fromCharCode(13, 10);
const ms = (t0: number) => Math.round(performance.now() - t0);

describe.each([5000, 20000])('S-21 year report with %i orders', (n) => {
  const model = buildModel(perfData(n));

  it('PDF HTML stays short', () => {
    let t0 = performance.now();
    const view = reportView(model, [1], { kind: 'year', year: 2026 });
    const tView = ms(t0);
    t0 = performance.now();
    const html = reportHtml(view, '2026-12-31');
    const tHtml = ms(t0);
    const rows = (html.match(/<tr/g) ?? []).length;
    t0 = performance.now();
    const again = reportView(model, [1], { kind: 'year', year: 2026 });
    const tAgain = ms(t0);
    t0 = performance.now();
    const csv = reportItemsCsv(view);
    const tCsv = ms(t0);
    console.log(
      `[B-13] ${n} orders: listings ${view.listings.length}, html ${Math.round(html.length / 1024)} KB, <tr> ${rows}, view ${tView} ms (again ${tAgain} ms), html ${tHtml} ms, csv orders ${tCsv} ms`,
    );
    // The 12 months are memoised per model: asking again (Format change) reuses them.
    expect(again.months?.[10].totals).toBe(view.months?.[10].totals);
    expect(csv.split(CRLF).length - 2).toBe(view.items().length);
    expect(rows).toBeLessThan(80);
    // Top 25 by revenue + "Other listings (275)" whose sums close the table.
    const table = listingTable(view);
    expect(view.listings.length).toBeGreaterThan(LISTINGS_CAP);
    expect(table.rows).toHaveLength(TOP_LISTINGS);
    expect(table.other?.count).toBe(view.listings.length - TOP_LISTINGS);
    expect(html).toContain(`Other listings (${view.listings.length - TOP_LISTINGS})`);
    const sum = (k: 'revenue' | 'net') => table.rows.reduce((a, l) => a + l[k], 0) + (table.other?.[k] ?? 0);
    expect(sum('revenue')).toBe(view.listings.reduce((a, l) => a + l.revenue, 0));
    expect(sum('net')).toBe(view.listings.reduce((a, l) => a + l.net, 0));
    expect(Math.min(...table.rows.map((l) => l.revenue))).toBeGreaterThanOrEqual(Math.max(0, ...view.listings.filter((l) => !table.rows.includes(l)).map((l) => l.revenue)));
  });
});

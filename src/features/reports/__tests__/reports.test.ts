/** S-21 Reports: preview, CSV + summary, PDF HTML on the §8 sample (product.md §5 S-21, §8.4, §8.5). */
import Papa from 'papaparse';

import { sampleDb } from '../../payouts/__fixtures__/sample';
import { BOM } from '../csv';
import { reportFileName, reportHtml, reportItemsCsv, reportSummaryCsv } from '../reportFiles';
import { reportFileBase, reportView, shopSlug } from '../reportView';

const TODAY = '2026-12-02';
const NOV = { kind: 'month', month: '2026-11' } as const;

function parse(csv: string): string[][] {
  expect(csv.startsWith(BOM)).toBe(true);
  expect(csv.endsWith('\r\n')).toBe(true);
  const r = Papa.parse<string[]>(csv.slice(1), { skipEmptyLines: true });
  expect(r.errors).toEqual([]);
  return r.data;
}

const cents = (s: string) => Math.round(Number(s) * 100);
const colSum = (rows: string[][], header: string[], name: string) => rows.reduce((s, r) => s + cents(r[header.indexOf(name)]), 0);

describe('S-21 Willow & Wick · Nov 2026', () => {
  const { ww, model } = sampleDb();
  const v = reportView(model([ww]), [ww], NOV);

  it('preview lines = mockup (Net profit −$2.57 = shop net §8.5); sales tax apart', () => {
    expect(v.previewTitle).toBe('Preview · Willow & Wick · Nov 2026');
    expect(v.lines.map((l) => [l.label, l.text])).toEqual([
      ['Revenue', '$582.55'],
      ['Etsy fees', '−$82.34'],
      ['Labels', '−$99.60'],
      ['Unit costs', '−$157.70'],
      ['Refunds', '−$7.48'],
      ['Etsy Ads', '−$142.00'],
      ['Overheads', '−$96.00'],
      ['Net profit', '−$2.57'],
    ]);
    expect(v.lines.at(-1)?.cents).toBe(-257);
    // Revenue − every cost = Net profit.
    const [rev, ...rest] = v.lines;
    expect(rest.slice(0, -1).reduce((s, l) => s - l.cents, rev.cents)).toBe(-257);
    expect(v.salesTax).toEqual({ label: 'Sales tax · collected and paid by Etsy', cents: 4078, text: '$40.78' });
    expect(v.feeLines.reduce((s, l) => s + l.cents, 0)).toBe(8234);
  });

  it('listing table = §8.4 Net', () => {
    expect(v.listings.map((l) => [l.name, l.units, l.revenue, l.net])).toEqual([
      ['Lavender Soy Candle 8 oz', 6, 16729, 6633],
      ['Cedar & Smoke Candle 12 oz', 7, 23460, -5021],
      ['Wax Melt Sampler', 3, 3766, 1790],
      ['Custom Name Candle', 3, 14300, 5941],
    ]);
    expect(v.months).toBeNull();
    expect(v.hasData).toBe(true);
  });

  it('file names: .pdf / .csv (orders) / -summary.csv', () => {
    expect(reportFileName(v, 'pdf')).toBe('tallyshop-willow-wick-2026-11.pdf');
    expect(reportFileName(v, 'csvOrders')).toBe('tallyshop-willow-wick-2026-11.csv');
    expect(reportFileName(v, 'csvSummary')).toBe('tallyshop-willow-wick-2026-11-summary.csv');
  });

  it('CSV: one row per order item, spec columns, no buyer column, totals = §8.5', () => {
    const [header, ...rows] = parse(reportItemsCsv(v));
    expect(header).toEqual([
      'Order',
      'Date',
      'Listing',
      'Variation',
      'Qty',
      'Revenue',
      'Transaction fee',
      'Processing fee',
      'Renewal',
      'Offsite fee',
      'Label',
      'Unit cost',
      'Refund net',
      'Profit before ads',
      'Estimated?',
    ]);
    expect(header.join(' ')).not.toMatch(/buyer|name|address|email|ship to/i);
    // 16 orders, #3406 has two items.
    expect(rows).toHaveLength(17);
    expect(colSum(rows, header, 'Revenue')).toBe(58255);
    expect(colSum(rows, header, 'Profit before ads')).toBe(23543);
    expect(colSum(rows, header, 'Refund net')).toBe(748);
    expect(colSum(rows, header, 'Transaction fee') + colSum(rows, header, 'Processing fee') + colSum(rows, header, 'Renewal') + colSum(rows, header, 'Offsite fee')).toBe(8234);
    expect(colSum(rows, header, 'Label')).toBe(9960);
    expect(colSum(rows, header, 'Unit cost')).toBe(15770);
    for (const r of rows) {
      expect(r[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const i of [5, 6, 7, 8, 9, 10, 11, 12, 13]) expect(r[i]).toMatch(/^-?\d+\.\d{2}$/);
    }
    expect(rows[0]).toEqual(['3401', '2026-11-02', 'Lavender Soy Candle 8 oz', '', '1', '28.99', '1.88', '1.18', '0.20', '0.00', '4.80', '6.50', '0.00', '14.43', 'Yes']);
    const r3405 = rows.find((r) => r[0] === '3405');
    expect(r3405?.slice(2, 4)).toEqual(['Custom Name Candle', 'Small 8 oz']);
  });

  it('summary CSV: one table, Line × Amount; matches §8.5', () => {
    const [header, ...rows] = parse(reportSummaryCsv(v));
    expect(header).toEqual(['Line', 'Amount']);
    const get = (label: string) => rows.find((r) => r[0] === label)?.[1];
    expect(get('Revenue')).toBe('582.55');
    expect(get('Etsy fees')).toBe('82.34');
    expect(get('Labels')).toBe('99.60');
    expect(get('Unit costs')).toBe('157.70');
    expect(get('Refunds')).toBe('7.48');
    expect(get('Profit before ads')).toBe('235.43');
    expect(get('Etsy Ads')).toBe('142.00');
    expect(get('Profit after ads')).toBe('93.43');
    expect(get('Overheads')).toBe('96.00');
    expect(get('Net profit')).toBe('-2.57');
    expect(get('Sales tax · collected and paid by Etsy')).toBe('40.78');
    expect(get('Orders')).toBe('16');
    expect(get('Units')).toBe('19');
  });

  it('PDF HTML: main numbers, sales tax apart, repeating thead, tabular figures, footer', () => {
    const html = reportHtml(v, TODAY);
    for (const s of ['$582.55', '−$82.34', '−$99.60', '−$157.70', '−$7.48', '−$142.00', '−$96.00', '−$2.57 ▼', '$40.78']) expect(html).toContain(s);
    expect(html).toContain('Sales tax · collected and paid by Etsy');
    expect(html).toContain('Willow &amp; Wick · Nov 2026');
    expect(html).toContain('Nov 1 – Nov 30, 2026');
    expect(html).toContain('Cedar &amp; Smoke Candle 12 oz');
    expect(html).toContain('−$50.21 ▼');
    expect(html).toContain('<thead>');
    expect(html).toContain('display:table-header-group');
    expect(html).toContain('tabular-nums');
    expect(html).not.toMatch(/position:\s*fixed|100vh/);
    expect(html).toContain('<p class="footer">Just math — not tax advice. Generated by Tallyshop on Dec 2, 2026.</p>');
    // Footer is the last thing in the document.
    expect(html.indexOf('class="footer"')).toBeGreaterThan(html.lastIndexOf('</table>'));
    expect(html).not.toContain('By month');
  });
});

describe('S-21 All shops · Nov 2026', () => {
  const { ww, sb, model } = sampleDb();
  const v = reportView(model(), [ww, sb], NOV);

  it('totals = §8.5 All shops; file name uses "all-shops"', () => {
    expect(v.shopLabel).toBe('All shops');
    expect(v.totals.revenue).toBe(87654);
    expect(v.totals.shopNet).toBe(9817);
    expect(v.fileBase).toBe('tallyshop-all-shops-2026-11');
    expect(v.shops.map((s) => [s.name, s.totals.shopNet])).toEqual([
      ['Willow & Wick', -257],
      ['Second Bloom Vintage', 10074],
    ]);
    expect(v.listings).toHaveLength(8);
  });

  it('CSV has a Shop column; "Vintage Linen Napkins, set of 4" survives quoting', () => {
    const csv = reportItemsCsv(v);
    expect(csv).toContain('"Vintage Linen Napkins, set of 4"');
    const [header, ...rows] = parse(csv);
    expect(header[0]).toBe('Shop');
    expect(rows).toHaveLength(17 + 7);
    expect(colSum(rows, header, 'Revenue')).toBe(87654);
    expect(colSum(rows, header, 'Profit before ads')).toBe(33617);
    expect(rows.some((r) => r[0] === 'Second Bloom Vintage' && r[3] === 'Vintage Linen Napkins, set of 4')).toBe(true);
  });

  it('summary CSV: a column per shop + All shops', () => {
    const [header, ...rows] = parse(reportSummaryCsv(v));
    expect(header).toEqual(['Line', 'Willow & Wick', 'Second Bloom Vintage', 'All shops']);
    expect(rows.find((r) => r[0] === 'Net profit')).toEqual(['Net profit', '-2.57', '100.74', '98.17']);
    expect(rows.find((r) => r[0] === 'Revenue')).toEqual(['Revenue', '582.55', '293.99', '876.54']);
  });

  it('PDF has the By shop table and the shop column', () => {
    const html = reportHtml(v, TODAY);
    expect(html).toContain('By shop');
    expect(html).toContain('Second Bloom Vintage');
    expect(html).toContain('$98.17');
    expect(html).toContain('All shops · Nov 2026');
  });
});

describe('S-21 year 2026', () => {
  const { ww, model } = sampleDb();
  const v = reportView(model([ww], '2026-12'), [ww], { kind: 'year', year: 2026 });

  it('12 months; November carries the sample; file name tallyshop-willow-wick-2026', () => {
    expect(v.periodLabel).toBe('2026');
    expect(v.fileBase).toBe('tallyshop-willow-wick-2026');
    expect(v.months?.map((m) => m.month)).toEqual(Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`));
    const nov = v.months?.find((m) => m.month === '2026-11');
    expect(nov?.totals.revenue).toBe(58255);
    expect(nov?.totals.shopNet).toBe(-257);
    expect(v.totals.revenue).toBe(58255);
    // Etsy Plus repeats monthly: December's $10.00 is in the year.
    expect(v.months?.find((m) => m.month === '2026-12')?.totals.overheads).toBe(1000);
  });

  it('summary CSV: months + Total columns; PDF has By month', () => {
    const [header, ...rows] = parse(reportSummaryCsv(v));
    expect(header[0]).toBe('Line');
    expect(header.slice(1, 13)).toEqual(v.months?.map((m) => m.month));
    expect(header[13]).toBe('Total');
    const revenue = rows.find((r) => r[0] === 'Revenue');
    expect(revenue?.[11]).toBe('582.55');
    expect(revenue?.[13]).toBe('582.55');
    expect(reportHtml(v, TODAY)).toContain('By month');
    expect(reportHtml(v, TODAY)).toContain('Nov 2026');
  });
});

describe('S-21 slugs and empty period', () => {
  it('slug', () => {
    expect(shopSlug('Willow & Wick')).toBe('willow-wick');
    expect(shopSlug('  Café Ré — 2 ')).toBe('cafe-re-2');
    expect(shopSlug('★★★')).toBe('shop');
    expect(reportFileBase('All shops', { kind: 'year', year: 2027 })).toBe('tallyshop-all-shops-2027');
  });

  it('a month without orders: no data, PDF still has the footer', () => {
    const { ww, model } = sampleDb();
    const v = reportView(model([ww]), [ww], { kind: 'month', month: '2026-08' });
    expect(v.hasData).toBe(false);
    expect(v.items()).toEqual([]);
    const [header, ...rows] = parse(reportItemsCsv(v));
    expect(header[0]).toBe('Order');
    expect(rows).toEqual([]);
    const html = reportHtml(v, TODAY);
    expect(html).toContain('No orders in this period.');
    expect(html).toContain('Generated by Tallyshop on Dec 2, 2026.');
  });
});

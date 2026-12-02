import { csvAmount, formatDeduction, formatLongDate, formatMoney, formatMonth, formatShortDate, formatSignedMoney } from '../format';
import { escapeHtml, pdfShell } from '../shell';

describe('pdf/format', () => {
  it('money', () => {
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(123456)).toBe('$1,234.56');
    expect(formatMoney(-5021)).toBe('−$50.21');
    expect(formatMoney(5)).toBe('$0.05');
    expect(formatSignedMoney(40061)).toBe('+$400.61');
    expect(formatSignedMoney(-14200)).toBe('−$142.00');
    expect(formatSignedMoney(0)).toBe('$0.00');
    expect(formatDeduction(8234)).toBe('−$82.34');
    expect(formatDeduction(0)).toBe('$0.00');
  });

  it('CSV amounts: dot, 2 decimals, ASCII minus, no $ or commas', () => {
    expect(csvAmount(0)).toBe('0.00');
    expect(csvAmount(123456789)).toBe('1234567.89');
    expect(csvAmount(-257)).toBe('-2.57');
    expect(csvAmount(-5)).toBe('-0.05');
  });

  it('dates', () => {
    expect(formatShortDate('2026-11-24')).toBe('Nov 24');
    expect(formatShortDate('2026-11-24', '2026-12-02')).toBe('Nov 24');
    expect(formatShortDate('2025-11-24', '2026-12-02')).toBe('Nov 24, 2025');
    expect(formatLongDate('2026-11-01')).toBe('Nov 1, 2026');
    expect(formatMonth('2026-01')).toBe('Jan 2026');
  });
});

describe('pdf/shell', () => {
  it('escapes HTML', () => {
    expect(escapeHtml(`<b>"Tom's" & Co</b>`)).toBe('&lt;b&gt;&quot;Tom&#39;s&quot; &amp; Co&lt;/b&gt;');
  });

  it('print-safe frame: neutral tokens, repeating thead, tabular numbers, footer in flow at the end', () => {
    const html = pdfShell({ title: 'T', body: '<table><thead><tr><th>A</th></tr></thead></table>', footer: 'F' });
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('thead{display:table-header-group;}');
    expect(html).toContain('font-variant-numeric:tabular-nums');
    expect(html).toContain('@page{size:letter');
    expect(html).not.toMatch(/position:\s*fixed|100vh|prefers-color-scheme/);
    expect(html.endsWith('<p class="footer">F</p></body></html>')).toBe(true);
  });
});

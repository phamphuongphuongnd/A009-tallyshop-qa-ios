/**
 * S-21 export contents: "CSV – orders" (one row per Order item), "CSV – summary" (the totals in their own file — CSV
 * can't hold two tables) and the HTML that expo-print turns into the PDF. Pure functions of the ReportView, so files always match the preview.
 * Amounts in CSV are "12.34" (no "$", ASCII minus), dates ISO. No buyer data exists in the engine rows, none is written.
 */
import type { ShopTotals } from '@/engine';
import { t } from '@/i18n';
import { csvAmount, formatLongDate, formatMoney } from '@/pdf/format';
import { escapeHtml, pdfShell } from '@/pdf/shell';

import { csvField, csvLines, csvNum, toCsv, type CsvCell, type CsvNumber } from './csv';
import type { ReportFormat, ReportListingRow, ReportView } from './reportView';

export interface ReportFile {
  name: string;
  mimeType: string;
  /** iOS share type. */
  uti: string;
}

export const CSV_TYPE = { mimeType: 'text/csv', uti: 'public.comma-separated-values-text' } as const;
export const PDF_TYPE = { mimeType: 'application/pdf', uti: 'com.adobe.pdf' } as const;

/** File name of one export: ".pdf", orders ".csv", or "-summary.csv". */
export function reportFileName(view: ReportView, format: ReportFormat): string {
  if (format === 'pdf') return `${view.fileBase}.pdf`;
  return format === 'csvOrders' ? `${view.fileBase}.csv` : `${view.fileBase}-summary.csv`;
}

const amt = (cents: number): CsvNumber => csvNum(csvAmount(cents));
const c = (k: string) => t(`payouts:s21.csv.${k}` as 'payouts:s21.csv.order');

// ---------------- CSV: one row per Order item ----------------

export function reportItemsCsv(view: ReportView): string {
  const header: string[] = [
    ...(view.multiShop ? [c('shop')] : []),
    c('order'),
    c('date'),
    c('listing'),
    c('variation'),
    c('qty'),
    c('revenue'),
    c('txnFee'),
    c('procFee'),
    c('renewal'),
    c('offsiteFee'),
    c('label'),
    c('unitCost'),
    c('refundNet'),
    c('profitBeforeAds'),
    c('estimated'),
  ];
  // Perf (20k items): one string per row, amounts straight from csvAmount (digits, "-", "." never need quoting), each
  // distinct text escaped once (listing / variation / shop names repeat on every row), labels looked up once.
  const memo = new Map<string, string>();
  const text = (v: string) => {
    let out = memo.get(v);
    if (out === undefined) {
      out = csvField(v);
      memo.set(v, out);
    }
    return out;
  };
  const yes = csvField(c('yes'));
  const no = csvField(c('no'));
  const lines: string[] = [header.map(csvField).join(',')];
  for (const r of view.items()) {
    lines.push(
      (view.multiShop ? `${text(r.shopName)},` : '') +
        `${text(r.etsyOrderId ?? '')},${r.date},${text(r.listingName)},${text(r.variationName)},${r.qty},` +
        `${csvAmount(r.revenue)},${csvAmount(r.txnFee)},${csvAmount(r.procFee)},${csvAmount(r.renewalFee)},${csvAmount(r.offsiteFee)},` +
        `${csvAmount(r.label)},${csvAmount(r.unitCost)},${csvAmount(r.refundNet)},${csvAmount(r.profitBeforeAds)},${r.estimated ? yes : no}`,
    );
  }
  return csvLines(lines);
}

// ---------------- CSV: summary ----------------

type SummaryKey =
  | 'revenue'
  | 'txnFee'
  | 'procFee'
  | 'renewalFee'
  | 'offsiteFee'
  | 'etsyFees'
  | 'labels'
  | 'unitCosts'
  | 'refunds'
  | 'profitBeforeAds'
  | 'etsyAds'
  | 'listingsNet'
  | 'overheads'
  | 'netProfit'
  | 'salesTax'
  | 'orders'
  | 'units';

const SUMMARY: { key: SummaryKey; get: (s: ShopTotals) => number; count?: boolean }[] = [
  { key: 'revenue', get: (s) => s.revenue },
  { key: 'txnFee', get: (s) => s.txnFee },
  { key: 'procFee', get: (s) => s.procFee },
  { key: 'renewalFee', get: (s) => s.renewalFee },
  { key: 'offsiteFee', get: (s) => s.offsiteFee },
  { key: 'etsyFees', get: (s) => s.etsyFees },
  { key: 'labels', get: (s) => s.labels },
  { key: 'unitCosts', get: (s) => s.unitCosts },
  { key: 'refunds', get: (s) => s.refunds },
  { key: 'profitBeforeAds', get: (s) => s.profitBeforeAds },
  { key: 'etsyAds', get: (s) => s.adSpendCents },
  { key: 'listingsNet', get: (s) => s.listingsNet },
  { key: 'overheads', get: (s) => s.overheads },
  { key: 'netProfit', get: (s) => s.shopNet },
  { key: 'salesTax', get: (s) => s.salesTax },
  { key: 'orders', get: (s) => s.orders, count: true },
  { key: 'units', get: (s) => s.units, count: true },
];

const summaryLabel = (k: SummaryKey) => (k === 'salesTax' ? t('payouts:s21.salesTaxNote') : t(`payouts:s21.lines.${k}`));

/**
 * One table, one row per line; costs as positive amounts (like the item columns). Columns:
 * a month of one shop → "Amount"; a month of All shops → each shop + "All shops"; a year → each month (ISO) + "Total".
 */
export function reportSummaryCsv(view: ReportView): string {
  let cols: { title: string; totals: ShopTotals }[];
  if (view.months) {
    cols = [...view.months.map((m) => ({ title: m.month, totals: m.totals })), { title: c('total'), totals: view.totals }];
  } else if (view.multiShop) {
    cols = [...view.shops.map((s) => ({ title: s.name, totals: s.totals })), { title: view.shopLabel, totals: view.totals }];
  } else {
    cols = [{ title: c('amount'), totals: view.totals }];
  }
  const header: CsvCell[] = [c('line'), ...cols.map((x) => x.title)];
  const rows = SUMMARY.map((line) => [
    summaryLabel(line.key),
    ...cols.map((x) => (line.count ? line.get(x.totals) : amt(line.get(x.totals)))),
  ]);
  return toCsv([header, ...rows]);
}

// ---------------- PDF (HTML) ----------------

const e = escapeHtml;

/** Profit-like amount: negative in loss colour with ▼ (never colour alone). */
function signed(cents: number): string {
  return cents < 0 ? `<span class="loss">${e(formatMoney(cents))} ▼</span>` : e(formatMoney(cents));
}

const numTd = (html: string) => `<td class="num">${html}</td>`;
const money = (cents: number) => numTd(e(formatMoney(cents)));
const th = (label: string, num = false) => `<th${num ? ' class="num"' : ''}>${e(label)}</th>`;
const col = (k: string) => t(`payouts:s21.columns.${k}` as 'payouts:s21.columns.shop');

function summaryTable(view: ReportView): string {
  const fees = view.feeLines.map((l) => `<tr><td class="small">&nbsp;&nbsp;${e(l.label)}</td>${numTd(`<span class="small">${e(l.text)}</span>`)}</tr>`).join('');
  const rows = view.lines
    .map((l) => {
      const value = l.total ? signed(l.cents) : e(l.text);
      const row = `<tr${l.total ? ' class="total"' : ''}><td>${e(l.label)}</td>${numTd(value)}</tr>`;
      // The fee split goes right under "Etsy fees".
      return l.key === 'etsyFees' ? row + fees : row;
    })
    .join('');
  return `<table class="summary"><tbody>${rows}</tbody></table>
<p class="note">${e(view.salesTax.label)}<span class="num">${e(view.salesTax.text)}</span></p>`;
}

function shopsTable(view: ReportView): string {
  if (!view.multiShop) return '';
  const head = [col('shop'), col('revenue'), col('etsyFees'), col('labels'), col('unitCosts'), col('refunds'), col('adSpend'), t('payouts:s21.lines.overheads'), t('payouts:s21.lines.netProfit')];
  const body = view.shops
    .map(
      (s) =>
        `<tr><td>${e(s.name)}</td>${money(s.totals.revenue)}${money(s.totals.etsyFees)}${money(s.totals.labels)}${money(s.totals.unitCosts)}${money(s.totals.refunds)}${money(s.totals.adSpendCents)}${money(s.totals.overheads)}${numTd(signed(s.totals.shopNet))}</tr>`,
    )
    .join('');
  return `<h2>${e(t('payouts:s21.byShop'))}</h2><table><thead><tr>${head.map((h, i) => th(h, i > 0)).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

function listingRow(view: ReportView, r: ReportListingRow): string {
  const shop = view.multiShop ? `<td>${e(r.shopName)}</td>` : '';
  if (r.kind === 'shopLevelAds') {
    return `<tr>${shop}<td>${e(r.name)}</td><td class="num"></td><td class="num"></td><td class="num"></td><td class="num"></td><td class="num"></td><td class="num"></td>${money(r.adSpend)}${numTd(signed(r.net))}</tr>`;
  }
  return `<tr>${shop}<td>${e(r.name)}</td>${numTd(String(r.units))}${money(r.revenue)}${money(r.etsyFees)}${money(r.labels)}${money(r.unitCosts)}${money(r.refunds)}${money(r.adSpend)}${numTd(signed(r.net))}</tr>`;
}

function listingsTable(view: ReportView): string {
  if (view.listings.length === 0) return '';
  const head = [
    ...(view.multiShop ? [[col('shop'), false] as const] : []),
    [col('listing'), false] as const,
    [col('units'), true] as const,
    [col('revenue'), true] as const,
    [col('etsyFees'), true] as const,
    [col('labels'), true] as const,
    [col('unitCosts'), true] as const,
    [col('refunds'), true] as const,
    [col('adSpend'), true] as const,
    [col('net'), true] as const,
  ];
  const table = view.table;
  const rows = [...table.rows, ...(table.other ? [table.other] : [])];
  return `<h2>${e(t('payouts:s21.byListing'))}</h2><table><thead><tr>${head.map(([h, n]) => th(h, n)).join('')}</tr></thead><tbody>${rows
    .map((r) => listingRow(view, r))
    .join('')}</tbody></table>`;
}

function monthsTable(view: ReportView): string {
  if (!view.months) return '';
  const head = [col('month'), col('revenue'), col('etsyFees'), col('labels'), col('unitCosts'), col('refunds'), t('payouts:s21.lines.etsyAds'), t('payouts:s21.lines.overheads'), t('payouts:s21.lines.netProfit')];
  const row = (label: string, s: ShopTotals, total = false) =>
    `<tr${total ? ' class="total"' : ''}><td>${e(label)}</td>${money(s.revenue)}${money(s.etsyFees)}${money(s.labels)}${money(s.unitCosts)}${money(s.refunds)}${money(s.adSpendCents)}${money(s.overheads)}${numTd(signed(s.shopNet))}</tr>`;
  const body = view.months.map((m) => row(m.label, m.totals)).join('') + row(t('payouts:s21.csv.total'), view.totals, true);
  return `<h2>${e(t('payouts:s21.byMonth'))}</h2><table><thead><tr>${head.map((h, i) => th(h, i > 0)).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

/** PDF footer: "Just math — not tax advice. Generated by Tallyshop on Dec 2, 2026." (`today` = device-local date). */
export function reportFooter(today: string): string {
  return t('payouts:s21.footer', { date: formatLongDate(today) });
}

export function reportHtml(view: ReportView, today: string): string {
  const title = `${t('payouts:s21.reportTitle')} · ${view.shopLabel} · ${view.periodLabel}`;
  const estimated = view.hasEstimated ? `<p class="small">${e(t('payouts:s21.estimatedNote'))}</p>` : '';
  const body = [
    `<p class="brand">${e(t('common:appName'))}</p>`,
    `<h1>${e(`${view.shopLabel} · ${view.periodLabel}`)}</h1>`,
    `<p class="sub">${e(t('payouts:s21.reportTitle'))} · ${e(view.rangeLabel)}</p>`,
    view.hasData ? summaryTable(view) : `<p>${e(t('payouts:s21.noData'))}</p>`,
    view.hasData ? shopsTable(view) : '',
    view.hasData ? monthsTable(view) : '',
    view.hasData ? listingsTable(view) : '',
    estimated,
  ].join('\n');
  return pdfShell({ title: e(title), body, footer: e(reportFooter(today)) });
}

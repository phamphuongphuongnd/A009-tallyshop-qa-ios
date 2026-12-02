/**
 * Shared PDF page frame for expo-print (HTML → PDF on the phone's WebView). Print-safe on purpose:
 * - neutral ink-on-white tokens (no theme colours, no dark mode, no background fills that printers drop);
 * - `<thead>` repeats on every page (`display: table-header-group`), rows never split across pages;
 * - tabular figures for every amount column;
 * - the footer is ordinary flow content after the last table — no `position: fixed` and no `100vh` box, which on
 *   Android left a blank last page and a footer in the middle of the page (A008 B-57).
 * Every string passed in must already be escaped with `escapeHtml` (this file only adds markup).
 */

/** Print colours (CSS custom properties); loss red stays readable in greyscale next to its "−" sign / ▼. */
export const PDF_TOKENS = {
  ink: '#1c1b19',
  muted: '#5c5a55',
  rule: '#d6d3cc',
  ruleStrong: '#1c1b19',
  zebra: '#f4f3f0',
  loss: '#a3261b',
  gain: '#2f5d2a',
} as const;

const AMP = /&/g;
const LT = /</g;
const GT = />/g;
const QUOT = /"/g;
const APOS = /'/g;

export function escapeHtml(s: string): string {
  return s.replace(AMP, '&amp;').replace(LT, '&lt;').replace(GT, '&gt;').replace(QUOT, '&quot;').replace(APOS, '&#39;');
}

const css = `
:root{--ink:${PDF_TOKENS.ink};--muted:${PDF_TOKENS.muted};--rule:${PDF_TOKENS.rule};--rule-strong:${PDF_TOKENS.ruleStrong};--zebra:${PDF_TOKENS.zebra};--loss:${PDF_TOKENS.loss};--gain:${PDF_TOKENS.gain};}
@page{size:letter;margin:14mm 12mm 16mm 12mm;}
*{box-sizing:border-box;}
html,body{margin:0;padding:0;background:#fff;color:var(--ink);}
body{font-family:-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;font-size:10.5pt;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
.brand{font-size:9pt;color:var(--muted);letter-spacing:.04em;text-transform:uppercase;margin:0 0 2pt;}
h1{font-size:17pt;margin:0 0 2pt;font-weight:700;}
h2{font-size:11.5pt;margin:16pt 0 5pt;font-weight:700;page-break-after:avoid;break-after:avoid;}
.sub{color:var(--muted);margin:0 0 10pt;}
table{width:100%;border-collapse:collapse;margin:0 0 4pt;}
thead{display:table-header-group;}
tfoot{display:table-row-group;}
tr{page-break-inside:avoid;break-inside:avoid;}
th{font-size:8.5pt;font-weight:600;color:var(--muted);text-align:left;padding:4pt 5pt;border-bottom:1pt solid var(--rule-strong);vertical-align:bottom;}
td{padding:3.5pt 5pt;border-bottom:.5pt solid var(--rule);vertical-align:top;}
tbody tr:nth-child(even) td{background:var(--zebra);}
.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-feature-settings:"tnum" 1;}
th.num{text-align:right;}
.loss{color:var(--loss);}
.gain{color:var(--gain);}
.total td{font-weight:700;border-top:1pt solid var(--rule-strong);border-bottom:none;background:#fff;}
.summary{width:auto;min-width:60%;}
.summary td:first-child{padding-right:24pt;}
.note{margin:8pt 0 0;padding:6pt 8pt;border:.5pt solid var(--rule);color:var(--ink);}
.note .num{float:right;}
.small{font-size:8.5pt;color:var(--muted);}
.footer{margin-top:18pt;padding-top:6pt;border-top:.5pt solid var(--rule);font-size:8.5pt;color:var(--muted);}
`;

export interface PdfShellInput {
  /** Document title (already escaped). */
  title: string;
  /** Page content (escaped markup). */
  body: string;
  /** Last line of the document (escaped). */
  footer: string;
}

export function pdfShell({ title, body, footer }: PdfShellInput): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>${css}</style></head><body>${body}<p class="footer">${footer}</p></body></html>`;
}

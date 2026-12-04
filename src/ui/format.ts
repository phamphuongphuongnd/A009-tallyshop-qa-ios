/**
 * Display formatting of the design-system README (Money, ROAS, percent). Pure, unit-tested. Amounts are integer cents
 * from the engine; this file only formats, never rounds money differently from the engine.
 * TODO(merge 1B): if the engine ships its own formatters, keep one set (coordinator decides) — same output rules.
 */

/** True minus sign (U+2212), as the mockup prints "−$50.21". */
export const MINUS = '−';

/** Word joiner (U+2060): zero width, forbids a line break on either side. */
export const WORD_JOINER = String.fromCharCode(0x2060);

/**
 * Keep the sign glued to the amount when a line wraps ("After labor −" / "$1.59" on two lines, Android 200 %, A009 B-39):
 * Android's line breaker may break after "−". Only for amounts shown inside running text; the text content of
 * `formatMoney` itself stays plain.
 */
export const glueSign = (s: string) => s.replace(/−(?=[$\d])/g, `${MINUS}${WORD_JOINER}`);

const commas = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** 123456 → "$1,234.56"; -5021 → "−$50.21"; 0 → "$0.00". */
export function formatMoney(cents: number): string {
  const c = Math.round(cents);
  const abs = Math.abs(c);
  return `${c < 0 ? MINUS : ''}$${commas(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
}

/** What a screen reader says for an amount: "minus $50.21" (the "−" glyph is read inconsistently). */
export function moneyA11y(cents: number): string {
  const s = formatMoney(Math.abs(cents));
  return cents < 0 ? `minus ${s}` : s;
}

/** 1.9 → "1.90×"; null → "—" (no ads / n/a decided by the caller). */
export function formatRoas(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return '—';
  return `${x.toFixed(2)}×`;
}

/** -21.4 → "−21.4%"; one decimal as the mockup's margins ("41.5%", "8.0%"). */
export function formatPercent(pct: number, decimals = 1): string {
  const s = Math.abs(pct).toFixed(decimals);
  return `${pct < 0 ? MINUS : ''}${s}%`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Short English month name, 1-based: 11 → "Nov". */
export const monthName = (m: number) => MONTHS[m - 1] ?? '';

/** '2026-11-24' → "Nov 24, 2026" (the app is English / USD only; no time zone involved). */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${monthName(m!)} ${d}, ${y}`;
}

/** '2026-11' → "Nov 2026". */
export function formatMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${monthName(m!)} ${y}`;
}

/**
 * Money / percent field text ⇄ integers (Field.md: numeric keypad, "$" prefix, 2 decimals, thousands commas on blur;
 * percent 0–100 with 2 decimals). Pure: unit-tested in __tests__/fieldInput.test.ts.
 */

/** Largest amount a field accepts ($99,999,999.99) — keeps cents a safe integer and the layout sane. */
export const MAX_CENTS = 9_999_999_999;

/**
 * What the user may have typed so far, cleaned while typing: digits, one '.', at most 2 decimals; commas / '$' / '%'
 * / spaces dropped. "1,650.509" → "1650.50", "$12" → "12", "1.2.3" → "1.23".
 */
export function cleanDecimalTyping(text: string): string {
  let s = text.replace(/[^0-9.]/g, '');
  const dot = s.indexOf('.');
  if (dot >= 0) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
  const [whole, dec] = s.split('.');
  const w = (whole ?? '').replace(/^0+(?=\d)/, '');
  return dec === undefined ? w : `${w}.${dec.slice(0, 2)}`;
}

export type FieldParse = { value: number | null; error?: 'invalid' | 'tooLarge' };

/** "12.5" → 1250 (hundredths). Shared by money (cents) and percent (basis points). */
function parseHundredths(text: string, max: number): FieldParse {
  const s = text.replace(/[\s,$%]/g, '');
  if (s === '') return { value: null };
  if (!/^\d*(\.\d{0,2})?$/.test(s) || s === '.') return { value: null, error: 'invalid' };
  const [whole, dec = ''] = s.split('.');
  const v = Number(whole || '0') * 100 + Number(dec.padEnd(2, '0'));
  if (!Number.isSafeInteger(v) || v > max) return { value: null, error: 'tooLarge' };
  return { value: v };
}

/** Field text → cents. Empty → null (no error: "required" is the screen's rule). */
export const parseMoney = (text: string) => parseHundredths(text, MAX_CENTS);

/** Field text → basis points (6.50 % → 650), 0–100 %. */
export const parsePercent = (text: string) => parseHundredths(text, 10_000);

/** Cents → field text when not focused: "1,650.00" (2 decimals, commas, no "$" — the field shows it). */
export function formatMoneyField(cents: number | null | undefined): string {
  if (cents == null) return '';
  const abs = Math.abs(Math.round(cents));
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${cents < 0 ? '-' : ''}${whole}.${String(abs % 100).padStart(2, '0')}`;
}

/** Basis points → "6.50" (the field shows "%"). */
export function formatPercentField(bp: number | null | undefined): string {
  if (bp == null) return '';
  return `${Math.floor(bp / 100)}.${String(bp % 100).padStart(2, '0')}`;
}

/** Hundredths → text while editing: "1650.5" stays as typed; a stored value shows "1650" / "1650.50". */
export function editHundredths(v: number | null | undefined): string {
  if (v == null) return '';
  const abs = Math.abs(Math.round(v));
  const rest = abs % 100;
  return `${Math.floor(abs / 100)}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

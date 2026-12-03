/**
 * CSV writer (RFC 4180): CRLF between records, a field is quoted when it holds a comma, a double quote, CR or LF, and
 * quotes inside are doubled. Text cells that a spreadsheet would run as a formula (= + - @, tab, CR at the start) get a
 * leading apostrophe (CSV injection — listing names are typed by the user or come from Etsy). Numbers are written as
 * given, so "-50.21" stays a number. A UTF-8 BOM goes first so Excel reads "—" and "é" right.
 */
export type CsvCell = string | number | null | undefined;

/** A number already formatted for CSV (e.g. `csvAmount()` output): never apostrophe-escaped. */
export interface CsvNumber {
  num: string;
}
export const csvNum = (num: string): CsvNumber => ({ num });

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvField(v: CsvCell | CsvNumber): string {
  if (v === null || v === undefined) return '';
  let s: string;
  if (typeof v === 'number') s = String(v);
  else if (typeof v === 'object') s = v.num;
  else s = FORMULA_START.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const BOM = '\uFEFF';

/** Records already joined with commas → the file (BOM, CRLF between and after records). */
export function csvLines(lines: readonly string[]): string {
  return BOM + lines.join('\r\n') + '\r\n';
}

export function toCsv(rows: readonly (readonly (CsvCell | CsvNumber)[])[]): string {
  return csvLines(rows.map((r) => r.map(csvField).join(',')));
}

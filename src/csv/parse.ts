/**
 * Low-level CSV reading for Etsy exports (product.md §6): columns by name (case-insensitive, trimmed, BOM removed),
 * dates "MM/DD/YY", "MM/DD/YYYY", "YYYY-MM-DD", money "$1,234.56" / "1234.56". Buyer columns are dropped on read.
 */
import Papa from 'papaparse';

/** One data row: normalized header → cell (trimmed). Buyer columns never appear. */
export type CsvRecord = Record<string, string>;

export interface CsvRow {
  /** Row number as a spreadsheet shows it (header = its own row number, usually 1). */
  rowNumber: number;
  cells: CsvRecord;
}

export interface CsvTable {
  /** Normalized headers kept (buyer columns removed). */
  headers: string[];
  /** Buyer / personal columns that were present and dropped. */
  droppedColumns: string[];
  rows: CsvRow[];
}

export type CsvFileErrorKind = 'unreadable' | 'empty' | 'missingColumn';

export interface CsvFileError {
  kind: CsvFileErrorKind;
  /** For missingColumn: the column as Etsy names it, e.g. "Order ID". */
  column?: string;
  message: string;
}

export type CsvRowErrorCode = 'missingValue' | 'currency' | 'badNumber' | 'badDate';

export interface CsvRowError {
  rowNumber: number;
  code: CsvRowErrorCode;
  column: string;
  value: string;
  message: string;
}

export function normalizeHeader(h: string): string {
  return h.replace(/^﻿/, '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * "Never saved" (§6): Buyer, Full Name, First/Last Name, Ship Name, Ship Address*, Ship City/State/Zipcode/Country,
 * Buyer User ID, email — plus "Street 1/2" (the Orders file's address columns).
 */
export function isBuyerColumn(normalizedHeader: string): boolean {
  const h = normalizedHeader;
  return (
    h === 'buyer' ||
    h === 'full name' ||
    h === 'first name' ||
    h === 'last name' ||
    h === 'ship name' ||
    h.startsWith('ship address') ||
    h.startsWith('street') ||
    h === 'ship city' ||
    h === 'ship state' ||
    h === 'ship zipcode' ||
    h === 'ship zip' ||
    h === 'ship country' ||
    h === 'buyer user id' ||
    h.includes('email')
  );
}

/** Parse CSV text into rows keyed by normalized header; empty lines skipped; buyer columns dropped. */
export function readTable(text: string): CsvTable | CsvFileError {
  let data: string[][];
  try {
    const res = Papa.parse<string[]>(text.replace(/^﻿/, ''), { header: false, skipEmptyLines: false });
    data = res.data;
  } catch {
    return { kind: 'unreadable', message: "This file can't be read as CSV." };
  }
  const blank = (r: string[]) => r.every((c) => (c ?? '').trim() === '');
  let h = 0;
  while (h < data.length && blank(data[h])) h++;
  if (h >= data.length) return { kind: 'empty', message: 'This file has no rows.' };

  const raw = data[h].map(normalizeHeader);
  const keep: { idx: number; name: string }[] = [];
  const dropped: string[] = [];
  raw.forEach((name, idx) => {
    if (name === '') return;
    if (isBuyerColumn(name)) dropped.push(name);
    else if (!keep.some((k) => k.name === name)) keep.push({ idx, name });
  });

  const rows: CsvRow[] = [];
  for (let i = h + 1; i < data.length; i++) {
    const r = data[i];
    if (blank(r)) continue;
    const cells: CsvRecord = {};
    for (const k of keep) cells[k.name] = (r[k.idx] ?? '').trim();
    rows.push({ rowNumber: i + 1, cells });
  }
  return { headers: keep.map((k) => k.name), droppedColumns: dropped, rows };
}

export function isFileError(x: unknown): x is CsvFileError {
  return typeof x === 'object' && x !== null && 'kind' in x && 'message' in x && !('rows' in x);
}

/** First required column (Etsy spelling) missing from the table, if any. */
export function missingColumn(table: CsvTable, required: readonly string[]): string | undefined {
  return required.find((c) => !table.headers.includes(normalizeHeader(c)));
}

/**
 * Money to integer cents: "$1,234.56", "1234.56", "-$5.00", "($5.00)", "12", "USD 3.10". Empty → null.
 * Anything else → NaN (caller reports a row error). No float math: cents are read from the digits.
 */
export function parseMoneyCents(s: string): number | null {
  return memo(moneyMemo, s, parseMoneyUncached);
}

/**
 * Speed (S-14, a 1,000-row file on Hermes): dates and amounts repeat on most rows ("11/24/2026", "34.00", "0.00"), and
 * each parse runs several regexes — slow on Hermes. Results are kept per distinct text (bounded, pure functions).
 */
const MEMO_MAX = 4096;
const moneyMemo = new Map<string, number | null>();
const dateMemo = new Map<string, string | null>();
function memo<T>(cache: Map<string, T>, key: string, compute: (k: string) => T): T {
  const hit = cache.get(key);
  if (hit !== undefined || cache.has(key)) return hit as T;
  if (cache.size >= MEMO_MAX) cache.clear();
  const v = compute(key);
  cache.set(key, v);
  return v;
}

function parseMoneyUncached(s: string): number | null {
  let t = s.trim();
  if (t === '') return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) {
    neg = true;
    t = t.slice(1, -1).trim();
  }
  if (t.startsWith('-')) {
    neg = !neg;
    t = t.slice(1).trim();
  }
  t = t.replace(/^(usd|us\$|\$)\s*/i, '').replace(/\s*usd$/i, '');
  if (t.startsWith('-')) {
    neg = !neg;
    t = t.slice(1);
  }
  t = t.replace(/,/g, '');
  const m = /^(\d*)(?:\.(\d*))?$/.exec(t);
  if (!m || (m[1] === '' && !m[2])) return NaN;
  const frac = m[2] ?? '';
  let cents = Number(m[1] || '0') * 100 + Number((frac + '00').slice(0, 2));
  // More than 2 decimals: round half-up on the third.
  if (frac.length > 2 && Number(frac[2]) >= 5) cents += 1;
  return neg ? -cents : cents;
}

/** "MM/DD/YY", "MM/DD/YYYY" (also M/D), "YYYY-MM-DD" → ISO date; anything else → null. Two-digit years are 20YY. */
export function parseCsvDate(s: string): string | null {
  return memo(dateMemo, s, parseDateUncached);
}

function parseDateUncached(s: string): string | null {
  const t = s.trim();
  let y: number;
  let m: number;
  let d: number;
  let mm = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/.exec(t);
  if (mm) {
    y = Number(mm[1]);
    m = Number(mm[2]);
    d = Number(mm[3]);
  } else {
    mm = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:\s.*)?$/.exec(t);
    if (!mm) return null;
    m = Number(mm[1]);
    d = Number(mm[2]);
    y = mm[3].length === 2 ? 2000 + Number(mm[3]) : Number(mm[3]);
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const back = new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  return back === iso ? iso : null;
}

/** Whole number ≥ 0 ("2", "2.0"); anything else → NaN. */
export function parseCount(s: string): number {
  const t = s.trim().replace(/,/g, '');
  if (!/^\d+(\.0+)?$/.test(t)) return NaN;
  return Number(t.split('.')[0]);
}

/** Listing names compare without case and extra spaces. */
export function normalizeName(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Column names as the readers spell them ("Sale Date") → normalized key, once (not 3 regexes per cell). */
const HEADER_KEYS = new Map<string, string>();

/** Row reader with error collection, used by the three file readers. */
export class RowReader {
  readonly errors: CsvRowError[] = [];
  private failed = false;
  constructor(private readonly row: CsvRow) {}

  get ok(): boolean {
    return !this.failed;
  }

  private fail(code: CsvRowErrorCode, column: string, value: string, message: string) {
    this.failed = true;
    this.errors.push({ rowNumber: this.row.rowNumber, code, column, value, message: `Row ${this.row.rowNumber}: ${message}` });
  }

  raw(column: string): string {
    let key = HEADER_KEYS.get(column);
    if (key === undefined) {
      key = normalizeHeader(column);
      HEADER_KEYS.set(column, key);
    }
    return this.row.cells[key] ?? '';
  }

  text(column: string, required = false): string {
    const v = this.raw(column);
    if (required && v === '') this.fail('missingValue', column, v, `${column} is empty.`);
    return v;
  }

  date(column: string): string {
    const v = this.raw(column);
    if (v === '') {
      this.fail('missingValue', column, v, `${column} is empty.`);
      return '';
    }
    const d = parseCsvDate(v);
    if (d === null) {
      this.fail('badDate', column, v, `${column} "${v}" is not a date.`);
      return '';
    }
    return d;
  }

  /** Cents; empty → `fallback` (or an error when required). */
  money(column: string, opts: { required?: boolean; fallback?: number | null } = {}): number | null {
    const v = this.raw(column);
    const c = parseMoneyCents(v);
    if (c === null) {
      if (opts.required) this.fail('missingValue', column, v, `${column} is empty.`);
      return opts.fallback === undefined ? null : opts.fallback;
    }
    if (Number.isNaN(c)) {
      this.fail('badNumber', column, v, `${column} "${v}" is not an amount.`);
      return opts.fallback === undefined ? null : opts.fallback;
    }
    return c;
  }

  count(column: string): number {
    const v = this.raw(column);
    if (v === '') {
      this.fail('missingValue', column, v, `${column} is empty.`);
      return 0;
    }
    const n = parseCount(v);
    if (Number.isNaN(n)) {
      this.fail('badNumber', column, v, `${column} "${v}" is not a whole number.`);
      return 0;
    }
    return n;
  }

  /** Currency column, when present, must be USD. */
  usd(column = 'Currency'): void {
    const v = this.raw(column);
    if (v !== '' && v.toUpperCase() !== 'USD') {
      this.fail('currency', column, v, `Currency is ${v} — only USD shops are supported.`);
    }
  }
}

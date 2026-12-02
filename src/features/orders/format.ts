/**
 * Small text helpers for S-10 … S-14: money and dates as the screens and error messages show them, and money typed into
 * a form ("$1,234.56", "12.5") → cents. Pure, no React. Money uses 1D's formatter / field parser (one set of rules).
 */
import { todayIso } from '@/state/today';
import { parseMoney } from '@/ui/fieldInput';
import { formatMoney } from '@/ui/format';

export { todayIso };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 5221 → "$52.21", -5021 → "−$50.21" (U+2212, product.md §5.0), 123456 → "$1,234.56" (1D `formatMoney`). */
export const formatUsd = formatMoney;

/** "2026-11-26" → "Nov 26". */
export function formatDay(iso: string): string {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
}

/** "2026-11-11" → "Nov 11, 2026". */
export function formatFullDate(iso: string): string {
  return `${formatDay(iso)}, ${iso.slice(0, 4)}`;
}

/** "2026-11" or "2026-11-30" → "Nov 2026". */
export function formatMonth(iso: string): string {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
}

/** Local timestamp "YYYY-MM-DDTHH:MM:SS" (no "Z": a UTC string shows the wrong day near midnight — A008 B-52). */
export function nowLocalIso(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${todayIso(now)}T${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
}

/** Valid calendar date "YYYY-MM-DD". */
export function isIsoDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))));
  return d.toISOString().slice(0, 10) === s;
}

export type MoneyInput = { ok: true; cents: number | null } | { ok: false };

/**
 * A money field's text → cents. Empty → `cents: null` (the field decides if that is allowed). "$", "," and spaces are
 * ignored; at most 2 decimals; never negative (§5.0 "không âm").
 */
export function parseMoneyInput(text: string): MoneyInput {
  if (/-/.test(text)) return { ok: false };
  const r = parseMoney(text);
  return r.error ? { ok: false } : { ok: true, cents: r.value };
}

/** Cents → the text a money field starts with when editing: 1250 → "12.50", 0 → "0.00". */
export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

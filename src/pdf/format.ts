/**
 * Formatting for exported files and the 2D view-models (S-17, S-18, S-21). Pure; no Intl (same output on Hermes and
 * Jest). Amounts are integer cents from the engine — this file never rounds money. Money text comes from the UI kit's
 * formatter (`@/ui/format`, 1D) so screens, CSV previews and PDFs print the same "−$50.21".
 */
import type { IsoDate, IsoMonth } from '@/engine';
import { formatMoney } from '@/ui/format';

export { MINUS, formatMoney } from '@/ui/format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Signed for a "+ / −" table: 40061 → "+$400.61", -14200 → "−$142.00", 0 → "$0.00". */
export function formatSignedMoney(cents: number): string {
  return cents > 0 ? `+${formatMoney(cents)}` : formatMoney(cents);
}

/** A deduction shown as "−$82.34" (0 → "$0.00"). */
export function formatDeduction(cents: number): string {
  return formatMoney(-cents);
}

/** CSV amount: plain dollars with 2 decimals, ASCII minus, no "$" or thousands separator: -5021 → "-50.21". */
export function csvAmount(cents: number): string {
  // Integer cents / 100 → toFixed(2) is exact (checked for every value in ±$20,000) and ~3× faster than building the
  // string by hand — it runs 9 times per order item in "CSV – orders". `|| 0` keeps −0 as "0.00".
  return (Math.round(cents) / 100 || 0).toFixed(2);
}

const parts = (d: IsoDate) => {
  const [y, m, day] = d.split('-').map(Number);
  return { y, m, day };
};

/** "2026-11-24" → "Nov 24"; another year than `today` → "Nov 24, 2025". */
export function formatShortDate(d: IsoDate, today?: IsoDate): string {
  const { y, m, day } = parts(d);
  const sameYear = today === undefined || parts(today).y === y;
  return `${MONTHS[m - 1]} ${day}${sameYear ? '' : `, ${y}`}`;
}

/** "2026-11-01" → "Nov 1, 2026". */
export function formatLongDate(d: IsoDate): string {
  const { y, m, day } = parts(d);
  return `${MONTHS[m - 1]} ${day}, ${y}`;
}

/** "2026-11" → "Nov 2026". */
export function formatMonth(m: IsoMonth): string {
  const [y, mo] = m.split('-').map(Number);
  return `${MONTHS[mo - 1]} ${y}`;
}


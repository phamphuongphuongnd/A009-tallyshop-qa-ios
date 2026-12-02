import type { IsoDate } from '@/engine';

/** Device-local calendar date "YYYY-MM-DD" (product.md §3.1: dates follow the phone's clock, no time zones). */
export function todayIso(now: Date = new Date()): IsoDate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

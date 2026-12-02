/**
 * Period and date-range labels: header button "Nov 2026", "vs Oct", entry ranges "Nov 1–30", "Nov 16 – Dec 2".
 * English month abbreviations (v1 is English only; a new language would move these into its JSON).
 */
import { monthPeriod, type IsoDate, type Period } from '@/engine';
import { t } from '@/i18n';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const y = (d: IsoDate) => Number(d.slice(0, 4));
const mon = (d: IsoDate) => MONTHS[Number(d.slice(5, 7)) - 1];
const day = (d: IsoDate) => Number(d.slice(8, 10));

/** "Nov 1, 2026". */
export function formatDate(d: IsoDate): string {
  return `${mon(d)} ${day(d)}, ${y(d)}`;
}

/** "Nov 17" (no year). */
export function formatDayMonth(d: IsoDate): string {
  return `${mon(d)} ${day(d)}`;
}

export type PeriodShape = 'month' | 'quarter' | 'year' | 'range';

export function periodShape(p: Period): PeriodShape {
  const year = p.from.slice(0, 4);
  if (p.from === `${year}-01-01` && p.to === `${year}-12-31`) return 'year';
  if (!p.from.endsWith('-01')) return 'range';
  const m = Number(p.from.slice(5, 7));
  if (p.to === monthPeriod(p.from.slice(0, 7)).to) return 'month';
  if ((m - 1) % 3 === 0 && m <= 10) {
    const endMonth = `${year}-${String(m + 2).padStart(2, '0')}`;
    if (p.to === monthPeriod(endMonth).to) return 'quarter';
  }
  return 'range';
}

/**
 * Date range, the year only when needed: "Nov 17" · "Nov 1–30" · "Nov 16 – Dec 2" · "Dec 20, 2025 – Jan 5, 2026".
 * `withYear` adds the year to a same-year range ("Nov 1–30, 2026").
 */
export function formatRange(from: IsoDate, to: IsoDate, withYear = false): string {
  const tail = withYear ? `, ${y(to)}` : '';
  if (from === to) return `${formatDayMonth(from)}${tail}`;
  if (y(from) !== y(to)) return `${formatDate(from)} – ${formatDate(to)}`;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${mon(from)} ${day(from)}–${day(to)}${tail}`;
  return `${formatDayMonth(from)} – ${formatDayMonth(to)}${tail}`;
}

/** Header button and sentences ("No orders in Nov 2026"): "Nov 2026" · "Q4 2026" · "2026" · "Nov 3 – Dec 2, 2026". */
export function formatPeriod(p: Period): string {
  switch (periodShape(p)) {
    case 'month':
      return `${mon(p.from)} ${y(p.from)}`;
    case 'quarter':
      return `Q${Math.floor((Number(p.from.slice(5, 7)) - 1) / 3) + 1} ${y(p.from)}`;
    case 'year':
      return String(y(p.from));
    case 'range':
      return formatRange(p.from, p.to, true);
  }
}

/** Name of the comparison period after "vs": "Oct" · "Q3" · "2025" · "previous 30 days". */
export function comparisonName(previous: Period): string {
  switch (periodShape(previous)) {
    case 'month':
      return mon(previous.from);
    case 'quarter':
      return `Q${Math.floor((Number(previous.from.slice(5, 7)) - 1) / 3) + 1}`;
    case 'year':
      return String(y(previous.from));
    case 'range': {
      const n = Math.round((Date.parse(previous.to) - Date.parse(previous.from)) / 86_400_000) + 1;
      return t('profit:period.previousDays', { count: n });
    }
  }
}

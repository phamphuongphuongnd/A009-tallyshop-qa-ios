/** ISO date helpers ("YYYY-MM-DD", calendar days, no time zone math: strings compare lexically). */
import type { IsoDate, IsoMonth, Period } from './types';

const DAY_MS = 86_400_000;

function toUtcMs(d: IsoDate): number {
  const ms = Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  if (Number.isNaN(ms)) throw new RangeError(`Invalid ISO date: ${d}`);
  return ms;
}

function fromUtcMs(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

const dayCache = new Map<string, number>();

/** Days since 1970-01-01 for an ISO date, cached per string (dates repeat a lot: 365 a year). */
export function dayNumber(d: IsoDate): number {
  let n = dayCache.get(d);
  if (n === undefined) {
    n = Math.round(toUtcMs(d) / DAY_MS);
    if (dayCache.size > 50_000) dayCache.clear();
    dayCache.set(d, n);
  }
  return n;
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const ms = Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return fromUtcMs(ms) === s;
}

export function addDays(d: IsoDate, n: number): IsoDate {
  return fromUtcMs(toUtcMs(d) + n * DAY_MS);
}

/** Days in [from, to], both ends included; 0 when to < from. */
export function daysInclusive(from: IsoDate, to: IsoDate): number {
  const n = dayNumber(to) - dayNumber(from) + 1;
  return n > 0 ? n : 0;
}

export function inPeriod(d: IsoDate, p: Period): boolean {
  return d >= p.from && d <= p.to;
}

/** Days shared by two inclusive ranges. */
export function overlapDays(a: Period, b: Period): number {
  const from = a.from > b.from ? a.from : b.from;
  const to = a.to < b.to ? a.to : b.to;
  return daysInclusive(from, to);
}

export function monthOf(d: IsoDate): IsoMonth {
  return d.slice(0, 7);
}

export function monthPeriod(m: IsoMonth): Period {
  const y = Number(m.slice(0, 4));
  const mo = Number(m.slice(5, 7));
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from: `${m}-01`, to: `${m}-${String(last).padStart(2, '0')}` };
}

export function yearPeriod(year: number): Period {
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

/** Months touched by a period, in order. */
export function monthsInPeriod(p: Period): IsoMonth[] {
  const out: IsoMonth[] = [];
  let y = Number(p.from.slice(0, 4));
  let m = Number(p.from.slice(5, 7));
  const end = monthOf(p.to);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > end) break;
    out.push(key);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export type PeriodPreset = 'thisMonth' | 'lastMonth' | 'last30' | 'thisQuarter' | 'thisYear' | 'lastYear';

/** S-05 presets relative to `today`. */
export function periodPreset(preset: PeriodPreset, today: IsoDate): Period {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  switch (preset) {
    case 'thisMonth':
      return monthPeriod(monthOf(today));
    case 'lastMonth': {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      return monthPeriod(`${py}-${String(pm).padStart(2, '0')}`);
    }
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'thisQuarter': {
      const q0 = Math.floor((m - 1) / 3) * 3 + 1;
      const from = `${y}-${String(q0).padStart(2, '0')}-01`;
      return { from, to: monthPeriod(`${y}-${String(q0 + 2).padStart(2, '0')}`).to };
    }
    case 'thisYear':
      return yearPeriod(y);
    case 'lastYear':
      return yearPeriod(y - 1);
  }
}

/**
 * The comparison period for "▲ $41.20 vs Oct": a whole month → the month before; a whole year → the year before;
 * otherwise the same number of days just before.
 */
export function previousPeriod(p: Period): Period {
  const fm = monthOf(p.from);
  if (p.from.endsWith('-01-01') && p.to === `${p.from.slice(0, 4)}-12-31`) {
    return yearPeriod(Number(p.from.slice(0, 4)) - 1);
  }
  if (p.from.endsWith('-01') && p.to === monthPeriod(fm).to) {
    return monthPeriod(monthOf(addDays(p.from, -1)));
  }
  const n = daysInclusive(p.from, p.to);
  return { from: addDays(p.from, -n), to: addDays(p.from, -1) };
}

/**
 * S-19 Overheads + S-19a editor (F-12): monthly costs that belong to no listing, only subtracted from shop profit.
 * "Repeats monthly" = one row counted every month from its month until switched off (`end_month` = last month);
 * "Charged by Etsy" = taken from the Etsy balance (Held by Etsy).
 */
import { createOverhead, deleteOverhead, listOverheads, updateOverhead } from '@/db/repos/entries';
import type { AppDb, NewOverhead, Overhead } from '@/db/types';

import {
  addMonths,
  cleanText,
  fail,
  formatMonth,
  hasErrors,
  isValidMonth,
  ok,
  type CentsField,
  type FieldErrors,
  type Result,
} from '../../shops/logic/common';

export const OVERHEAD_NAME_MAX = 60;

export interface OverheadMonthItem {
  overhead: Overhead;
  /** "repeats monthly": a series still running (no end month) — shown on every month of it. */
  repeating: boolean;
  /** A series switched off: its last month ('YYYY-MM') → "Repeated until Dec 2026" (B-33: not "repeats monthly"). */
  repeatedUntil: string | null;
  /** This month is a repeat of an earlier start month (edit opens the series). */
  isRepeat: boolean;
}

/** S-19 list: "Nov 2026 · $96.00", newest month first. */
export interface OverheadMonth {
  month: string;
  label: string;
  totalCents: number;
  items: OverheadMonthItem[];
}

const lastMonthOf = (o: Overhead, through: string) => (o.repeats ? (o.endMonth && o.endMonth < through ? o.endMonth : through) : o.month);

/**
 * Months from the earliest overhead to `throughMonth` (this month, or later when a one-off row is dated after it) that
 * have at least one overhead. Empty list → the "No overheads" state.
 */
export function overheadMonths(db: AppDb, shopId: number, throughMonth: string): OverheadMonth[] {
  const rows = listOverheads(db, { shopIds: [shopId] });
  const byMonth = new Map<string, OverheadMonthItem[]>();
  for (const o of rows) {
    const last = lastMonthOf(o, throughMonth);
    for (let m = o.month; m <= last; m = addMonths(m, 1)) {
      const list = byMonth.get(m) ?? [];
      list.push({ overhead: o, repeating: o.repeats && o.endMonth === null, repeatedUntil: o.repeats && o.endMonth ? o.endMonth : null, isRepeat: m !== o.month });
      byMonth.set(m, list);
    }
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([month, items]) => ({
      month,
      label: formatMonth(month),
      totalCents: items.reduce((s, i) => s + i.overhead.amountCents, 0),
      items: items.sort((a, b) => a.overhead.id - b.overhead.id),
    }));
}

// ---------------- Editor ----------------

export interface OverheadForm {
  name: string;
  amountCents: CentsField;
  /** 'YYYY-MM'. */
  month: string;
  repeats: boolean;
  chargedByEtsy: boolean;
}

export type OverheadField = keyof OverheadForm;

/** Quick picks: "Etsy Plus ($10/mo)" · "Pattern ($15/mo)" · "Packaging supplies" · "Tools". */
export const OVERHEAD_SUGGESTIONS = [
  { key: 'etsyPlus', name: 'Etsy Plus', amountCents: 1000, repeats: true, chargedByEtsy: true },
  { key: 'pattern', name: 'Pattern', amountCents: 1500, repeats: true, chargedByEtsy: true },
  { key: 'packaging', name: 'Packaging supplies', amountCents: null, repeats: false, chargedByEtsy: false },
  { key: 'tools', name: 'Tools', amountCents: null, repeats: false, chargedByEtsy: false },
] as const;

export type OverheadSuggestionKey = (typeof OVERHEAD_SUGGESTIONS)[number]['key'];

export function newOverheadForm(month: string): OverheadForm {
  return { name: '', amountCents: null, month, repeats: false, chargedByEtsy: false };
}

/** Fills the form from a quick pick (the month stays). */
export function applySuggestion(f: OverheadForm, key: OverheadSuggestionKey): OverheadForm {
  const s = OVERHEAD_SUGGESTIONS.find((x) => x.key === key)!;
  return { ...f, name: s.name, amountCents: s.amountCents ?? f.amountCents, repeats: s.repeats, chargedByEtsy: s.chargedByEtsy };
}

/**
 * Form for an existing row. "Repeats monthly" shows on only for a series still running (no end month); an ended
 * series or a one-off shows off.
 */
export function overheadFormOf(o: Overhead): OverheadForm {
  return { name: o.name, amountCents: o.amountCents, month: o.month, repeats: o.repeats && o.endMonth === null, chargedByEtsy: o.chargedByEtsy };
}

export function validateOverheadForm(f: OverheadForm): FieldErrors<OverheadField> {
  const e: FieldErrors<OverheadField> = {};
  const name = cleanText(f.name);
  if (!name) e.name = { code: 'overheadNameRequired' };
  else if (name.length > OVERHEAD_NAME_MAX) e.name = { code: 'overheadNameTooLong', params: { max: OVERHEAD_NAME_MAX } };
  if (f.amountCents === null) e.amountCents = { code: 'amountRequired' };
  else if (f.amountCents < 0) e.amountCents = { code: 'amountNegative' };
  if (!isValidMonth(f.month)) e.month = { code: 'monthInvalid' };
  return e;
}

/**
 * Save. New: one row. Edit (`o.id`): name / amount / month / charged change the whole series. "Repeats monthly"
 * switched off while viewing month `o.viewedMonth` of a series → the series ends there (`end_month`); off in its own
 * first month → a one-off. Switched on for an ended series / a one-off → runs on with no end. Untouched → kept.
 */
export function saveOverhead(db: AppDb, shopId: number, f: OverheadForm, o: { id?: number; viewedMonth?: string } = {}): Result<Overhead> {
  const errors = validateOverheadForm(f);
  if (hasErrors(errors)) return fail(errors);
  const base = { name: cleanText(f.name), amountCents: f.amountCents!, month: f.month, chargedByEtsy: f.chargedByEtsy };
  if (o.id === undefined) {
    return ok(createOverhead(db, { shopId, ...base, repeats: f.repeats, endMonth: null }));
  }
  const cur = listOverheads(db, { shopIds: [shopId] }).find((x) => x.id === o.id);
  if (!cur) return fail({ form: { code: 'notFound' } });
  const running = cur.repeats && cur.endMonth === null;
  let repeat: Pick<Overhead, 'repeats' | 'endMonth'> = { repeats: cur.repeats, endMonth: cur.endMonth };
  if (f.repeats && !running) repeat = { repeats: true, endMonth: null };
  else if (!f.repeats && running) {
    repeat = o.viewedMonth && o.viewedMonth > f.month ? { repeats: true, endMonth: o.viewedMonth } : { repeats: false, endMonth: null };
  }
  updateOverhead(db, o.id, { ...base, ...repeat });
  return ok(listOverheads(db, { shopIds: [shopId] }).find((x) => x.id === o.id)!);
}

/** Delete the row (the whole series) — Undo re-creates it with the same id. */
export function deleteOverheadAction(db: AppDb, id: number): Result<Overhead> {
  const gone = deleteOverhead(db, id);
  return gone ? ok(gone) : fail({ form: { code: 'notFound' } });
}

export function undoDeleteOverhead(db: AppDb, row: Overhead): void {
  createOverhead(db, row as NewOverhead);
}

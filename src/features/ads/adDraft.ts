/**
 * S-16 Ad spend editor (F-08): the form state, its checks (dates ≤ 93 days, to ≥ from, amounts), warnings
 * (overlap with an entry of the same listing → "will be counted twice"; ad revenue above real revenue), the Estimated
 * split preview, and Save / delete with Undo through the 1C ad entries repo.
 */
import { createAdEntries, deleteAdEntry, updateAdEntry } from '@/db/repos/entries';
import type { AdEntry as DbAdEntry, AppDb, NewAdEntry } from '@/db/types';
import {
  daysInclusive,
  estimatedSplit,
  isIsoDate,
  listingRevenueInRange,
  type EngineModel,
  type Id,
  type IsoDate,
} from '@/engine';
import { t } from '@/i18n';

import { formatRange } from '../period/format';
import { money } from '../profit/format';

/** S-16: one entry covers at most 93 days (Etsy Ads dashboard ranges). */
export const MAX_AD_RANGE_DAYS = 93;

export type AdMode = 'byListing' | 'wholeShop';

export interface AdAmounts {
  /** null = field left empty. */
  spendCents: number | null;
  adRevenueCents: number | null;
  adOrders: number | null;
}

export interface AdRowDraft extends AdAmounts {
  /** UI key of the row. */
  key: string;
  /** Set when the row edits a saved entry. */
  entryId?: number;
  listingId: number | null;
}

export interface AdDraft {
  shopId: number;
  from: string;
  to: string;
  mode: AdMode;
  rows: AdRowDraft[];
  whole: AdAmounts & { entryId?: number };
  /** Entries opened for editing (a group of S-15); those not kept on Save are deleted. */
  editingIds: number[];
}

const emptyAmounts = (): AdAmounts => ({ spendCents: null, adRevenueCents: null, adOrders: null });
let rowSeq = 0;
export const newRowKey = () => `r${++rowSeq}`;

/** New form: this month up to today, By listing (one row, prefilled listing from S-07), or the dates of a gap card. */
export function newAdDraft(o: { shopId: number; today: IsoDate; listingId?: number | null; from?: IsoDate; to?: IsoDate; mode?: AdMode }): AdDraft {
  const mode = o.mode ?? 'byListing';
  return {
    shopId: o.shopId,
    from: o.from ?? `${o.today.slice(0, 7)}-01`,
    to: o.to ?? o.today,
    mode,
    rows: [{ key: newRowKey(), listingId: o.listingId ?? null, ...emptyAmounts() }],
    whole: emptyAmounts(),
    editingIds: [],
  };
}

/** Edit a group of S-15 (same shop and dates; listing rows, or one whole-shop entry). */
export function draftFromEntries(entries: readonly { id: Id; shopId: Id; listingId: Id | null; fromDate: IsoDate; toDate: IsoDate; spendCents: number; adRevenueCents: number; adOrders: number }[]): AdDraft {
  const first = entries[0];
  const whole = entries.find((e) => e.listingId === null);
  const listingRows = entries.filter((e) => e.listingId !== null);
  return {
    shopId: Number(first.shopId),
    from: first.fromDate,
    to: first.toDate,
    mode: whole ? 'wholeShop' : 'byListing',
    rows: listingRows.length
      ? listingRows.map((e) => ({ key: newRowKey(), entryId: Number(e.id), listingId: Number(e.listingId), spendCents: e.spendCents, adRevenueCents: e.adRevenueCents, adOrders: e.adOrders }))
      : [{ key: newRowKey(), listingId: null, ...emptyAmounts() }],
    whole: whole ? { entryId: Number(whole.id), spendCents: whole.spendCents, adRevenueCents: whole.adRevenueCents, adOrders: whole.adOrders } : emptyAmounts(),
    editingIds: entries.map((e) => Number(e.id)),
  };
}

export function addRow(d: AdDraft): AdDraft {
  return { ...d, rows: [...d.rows, { key: newRowKey(), listingId: null, ...emptyAmounts() }] };
}

export function removeRow(d: AdDraft, key: string): AdDraft {
  const rows = d.rows.filter((r) => r.key !== key);
  return { ...d, rows: rows.length ? rows : [{ key: newRowKey(), listingId: null, ...emptyAmounts() }] };
}

export interface AmountErrors {
  listing?: string;
  spend?: string;
  adRevenue?: string;
  adOrders?: string;
}

export interface AdDraftErrors {
  from?: string;
  to?: string;
  rows: Record<string, AmountErrors>;
  whole: AmountErrors;
  ok: boolean;
}

const badCents = (v: number | null) => v !== null && (!Number.isInteger(v) || v < 0);

function amountErrors(a: AdAmounts): AmountErrors {
  const e: AmountErrors = {};
  if (a.spendCents === null) e.spend = t('profit:s16.errors.spendRequired');
  else if (badCents(a.spendCents)) e.spend = t('profit:s16.errors.amount');
  if (badCents(a.adRevenueCents)) e.adRevenue = t('profit:s16.errors.amount');
  if (a.adOrders !== null && (!Number.isInteger(a.adOrders) || a.adOrders < 0)) e.adOrders = t('profit:s16.errors.orders');
  return e;
}

/** Save checks (shown under the fields; Save scrolls to the first). */
export function validateAdDraft(d: AdDraft): AdDraftErrors {
  const out: AdDraftErrors = { rows: {}, whole: {}, ok: true };
  if (!isIsoDate(d.from)) out.from = t('profit:s16.errors.date');
  if (!isIsoDate(d.to)) out.to = t('profit:s16.errors.date');
  if (!out.from && !out.to) {
    if (d.to < d.from) out.to = t('profit:s16.errors.toBeforeFrom');
    else if (daysInclusive(d.from, d.to) > MAX_AD_RANGE_DAYS) out.to = t('profit:s16.errors.tooLong', { days: MAX_AD_RANGE_DAYS });
  }
  if (d.mode === 'wholeShop') {
    out.whole = amountErrors(d.whole);
  } else {
    const seen = new Set<number>();
    for (const r of d.rows) {
      const e = amountErrors(r);
      if (r.listingId === null) e.listing = t('profit:s16.errors.listingRequired');
      else if (seen.has(r.listingId)) e.listing = t('profit:s16.errors.listingTwice');
      else seen.add(r.listingId);
      if (Object.keys(e).length) out.rows[r.key] = e;
    }
  }
  out.ok = !out.from && !out.to && Object.keys(out.rows).length === 0 && Object.keys(out.whole).length === 0;
  return out;
}

/** "Total" line under the By listing rows (empty fields count 0). */
export function adDraftTotals(d: AdDraft): { spendCents: number; adRevenueCents: number; adOrders: number } {
  const list: AdAmounts[] = d.mode === 'wholeShop' ? [d.whole] : d.rows;
  return {
    spendCents: list.reduce((s, r) => s + (r.spendCents ?? 0), 0),
    adRevenueCents: list.reduce((s, r) => s + (r.adRevenueCents ?? 0), 0),
    adOrders: list.reduce((s, r) => s + (r.adOrders ?? 0), 0),
  };
}

export interface OverlapWarning {
  listingId: Id | null;
  /** Saved entry it overlaps. */
  entryId: Id;
  from: IsoDate;
  to: IsoDate;
  /** "Overlaps Nov 1–30 for Cedar & Smoke Candle 12 oz — the spend will be counted twice." */
  text: string;
}

export interface RevenueWarning {
  listingId: Id | null;
  /** "Etsy counts ad revenue differently; check the dates." */
  text: string;
}

export interface AdDraftWarnings {
  overlaps: OverlapWarning[];
  revenue: RevenueWarning[];
}

const datesOk = (d: AdDraft) => isIsoDate(d.from) && isIsoDate(d.to) && d.to >= d.from;

/** Yellow warnings; they never block Save ("Save anyway" / "Change dates" for overlaps). */
export function adDraftWarnings(model: EngineModel, d: AdDraft): AdDraftWarnings {
  const out: AdDraftWarnings = { overlaps: [], revenue: [] };
  if (!datesOk(d)) return out;
  const entries = model.adEntriesByShop.get(d.shopId) ?? [];
  const editing = new Set(d.editingIds);
  const targets: (number | null)[] = d.mode === 'wholeShop' ? [null] : [...new Set(d.rows.map((r) => r.listingId).filter((x): x is number => x !== null))];
  for (const listingId of targets) {
    for (const e of entries) {
      if (editing.has(Number(e.id)) || e.listingId !== listingId) continue;
      if (e.fromDate > d.to || e.toDate < d.from) continue;
      const name = listingId === null ? t('profit:s16.wholeShopName') : (model.listingById.get(listingId)?.name ?? '');
      out.overlaps.push({
        listingId,
        entryId: e.id,
        from: e.fromDate,
        to: e.toDate,
        text: t('profit:s16.overlap', { range: formatRange(e.fromDate, e.toDate), name }),
      });
    }
  }
  const { ids, revenue } = listingRevenueInRange(model, d.shopId, { from: d.from, to: d.to });
  const revOf = (id: number) => {
    const i = ids.findIndex((x) => x === id);
    return i < 0 ? 0 : revenue[i];
  };
  if (d.mode === 'wholeShop') {
    const shopRevenue = revenue.reduce((s, r) => s + r, 0);
    if ((d.whole.adRevenueCents ?? 0) > shopRevenue) out.revenue.push({ listingId: null, text: t('profit:s16.adRevenueHigh') });
  } else {
    for (const r of d.rows) {
      if (r.listingId === null) continue;
      if ((r.adRevenueCents ?? 0) > revOf(r.listingId)) out.revenue.push({ listingId: r.listingId, text: t('profit:s16.adRevenueHigh') });
    }
  }
  return out;
}

export interface SplitPreviewRow {
  listingId: Id;
  name: string;
  revenueInRangeCents: number;
  spendCents: number;
  adRevenueCents: number;
}

export interface SplitPreview {
  /** No listing sold in the range: everything counts as shop-level ads. */
  noSales: boolean;
  /** Largest share first. */
  rows: SplitPreviewRow[];
  /** "Estimated split by revenue in this range: Cedar & Smoke $7.39 · …" / "No sales in this range — counted as shop-level ads." */
  text: string;
}

/** Whole shop: live preview of the Estimated split (engine `estimatedSplit`); null until dates are valid. */
export function splitPreview(model: EngineModel, d: AdDraft): SplitPreview | null {
  if (!datesOk(d)) return null;
  const split = estimatedSplit(model, d.shopId, d.from, d.to, d.whole.spendCents ?? 0, d.whole.adRevenueCents ?? 0, d.whole.adOrders ?? 0);
  if (!split) return { noSales: true, rows: [], text: t('profit:s16.splitNoSales') };
  const rows = split
    .map((s, i) => ({ i, row: { listingId: s.listingId, name: model.listingById.get(s.listingId)?.name ?? '', revenueInRangeCents: s.revenueInRange, spendCents: s.spendCents, adRevenueCents: s.adRevenueCents } }))
    .sort((a, b) => b.row.spendCents - a.row.spendCents || b.row.revenueInRangeCents - a.row.revenueInRangeCents || a.i - b.i)
    .map((x) => x.row);
  return {
    noSales: false,
    rows,
    text: t('profit:s16.splitTitle', { list: rows.map((r) => `${r.name} ${money(r.spendCents)}`).join(' · ') }),
  };
}

/** Rows to write for this draft (empty amounts → 0). `entryId` marks an update. */
export function adDraftToEntries(d: AdDraft): (NewAdEntry & { entryId?: number })[] {
  const base = { shopId: d.shopId, fromDate: d.from, toDate: d.to };
  const amounts = (a: AdAmounts) => ({ spendCents: a.spendCents ?? 0, adRevenueCents: a.adRevenueCents ?? 0, adOrders: a.adOrders ?? 0 });
  if (d.mode === 'wholeShop') return [{ ...base, listingId: null, ...amounts(d.whole), entryId: d.whole.entryId }];
  return d.rows.filter((r) => r.listingId !== null).map((r) => ({ ...base, listingId: r.listingId, ...amounts(r), entryId: r.entryId }));
}

export interface SaveResult {
  created: DbAdEntry[];
  updatedIds: number[];
  deleted: DbAdEntry[];
}

/** Save: update kept entries, create new rows, delete entries of the group no longer in the form. */
export function saveAdDraft(db: AppDb, d: AdDraft): SaveResult {
  const v = validateAdDraft(d);
  if (!v.ok) throw new Error('ad draft is not valid');
  const rows = adDraftToEntries(d);
  const keep = new Set(rows.map((r) => r.entryId).filter((x): x is number => x !== undefined && d.editingIds.includes(x)));
  const updatedIds: number[] = [];
  const fresh: NewAdEntry[] = [];
  for (const { entryId, ...row } of rows) {
    if (entryId !== undefined && keep.has(entryId)) {
      const { shopId: _shop, ...patch } = row;
      updateAdEntry(db, entryId, patch);
      updatedIds.push(entryId);
    } else fresh.push(row);
  }
  const deleted = d.editingIds.filter((id) => !keep.has(id)).flatMap((id) => deleteAdEntry(db, id) ?? []);
  const created = createAdEntries(db, fresh);
  return { created, updatedIds, deleted };
}

/** S-15 swipe delete of a group; returns the rows for Undo. */
export function deleteAdEntries(db: AppDb, ids: readonly number[]): DbAdEntry[] {
  return ids.flatMap((id) => deleteAdEntry(db, id) ?? []);
}

/** Undo: puts the deleted rows back with their ids. */
export function restoreAdEntries(db: AppDb, rows: readonly DbAdEntry[]): void {
  createAdEntries(db, [...rows]);
}

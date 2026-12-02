/**
 * S-20 Fee schedule (per shop) + S-20a editor (F-03, product.md §3.2). Versions by effective date; an order uses the
 * latest version on or before its date. Editing a version / adding one counts the orders whose fees change first:
 * "Recalculate 214 orders?" [Cancel] [Recalculate].
 */
import { and, count, eq } from 'drizzle-orm';

import { US_STANDARD_LABEL, usStandardFees, type FeeValues } from '@/db/feeDefaults';
import { addFeeScheduleVersion, deleteFeeSchedule, feeValuesOf, listFeeSchedules, pickFeeSchedule, updateFeeSchedule } from '@/db/repos/feeSchedules';
import { getShop } from '@/db/repos/shops';
import { feeSchedules, orders } from '@/db/schema';
import { RepoError, type AppDb, type FeeSchedule } from '@/db/types';

import { fail, formatShortDate, hasErrors, isValidIsoDate, ok, type CentsField, type FieldErrors, type Result } from '../../shops/logic/common';

/** "Etsy Fees & Payments Policy" — opened in the outside browser. */
export const ETSY_FEES_POLICY_URL = 'https://www.etsy.com/legal/fees';
/** Label of a version whose values differ from US standard. */
export const CUSTOM_LABEL = 'Custom';

/** S-20 list row: "US standard · from the beginning" · "Custom · from Jan 1, 2027". */
export interface FeeVersionRow {
  version: FeeSchedule;
  label: string;
  /** null = "from the beginning". */
  from: string | null;
  /** "Jan 1, 2027" or null. */
  fromText: string | null;
  /** The version today's orders use. */
  current: boolean;
  /** Dated versions only (orders fall back to the previous version). */
  canDelete: boolean;
}

export function feeVersionRows(db: AppDb, shopId: number, today: string): FeeVersionRow[] {
  const versions = listFeeSchedules(db, shopId);
  const cur = pickFeeSchedule(versions, today);
  return versions.map((v) => ({
    version: v,
    label: v.label,
    from: v.effectiveFrom,
    fromText: v.effectiveFrom ? formatShortDate(v.effectiveFrom) : null,
    current: v.id === cur?.id,
    canDelete: v.effectiveFrom !== null,
  }));
}

/** S-02 "Fee schedule" row: "US standard · since the beginning" (the version in force today). */
export function shopFeeSummary(db: AppDb, shopId: number, today: string): { label: string; from: string | null; fromText: string | null } | null {
  const v = pickFeeSchedule(listFeeSchedules(db, shopId), today);
  if (!v) return null;
  return { label: v.label, from: v.effectiveFrom, fromText: v.effectiveFrom ? formatShortDate(v.effectiveFrom) : null };
}

/** One version by id (S-20a deep link `/settings/fees/{id}`). */
export function getFeeVersion(db: AppDb, id: number): FeeSchedule | undefined {
  return db.select().from(feeSchedules).where(eq(feeSchedules.id, id)).get();
}

// ---------------- Editor form ----------------

/** S-20a fields. Rates in basis points (6.5% = 650), money in cents; null = empty field. */
export interface FeeForm {
  txnBp: number | null;
  procBp: number | null;
  procFixedCents: CentsField;
  renewalCents: CentsField;
  renewalOn: boolean;
  offsiteBp: number | null;
  offsiteCapCents: CentsField;
  refundTxn: boolean;
  refundProc: boolean;
  refundOffsite: boolean;
  /** "Effective from": null only for the base version ("From the beginning", not editable). */
  effectiveFrom: string | null;
}

export type FeeField = keyof FeeForm;

export function feeFormOf(v: FeeSchedule): FeeForm {
  const { label: _l, ...vals } = feeValuesOf(v);
  return { ...vals, effectiveFrom: v.effectiveFrom };
}

/** "New version from a date": starts from the version in force on that date. */
export function newFeeVersionForm(db: AppDb, shopId: number, from: string): FeeForm {
  const base = pickFeeSchedule(listFeeSchedules(db, shopId), from);
  const shop = getShop(db, shopId);
  const { label: _l, ...vals } = base ? feeValuesOf(base) : usStandardFees(shop?.offsiteBp);
  return { ...vals, effectiveFrom: from };
}

/** "Reset to US defaults (Oct 2026)": the form's values (date kept; Offsite from the shop's choice). Saved with Save. */
export function usDefaultsForm(db: AppDb, shopId: number, effectiveFrom: string | null): FeeForm {
  const { label: _l, ...vals } = usStandardFees(getShop(db, shopId)?.offsiteBp);
  return { ...vals, effectiveFrom };
}

const BP_MAX = 10000;

export function validateFeeForm(db: AppDb, shopId: number, f: FeeForm, versionId?: number): FieldErrors<FeeField> {
  const e: FieldErrors<FeeField> = {};
  for (const k of ['txnBp', 'procBp', 'offsiteBp'] as const) {
    const v = f[k];
    if (v === null || v < 0 || v > BP_MAX) e[k] = { code: 'percentRange' };
  }
  for (const k of ['procFixedCents', 'renewalCents', 'offsiteCapCents'] as const) {
    const v = f[k];
    if (v === null) e[k] = { code: 'amountRequired' };
    else if (v < 0) e[k] = { code: 'amountNegative' };
  }
  const versions = listFeeSchedules(db, shopId);
  const cur = versionId === undefined ? undefined : versions.find((v) => v.id === versionId);
  if (cur?.effectiveFrom === null) {
    if (f.effectiveFrom !== null) e.effectiveFrom = { code: 'baseFeeVersion' };
  } else if (f.effectiveFrom === null) e.effectiveFrom = { code: 'feeDateRequired' };
  else if (!isValidIsoDate(f.effectiveFrom)) e.effectiveFrom = { code: 'dateInvalid' };
  else if (versions.some((v) => v.id !== versionId && v.effectiveFrom === f.effectiveFrom)) e.effectiveFrom = { code: 'feeDateTaken' };
  return e;
}

/** Values to save; the label follows the values: US standard when they equal the defaults (shop's offsite), else Custom. */
function valuesOf(db: AppDb, shopId: number, f: FeeForm): Required<FeeValues> {
  const { effectiveFrom: _d, ...vals } = f;
  const values = vals as Omit<Required<FeeValues>, 'label'>;
  const us = usStandardFees(getShop(db, shopId)?.offsiteBp);
  const isUs = (Object.keys(values) as (keyof typeof values)[]).every((k) => values[k] === us[k]);
  return { ...values, label: isUs ? US_STANDARD_LABEL : CUSTOM_LABEL };
}

type Version = Pick<FeeSchedule, 'id' | 'effectiveFrom'> & Omit<Required<FeeValues>, 'label'>;

const sameValues = (a: Version, b: Version) =>
  a.txnBp === b.txnBp &&
  a.procBp === b.procBp &&
  a.procFixedCents === b.procFixedCents &&
  a.renewalCents === b.renewalCents &&
  a.renewalOn === b.renewalOn &&
  a.offsiteBp === b.offsiteBp &&
  a.offsiteCapCents === b.offsiteCapCents &&
  a.refundTxn === b.refundTxn &&
  a.refundProc === b.refundProc &&
  a.refundOffsite === b.refundOffsite;

/** Orders of a shop by date (one row per day — cheap even for 5,000 orders). */
function orderDays(db: AppDb, shopId: number): { day: string; n: number }[] {
  return db
    .select({ day: orders.orderDate, n: count() })
    .from(orders)
    .where(eq(orders.shopId, shopId))
    .groupBy(orders.orderDate)
    .all();
}

/** Orders whose fees change between two version lists (another version, or the same one with other values). */
export function countChangedOrders(db: AppDb, shopId: number, before: Version[], after: Version[]): { count: number; firstDate: string | null } {
  let n = 0;
  let first: string | null = null;
  for (const { day, n: k } of orderDays(db, shopId)) {
    const a = pickFeeSchedule(before, day);
    const b = pickFeeSchedule(after, day);
    // Another version with the very same rates gives the same fees: not a recalculation.
    const changed = !a || !b ? a !== b : !sameValues(a, b);
    if (changed) {
      n += k;
      if (first === null || day < first) first = day;
    }
  }
  return { count: n, firstDate: first };
}

/** What Save would change: the S-20 "Recalculate N orders?" dialog shows when `count > 0`. */
export interface FeeSavePlan {
  count: number;
  /** The first order date affected ("Recalculate 214 orders from Nov 1, 2026?"). */
  firstDate: string | null;
}

function simulate(db: AppDb, shopId: number, f: FeeForm, versionId?: number): { before: Version[]; after: Version[] } {
  const before = listFeeSchedules(db, shopId);
  const { label: _l, ...vals } = valuesOf(db, shopId, f);
  const edited: Version = { id: versionId ?? -1, effectiveFrom: f.effectiveFrom, ...vals };
  const after = versionId === undefined ? [...before, edited] : before.map((v) => (v.id === versionId ? edited : v));
  return { before, after };
}

/** Counts the orders a Save would recalculate (call after validation passes). */
export function planFeeSave(db: AppDb, shopId: number, f: FeeForm, versionId?: number): FeeSavePlan {
  const { before, after } = simulate(db, shopId, f, versionId);
  return countChangedOrders(db, shopId, before, after);
}

/**
 * S-20a Save (after "Recalculate N orders?" when the plan's count > 0). New version (`versionId` undefined) or an edit.
 * Returns the saved version and the number of orders recalculated (the engine recomputes from the data).
 */
export function saveFeeVersion(db: AppDb, shopId: number, f: FeeForm, versionId?: number): Result<{ version: FeeSchedule; recalculated: number }> {
  const errors = validateFeeForm(db, shopId, f, versionId);
  if (hasErrors(errors)) return fail(errors);
  const { count: recalculated } = planFeeSave(db, shopId, f, versionId);
  const values = valuesOf(db, shopId, f);
  try {
    const version = db.transaction((tx) => {
      if (versionId === undefined) return addFeeScheduleVersion(tx, shopId, f.effectiveFrom!, values);
      updateFeeSchedule(tx, versionId, f.effectiveFrom === null ? values : { ...values, effectiveFrom: f.effectiveFrom });
      return tx.select().from(feeSchedules).where(and(eq(feeSchedules.id, versionId), eq(feeSchedules.shopId, shopId))).get()!;
    });
    return ok({ version, recalculated });
  } catch (err) {
    if (err instanceof RepoError && err.code === 'base_version') return fail({ effectiveFrom: { code: 'baseFeeVersion' } });
    if (err instanceof RepoError && err.code === 'not_found') return fail({ form: { code: 'notFound' } });
    throw err;
  }
}

/** Orders that would fall back to the previous version if this dated version were deleted. */
export function planFeeDelete(db: AppDb, shopId: number, versionId: number): FeeSavePlan {
  const before = listFeeSchedules(db, shopId);
  return countChangedOrders(
    db,
    shopId,
    before,
    before.filter((v) => v.id !== versionId),
  );
}

/** Deletes a dated version (the base one can't be). */
export function deleteFeeVersion(db: AppDb, shopId: number, versionId: number): Result<{ recalculated: number }> {
  const v = listFeeSchedules(db, shopId).find((x) => x.id === versionId);
  if (!v) return fail({ form: { code: 'notFound' } });
  if (v.effectiveFrom === null) return fail({ form: { code: 'baseFeeVersion' } });
  const { count: recalculated } = planFeeDelete(db, shopId, versionId);
  deleteFeeSchedule(db, versionId);
  return ok({ recalculated });
}

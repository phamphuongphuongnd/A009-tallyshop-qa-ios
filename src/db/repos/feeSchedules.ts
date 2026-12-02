import { and, asc, count, eq, gte, isNull, lt, sql } from 'drizzle-orm';

import { usStandardFees, type FeeValues } from '../feeDefaults';
import { feeSchedules, orders, shops } from '../schema';
import { RepoError, type AppDb, type FeeSchedule } from '../types';

/** S-20 list: "from the beginning" first, then by date. */
export function listFeeSchedules(db: AppDb, shopId: number): FeeSchedule[] {
  return db
    .select()
    .from(feeSchedules)
    .where(eq(feeSchedules.shopId, shopId))
    .orderBy(sql`${feeSchedules.effectiveFrom} IS NOT NULL`, asc(feeSchedules.effectiveFrom))
    .all();
}

/** The editable values of a version. */
export function feeValuesOf(v: FeeSchedule): Required<FeeValues> {
  return {
    txnBp: v.txnBp,
    procBp: v.procBp,
    procFixedCents: v.procFixedCents,
    renewalCents: v.renewalCents,
    renewalOn: v.renewalOn,
    offsiteBp: v.offsiteBp,
    offsiteCapCents: v.offsiteCapCents,
    refundTxn: v.refundTxn,
    refundProc: v.refundProc,
    refundOffsite: v.refundOffsite,
    label: v.label,
  };
}

/** The version an order on `date` uses: the latest one whose effective date is on or before it (§3.2). */
export function pickFeeSchedule<T extends { effectiveFrom: string | null }>(versions: T[], date: string): T | undefined {
  let best: T | undefined;
  for (const v of versions) {
    if (v.effectiveFrom !== null && v.effectiveFrom > date) continue;
    if (!best || (v.effectiveFrom ?? '') >= (best.effectiveFrom ?? '')) best = v;
  }
  return best;
}

export function feeScheduleOn(db: AppDb, shopId: number, date: string): FeeSchedule | undefined {
  return pickFeeSchedule(listFeeSchedules(db, shopId), date);
}

/**
 * S-20 "New version from a date". A version already starting that day is replaced. Values default to the version
 * in force on that date (the editor starts from it).
 */
export function addFeeScheduleVersion(db: AppDb, shopId: number, from: string, values?: Partial<FeeValues>): FeeSchedule {
  return db.transaction((tx) => {
    const base = feeScheduleOn(tx, shopId, from);
    const shop = tx.select().from(shops).where(eq(shops.id, shopId)).get();
    if (!shop) throw new RepoError('not_found');
    const start: Required<FeeValues> = base ? { ...feeValuesOf(base), label: 'Custom' } : usStandardFees(shop.offsiteBp);
    const row = { ...start, ...values, shopId, effectiveFrom: from };
    const same = tx
      .select()
      .from(feeSchedules)
      .where(and(eq(feeSchedules.shopId, shopId), eq(feeSchedules.effectiveFrom, from)))
      .get();
    if (same) {
      return tx.update(feeSchedules).set(row).where(eq(feeSchedules.id, same.id)).returning().get();
    }
    return tx.insert(feeSchedules).values(row).returning().get();
  });
}

/** S-20 edit a version (rates, label, or its date — never the date of the base version). */
export function updateFeeSchedule(db: AppDb, id: number, patch: Partial<FeeValues> & { effectiveFrom?: string | null }): void {
  const cur = db.select().from(feeSchedules).where(eq(feeSchedules.id, id)).get();
  if (!cur) throw new RepoError('not_found');
  if ('effectiveFrom' in patch && (cur.effectiveFrom === null) !== (patch.effectiveFrom === null)) throw new RepoError('base_version');
  db.update(feeSchedules).set(patch).where(eq(feeSchedules.id, id)).run();
}

/** S-20 "Reset to US defaults (Oct 2026)" for one version (keeps its date; Offsite from the shop's choice). */
export function resetFeeSchedule(db: AppDb, id: number): void {
  const cur = db.select().from(feeSchedules).where(eq(feeSchedules.id, id)).get();
  if (!cur) throw new RepoError('not_found');
  const shop = db.select().from(shops).where(eq(shops.id, cur.shopId)).get();
  db.update(feeSchedules).set(usStandardFees(shop?.offsiteBp)).where(eq(feeSchedules.id, id)).run();
}

/** Deletes a dated version (its orders fall back to the previous one). The base version can't be deleted. */
export function deleteFeeSchedule(db: AppDb, id: number): void {
  const cur = db.select().from(feeSchedules).where(eq(feeSchedules.id, id)).get();
  if (!cur) return;
  if (cur.effectiveFrom === null) throw new RepoError('base_version');
  db.delete(feeSchedules).where(eq(feeSchedules.id, id)).run();
}

/** S-20 "Recalculate 214 orders?": orders that use this version (its date up to the next version's). */
export function countOrdersUsingFeeSchedule(db: AppDb, id: number): number {
  const cur = db.select().from(feeSchedules).where(eq(feeSchedules.id, id)).get();
  if (!cur) return 0;
  const next = listFeeSchedules(db, cur.shopId).find((v) => v.effectiveFrom !== null && (cur.effectiveFrom === null || v.effectiveFrom > cur.effectiveFrom));
  const conds = [eq(orders.shopId, cur.shopId)];
  if (cur.effectiveFrom !== null) conds.push(gte(orders.orderDate, cur.effectiveFrom));
  if (next?.effectiveFrom) conds.push(lt(orders.orderDate, next.effectiveFrom));
  return db.select({ n: count() }).from(orders).where(and(...conds)).get()?.n ?? 0;
}

/** Every shop has a base version (createShop makes it); used by restore checks. */
export function hasBaseFeeSchedule(db: AppDb, shopId: number): boolean {
  return !!db
    .select({ id: feeSchedules.id })
    .from(feeSchedules)
    .where(and(eq(feeSchedules.shopId, shopId), isNull(feeSchedules.effectiveFrom)))
    .get();
}

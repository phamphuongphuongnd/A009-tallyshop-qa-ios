import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, type SQL } from 'drizzle-orm';

import { adEntries, deposits, imports, overheads, type ImportError } from '../schema';
import type { AdEntry, AppDb, Deposit, ImportRow, NewAdEntry, NewDeposit, NewOverhead, Overhead, Patch } from '../types';

// ---------------- Ad entries (S-15 / S-16) ----------------

/** Entries of some shops that overlap [from, to] (any part), oldest first. */
export function listAdEntries(db: AppDb, f: { shopIds?: number[]; from?: string; to?: string; listingId?: number } = {}): AdEntry[] {
  const conds: (SQL | undefined)[] = [];
  if (f.shopIds) conds.push(inArray(adEntries.shopId, f.shopIds));
  if (f.from) conds.push(gte(adEntries.toDate, f.from));
  if (f.to) conds.push(lte(adEntries.fromDate, f.to));
  if (f.listingId !== undefined) conds.push(eq(adEntries.listingId, f.listingId));
  return db
    .select()
    .from(adEntries)
    .where(and(...conds))
    .orderBy(asc(adEntries.fromDate), asc(adEntries.id))
    .all();
}

/** S-16 Save: "By listing" saves one entry per listing row, all in one transaction. */
export function createAdEntries(db: AppDb, rows: NewAdEntry[]): AdEntry[] {
  if (rows.length === 0) return [];
  return db.transaction((tx) => tx.insert(adEntries).values(rows).returning().all());
}

export function updateAdEntry(db: AppDb, id: number, patch: Patch<AdEntry>): void {
  db.update(adEntries).set(patch).where(eq(adEntries.id, id)).run();
}

/** Swipe delete; returns the row for Undo (`createAdEntries([row])` puts it back with its id). */
export function deleteAdEntry(db: AppDb, id: number): AdEntry | undefined {
  return db.delete(adEntries).where(eq(adEntries.id, id)).returning().get();
}

/**
 * S-16 "Overlaps Nov 1–30 for Cedar & Smoke — the spend will be counted twice.": entries of the same listing (or both
 * whole-shop) whose range overlaps.
 */
export function findOverlappingAdEntries(db: AppDb, o: { shopId: number; listingId: number | null; from: string; to: string; exceptId?: number }): AdEntry[] {
  const conds = [
    eq(adEntries.shopId, o.shopId),
    o.listingId === null ? isNull(adEntries.listingId) : eq(adEntries.listingId, o.listingId),
    lte(adEntries.fromDate, o.to),
    gte(adEntries.toDate, o.from),
  ];
  if (o.exceptId !== undefined) conds.push(ne(adEntries.id, o.exceptId));
  return db.select().from(adEntries).where(and(...conds)).all();
}

// ---------------- Overheads (S-19) ----------------

/**
 * Overheads that count in months [fromMonth, toMonth] ('YYYY-MM'): one-off rows of those months and repeating rows
 * started on or before `toMonth` and not ended before `fromMonth`. Without a range: all rows.
 */
export function listOverheads(db: AppDb, f: { shopIds?: number[]; fromMonth?: string; toMonth?: string } = {}): Overhead[] {
  const conds: (SQL | undefined)[] = [];
  if (f.shopIds) conds.push(inArray(overheads.shopId, f.shopIds));
  if (f.toMonth) conds.push(lte(overheads.month, f.toMonth));
  if (f.fromMonth)
    conds.push(
      or(
        gte(overheads.month, f.fromMonth),
        and(eq(overheads.repeats, true), or(isNull(overheads.endMonth), gte(overheads.endMonth, f.fromMonth))),
      ),
    );
  return db
    .select()
    .from(overheads)
    .where(and(...conds))
    .orderBy(desc(overheads.month), asc(overheads.id))
    .all();
}

export function createOverhead(db: AppDb, row: NewOverhead): Overhead {
  return db.insert(overheads).values(row).returning().get();
}

/** Turning "Repeats monthly" off in month M: `{ endMonth: M }` (M is the last month counted). */
export function updateOverhead(db: AppDb, id: number, patch: Patch<Overhead>): void {
  db.update(overheads).set(patch).where(eq(overheads.id, id)).run();
}

export function deleteOverhead(db: AppDb, id: number): Overhead | undefined {
  return db.delete(overheads).where(eq(overheads.id, id)).returning().get();
}

// ---------------- Deposits (S-17 / S-18) ----------------

/** Newest first. */
export function listDeposits(db: AppDb, f: { shopIds?: number[]; from?: string; to?: string } = {}): Deposit[] {
  const conds: (SQL | undefined)[] = [];
  if (f.shopIds) conds.push(inArray(deposits.shopId, f.shopIds));
  if (f.from) conds.push(gte(deposits.depositDate, f.from));
  if (f.to) conds.push(lte(deposits.depositDate, f.to));
  return db
    .select()
    .from(deposits)
    .where(and(...conds))
    .orderBy(desc(deposits.depositDate), desc(deposits.id))
    .all();
}

export function createDeposit(db: AppDb, row: NewDeposit): Deposit {
  return db.insert(deposits).values(row).returning().get();
}

export function updateDeposit(db: AppDb, id: number, patch: Patch<Deposit>): void {
  db.update(deposits).set(patch).where(eq(deposits.id, id)).run();
}

export function deleteDeposit(db: AppDb, id: number): Deposit | undefined {
  return db.delete(deposits).where(eq(deposits.id, id)).returning().get();
}

/** S-18 "A $120.00 deposit on Nov 24 already exists. Add another?" */
export function findSameDeposit(db: AppDb, o: { shopId: number; depositDate: string; amountCents: number; exceptId?: number }): Deposit | undefined {
  const conds = [eq(deposits.shopId, o.shopId), eq(deposits.depositDate, o.depositDate), eq(deposits.amountCents, o.amountCents)];
  if (o.exceptId !== undefined) conds.push(ne(deposits.id, o.exceptId));
  return db.select().from(deposits).where(and(...conds)).get();
}

/**
 * Deposits CSV: a (date, amount) already in Tallyshop is skipped — counted, so two equal deposits on one day in the
 * file are both kept when the app has neither. One transaction with its imports log row.
 */
export function importDepositsCsv(
  db: AppDb,
  o: { shopId: number; fileName?: string | null; rows: number; deposits: { depositDate: string; amountCents: number }[]; errors?: ImportError[]; at: string },
): { created: number; skipped: number; importId: number } {
  return db.transaction((tx) => {
    const have = new Map<string, number>();
    for (const d of tx.select().from(deposits).where(eq(deposits.shopId, o.shopId)).all()) {
      const k = `${d.depositDate}/${d.amountCents}`;
      have.set(k, (have.get(k) ?? 0) + 1);
    }
    let created = 0;
    let skipped = 0;
    for (const d of o.deposits) {
      const k = `${d.depositDate}/${d.amountCents}`;
      const left = have.get(k) ?? 0;
      if (left > 0) {
        have.set(k, left - 1);
        skipped++;
        continue;
      }
      tx.insert(deposits).values({ shopId: o.shopId, depositDate: d.depositDate, amountCents: d.amountCents, source: 'csv' }).run();
      created++;
    }
    const log = tx
      .insert(imports)
      .values({ shopId: o.shopId, kind: 'deposits', fileName: o.fileName ?? null, at: o.at, rows: o.rows, created, skipped, updated: 0, errors: o.errors ?? [] })
      .returning({ id: imports.id })
      .get();
    return { created, skipped, importId: log.id };
  });
}

// ---------------- Imports log ----------------

export function listImports(db: AppDb, shopId?: number): ImportRow[] {
  return db
    .select()
    .from(imports)
    .where(shopId === undefined ? undefined : eq(imports.shopId, shopId))
    .orderBy(desc(imports.at), desc(imports.id))
    .all();
}

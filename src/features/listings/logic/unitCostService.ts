/**
 * S-09 Unit cost history (sheet): "$11.50 · from Nov 1, 2026" · "$9.20 · from the beginning" (+ the variation when the
 * cost is its own). Add a row (date + amount), delete a row (never the listing's "from the beginning" row). After a
 * change → toast "Recalculated 7 orders.".
 */
import { eq } from 'drizzle-orm';

import { deleteUnitCost, getListing, listUnitCosts, listVariations, setUnitCost } from '@/db/repos/listings';
import { unitCosts } from '@/db/schema';
import type { AppDb, UnitCost } from '@/db/types';

import { fail, formatShortDate, hasErrors, isValidIsoDate, ok, type CentsField, type FieldErrors, type Result } from '../../shops/logic/common';
import { withCostRecalc } from './recalc';

export interface UnitCostRow {
  row: UnitCost;
  costCents: number;
  /** null = "from the beginning". */
  from: string | null;
  fromText: string | null;
  /** Shown after the amount when the row is a variation's own cost. */
  variationName: string | null;
  /** The listing's "from the beginning" row can't be deleted. */
  canDelete: boolean;
}

/** Listing rows first, then each variation's; "from the beginning" first, then newest date last (as the repo sorts). */
export function unitCostRows(db: AppDb, listingId: number): UnitCostRow[] {
  const names = new Map(listVariations(db, listingId, { includeHidden: true }).map((v) => [v.id, v.name]));
  return listUnitCosts(db, listingId).map((row) => ({
    row,
    costCents: row.costCents,
    from: row.effectiveFrom,
    fromText: row.effectiveFrom ? formatShortDate(row.effectiveFrom) : null,
    variationName: row.variationId === null ? null : (names.get(row.variationId) ?? null),
    canDelete: !(row.variationId === null && row.effectiveFrom === null),
  }));
}

/** "Add" row form: date + amount (+ variation, null = the listing's own cost). */
export interface CostRowForm {
  from: string;
  costCents: CentsField;
  variationId: number | null;
}

export type CostRowField = keyof CostRowForm;

export function newCostRowForm(today: string): CostRowForm {
  return { from: today, costCents: null, variationId: null };
}

export function validateCostRow(db: AppDb, listingId: number, f: CostRowForm): FieldErrors<CostRowField> {
  const e: FieldErrors<CostRowField> = {};
  if (!isValidIsoDate(f.from)) e.from = { code: 'dateInvalid' };
  if (f.costCents === null) e.costCents = { code: 'amountRequired' };
  else if (f.costCents < 0) e.costCents = { code: 'amountNegative' };
  if (f.variationId !== null && !listVariations(db, listingId, { includeHidden: true }).some((v) => v.id === f.variationId)) {
    e.variationId = { code: 'notFound' };
  }
  return e;
}

/** Adds (or, on the same date, replaces) a dated cost. `recalculated` → "Recalculated 7 orders." when > 0. */
export function addCostRow(db: AppDb, listingId: number, f: CostRowForm): Result<{ row: UnitCost; recalculated: number }> {
  if (!getListing(db, listingId)) return fail({ form: { code: 'notFound' } });
  const errors = validateCostRow(db, listingId, f);
  if (hasErrors(errors)) return fail(errors);
  const { value, recalculated } = db.transaction((tx) =>
    withCostRecalc(tx, listingId, () => setUnitCost(tx, { listingId, variationId: f.variationId, from: f.from, costCents: f.costCents! })),
  );
  return ok({ row: value, recalculated });
}

/** Deletes a row; `undo` re-adds it (Undo snackbar). The listing's "from the beginning" row → `baseCostRow`. */
export function deleteCostRow(db: AppDb, id: number): Result<{ recalculated: number; undo: UnitCost }> {
  const cur = db.select().from(unitCosts).where(eq(unitCosts.id, id)).get();
  if (!cur) return fail({ form: { code: 'notFound' } });
  if (cur.variationId === null && cur.effectiveFrom === null) return fail({ form: { code: 'baseCostRow' } });
  const { recalculated } = db.transaction((tx) =>
    withCostRecalc(tx, cur.listingId, () => deleteUnitCost(tx, id)),
  );
  return ok({ recalculated, undo: cur });
}

/** Undo of deleteCostRow. */
export function undoDeleteCostRow(db: AppDb, row: UnitCost): { recalculated: number } {
  const { recalculated } = db.transaction((tx) =>
    withCostRecalc(tx, row.listingId, () =>
      setUnitCost(tx, { listingId: row.listingId, variationId: row.variationId, from: row.effectiveFrom, costCents: row.costCents }),
    ),
  );
  return { recalculated };
}

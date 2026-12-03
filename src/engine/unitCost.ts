/** Unit cost by Listing, Variation and order date (product.md §3.3, S-08, S-09). */
import type { Id, IsoDate, UnitCost } from './types';

export interface UnitCostLookup {
  /** Cost of one unit on `date`; a Variation without a cost of its own uses the Listing cost. */
  costOf(listingId: Id, variationId: Id | null, date: IsoDate): { costCents: number; missing: boolean };
  /** Same lookup without an object per call: NaN when no cost applies. */
  costCentsOf(listingId: Id, variationId: Id | null, date: IsoDate): number;
}

function latestOn(rows: readonly UnitCost[] | undefined, date: IsoDate): UnitCost | undefined {
  if (!rows) return undefined;
  let best: UnitCost | undefined;
  for (const r of rows) {
    if (r.effectiveFrom !== null && r.effectiveFrom > date) continue;
    if (!best || (best.effectiveFrom ?? '') <= (r.effectiveFrom ?? '')) best = r;
  }
  return best;
}

export function buildUnitCostLookup(unitCosts: readonly UnitCost[]): UnitCostLookup {
  // listingId → (variationId | null) → rows
  const byListing = new Map<Id, Map<Id | null, UnitCost[]>>();
  for (const u of unitCosts) {
    let byVar = byListing.get(u.listingId);
    if (!byVar) {
      byVar = new Map();
      byListing.set(u.listingId, byVar);
    }
    const arr = byVar.get(u.variationId);
    if (arr) arr.push(u);
    else byVar.set(u.variationId, [u]);
  }
  const costCentsOf = (listingId: Id, variationId: Id | null, date: IsoDate): number => {
    const byVar = byListing.get(listingId);
    if (!byVar) return NaN;
    const own = variationId === null ? undefined : latestOn(byVar.get(variationId), date);
    const row = own ?? latestOn(byVar.get(null), date);
    return row ? row.costCents : NaN;
  };
  return {
    costCentsOf,
    costOf(listingId, variationId, date) {
      const c = costCentsOf(listingId, variationId, date);
      return c === c ? { costCents: c, missing: false } : { costCents: 0, missing: true };
    },
  };
}

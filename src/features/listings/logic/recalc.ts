/**
 * "Recalculated 7 orders." (S-08 / S-09): the orders whose unit cost changes after a cost edit. The engine recomputes
 * everything from the data; this only counts, for the toast.
 */
import { eq } from 'drizzle-orm';

import { listUnitCosts, resolveUnitCost } from '@/db/repos/listings';
import { orderItems, orders } from '@/db/schema';
import type { AppDb, UnitCost } from '@/db/types';

type CostRow = Pick<UnitCost, 'variationId' | 'effectiveFrom' | 'costCents'>;

/** One row per order item of the listing: (order, date, variation). */
function itemsOf(db: AppDb, listingId: number) {
  return db
    .select({ orderId: orderItems.orderId, date: orders.orderDate, variationId: orderItems.variationId })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(eq(orderItems.listingId, listingId))
    .all();
}

/** Orders of the listing whose resolved unit cost differs between two cost histories. */
export function countCostChangedOrders(db: AppDb, listingId: number, before: readonly CostRow[], after: readonly CostRow[]): number {
  const changed = new Set<number>();
  for (const it of itemsOf(db, listingId)) {
    if (changed.has(it.orderId)) continue;
    if (resolveUnitCost(before, it.variationId, it.date) !== resolveUnitCost(after, it.variationId, it.date)) changed.add(it.orderId);
  }
  return changed.size;
}

/** Runs `write` (inside the caller's transaction) and counts the orders whose cost it changed. */
export function withCostRecalc<T>(db: AppDb, listingId: number, write: () => T): { value: T; recalculated: number } {
  const before = listUnitCosts(db, listingId);
  const value = write();
  return { value, recalculated: countCostChangedOrders(db, listingId, before, listUnitCosts(db, listingId)) };
}

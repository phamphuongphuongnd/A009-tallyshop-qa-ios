/** Small read queries of group 2A that the 1C repositories don't have (read-only, on the 1C schema). */
import { countDistinct, eq } from 'drizzle-orm';

import { orderItems } from '@/db/schema';
import type { AppDb } from '@/db/types';

/** Orders per variation of a listing (variations without orders are absent). */
export function variationOrderCounts(db: AppDb, listingId: number): Map<number, number> {
  const rows = db
    .select({ variationId: orderItems.variationId, n: countDistinct(orderItems.orderId) })
    .from(orderItems)
    .where(eq(orderItems.listingId, listingId))
    .groupBy(orderItems.variationId)
    .all();
  const m = new Map<number, number>();
  for (const r of rows) if (r.variationId !== null) m.set(r.variationId, r.n);
  return m;
}

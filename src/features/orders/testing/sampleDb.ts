/** Jest helpers for 2B: test databases with the §8 sample shops, or a Willow & Wick shop without orders (CSV tests). */
import { createAdEntries, createOverhead } from '@/db/repos/entries';
import { createListing } from '@/db/repos/listings';
import { findOrderByEtsyId } from '@/db/repos/orders';
import { createShop } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import type { AppDb } from '@/db/types';
import { WILLOW_AND_WICK, loadSampleShops } from '@/sample';

import { loadModel } from '../engineModel';

export const NOV = { from: '2026-11-01', to: '2026-11-30' };
export const TODAY = '2026-12-02';

/** Both §8 shops loaded. */
export function sampleDb() {
  const db = makeTestDb();
  const [ww, sb] = loadSampleShops(db);
  return {
    db,
    ww,
    sb,
    model: (shopIds: number[] = [ww, sb]) => loadModel(db, shopIds, '2026-11'), // as of Nov 30 (§8.5: Etsy Plus repeats in Dec)
    orderId: (etsyOrderId: string, shopId = etsyOrderId.startsWith('88') ? sb : ww) => {
      const o = findOrderByEtsyId(db, shopId, etsyOrderId);
      if (!o) throw new Error(`order ${etsyOrderId} missing`);
      return o.id;
    },
  };
}

/**
 * Willow & Wick as the seller set it up before importing: shop, listings (§8.2), ad entries and overheads (§8.4 / §8.1),
 * no orders, no deposits, no Etsy listing ids (CSV matches by name).
 */
export function willowWithoutOrders(db: AppDb = makeTestDb()) {
  const s = WILLOW_AND_WICK;
  const shop = createShop(db, {
    name: s.name,
    color: s.color,
    offsiteBp: s.offsiteBp,
    laborOn: s.laborOn,
    laborRateCents: s.laborRateCents,
    trackFrom: s.trackFrom,
    openingBalanceCents: s.openingBalanceCents,
  });
  const ids = new Map<string, number>();
  for (const l of s.listings) {
    const listing = createListing(db, {
      shopId: shop.id,
      name: l.name,
      priceCents: l.priceCents,
      unitCostCents: l.unitCostCents,
      defaultLabelCents: l.defaultLabelCents,
      laborMinutes: l.laborMinutes,
      variations: l.variations,
    });
    ids.set(l.code, listing.id);
  }
  createAdEntries(
    db,
    s.adEntries.map(({ listing, ...a }) => ({ ...a, shopId: shop.id, listingId: listing === null ? null : (ids.get(listing) as number) })),
  );
  for (const ov of s.overheads) createOverhead(db, { ...ov, shopId: shop.id });
  return { db, shopId: shop.id, listingIds: ids };
}

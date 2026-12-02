/**
 * Hooks for S-06 (`useListingTable`) and S-07 (`useListingDetail`). Screens keep filter / sort / search in their own
 * state and pass them in. 'use no memo' (fact react-compiler-use-no-memo).
 */
import { db } from '@/db/client';
import { getListing, listListings } from '@/db/repos/listings';
import { listShops } from '@/db/repos/shops';
import type { AppDb } from '@/db/types';
import { files } from '@/files';
import type { ShopColor } from '@/theme';
import { useLive } from '@/db/useLive';
import { useEngineModelFor, usePeriodView } from '@/state/useShopAndPeriod';

import { buildListingDetail } from './listingDetail';
import { buildListingTable, type ListingTableOptions } from './listingTable';
import { themeShopColor } from '../shell/shopColor';

export function useListingTable(opts: Omit<ListingTableOptions, 'showShop' | 'shops'> = {}) {
  'use no memo';
  const { model, view, sp } = usePeriodView();
  const costedIds = new Set(model.data.unitCosts.filter((c) => c.variationId === null).map((c) => c.listingId));
  return { table: buildListingTable(view.listings, sp.period, { ...opts, showShop: sp.isAll, shops: sp.shops, costedIds }), sp };
}

/** S-07 for any listing (its own shop's model; the same cached model when that shop is on screen). */
export function useListingDetail(listingId: number) {
  'use no memo';
  const listing = useLive(() => getListing(db, listingId), [listingId], ['listings']);
  const shopIds = listing ? [listing.shopId] : [];
  const { model, sp } = useEngineModelFor(shopIds);
  const shopName = sp.shops.find((s) => s.id === listing?.shopId)?.name ?? null;
  return {
    detail: listing ? buildListingDetail(model, listingId, sp.period, sp.today, shopName) : undefined,
    /** DB row (photo_path, sku…) for the header and Costs. */
    listing,
    sp,
  };
}

export interface ListingMeta {
  /** file:// URI of the listing photo, null without one (the card shows the initial on the shop colour). */
  photoUri: string | null;
  shopColor: ShopColor;
}

/** Photo + shop colour of every listing (archived included), by id — the engine rows don't carry them. */
export function listingMeta(database: AppDb): Map<number, ListingMeta> {
  const colors = new Map(listShops(database, { includeArchived: true }).map((s) => [s.id, s.color] as const));
  const out = new Map<number, ListingMeta>();
  for (const l of listListings(database, { includeArchived: true })) {
    // TODO(merge 2C): a replaced photo keeps its path; pass a version once listings store one (image cache).
    out.set(l.id, { photoUri: l.photoPath ? files.uri(l.photoPath) : null, shopColor: themeShopColor(colors.get(l.shopId)) });
  }
  return out;
}

export function useListingMeta(): Map<number, ListingMeta> {
  'use no memo';
  return useLive(() => listingMeta(db), [], ['listings', 'shops']);
}

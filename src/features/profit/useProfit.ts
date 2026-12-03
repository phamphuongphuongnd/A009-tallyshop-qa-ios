/**
 * Hooks for S-06 (`useListingTable`) and S-07 (`useListingDetail`). Screens keep filter / sort / search in their own
 * state and pass them in. 'use no memo' (fact react-compiler-use-no-memo).
 */
import { useEffect } from 'react';

import { sql } from 'drizzle-orm';

import { db } from '@/db/client';
import { getListing } from '@/db/repos/listings';
import type { AppDb } from '@/db/types';
import { files } from '@/files';
import type { ShopColor } from '@/theme';
import { useLive } from '@/db/useLive';
import { cachedListingInPeriod, memoForModel } from '@/state/engineCache';
import { cancelIdleTasks, replaceIdleTasks } from '@/state/idleQueue';
import { useEngineModelFor, usePeriodView, type ShopAndPeriod } from '@/state/useShopAndPeriod';
import type { AllShopsPeriodResult, EngineModel } from '@/engine';

import { buildListingDetail } from './listingDetail';
import { buildListingTable, listingRows, type ListingTable, type ListingTableOptions } from './listingTable';
import { themeShopColor } from '../shell/shopColor';

type TableOpts = Omit<ListingTableOptions, 'showShop' | 'shops'>;

/** What S-06 opens with (no route filter): computed ahead by Overview so the first Listings open only draws. */
export const DEFAULT_TABLE_OPTS: TableOpts = { filter: 'all', sort: 'netAsc', query: '' };

/** The S-06 table for (model, shops, period, filter, sort, search), memoised per model. */
export function listingTableFor(model: EngineModel, view: AllShopsPeriodResult, sp: ShopAndPeriod, opts: TableOpts): ListingTable {
  const memoKey = ['lt', sp.shopIds.join(','), sp.period.from, sp.period.to, opts.filter, opts.sort, opts.query, sp.isAll].join('|');
  return memoForModel(model, memoKey, () => {
    // Rows once per (shops, period, scope): filter / sort / search changes keep the same row objects (memoised cards).
    const rowsKey = ['lr', sp.shopIds.join(','), sp.period.from, sp.period.to, sp.isAll].join('|');
    const allRows = memoForModel(model, rowsKey, () => {
      const costedIds = new Set(model.data.unitCosts.filter((c) => c.variationId === null).map((c) => c.listingId));
      return listingRows(view.listings, { showShop: sp.isAll, shops: sp.shops, costedIds });
    });
    return buildListingTable(view.listings, sp.period, { ...opts, showShop: sp.isAll, shops: sp.shops, allRows });
  });
}

export function useListingTable(opts: TableOpts = {}) {
  'use no memo';
  const { model, view, sp } = usePeriodView();
  return { table: listingTableFor(model, view, sp, opts), sp };
}

/**
 * B-12: Overview computes the default Listings table a little after its own numbers are on screen (same period view,
 * same memo key), so opening the Listings tab only draws its first rows.
 */
export function useWarmListingTable(model: EngineModel, view: AllShopsPeriodResult, sp: ShopAndPeriod): void {
  'use no memo';
  const key = [sp.shopIds.join(','), sp.period.from, sp.period.to, sp.isAll].join('|');
  useEffect(() => {
    // Idle queue (B-35): first in line, after the cold start, paused while the user touches the screen.
    replaceIdleTasks('listingTable', [{ priority: 0, run: () => void listingTableFor(model, view, sp, DEFAULT_TABLE_OPTS) }], 400);
    return () => cancelIdleTasks('listingTable');
    // `key` covers the shops / period / scope read by the task; `sp` is a new object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, view, key]);
}

/** S-07 for any listing (its own shop's model; the same cached model when that shop is on screen). */
export function useListingDetail(listingId: number) {
  'use no memo';
  const listing = useLive(() => getListing(db, listingId), [listingId], ['listings']);
  const shopIds = listing ? [listing.shopId] : [];
  const { model, sp } = useEngineModelFor(shopIds);
  const shopName = sp.shops.find((s) => s.id === listing?.shopId)?.name ?? null;
  return {
    detail: listing
      ? memoForModel(model, ['ld', listingId, sp.period.from, sp.period.to, sp.today, shopName].join('|'), () =>
          buildListingDetail(model, listingId, sp.period, sp.today, shopName, cachedListingInPeriod(model, listingId, sp.period)),
        )
      : undefined,
    /** DB row (photo_path, sku…) for the header and Costs. */
    listing,
    sp,
  };
}

export interface ListingMeta {
  /** Stored photo path, null without one (the card shows the initial on the shop colour). */
  photoPath: string | null;
  /** file:// URI of the photo — computed on first read, only for rows actually drawn (B-12: 300 native calls). */
  readonly photoUri: string | null;
  shopColor: ShopColor;
}

/** Meta of one listing from its own row + its shop's colour (S-07 has both; no need to read every listing). */
export function listingMetaOf(photoPath: string | null, shopColor: string | null | undefined): ListingMeta {
  let uri: string | null | undefined;
  return {
    // TODO(merge 2C): a replaced photo keeps its path; pass a version once listings store one (image cache).
    photoPath,
    get photoUri() {
      if (uri === undefined) uri = photoPath ? files.uri(photoPath) : null;
      return uri;
    },
    shopColor: themeShopColor(shopColor),
  };
}

/**
 * Photo + shop colour of every listing (archived included), by id — the engine rows don't carry them. Raw SQL of the
 * three columns (A13: the drizzle select of all columns + row mapping of 300 listings was ~100 ms of JS per tab open).
 */
export function listingMeta(database: AppDb): Map<number, ListingMeta> {
  const colors = new Map<number, string>();
  for (const [id, color] of database.values<[number, string]>(sql`SELECT id, color FROM shops`)) colors.set(id, color);
  const out = new Map<number, ListingMeta>();
  for (const [id, shopId, photoPath] of database.values<[number, number, string | null]>(sql`SELECT id, shop_id, photo_path FROM listings`)) {
    out.set(id, listingMetaOf(photoPath, colors.get(shopId)));
  }
  return out;
}

export function useListingMeta(): Map<number, ListingMeta> {
  'use no memo';
  return useLive(() => listingMeta(db), [], ['listings', 'shops']);
}

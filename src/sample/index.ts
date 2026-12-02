/**
 * S-01 "Explore with sample shops" / S-22 "Load sample shops" · "Remove sample shops" (product.md §8). Sample shops
 * carry `is_sample`; removing them never touches the seller's own shops.
 */
import { eq } from 'drizzle-orm';

import type { FileStore } from '../db/files';
import { createListing, listVariations } from '../db/repos/listings';
import { createOrder } from '../db/repos/orders';
import { createAdEntries, createDeposit, createOverhead } from '../db/repos/entries';
import { getSetting, updateSettings } from '../db/repos/settings';
import { createShop, deleteShopRows, removePhotos } from '../db/repos/shops';
import { shops } from '../db/schema';
import { RepoError, type AppDb, type Shop } from '../db/types';
import { SAMPLE_SHOPS, type SampleShop } from './sampleData';

export { SAMPLE_SHOPS, SECOND_BLOOM_VINTAGE, WILLOW_AND_WICK, type SampleShop } from './sampleData';

export function listSampleShops(db: AppDb): Shop[] {
  return db.select().from(shops).where(eq(shops.isSample, true)).orderBy(shops.sort, shops.id).all();
}

export const hasSampleShops = (db: AppDb) => listSampleShops(db).length > 0;

/** A real shop may already use the name: the sample one becomes "Willow & Wick (sample)". */
function createSampleShop(tx: AppDb, s: SampleShop): Shop {
  const fields = {
    color: s.color,
    offsiteBp: s.offsiteBp,
    laborOn: s.laborOn,
    laborRateCents: s.laborRateCents,
    trackFrom: s.trackFrom,
    openingBalanceCents: s.openingBalanceCents,
    isSample: true,
  };
  try {
    return createShop(tx, { name: s.name, ...fields });
  } catch (e) {
    if (!(e instanceof RepoError) || e.code !== 'shop_name_taken') throw e;
    return createShop(tx, { name: `${s.name} (sample)`, ...fields });
  }
}

function loadOne(tx: AppDb, s: SampleShop): number {
  const shop = createSampleShop(tx, s);
  const listingIds = new Map<string, number>();
  const variationIds = new Map<string, number>();
  for (const l of s.listings) {
    const listing = createListing(tx, {
      shopId: shop.id,
      name: l.name,
      priceCents: l.priceCents,
      unitCostCents: l.unitCostCents,
      defaultLabelCents: l.defaultLabelCents,
      laborMinutes: l.laborMinutes,
      variations: l.variations,
    });
    listingIds.set(l.code, listing.id);
    if (l.variations?.length) {
      for (const v of listVariations(tx, listing.id, { includeHidden: true })) variationIds.set(`${l.code}/${v.name}`, v.id);
    }
  }
  const lid = (code: string) => {
    const id = listingIds.get(code);
    if (id === undefined) throw new Error(`Sample listing ${code} missing`);
    return id;
  };
  for (const ord of s.orders) {
    createOrder(
      tx,
      {
        shopId: shop.id,
        etsyOrderId: ord.etsyOrderId,
        orderDate: ord.orderDate,
        items: ord.items.map((i) => ({
          listingId: lid(i.listing),
          variationId: i.variation ? (variationIds.get(`${i.listing}/${i.variation}`) ?? null) : null,
          qty: i.qty,
          unitPriceCents: i.unitPriceCents,
        })),
        shippingCents: ord.shippingCents ?? 0,
        shippingDiscountCents: ord.shippingDiscountCents ?? 0,
        couponCents: ord.couponCents ?? 0,
        salesTaxCents: ord.salesTaxCents,
        offsite: !!ord.offsite,
        labelCents: ord.labelCents ?? null,
        labelOnEtsy: true,
        source: 'manual',
      },
      ord.refund ?? null,
    );
  }
  createAdEntries(
    tx,
    s.adEntries.map(({ listing, ...a }) => ({ ...a, shopId: shop.id, listingId: listing === null ? null : lid(listing) })),
  );
  for (const ov of s.overheads) createOverhead(tx, { ...ov, shopId: shop.id });
  for (const d of s.deposits) createDeposit(tx, { ...d, shopId: shop.id, source: 'manual' });
  return shop.id;
}

/** Loads both §8 shops in one transaction. Already loaded → returns the existing ones (no duplicates). */
export function loadSampleShops(db: AppDb): number[] {
  const existing = listSampleShops(db);
  if (existing.length > 0) return existing.map((s) => s.id);
  return db.transaction((tx) => SAMPLE_SHOPS.map((s) => loadOne(tx, s)));
}

/**
 * "Remove sample shops": every `is_sample` shop with all its rows (and any photo the seller added to a sample
 * listing). The seller's own shops are untouched. The switcher falls back to All shops when it showed a sample shop.
 */
export function removeSampleShops(db: AppDb, files: FileStore): number {
  const ids = listSampleShops(db).map((s) => s.id);
  if (ids.length === 0) return 0;
  const photos = db.transaction((tx) => {
    const paths = ids.flatMap((id) => deleteShopRows(tx, id));
    const current = getSetting(tx, 'currentShop');
    if (typeof current === 'number' && ids.includes(current)) updateSettings(tx, { currentShop: 'all' });
    return paths;
  });
  removePhotos(files, photos);
  return ids.length;
}

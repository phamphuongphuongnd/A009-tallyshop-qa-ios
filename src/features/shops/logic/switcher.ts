/**
 * S-03 Shop switcher (sheet): "All shops" + each shop's Net profit for a period, archived shops under "Archived (n)".
 * The selected shop and the period are app state owned by 2C (`@/state`) — passed in here, never kept. Screen hook:
 * ./hooks.ts `useShopSwitcher()` on the shared engine model.
 */
import { listShops } from '@/db/repos/shops';
import { loadEngineData } from '@/db/toEngine';
import type { AppDb, Shop } from '@/db/types';
import { allShopsInPeriod, buildModel, shopInPeriod, type EngineModel, type Period } from '@/engine';
import { throughMonthFor } from '@/state/shopAndPeriod';

export interface SwitcherShopRow {
  shop: Shop;
  /** Listings net (the S-04 hero) for the period, cents. */
  netProfitCents: number;
  selected: boolean;
}

export interface SwitcherData {
  allShops: {
    /** Σ active shops' listings net, cents. */
    netProfitCents: number;
    /** false with a single active shop: the row is shown dimmed + "Add another shop to compare.". */
    enabled: boolean;
    selected: boolean;
  };
  shops: SwitcherShopRow[];
  /** "Archived (1)" — collapsed by default. */
  archived: SwitcherShopRow[];
}

export { throughMonthFor };

/** Model for some shops (all when omitted). Build once per data change (see hooks). */
export function loadModel(db: AppDb, o: { shopIds?: number[]; period: Period; today: string }): EngineModel {
  return buildModel(loadEngineData(db, { shopIds: o.shopIds, throughMonth: throughMonthFor(o.period, o.today) }));
}

/**
 * Rows for the sheet. `current` = the switcher's value (settings.currentShop: a shop id, 'all', or null = first shop).
 * `model` must contain every shop listed (archived included).
 */
export function switcherData(model: EngineModel, allShops: Shop[], period: Period, current: number | 'all' | null): SwitcherData {
  const active = allShops.filter((s) => s.archivedAt === null);
  const archived = allShops.filter((s) => s.archivedAt !== null);
  const selectedId = current === null ? active[0]?.id : current;
  const row = (shop: Shop): SwitcherShopRow => ({
    shop,
    netProfitCents: shopInPeriod(model, shop.id, period).listingsNet,
    selected: selectedId === shop.id,
  });
  const all = allShopsInPeriod(
    model,
    active.map((s) => s.id),
    period,
  );
  return {
    allShops: { netProfitCents: all.listingsNet, enabled: active.length > 1, selected: current === 'all' && active.length > 1 },
    shops: active.map(row),
    archived: archived.map(row),
  };
}

/** Convenience for the sheet: load every shop (archived too) and compute the rows. */
export function loadSwitcherData(db: AppDb, o: { period: Period; today: string; current: number | 'all' | null }): SwitcherData {
  const shops = listShops(db, { includeArchived: true });
  return switcherData(loadModel(db, { period: o.period, today: o.today }), shops, o.period, o.current);
}

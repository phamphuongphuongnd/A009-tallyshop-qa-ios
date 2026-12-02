/**
 * Hooks for the shared shop + period (every tab header, S-03, S-05) and the engine model behind the numbers.
 *   const sp = useShopAndPeriod();          // sp.period, sp.shopIds, sp.isAll, sp.setShop(id | 'all'), sp.setPeriod(choice)
 *   const { model, view } = usePeriodView(); // view = allShopsInPeriod(model, sp.shopIds, sp.period), shared across tabs
 * The choice lives in the settings table, so every screen follows it and it is kept after closing the app.
 * All hooks opt out of React Compiler ('use no memo', fact react-compiler-use-no-memo).
 */
import { db } from '@/db/client';
import { loadEngineData } from '@/db/toEngine';
import { listShops } from '@/db/repos/shops';
import type { Shop } from '@/db/types';
import { useLive, useTablesVersion, type LiveTable } from '@/db/useLive';
import { previousPeriod, type AllShopsPeriodResult, type EngineModel, type IsoDate, type Period } from '@/engine';

import { cachedEngineModel, cachedPeriodView } from './engineCache';
import { resolvePeriod, resolveShopSelection, throughMonthFor, type PeriodChoice, type ResolvedShops, type ShopSelection } from './shopAndPeriod';
import { readPeriodChoice, readShopSelection, savePeriodChoice, saveShopSelection } from './shopAndPeriodStore';
import { todayIso } from './today';

/** Tables the engine reads (`loadEngineData`). */
export const ENGINE_TABLES: readonly LiveTable[] = [
  'shops',
  'fee_schedules',
  'listings',
  'variations',
  'unit_costs',
  'orders',
  'order_items',
  'refunds',
  'ad_entries',
  'overheads',
  'deposits',
];

export interface ShopAndPeriod extends ResolvedShops<Shop> {
  /** Every shop, archived included (S-03 "Archived (1)"), in sort order. */
  shops: Shop[];
  /** Saved S-05 choice (highlight in the picker). */
  choice: PeriodChoice;
  /** Dates of the choice today. */
  period: Period;
  /** Comparison period ("▲ $41.20 vs Oct"). */
  previous: Period;
  today: IsoDate;
  setShop: (selection: ShopSelection) => void;
  setPeriod: (choice: PeriodChoice) => void;
}

const setShop = (selection: ShopSelection) => saveShopSelection(db, selection);
const setPeriod = (choice: PeriodChoice) => savePeriodChoice(db, choice);

export function useShopAndPeriod(): ShopAndPeriod {
  'use no memo';
  const shops = useLive(() => listShops(db, { includeArchived: true }), [], ['shops']);
  const saved = useLive(() => ({ shop: readShopSelection(db), period: readPeriodChoice(db) }), [], ['settings']);
  const today = todayIso();
  const resolved = resolveShopSelection(saved.shop, shops);
  const period = resolvePeriod(saved.period, today);
  return { ...resolved, shops, choice: saved.period, period, previous: previousPeriod(period), today, setShop, setPeriod };
}

/**
 * Engine model for the shop(s) on screen (`'selected'`), or for every shop (`'all'`, e.g. S-03 per-shop totals).
 * Built once per data version and shared by all screens.
 */
export function useEngineModel(scope: 'selected' | 'all' = 'selected'): { model: EngineModel; shopIds: number[]; sp: ShopAndPeriod } {
  'use no memo';
  const sp = useShopAndPeriod();
  const version = useTablesVersion(ENGINE_TABLES);
  const shopIds = scope === 'all' ? sp.shops.map((s) => s.id) : sp.shopIds;
  const throughMonth = throughMonthFor(sp.period, sp.today);
  const model = cachedEngineModel(shopIds, throughMonth, version, () => loadEngineData(db, { shopIds, throughMonth }));
  return { model, shopIds, sp };
}

/**
 * Engine model for given shops (S-07 opened for a listing of another shop, S-16 for the entry's shop). Same cache:
 * when the ids equal the selection it is the very same model.
 */
export function useEngineModelFor(shopIds: readonly number[]): { model: EngineModel; sp: ShopAndPeriod } {
  'use no memo';
  const sp = useShopAndPeriod();
  const version = useTablesVersion(ENGINE_TABLES);
  const throughMonth = throughMonthFor(sp.period, sp.today);
  const ids = [...shopIds];
  const model = cachedEngineModel(ids, throughMonth, version, () => loadEngineData(db, { shopIds: ids, throughMonth }));
  return { model, sp };
}

/** Model + the period totals of the shop(s) on screen (S-04, S-06, S-15 share one computation). */
export function usePeriodView(): { model: EngineModel; view: AllShopsPeriodResult; sp: ShopAndPeriod } {
  'use no memo';
  const { model, sp } = useEngineModel('selected');
  return { model, view: cachedPeriodView(model, sp.shopIds, sp.period), sp };
}

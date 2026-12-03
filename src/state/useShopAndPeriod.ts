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

import { useAfterFrame } from './afterFrame';
import { cachedPeriodView, sharedEngineModel } from './engineCache';
import { resolvePeriod, resolveShopSelection, sharedThroughMonth, type PeriodChoice, type ResolvedShops, type ShopSelection } from './shopAndPeriod';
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
 * The shared engine model (every shop, one per data version — B-14 / B-15). `throughMonth` only when a screen needs
 * repeating overheads expanded beyond December of this year (a report of next year).
 */
export function useSharedModel(opts: { throughMonth?: string } = {}): { model: EngineModel; sp: ShopAndPeriod } {
  'use no memo';
  const sp = useShopAndPeriod();
  const version = useTablesVersion(ENGINE_TABLES);
  const throughMonth = sharedThroughMonth(sp.period, sp.today, opts.throughMonth);
  const model = sharedEngineModel(throughMonth, version, () => loadEngineData(db, { throughMonth }));
  return { model, sp };
}

/**
 * Shared model + the shop ids a screen shows: the shop(s) on screen (`'selected'`), or every shop (`'all'`, e.g. S-03
 * per-shop totals, an order of any shop). Same model either way.
 */
export function useEngineModel(scope: 'selected' | 'all' = 'selected'): { model: EngineModel; shopIds: number[]; sp: ShopAndPeriod } {
  'use no memo';
  const { model, sp } = useSharedModel();
  return { model, shopIds: scope === 'all' ? sp.shops.map((s) => s.id) : sp.shopIds, sp };
}

/** Kept for S-07 / S-16 (a listing or entry of any shop): the same shared model; `shopIds` unused. */
export function useEngineModelFor(_shopIds: readonly number[]): { model: EngineModel; sp: ShopAndPeriod } {
  'use no memo';
  return useSharedModel();
}

/** (throughMonth, shops, period) a period view was already shown for in this run — data version left out on purpose. */
const shownViews = new Set<string>();
const viewKey = (sp: ShopAndPeriod) => [sharedThroughMonth(sp.period, sp.today), sp.shopIds.join(','), sp.period.from, sp.period.to].join('|');

/** Model + the period totals of the shop(s) on screen (S-04, S-06, S-15 share one computation). */
export function usePeriodView(): { model: EngineModel; view: AllShopsPeriodResult; sp: ShopAndPeriod } {
  'use no memo';
  const { model, sp } = useEngineModel('selected');
  const view = cachedPeriodView(model, sp.shopIds, sp.period);
  shownViews.add(viewKey(sp));
  return { model, view, sp };
}

/**
 * Perf round 2: false on the first frame of a (shops, period) never shown before in this run — cold start (the model is
 * built after the first frame instead of before it), a new period or shop — so the screen draws its header + skeleton
 * first and `usePeriodView()` runs one frame later. A data write (new version) does not show the skeleton again: the
 * numbers stay on screen and are recomputed as before.
 */
export function usePeriodViewReady(): { ready: boolean; sp: ShopAndPeriod } {
  'use no memo';
  const sp = useShopAndPeriod();
  const key = viewKey(sp);
  return { ready: useAfterFrame(key, shownViews.has(key)), sp };
}

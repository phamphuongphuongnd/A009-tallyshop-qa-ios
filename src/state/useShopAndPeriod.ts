/**
 * Hooks for the shared shop + period (every tab header, S-03, S-05) and the engine model behind the numbers.
 *   const sp = useShopAndPeriod();          // sp.period, sp.shopIds, sp.isAll, sp.setShop(id | 'all'), sp.setPeriod(choice)
 *   const { model, view } = usePeriodView(); // view = allShopsInPeriod(model, sp.shopIds, sp.period), shared across tabs
 * The choice lives in the settings table, so every screen follows it and it is kept after closing the app.
 * All hooks opt out of React Compiler ('use no memo', fact react-compiler-use-no-memo).
 */
import { useEffect } from 'react';

import { db } from '@/db/client';
import { loadEngineData } from '@/db/toEngine';
import { listShops } from '@/db/repos/shops';
import type { Shop } from '@/db/types';
import { useLive, useTablesVersion, type LiveTable } from '@/db/useLive';
import { periodPreset, previousPeriod, type PeriodPreset, type AllShopsPeriodResult, type EngineModel, type IsoDate, type Period } from '@/engine';

import { useAfterFrame } from './afterFrame';
import { cancelIdleTasks, replaceIdleTasks } from './idleQueue';
import { cachedPeriodView, peekPeriodView, peekSharedModel, sharedEngineModel } from './engineCache';
import { PERIOD_PRESETS, resolvePeriod, resolveShopSelection, sharedThroughMonth, type PeriodChoice, type ResolvedShops, type ShopSelection } from './shopAndPeriod';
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
  const version = useTablesVersion(ENGINE_TABLES);
  const key = viewKey(sp);
  const model = peekSharedModel(sharedThroughMonth(sp.period, sp.today), version);
  const cached = model !== undefined && peekPeriodView(model, sp.shopIds, sp.period) !== undefined;
  return { ready: useAfterFrame(key, cached || shownViews.has(key)), sp };
}

/** Presets worked out first (most used): the rest only once the period sheet (S-05) is opened. */
export const COMMON_PRESETS: readonly PeriodPreset[] = ['thisMonth', 'lastMonth', 'thisYear'];

/** The given presets' periods and the one before each (Overview's "vs" line), current period's previous first. */
export function presetPeriods(sp: Pick<ShopAndPeriod, 'period' | 'today'>, presets: readonly PeriodPreset[] = PERIOD_PRESETS): Period[] {
  const out: Period[] = [];
  const add = (p: Period) => {
    if (!out.some((q) => q.from === p.from && q.to === p.to)) out.push(p);
  };
  add(previousPeriod(sp.period));
  for (const preset of presets) {
    const p = periodPreset(preset, sp.today);
    add(p);
    add(previousPeriod(p));
  }
  return out;
}

/**
 * Perf round 3 (period change 0.72 s on the emulator): while the user reads, compute the period views of `presets`
 * (and the period before each) for the shops on screen through the idle queue (one view per task, paused while the
 * user touches the screen, never in the background), so choosing a period in S-05 finds its numbers cached. Only
 * periods of the same throughMonth (the shared model in hand).
 */
export function useWarmPeriodViews(
  model: EngineModel | undefined,
  sp: ShopAndPeriod,
  o: { presets?: readonly PeriodPreset[]; owner?: string; priority?: number; delayMs?: number } = {},
): void {
  'use no memo';
  const { presets = COMMON_PRESETS, owner = 'periodViews', priority = 1, delayMs = 1500 } = o;
  const shops = sp.shopIds.join(',');
  const key = [shops, sp.period.from, sp.period.to, sp.today, presets.join(',')].join('|');
  useEffect(() => {
    if (!model) return;
    const ids = shops.split(',').map(Number);
    const tm = sharedThroughMonth(sp.period, sp.today);
    const todo = presetPeriods(sp, presets).filter((p) => sharedThroughMonth(p, sp.today) === tm && !peekPeriodView(model, ids, p));
    replaceIdleTasks(
      owner,
      todo.map((p) => ({ priority, run: () => void cachedPeriodView(model, ids, p) })),
      delayMs,
    );
    return () => cancelIdleTasks(owner);
    // `key` covers shops + period + today + presets; `sp` itself is a new object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, key, owner, priority, delayMs]);
}

/** S-05 opened: the user is choosing a period → work out the remaining presets too (model only if already built). */
export function useWarmAllPeriodViews(): void {
  'use no memo';
  const sp = useShopAndPeriod();
  const version = useTablesVersion(ENGINE_TABLES);
  const model = peekSharedModel(sharedThroughMonth(sp.period, sp.today), version);
  useWarmPeriodViews(model, sp, { presets: PERIOD_PRESETS, owner: 'periodViewsAll', priority: 0, delayMs: 300 });
}

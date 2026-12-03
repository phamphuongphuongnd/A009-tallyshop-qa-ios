/**
 * One engine model per data version, shared by every screen (each tab calling `useEngineModel()` would otherwise
 * rebuild it — fact rn-perf-android-measure), and one period view per (model, shops, period).
 */
import { allShopsInPeriod, buildModel, type AllShopsPeriodResult, type EngineData, type EngineModel, type Id, type Period } from '@/engine';

/** Small LRU: key → value, newest last. */
export class LruCache<V> {
  private map = new Map<string, V>();
  constructor(private readonly size: number) {}

  get(key: string, make: () => V): V {
    const hit = this.map.get(key);
    if (hit !== undefined) {
      this.map.delete(key);
      this.map.set(key, hit);
      return hit;
    }
    const v = make();
    this.map.set(key, v);
    while (this.map.size > this.size) this.map.delete(this.map.keys().next().value as string);
    return v;
  }

  clear() {
    this.map.clear();
  }

  get length() {
    return this.map.size;
  }
}

/**
 * B-14 / B-15: ONE engine model for every shop (archived included) per data version — Overview, Listings, Orders, Ads,
 * Payouts, the shop switcher and S-07 all read it with their own `shopIds` (engine views take a subset). Switching shop
 * or period no longer builds a second model. Two slots: the current version, plus one while the next is built.
 */
const shared = new LruCache<EngineModel>(2);

export const sharedModelKey = (throughMonth: string, dataVersion: string) => `all|${throughMonth}|${dataVersion}`;

/** The shared all-shops model for (throughMonth, data version); `load` must load EVERY shop. */
export function sharedEngineModel(throughMonth: string, dataVersion: string, load: () => EngineData): EngineModel {
  return shared.get(sharedModelKey(throughMonth, dataVersion), () => buildModel(load()));
}

/**
 * @deprecated Use `useEngineModel()` / `sharedEngineModel()` (one model for all shops). Kept for callers that load a
 * subset of shops; one slot only, so an old model is never kept beside the shared one.
 */
const models = new LruCache<EngineModel>(1);

export const modelKey = (shopIds: readonly Id[], throughMonth: string, dataVersion: string) =>
  `${shopIds.join(',')}|${throughMonth}|${dataVersion}`;

/** @deprecated See above. buildModel(load()) once per (shops, throughMonth, data version). */
export function cachedEngineModel(shopIds: readonly Id[], throughMonth: string, dataVersion: string, load: () => EngineData): EngineModel {
  return models.get(modelKey(shopIds, throughMonth, dataVersion), () => buildModel(load()));
}

const memos = new WeakMap<EngineModel, LruCache<unknown>>();

/**
 * A view-model computed once per (model, key): a tab shown again, or re-rendered by an unrelated settings write, reuses
 * it instead of walking every order again (B-15 fast tab switching). Freed with its model.
 */
export function memoForModel<T>(model: EngineModel, key: string, make: () => T): T {
  let c = memos.get(model);
  if (!c) {
    c = new LruCache<unknown>(16);
    memos.set(model, c);
  }
  return c.get(key, make) as T;
}

const views = new WeakMap<EngineModel, LruCache<AllShopsPeriodResult>>();

/** allShopsInPeriod for the model, memoised per (shops, period) — Overview, Listings and Ads share it. */
export function cachedPeriodView(model: EngineModel, shopIds: readonly Id[], period: Period): AllShopsPeriodResult {
  let c = views.get(model);
  if (!c) {
    c = new LruCache<AllShopsPeriodResult>(6);
    views.set(model, c);
  }
  return c.get(`${shopIds.join(',')}|${period.from}|${period.to}`, () => allShopsInPeriod(model, shopIds, period));
}

/** Tests only. */
export function clearEngineCache() {
  models.clear();
  shared.clear();
}

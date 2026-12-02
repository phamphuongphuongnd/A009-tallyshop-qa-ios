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

/** Selected shop(s) + All shops (S-03 totals) + one spare while switching. */
const models = new LruCache<EngineModel>(3);

export const modelKey = (shopIds: readonly Id[], throughMonth: string, dataVersion: string) =>
  `${shopIds.join(',')}|${throughMonth}|${dataVersion}`;

/** buildModel(load()) once per (shops, throughMonth, data version). */
export function cachedEngineModel(shopIds: readonly Id[], throughMonth: string, dataVersion: string, load: () => EngineData): EngineModel {
  return models.get(modelKey(shopIds, throughMonth, dataVersion), () => buildModel(load()));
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
}

/**
 * S-17 hook: Payouts of the shop on screen, or All shops (one row per shop + total), from the shared shop state and
 * engine model (`@/state`). Payouts have no period button: all time up to today, so Etsy charges dated later (an
 * overhead month still to come) are not taken yet. The model's period only decides how far repeating overheads are
 * expanded (≥ today's month), which `asOf: today` then cuts.
 */
import { useEngineModel, type ShopAndPeriod } from '@/state';
import type { EngineModel } from '@/engine';

import { payoutsView, type PayoutsView } from './payoutsView';

const cache = new WeakMap<EngineModel, Map<string, PayoutsView>>();

function cachedPayoutsView(model: EngineModel, shopIds: readonly number[], today: string): PayoutsView {
  let m = cache.get(model);
  if (!m) {
    m = new Map();
    cache.set(model, m);
  }
  const key = `${shopIds.join(',')}|${today}`;
  let v = m.get(key);
  if (!v) {
    v = payoutsView(model, shopIds, { asOf: today, today });
    m.set(key, v);
  }
  return v;
}

export function usePayouts(): { view: PayoutsView; sp: ShopAndPeriod } {
  'use no memo';
  const { model, shopIds, sp } = useEngineModel('selected');
  return { view: cachedPayoutsView(model, shopIds, sp.today), sp };
}

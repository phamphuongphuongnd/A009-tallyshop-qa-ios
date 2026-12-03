/**
 * S-17 hook: Payouts of the shop on screen, or All shops (one row per shop + total), from the shared shop state and
 * engine model (`@/state`). Payouts have no period button: all time up to today, so Etsy charges dated later (an
 * overhead month still to come) are not taken yet. The model's period only decides how far repeating overheads are
 * expanded (≥ today's month), which `asOf: today` then cuts.
 */
import { memoForModel, useEngineModel, type ShopAndPeriod } from '@/state';
import type { EngineModel } from '@/engine';

import { PAGE_FIRST, payoutsView, type PayoutsView } from './payoutsView';

/** Rows built per list (B-11): the screen raises them with "Show more". */
export interface PayoutsLimits {
  orders: number;
  deposits: number;
}
export const FIRST_LIMITS: PayoutsLimits = { orders: PAGE_FIRST, deposits: PAGE_FIRST };

/** One view per (model, shops, day, limits), freed with the shared model: switching tabs back to Payouts costs nothing. */
function cachedPayoutsView(model: EngineModel, shopIds: readonly number[], today: string, limits: PayoutsLimits): PayoutsView {
  const key = `2d-payouts|${shopIds.join(',')}|${today}|${limits.orders}|${limits.deposits}`;
  return memoForModel(model, key, () =>
    payoutsView(model, shopIds, { asOf: today, today, ordersLimit: limits.orders, depositsLimit: limits.deposits }),
  );
}

export function usePayouts(limits: PayoutsLimits = FIRST_LIMITS): { view: PayoutsView; sp: ShopAndPeriod } {
  'use no memo';
  const { model, shopIds, sp } = useEngineModel('selected');
  return { view: cachedPayoutsView(model, shopIds, sp.today, limits), sp };
}

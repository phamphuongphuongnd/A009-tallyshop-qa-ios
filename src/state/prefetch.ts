/**
 * B-20 (5C): the engine model + the period view the Overview opens with, built straight after the first frame is
 * committed instead of one rAF + macrotask later. On the A13 the UI thread is busy mounting that first frame for
 * ~200 ms and the rAF callback waits for it, while the JS thread sat idle (Hermes profile of aa65993: idle 700–900 ms,
 * then loadEngineData 160 ms + buildModel 350 ms). The same cache keys as the hooks use, so the screen only finds it.
 */
import { db } from '@/db/client';
import { listShops } from '@/db/repos/shops';
import { loadEngineData } from '@/db/toEngine';
import { stampOf } from '@/db/useLive';

import { cachedPeriodView, sharedEngineModel } from './engineCache';
import { resolvePeriod, resolveShopSelection, sharedThroughMonth } from './shopAndPeriod';
import { readPeriodChoice, readShopSelection } from './shopAndPeriodStore';
import { todayIso } from './today';
import { ENGINE_TABLES } from './useShopAndPeriod';

let started = false;

/** Tests only. */
export function resetPrefetchForTests(): void {
  started = false;
}

/** Once per process; never throws (a failure just leaves the work to the screen). */
export function prefetchStartupModel(): void {
  if (started) return;
  started = true;
  try {
    const shops = listShops(db, { includeArchived: true });
    if (shops.length === 0) return;
    const today = todayIso();
    const resolved = resolveShopSelection(readShopSelection(db), shops);
    const period = resolvePeriod(readPeriodChoice(db), today);
    const throughMonth = sharedThroughMonth(period, today);
    const model = sharedEngineModel(throughMonth, stampOf(ENGINE_TABLES), () => loadEngineData(db, { throughMonth }));
    cachedPeriodView(model, resolved.shopIds, period);
  } catch {
    // The screen builds it itself.
  }
}

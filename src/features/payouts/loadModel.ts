/**
 * DB → engine model without the shared cache (Jest fixtures pass `makeTestDb()`). Screens use `useEngineModel` /
 * `cachedEngineModel` from `@/state` instead (one model per data version, shared by every tab).
 */
import { loadEngineData } from '@/db/toEngine';
import type { AppDb } from '@/db/types';
import { buildModel, type EngineModel, type IsoMonth } from '@/engine';

export function loadModel(db: AppDb, shopIds: readonly number[], throughMonth: IsoMonth): EngineModel {
  return buildModel(loadEngineData(db, { shopIds: [...shopIds], throughMonth }));
}

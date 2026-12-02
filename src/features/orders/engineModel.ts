/**
 * DB → engine model for 2B's pure functions and tests. Screens use the shared, cached model of `@/state`
 * (`useEngineModel`); this builds one directly from a database (tests, one-off use).
 */
import { loadEngineData } from '@/db/toEngine';
import type { AppDb } from '@/db/types';
import { buildModel, type EngineModel } from '@/engine';

export function loadModel(db: AppDb, shopIds: readonly number[], throughMonth: string): EngineModel {
  return buildModel(loadEngineData(db, { shopIds: [...shopIds], throughMonth }));
}

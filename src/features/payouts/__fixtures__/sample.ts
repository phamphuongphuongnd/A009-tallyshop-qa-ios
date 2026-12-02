/** Test helper: the §8 sample shops in a fresh in-memory DB. */
import { sql } from 'drizzle-orm';

import { createShop } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import type { AppDb } from '@/db/types';
import { loadSampleShops } from '@/sample';

import { loadModel } from '../loadModel';

export function sampleDb() {
  const db = makeTestDb();
  loadSampleShops(db);
  const shops = db.all<{ id: number; name: string }>(sql`SELECT id, name FROM shops ORDER BY sort, id`);
  const idOf = (name: string) => {
    const s = shops.find((x) => x.name === name);
    if (!s) throw new Error(`missing shop ${name}`);
    return s.id;
  };
  const ww = idOf('Willow & Wick');
  const sb = idOf('Second Bloom Vintage');
  const model = (ids: number[] = [ww, sb], through = '2026-11') => loadModel(db, ids, through);
  return { db, ww, sb, model };
}

export function emptyShop(db: AppDb, name = 'Fresh Shop', trackFrom = '2026-11-01') {
  return createShop(db, { name, trackFrom });
}

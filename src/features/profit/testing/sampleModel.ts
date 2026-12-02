/** Jest helper: product.md §8 sample shops in an in-memory DB → engine model (the expected numbers of §8). */
import { makeTestDb } from '@/db/testing/testDb';
import { loadEngineData } from '@/db/toEngine';
import type { AppDb } from '@/db/types';
import { buildModel, type EngineModel, type Period } from '@/engine';
import { loadSampleShops } from '@/sample';

export const NOV: Period = { from: '2026-11-01', to: '2026-11-30' };
export const OCT: Period = { from: '2026-10-01', to: '2026-10-31' };
export const DEC: Period = { from: '2026-12-01', to: '2026-12-31' };
export const TODAY = '2026-12-02';

export interface SampleFixture {
  db: AppDb;
  ww: number;
  sb: number;
  model: EngineModel;
  /** Rebuild the model after writing to `db`. */
  reload: () => EngineModel;
  listingId: (namePrefix: string) => number;
  shops: { id: number; name: string; color: string }[];
}

/** `throughMonth` '2026-11' = exactly §8 (the repeating Etsy Plus overhead not yet expanded into Dec). */
export function sampleFixture(throughMonth = '2026-11'): SampleFixture {
  const db = makeTestDb();
  const [ww, sb] = loadSampleShops(db);
  const load = () => buildModel(loadEngineData(db, { throughMonth }));
  const fx: SampleFixture = {
    db,
    ww,
    sb,
    model: load(),
    reload: () => (fx.model = load()),
    listingId: (prefix) => {
      const l = fx.model.data.listings.find((x) => x.name.startsWith(prefix));
      if (!l) throw new Error(`no listing ${prefix}`);
      return Number(l.id);
    },
    shops: [
      { id: ww, name: 'Willow & Wick', color: 'moss' },
      { id: sb, name: 'Second Bloom Vintage', color: 'clay' },
    ],
  };
  return fx;
}

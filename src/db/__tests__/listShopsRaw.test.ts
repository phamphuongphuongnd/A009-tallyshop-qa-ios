import { asc, isNull } from 'drizzle-orm';

import { archiveShop, createShop, listShops, reorderShops, updateShop } from '../repos/shops';
import { shops } from '../schema';
import { makeTestDb } from '../testing/testDb';

/** listShops is raw SQL + a hand mapping (perf, 2C): it must return exactly what the drizzle select returns. */
describe('listShops raw SQL equals the drizzle select', () => {
  it('every column, booleans, nulls, archived filter and the sort order', () => {
    const db = makeTestDb();
    const a = createShop(db, { name: 'Alpha', trackFrom: '2026-01-01', color: 'moss', etsyShop: 'alpha-shop', laborOn: true, laborRateCents: 2500, openingBalanceCents: -1234, isSample: false });
    const b = createShop(db, { name: 'Beta', trackFrom: '2026-02-01', color: 'plum', offsiteOptedOut: true, offsiteBp: 1200, isSample: true });
    const c = createShop(db, { name: 'Gamma', trackFrom: '2026-03-01', color: 'lake' });
    updateShop(db, c.id, { etsyShop: null });
    reorderShops(db, [c.id, a.id, b.id]);
    archiveShop(db, b.id, '2026-12-01T10:00:00.000Z');

    const all = db.select().from(shops).orderBy(asc(shops.sort), asc(shops.id)).all();
    const active = db.select().from(shops).where(isNull(shops.archivedAt)).orderBy(asc(shops.sort), asc(shops.id)).all();
    expect(listShops(db, { includeArchived: true })).toEqual(all);
    expect(listShops(db)).toEqual(active);
    expect(listShops(db, { includeArchived: true }).map((s) => s.name)).toEqual(['Gamma', 'Alpha', 'Beta']);
    expect(listShops(db).map((s) => s.name)).toEqual(['Gamma', 'Alpha']);
    const beta = listShops(db, { includeArchived: true }).find((s) => s.name === 'Beta');
    expect(beta).toMatchObject({ offsiteOptedOut: true, isSample: true, laborOn: false, archivedAt: '2026-12-01T10:00:00.000Z' });
    expect(typeof beta?.offsiteOptedOut).toBe('boolean');
  });

  it('no shops → []', () => {
    expect(listShops(makeTestDb())).toEqual([]);
  });
});

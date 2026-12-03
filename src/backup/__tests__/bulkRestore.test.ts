import { dumpAll, replaceAllData, TABLE_NAMES, type DataDump } from '@/db/repos/data';
import { getSettings, updateSettings } from '@/db/repos/settings';
import { createShop, listShops } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import { loadSampleShops } from '@/sample';

import { bulkReplaceAllData, dumpRowCount, rawOf } from '../bulkRestore';

/** §8 sample shops with every table in use (booleans, JSON settings, nullable columns). */
function sampleDump(): DataDump {
  const db = makeTestDb();
  loadSampleShops(db);
  updateSettings(db, { theme: 'dark', currentShop: 'all', reminders: { weeklyAds: true, weekday: 3, time: '08:30', backup: false } as never });
  return dumpAll(db);
}

/** The same dump ×n with fresh ids (a bigger restore, chunk tails, several UI yields). */
function scaled(dump: DataDump, n: number): DataDump {
  const out = { ...dump } as Record<string, unknown[]>;
  for (const t of ['orders', 'order_items'] as const) {
    const rows = dump[t] as Record<string, unknown>[];
    const maxId = Math.max(0, ...rows.map((r) => r.id as number));
    const maxOrder = Math.max(0, ...(dump.orders as Record<string, unknown>[]).map((r) => r.id as number));
    const copies: Record<string, unknown>[] = [];
    for (let k = 0; k < n; k++) {
      for (const r of rows) {
        const c: Record<string, unknown> = { ...r, id: (r.id as number) + maxId * k };
        if (t === 'orders') c.etsyOrderId = r.etsyOrderId == null ? null : `${String(r.etsyOrderId)}-${k}`;
        if (t === 'order_items') c.orderId = (r.orderId as number) + maxOrder * k;
        copies.push(c);
      }
    }
    out[t] = copies;
  }
  return out as unknown as DataDump;
}

describe('B-13 restore bulk writer', () => {
  it('writes exactly what 1C replaceAllData writes (every table, every value type)', async () => {
    const dump = sampleDump();
    const a = makeTestDb();
    replaceAllData(a, dump);
    const b = makeTestDb();
    createShop(b, { name: 'Old data', trackFrom: '2026-01-01' });
    await bulkReplaceAllData(rawOf(b), dump, undefined, false);
    const da = dumpAll(a);
    const db2 = dumpAll(b);
    for (const t of TABLE_NAMES) expect(db2[t]).toEqual(da[t]);
    expect(getSettings(b).theme).toBe('dark');
    expect(listShops(b).map((s) => s.name)).not.toContain('Old data');
  });

  it('bigger file: chunk tails and progress up to 1, still identical', async () => {
    const dump = scaled(sampleDump(), 60);
    expect(dumpRowCount(dump)).toBeGreaterThan(1500);
    const a = makeTestDb();
    replaceAllData(a, dump);
    const b = makeTestDb();
    const seen: number[] = [];
    await bulkReplaceAllData(rawOf(b), dump, (f) => seen.push(f));
    expect(seen.length).toBeGreaterThan(1);
    expect(seen[seen.length - 1]).toBe(1);
    expect([...seen].sort((x, y) => x - y)).toEqual(seen);
    const da = dumpAll(a);
    const db2 = dumpAll(b);
    for (const t of TABLE_NAMES) expect(db2[t]).toEqual(da[t]);
  });

  it('a bad row rolls everything back: the old data stays', async () => {
    const b = makeTestDb();
    createShop(b, { name: 'Mine', trackFrom: '2026-01-01' });
    const before = dumpAll(b);
    const dump = sampleDump();
    const bad = { ...dump, orders: [...dump.orders, { ...dump.orders[0], id: 999_999, shopId: 424_242 }] } as DataDump;
    await expect(bulkReplaceAllData(rawOf(b), bad, undefined, false)).rejects.toThrow();
    const after = dumpAll(b);
    for (const t of TABLE_NAMES) expect(after[t]).toEqual(before[t]);
    // The connection is usable again (no transaction left open).
    expect(() => createShop(b, { name: 'Next', trackFrom: '2026-01-01' })).not.toThrow();
  });
});

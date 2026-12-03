import { dumpAll, replaceAllData, TABLE_NAMES, type DataDump } from '@/db/repos/data';
import { getSettings, updateSettings } from '@/db/repos/settings';
import { createShop, listShops } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import { loadSampleShops } from '@/sample';

import { bulkReplaceAllData, dumpRowCount, fastDumpAll, rawOf, sqlLiteral, type RawSqlite } from '../bulkRestore';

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

  it('literals: integers and quoted text only; anything else is bound', () => {
    expect(sqlLiteral(null)).toBe('NULL');
    expect(sqlLiteral(-42)).toBe('-42');
    expect(sqlLiteral(true)).toBe('1');
    expect(sqlLiteral(12n)).toBe('12');
    expect(sqlLiteral("it's")).toBe("'it''s'");
    expect(sqlLiteral(1.5)).toBeNull();
    expect(sqlLiteral(Number.NaN)).toBeNull();
    expect(sqlLiteral(2 ** 60)).toBeNull();
    expect(sqlLiteral('a\u0000b')).toBeNull();
    expect(sqlLiteral(new Uint8Array([1]))).toBeNull();
  });

  it('hard text survives exactly (quotes, SQL, unicode, emoji, newlines, backslashes, NUL)', async () => {
    const nasty = [
      "Bob's \"Shop\"",
      "x'); DROP TABLE shops; --",
      "''''",
      'Tiệm gốm Hà Nội 🏺 ü ß 中文',
      'line1\nline2\r\n\ttab',
      'C:\\path\\to\\%_?',
      'a\u0000b',
      '?',
      '',
    ];
    const src = makeTestDb();
    for (const name of nasty) createShop(src, { name, trackFrom: '2026-01-01' });
    const dump = dumpAll(src);
    const b = makeTestDb();
    const stats = await bulkReplaceAllData(rawOf(b), dump, undefined, false);
    expect(listShops(b).map((s) => s.name).sort()).toEqual([...nasty].sort());
    for (const t of TABLE_NAMES) expect(dumpAll(b)[t]).toEqual(dump[t]);
    // Only the text with NUL went as a bound value.
    expect(stats.bound).toBe(1);
  });

  it('one INSERT per ≤500 rows per table, nothing bound for normal data (native calls, B-17 round 5)', async () => {
    const dump = scaled(sampleDump(), 60);
    const b = makeTestDb();
    const raw = rawOf(b);
    let runs = 0;
    const counting: RawSqlite = { ...raw, run: (sql, p) => (runs++, raw.run(sql, p)) };
    const stats = await bulkReplaceAllData(counting, dump, undefined, false);
    const rows = dumpRowCount(dump);
    const tables = TABLE_NAMES.filter((t) => (dump[t] ?? []).length).length;
    expect(stats.bound).toBe(0);
    expect(runs).toBe(stats.statements);
    expect(stats.statements).toBeLessThanOrEqual(Math.ceil(rows / 500) + tables * 2);
    expect(stats.statements).toBeLessThan(rows / 50);
  });

  it('backup read: one JSON text per table gives exactly dumpAll; without JSON the row read does too', () => {
    const db = makeTestDb();
    loadSampleShops(db);
    createShop(db, { name: "Bob's 🏺 \"x\"\n", trackFrom: '2026-01-01' });
    const want = dumpAll(db);
    const raw = rawOf(db);
    const sqls: string[] = [];
    const spy: RawSqlite = { ...raw, all: (sql) => (sqls.push(sql), raw.all(sql)) };
    const got = fastDumpAll(spy);
    for (const t of TABLE_NAMES) expect(got[t]).toEqual(want[t]);
    expect(sqls).toHaveLength(TABLE_NAMES.length);
    expect(sqls.every((q) => q.includes('json_group_array'))).toBe(true);
    const noJson: RawSqlite = {
      ...raw,
      all: (sql) => {
        if (sql.includes('json_')) throw new Error('no such function: json_array');
        return raw.all(sql);
      },
    };
    const old = fastDumpAll(noJson);
    for (const t of TABLE_NAMES) expect(old[t]).toEqual(want[t]);
  });
});

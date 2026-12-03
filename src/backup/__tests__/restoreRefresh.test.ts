jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => ({ db: {}, expoDb: {}, sqlite: {}, DB_NAME: 'test.db' }));

/* eslint-disable import/first */
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { dumpAll, type DataDump } from '@/db/repos/data';
import { createShop } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import { loadEngineData } from '@/db/toEngine';
import { markTablesChanged, stampOf } from '@/db/useLive';
import { loadSampleShops } from '@/sample';
import { sharedEngineModel } from '@/state/engineCache';
import { ENGINE_TABLES } from '@/state/useShopAndPeriod';

import { bulkReplaceAllData, rawSqlite } from '../bulkRestore';
import { buildBackup, openBackup, restoreBackup, setBackupPassword } from '../service';
import { makeFakeIO, testRng } from '../testing/fakes';
/* eslint-enable import/first */

const TM = '2026-12';

/** Orders + items ×n with fresh ids (enough rows for progress points mid-write). */
function scaled(dump: DataDump, n: number): DataDump {
  const orders = dump.orders as Record<string, unknown>[];
  const items = dump.order_items as Record<string, unknown>[];
  const maxOrder = Math.max(...orders.map((r) => r.id as number));
  const maxItem = Math.max(...items.map((r) => r.id as number));
  const out = { ...dump } as Record<string, unknown[]>;
  out.orders = [];
  out.order_items = [];
  for (let k = 0; k < n; k++) {
    for (const r of orders) out.orders.push({ ...r, id: (r.id as number) + maxOrder * k, etsyOrderId: r.etsyOrderId == null ? null : `${String(r.etsyOrderId)}-${k}` });
    for (const r of items) out.order_items.push({ ...r, id: (r.id as number) + maxItem * k, orderId: (r.orderId as number) + maxOrder * k });
  }
  return out as unknown as DataDump;
}

describe('B-13 restore on a second connection: screens and the shared model see the new data', () => {
  it('restore bumps the data version (markTablesChanged) → useSharedModel builds a new model, not the old numbers', async () => {
    try {
      // The file: §8 sample shops.
      const src = makeTestDb();
      loadSampleShops(src);
      await setBackupPassword(src, 'backup password', testRng, 1000);
      const made = await buildBackup({ db: src, io: makeFakeIO().io, rng: testRng });

      // This phone: one shop of its own, no orders; the shared model is cached for its data version.
      const db = makeTestDb();
      createShop(db, { name: 'Mine', trackFrom: '2026-01-01' });
      const v1 = stampOf(ENGINE_TABLES);
      const before = sharedEngineModel(TM, v1, () => loadEngineData(db, { throughMonth: TM }));
      expect(before.orderById.size).toBe(0);

      const opened = await openBackup(made.bytes, 'backup password');
      jest.useFakeTimers(); // only for useLive's change coalescing below
      // The phone wires tablesChanged to useLive's markTablesChanged (src/backup/index.ts).
      await restoreBackup({ db, io: makeFakeIO().io, rng: testRng, tablesChanged: markTablesChanged }, opened);
      jest.advanceTimersByTime(20); // useLive's 16 ms coalescing

      const v2 = stampOf(ENGINE_TABLES);
      expect(v2).not.toBe(v1);
      const after = sharedEngineModel(TM, v2, () => loadEngineData(db, { throughMonth: TM }));
      expect(after).not.toBe(before);
      expect(after.orderById.size).toBe(dumpAll(src).orders.length);
      expect([...after.shopById.values()].map((s) => s.name)).not.toContain('Mine');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('B-13 two connections on one WAL file (as on the phone)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'tallyshop-restore-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function openPair() {
    const file = path.join(dir, 'tallyshop.db');
    // Build the schema + old data through drizzle, then reopen the file as the app does (WAL).
    const seed = makeTestDb();
    loadSampleShops(seed);
    const dump = dumpAll(seed);
    const main = new Database(file);
    main.pragma('journal_mode = WAL');
    main.pragma('foreign_keys = ON');
    // Same schema as the app: copy it from the migrated in-memory DB.
    const ddl = (seed as unknown as { $client: Database.Database }).$client
      .prepare("select sql from sqlite_master where sql is not null and name not like 'sqlite_%'")
      .all() as { sql: string }[];
    for (const { sql } of ddl) main.exec(sql);
    main.exec("insert into shops (id, name, track_from, created_at) values (77, 'Old shop', '2026-01-01', '2026-01-01T00:00:00Z')");
    const restoreConn = new Database(file);
    restoreConn.pragma('foreign_keys = ON');
    return { main, restoreConn, dump };
  }

  it('the main connection keeps reading (old data) while the restore writes, then sees the new data; journal stays WAL', async () => {
    const { main, restoreConn, dump } = openPair();
    expect(restoreConn.pragma('journal_mode', { simple: true })).toBe('wal'); // WAL is stored in the file
    const shopNames = () => (main.prepare('select name from shops order by id').all() as { name: string }[]).map((r) => r.name);
    const during: string[][] = [];
    try {
      await bulkReplaceAllData(rawSqlite(restoreConn), scaled(dump, 60), (f) => {
        if (f < 1) during.push(shopNames());
      });
      // Readers were never blocked ("database is locked") and saw the old data until the commit.
      expect(during.length).toBeGreaterThan(0);
      for (const names of during) expect(names).toEqual(['Old shop']);
      expect(shopNames()).toEqual(dump.shops.map((s) => s.name));
      expect(main.pragma('journal_mode', { simple: true })).toBe('wal');
    } finally {
      restoreConn.close();
      main.close();
    }
  });

  it('another writer holds the lock: the restore fails cleanly (busy), old data untouched, connection usable', async () => {
    const { main, restoreConn, dump } = openPair();
    restoreConn.pragma('busy_timeout = 0');
    main.exec('BEGIN IMMEDIATE');
    await expect(bulkReplaceAllData(rawSqlite(restoreConn), dump, undefined, false)).rejects.toThrow(/locked|busy/i);
    main.exec('COMMIT');
    expect((main.prepare('select name from shops').all() as { name: string }[]).map((r) => r.name)).toEqual(['Old shop']);
    // Lock gone → the same restore works.
    await bulkReplaceAllData(rawSqlite(restoreConn), dump, undefined, false);
    expect((main.prepare('select count(*) n from shops').get() as { n: number }).n).toBe(dump.shops.length);
    restoreConn.close();
    main.close();
  });

  it('killed mid-write (connection gone before COMMIT): reopening the file shows the old data, still WAL', async () => {
    const { main, restoreConn, dump } = openPair();
    const file = path.join(dir, 'tallyshop.db');
    const raw = rawSqlite(restoreConn);
    let prepared = 0;
    // Like a process kill: the connection disappears with the transaction open (rows already written to the WAL).
    const killing: typeof raw = {
      exec: (sql) => raw.exec(sql),
      all: (sql) => raw.all(sql),
      prepare(sql) {
        if (++prepared === 4) restoreConn.close();
        return raw.prepare(sql);
      },
    };
    await expect(bulkReplaceAllData(killing, dump, undefined, false)).rejects.toThrow();
    main.close();
    const again = new Database(file);
    try {
      expect((again.prepare('select name from shops').all() as { name: string }[]).map((r) => r.name)).toEqual(['Old shop']);
      expect(again.pragma('journal_mode', { simple: true })).toBe('wal');
      expect(again.pragma('integrity_check', { simple: true })).toBe('ok');
    } finally {
      again.close();
    }
  });
});

import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { BUSY_TIMEOUT_MS, CONNECTION_PRAGMAS } from '../pragmas';

describe('main connection pragmas', () => {
  it('sets WAL, foreign keys and a 5 s busy timeout', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyshop-'));
    const conn = new Database(join(dir, 'a.db'));
    try {
      conn.exec(CONNECTION_PRAGMAS);
      expect(conn.pragma('busy_timeout', { simple: true })).toBe(5000);
      expect(BUSY_TIMEOUT_MS).toBe(5000);
      expect(conn.pragma('foreign_keys', { simple: true })).toBe(1);
      expect(conn.pragma('journal_mode', { simple: true })).toBe('wal');
    } finally {
      conn.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a write waits for a second connection’s BEGIN IMMEDIATE instead of failing at once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyshop-'));
    const file = join(dir, 'b.db');
    const main = new Database(file);
    const restore = new Database(file);
    try {
      main.exec(`${CONNECTION_PRAGMAS} CREATE TABLE t (x INTEGER);`);
      restore.exec('PRAGMA journal_mode = WAL; BEGIN IMMEDIATE;');
      // Without busy_timeout the lock error is immediate; with it, SQLite retries for the full timeout (here shortened).
      main.pragma('busy_timeout = 300');
      const start = Date.now();
      expect(() => main.exec('INSERT INTO t VALUES (1)')).toThrow(/locked|busy/i);
      expect(Date.now() - start).toBeGreaterThanOrEqual(250);
      restore.exec('COMMIT');
      main.exec('INSERT INTO t VALUES (1)');
      expect(main.prepare('SELECT count(*) AS n FROM t').get()).toEqual({ n: 1 });
    } finally {
      main.close();
      restore.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

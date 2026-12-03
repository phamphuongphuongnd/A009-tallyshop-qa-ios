/**
 * Restore "Replace" writer (B-13): every table emptied and refilled in ONE transaction like 1C's `replaceAllData`, but
 * with one prepared multi-row INSERT per table reused for every chunk (drizzle rebuilt the SQL every 40 rows: ~5 s for
 * 5k orders / 10k items on a PC). Values go through each column's own `mapToDriverValue` (booleans, JSON, dates), so
 * the rows read back exactly as drizzle wrote them. Yields to the UI between chunks for a progress line.
 */
import { getTableColumns, is, SQL } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core';

import { TABLE_NAMES, type DataDump } from '@/db/repos/data';
import * as schema from '@/db/schema';
import type { AppDb } from '@/db/types';

/** Schema tables by SQL name (= `TABLE_NAMES`). */
const TABLES = new Map<string, SQLiteTable>(
  (Object.values(schema) as unknown[])
    .filter((v): v is SQLiteTable => is(v, SQLiteTable))
    .map((t) => [getTableConfig(t).name, t]),
);
const tableOf = (name: string): SQLiteTable => {
  const t = TABLES.get(name);
  if (!t) throw new Error(`unknown table ${name}`);
  return t;
};

/** The few raw SQLite calls the writer needs (expo-sqlite on the phone, better-sqlite3 in Jest). */
export interface RawSqlite {
  exec(sql: string): void;
  /** Every row as an object keyed by SQL column name (driver values). */
  all(sql: string): Record<string, unknown>[];
  prepare(sql: string): { run(params: unknown[]): void; finalize(): void };
  /** Only for a connection opened just for the restore. */
  close?(): void;
}

type ExpoLike = { execSync(sql: string): void; getAllSync(sql: string): unknown[]; prepareSync(sql: string): { executeSync(params: unknown[]): unknown; finalizeSync(): void }; closeSync?(): void };
type BetterLike = { exec(sql: string): unknown; prepare(sql: string): { run(...params: unknown[]): unknown; all(): unknown[] } };

/** Wraps an expo-sqlite / better-sqlite3 connection. */
export function rawSqlite(client: unknown, own = false): RawSqlite {
  const c = client as Partial<ExpoLike & BetterLike>;
  if (typeof c.prepareSync === 'function') {
    const e = client as ExpoLike;
    return {
      exec: (sql) => e.execSync(sql),
      all: (sql) => e.getAllSync(sql) as Record<string, unknown>[],
      prepare(sql) {
        const st = e.prepareSync(sql);
        return { run: (p) => void st.executeSync(p), finalize: () => st.finalizeSync() };
      },
      close: own ? () => e.closeSync?.() : undefined,
    };
  }
  if (typeof c.prepare === 'function' && typeof c.exec === 'function') {
    const b = client as BetterLike;
    return {
      exec: (sql) => void b.exec(sql),
      all: (sql) => b.prepare(sql).all() as Record<string, unknown>[],
      prepare(sql) {
        const st = b.prepare(sql);
        return { run: (p) => void st.run(...p), finalize: () => undefined };
      },
    };
  }
  throw new Error('unsupported sqlite client');
}

/** The app database's own connection (drizzle `$client`). */
export const rawOf = (db: AppDb): RawSqlite => rawSqlite((db as unknown as { $client: unknown }).$client);

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;
/** Bound variables per statement: well under SQLite's limit (32766; 999 on very old builds). */
const MAX_VARS = 900;
const MAX_ROWS = 100;
/** Rows between UI yields. */
const YIELD_EVERY = 1500;

interface ColumnPlan {
  key: string;
  col: SQLiteColumn;
}

function columnsOf(table: SQLiteTable): ColumnPlan[] {
  return Object.entries(getTableColumns(table)).map(([key, col]) => ({ key, col: col as SQLiteColumn }));
}

/** Driver value of `row[key]`: a missing key takes the column's JS default ($defaultFn / literal .default) or null. */
function driverValue({ key, col }: ColumnPlan, row: Record<string, unknown>): unknown {
  let v = row[key];
  if (v === undefined) {
    if (col.defaultFn) v = col.defaultFn();
    else if (col.default !== undefined && !is(col.default, SQL)) v = col.default;
    else v = null;
  }
  if (v === null || v === undefined) return null;
  return col.mapToDriverValue(v);
}

function insertSql(table: SQLiteTable, cols: ColumnPlan[], rows: number): string {
  const one = `(${cols.map(() => '?').join(',')})`;
  return `INSERT INTO ${q(getTableConfig(table).name)} (${cols.map((c) => q(c.col.name)).join(',')}) VALUES ${Array(rows).fill(one).join(',')}`;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Every table as drizzle's `dumpAll` returns it (same keys, same order, same JS values via each column's
 * mapFromDriverValue), read with one plain SELECT per table — making a backup (B-17: drizzle's per-row mapping of 17k
 * rows was ~0.65 s without a JIT on a PC).
 */
export function fastDumpAll(raw: RawSqlite): DataDump {
  const out = {} as Record<string, unknown[]>;
  for (const name of TABLE_NAMES) {
    const cols = columnsOf(tableOf(name));
    const rows = raw.all(`SELECT ${cols.map((c) => q(c.col.name)).join(',')} FROM ${q(name)}`);
    const mapped = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const o: Record<string, unknown> = {};
      for (const { key, col } of cols) {
        const v = r[col.name];
        o[key] = v === null || v === undefined ? null : col.mapFromDriverValue(v);
      }
      mapped[i] = o;
    }
    out[name] = mapped;
  }
  return out as unknown as DataDump;
}

/** Total rows the writer will insert (progress denominator). */
export const dumpRowCount = (dump: DataDump) => TABLE_NAMES.reduce((n, t) => n + (dump[t]?.length ?? 0), 0);

/**
 * Empties every table and inserts `dump` in one transaction (all or nothing — a bad row rolls everything back and the
 * old data stays). `onProgress(0…1)` after each chunk; `yieldToUi` (default on) lets a progress line render.
 */
export async function bulkReplaceAllData(
  raw: RawSqlite,
  dump: DataDump,
  onProgress?: (fraction: number) => void,
  yieldToUi = true,
): Promise<void> {
  const total = dumpRowCount(dump);
  let done = 0;
  let sinceYield = 0;
  raw.exec('BEGIN IMMEDIATE');
  try {
    for (const name of [...TABLE_NAMES].reverse()) raw.exec(`DELETE FROM ${q(name)}`);
    raw.exec('DELETE FROM sqlite_sequence');
    for (const name of TABLE_NAMES) {
      const rows = (dump[name] ?? []) as Record<string, unknown>[];
      if (!rows.length) continue;
      const table = tableOf(name);
      const cols = columnsOf(table);
      const per = Math.max(1, Math.min(MAX_ROWS, Math.floor(MAX_VARS / cols.length)));
      const full = raw.prepare(insertSql(table, cols, per));
      try {
        for (let i = 0; i < rows.length; i += per) {
          const chunk = rows.slice(i, i + per);
          const params: unknown[] = [];
          for (const r of chunk) for (const c of cols) params.push(driverValue(c, r));
          if (chunk.length === per) full.run(params);
          else {
            const tail = raw.prepare(insertSql(table, cols, chunk.length));
            try {
              tail.run(params);
            } finally {
              tail.finalize();
            }
          }
          done += chunk.length;
          sinceYield += chunk.length;
          if (sinceYield >= YIELD_EVERY) {
            sinceYield = 0;
            onProgress?.(done / total);
            if (yieldToUi) await tick();
          }
        }
      } finally {
        full.finalize();
      }
    }
    raw.exec('COMMIT');
  } catch (e) {
    try {
      raw.exec('ROLLBACK');
    } catch {
      // Already rolled back by SQLite.
    }
    throw e;
  }
  onProgress?.(1);
}

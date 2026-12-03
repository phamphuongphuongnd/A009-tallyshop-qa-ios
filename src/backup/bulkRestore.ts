/**
 * Restore "Replace" writer (B-13): every table emptied and refilled in ONE transaction like 1C's `replaceAllData`.
 * Values go through each column's own `mapToDriverValue` (booleans, JSON, dates), so the rows read back exactly as
 * drizzle wrote them. Yields to the UI between chunks for a progress line.
 *
 * Speed (B-17 round 5): on the phone every BOUND value crosses expo-sqlite's bridge on its own (JS object → Kotlin map
 * → one JNI bind call each) — 64k rows × ~10 columns took 8 s on the emulator while the same writer ran 1.1 s in Jest.
 * So the values are written into the SQL text as literals: one multi-row INSERT of up to 500 rows is ONE native call
 * with one string. Safe by construction: only integers (safe integers / bigint) and text quoted with every ' doubled go
 * in as literals; anything else (a fraction, NaN, text containing NUL, bytes) is bound as a `?` parameter as before.
 * Reading the tables for a backup (fastDumpAll) likewise asks SQLite for one JSON text per table instead of one value at
 * a time.
 */
import { Column, getTableColumns, is, SQL } from 'drizzle-orm';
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
  /** One statement; `params` for its `?` (none → a plain exec, a single native call). */
  run(sql: string, params: unknown[]): void;
  /** Only for a connection opened just for the restore. */
  close?(): void;
}

type ExpoLike = {
  execSync(sql: string): void;
  getAllSync(sql: string): unknown[];
  runSync(sql: string, params: unknown[]): unknown;
  prepareSync(sql: string): unknown;
  closeSync?(): void;
};
type BetterLike = { exec(sql: string): unknown; prepare(sql: string): { run(...params: unknown[]): unknown; all(): unknown[] } };

/** Wraps an expo-sqlite / better-sqlite3 connection. */
export function rawSqlite(client: unknown, own = false): RawSqlite {
  const c = client as Partial<ExpoLike & BetterLike>;
  if (typeof c.prepareSync === 'function') {
    const e = client as ExpoLike;
    return {
      exec: (sql) => e.execSync(sql),
      all: (sql) => e.getAllSync(sql) as Record<string, unknown>[],
      run: (sql, params) => (params.length ? void e.runSync(sql, params) : e.execSync(sql)),
      close: own ? () => e.closeSync?.() : undefined,
    };
  }
  if (typeof c.prepare === 'function' && typeof c.exec === 'function') {
    const b = client as BetterLike;
    return {
      exec: (sql) => void b.exec(sql),
      all: (sql) => b.prepare(sql).all() as Record<string, unknown>[],
      run: (sql, params) => void (params.length ? b.prepare(sql).run(...params) : b.exec(sql)),
    };
  }
  throw new Error('unsupported sqlite client');
}

/** The app database's own connection (drizzle `$client`). */
export const rawOf = (db: AppDb): RawSqlite => rawSqlite((db as unknown as { $client: unknown }).$client);

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;
/** Rows per INSERT (SQLite has no row limit on VALUES since 3.8.8; this keeps each SQL text a few hundred KB). */
const MAX_ROWS = 500;
/** SQL text per INSERT before it is sent (characters). */
const MAX_SQL = 400_000;
/** Bound `?` per statement: well under SQLite's limit (32766; 999 on very old builds). */
const MAX_VARS = 900;
/** Rows between UI yields. */
const YIELD_EVERY = 2000;

interface ColumnPlan {
  key: string;
  col: SQLiteColumn;
  /** drizzle's mapToDriverValue / mapFromDriverValue are the identity here (plain integer / text column). */
  plainTo: boolean;
  plainFrom: boolean;
}

const baseTo = Column.prototype.mapToDriverValue;
const baseFrom = Column.prototype.mapFromDriverValue;

function columnsOf(table: SQLiteTable): ColumnPlan[] {
  return Object.entries(getTableColumns(table)).map(([key, c]) => {
    const col = c as SQLiteColumn;
    return { key, col, plainTo: col.mapToDriverValue === baseTo, plainFrom: col.mapFromDriverValue === baseFrom };
  });
}

/**
 * `v` as an SQL literal when that is exact and safe, else null (bind it instead). Integers as digits; text in single
 * quotes with every ' doubled (the only character a quoted SQL string treats specially); NUL can't be in SQL text.
 */
export function sqlLiteral(v: unknown): string | null {
  if (v === null || v === undefined) return 'NULL';
  switch (typeof v) {
    case 'number':
      return Number.isSafeInteger(v) ? String(v) : null;
    case 'bigint':
      return String(v);
    case 'boolean':
      return v ? '1' : '0';
    case 'string':
      return v.includes('\u0000') ? null : `'${v.replace(/'/g, "''")}'`;
    default:
      return null;
  }
}

/** Driver value of `row[key]`: a missing key takes the column's JS default ($defaultFn / literal .default) or null. */
function driverValue({ key, col, plainTo }: ColumnPlan, row: Record<string, unknown>): unknown {
  let v = row[key];
  if (v === undefined) {
    if (col.defaultFn) v = col.defaultFn();
    else if (col.default !== undefined && !is(col.default, SQL)) v = col.default;
    else v = null;
  }
  if (v === null || v === undefined) return null;
  return plainTo ? v : col.mapToDriverValue(v);
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** The table's rows as value arrays in column order: one JSON text from SQLite, or row objects if it has no JSON. */
function readRows(raw: RawSqlite, name: string, cols: ColumnPlan[]): unknown[][] {
  const list = cols.map((c) => q(c.col.name)).join(',');
  let json: unknown;
  try {
    json = raw.all(`SELECT json_group_array(json_array(${list})) AS j FROM ${q(name)}`)[0]?.j;
  } catch {
    json = undefined;
  }
  // No REAL / BLOB columns in this schema: integers and text come back from JSON exactly.
  if (typeof json === 'string') return JSON.parse(json) as unknown[][];
  return raw.all(`SELECT ${list} FROM ${q(name)}`).map((r) => cols.map((c) => r[c.col.name]));
}

/**
 * Every table as drizzle's `dumpAll` returns it (same keys, same order, same JS values via each column's
 * mapFromDriverValue), read with one SELECT per table that returns a single JSON text — making a backup (B-17).
 */
export function fastDumpAll(raw: RawSqlite): DataDump {
  const out = {} as Record<string, unknown[]>;
  for (const name of TABLE_NAMES) {
    const cols = columnsOf(tableOf(name));
    const rows = readRows(raw, name, cols);
    const mapped = new Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const o: Record<string, unknown> = {};
      for (let k = 0; k < cols.length; k++) {
        const { key, col, plainFrom } = cols[k];
        const v = r[k];
        o[key] = v === null || v === undefined ? null : plainFrom ? v : col.mapFromDriverValue(v);
      }
      mapped[i] = o;
    }
    out[name] = mapped;
  }
  return out as unknown as DataDump;
}

/** Total rows the writer will insert (progress denominator). */
export const dumpRowCount = (dump: DataDump) => TABLE_NAMES.reduce((n, t) => n + (dump[t]?.length ?? 0), 0);

export interface WriteStats {
  /** INSERT statements sent (= native calls for the rows). */
  statements: number;
  /** Values bound as `?` (each one its own bridge crossing on the phone) — normally 0. */
  bound: number;
}

/**
 * Empties every table and inserts `dump` in one transaction (all or nothing — a bad row rolls everything back and the
 * old data stays). `onProgress(0…1)` after each chunk; `yieldToUi` (default on) lets a progress line render.
 */
export async function bulkReplaceAllData(
  raw: RawSqlite,
  dump: DataDump,
  onProgress?: (fraction: number) => void,
  yieldToUi = true,
): Promise<WriteStats> {
  const total = dumpRowCount(dump);
  const stats: WriteStats = { statements: 0, bound: 0 };
  let done = 0;
  let sinceYield = 0;
  raw.exec('BEGIN IMMEDIATE');
  try {
    for (const name of [...TABLE_NAMES].reverse()) raw.exec(`DELETE FROM ${q(name)}`);
    raw.exec('DELETE FROM sqlite_sequence');
    for (const name of TABLE_NAMES) {
      const rows = (dump[name] ?? []) as Record<string, unknown>[];
      if (!rows.length) continue;
      const cols = columnsOf(tableOf(name));
      const head = `INSERT INTO ${q(name)} (${cols.map((c) => q(c.col.name)).join(',')}) VALUES `;
      let parts: string[] = [];
      let params: unknown[] = [];
      let size = head.length;
      const send = () => {
        if (!parts.length) return;
        raw.run(head + parts.join(','), params);
        stats.statements++;
        stats.bound += params.length;
        parts = [];
        params = [];
        size = head.length;
      };
      const vals = new Array<string>(cols.length);
      for (const r of rows) {
        const rowParams: unknown[] = [];
        for (let k = 0; k < cols.length; k++) {
          const v = driverValue(cols[k], r);
          const lit = sqlLiteral(v);
          if (lit === null) {
            rowParams.push(v);
            vals[k] = '?';
          } else vals[k] = lit;
        }
        const tuple = `(${vals.join(',')})`;
        if (parts.length >= MAX_ROWS || size + tuple.length > MAX_SQL || params.length + rowParams.length > MAX_VARS) send();
        parts.push(tuple);
        for (const p of rowParams) params.push(p);
        size += tuple.length + 1;
        done++;
        sinceYield++;
        if (sinceYield >= YIELD_EVERY) {
          send();
          sinceYield = 0;
          onProgress?.(done / total);
          if (yieldToUi) await tick();
        }
      }
      send();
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
  return stats;
}

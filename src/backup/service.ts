/**
 * S-23 Backup & restore (F-17): make one encrypted file of all data + attachments, and restore one.
 * Native parts (files, picker, share sheet, folder) come in through `AppFileIO` / native.ts so Jest runs all of it.
 * Never logs data or file contents.
 */
import { TABLE_NAMES, countDump, type DataDump } from '@/db/repos/data';
import { getSettings, updateSettings } from '@/db/repos/settings';
import { settings as settingsTable } from '@/db/schema';
import type { AppDb } from '@/db/types';
import { FILE_ROOTS } from '@/files/paths';

import { bulkCrypto } from './bulkCrypto';
import { bulkReplaceAllData, dumpRowCount, fastDumpAll, rawOf, type RawSqlite } from './bulkRestore';
import { DEVICE_KEYS, deviceRows, getDeviceValue, isDeviceRow, setDeviceValue } from './deviceStore';
import { BackupError, keyForFile, keyFromJson, keyToJson, newBackupKey, openAsync, sealAsync, type BackupKey, type Rng } from './format';
import { packAsync, unpackAsync, type Manifest, type UnpackTiming } from './pack';
import { lastPath, nowMs, trace } from './trace';

/** The app's own files (relative to the document directory). */
export interface AppFileIO {
  /** Every file under `root` (recursive), as relative paths "listings/12.jpg". Missing root → []. */
  listFiles(root: string): Promise<string[]>;
  readBytes(path: string): Promise<Uint8Array>;
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  /** Missing is fine. */
  deleteDir(path: string): Promise<void>;
  /** Moves a folder into place (replacing `to`); missing `from` is fine. */
  moveDir(from: string, to: string): Promise<void>;
}

export interface BackupDeps {
  db: AppDb;
  io: AppFileIO;
  rng: Rng;
  now?: () => Date;
  appVersion?: string | null;
  /**
   * Tell open screens which tables changed (the phone passes @/db `markTablesChanged`). Restore empties tables with
   * DELETE without WHERE — SQLite's truncate shortcut sends no change event, so useLive screens kept showing the old
   * data (A008 B-120 family, as Delete all).
   */
  tablesChanged?: (tables: readonly string[]) => void;
  /**
   * Connection for the restore's bulk write (B-13). The phone opens a second connection without the change listener
   * (one JS event per row on the main one); closed after. Default: the app database's own connection.
   */
  openRestoreDb?: () => RawSqlite;
}

export type BackupStep = 'deriving' | 'unlocking' | 'packing' | 'encrypting' | 'reading' | 'checking' | 'restoring';
export type OnStep = (step: BackupStep) => void;

/** Restore writes here first, so a failure never leaves half the old files and half the new. */
export const RESTORE_STAGING = 'restore-staging';
export const BACKUP_EXTENSION = 'tallyshop';
export const BACKUP_MIME = 'application/octet-stream';
export const BACKUP_NAME_PATTERN = /^Tallyshop-backup-\d{4}-\d{2}-\d{2}-\d{4}\.tallyshop$/;

const pad = (n: number) => String(n).padStart(2, '0');

/** "Tallyshop-backup-2026-11-30-0930.tallyshop" (phone's local time; sorts by time). */
export function backupFileName(at: Date): string {
  return `Tallyshop-backup-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}.${BACKUP_EXTENSION}`;
}

/** Local ISO time with offset (same style as the rest of the app's timestamps). */
export function localIso(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(
    d.getSeconds(),
  )}.${String(d.getMilliseconds()).padStart(3, '0')}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

// ---------------------------------------------------------------------------
// Backup password (set once, typed twice; the derived key stays on the phone)
// ---------------------------------------------------------------------------

export function storedBackupKey(db: AppDb): BackupKey | null {
  return keyFromJson(getDeviceValue(db, DEVICE_KEYS.backupKey));
}

export const hasBackupPassword = (db: AppDb) => storedBackupKey(db) != null;

/** Derives (slow, async) and stores the key. Older backup files still need the password they were made with. */
export async function setBackupPassword(db: AppDb, password: string, rng: Rng, iterations?: number): Promise<void> {
  const k = await newBackupKey(password, rng, iterations);
  setDeviceValue(db, DEVICE_KEYS.backupKey, keyToJson(k));
}

// ---------------------------------------------------------------------------
// Make a backup
// ---------------------------------------------------------------------------

export interface MadeBackup {
  bytes: Uint8Array;
  fileName: string;
  createdAt: string;
  counts: { shops: number; orders: number; listings: number; files: number };
}

/** The data part of a backup: every row except this phone's own settings. */
export function backupDump(db: AppDb): DataDump {
  // One plain SELECT per table, same result as 1C dumpAll (bulkRestore.test) — B-17.
  const dump = fastDumpAll(rawOf(db));
  return { ...dump, settings: dump.settings.filter((r) => !isDeviceRow(r.key)) };
}

async function readAppFiles(io: AppFileIO): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  for (const root of FILE_ROOTS) {
    for (const path of await io.listFiles(root)) out[path] = await io.readBytes(path);
  }
  return out;
}

/** Builds the encrypted file in memory. Throws BackupError('no_password') before the password is set. */
export async function buildBackup(deps: BackupDeps, onStep?: OnStep): Promise<MadeBackup> {
  const key = storedBackupKey(deps.db);
  if (!key) throw new BackupError('no_password');
  const at = deps.now?.() ?? new Date();
  const t0 = nowMs();
  lastPath.write = 'js'; // trace label: a native wrapper records otherwise
  onStep?.('packing');
  await uiTick();
  const crypto = bulkCrypto();
  const dump = backupDump(deps.db);
  const tDump = nowMs();
  const files = await readAppFiles(deps.io);
  const tFiles = nowMs();
  const counts = countDump(dump);
  const zip = await packAsync({ dump, files, createdAt: localIso(at), appVersion: deps.appVersion, counts }, crypto);
  const tPack = nowMs();
  onStep?.('encrypting');
  await uiTick();
  const tSeal = nowMs();
  const bytes = await sealAsync(zip, key, deps.rng, crypto.encrypt);
  trace('backup.build', {
    totalMs: nowMs() - t0,
    dumpMs: tDump - t0,
    readFilesMs: tFiles - tDump,
    files: Object.keys(files).length,
    packMs: tPack - tFiles,
    sealMs: nowMs() - tSeal,
    write: lastPath.write,
    writeSelfCheckMs: lastPath.writeCheckMs,
    writeNativeOk: lastPath.writeNativeOk,
    zipKB: zip.length / 1024,
    orders: counts.orders,
  });
  return { bytes, fileName: backupFileName(at), createdAt: localIso(at), counts: { ...counts, files: Object.keys(files).length } };
}

/** After the file was saved / shared: S-23 "Last backup: Nov 30, 2026 · 2.1 MB", the 30-day reminder restarts. */
export function recordBackup(db: AppDb, made: Pick<MadeBackup, 'createdAt' | 'bytes'>): void {
  updateSettings(db, { lastBackupAt: made.createdAt, lastBackupBytes: made.bytes.length });
  setDeviceValue(db, DEVICE_KEYS.autoBackupFailedAt, null);
}

// ---------------------------------------------------------------------------
// Restore
// ---------------------------------------------------------------------------

export interface OpenedBackup {
  manifest: Manifest;
  dump: DataDump;
  files: Record<string, Uint8Array>;
  key: BackupKey;
  /** For the confirm text: "Backup from Nov 30, 2026 · 2 shops · 214 orders". */
  counts: { shops: number; orders: number; listings: number };
  createdAt: string;
  /** Size of the file (becomes "Last backup … · 2.1 MB" after the restore). */
  bytes: number;
}

/**
 * Decrypts and checks the whole file — nothing on the phone changes yet. BackupError codes: not_backup ·
 * newer_version · wrong_password · corrupt.
 */
export async function openBackup(file: Uint8Array, password: string, onStep?: OnStep): Promise<OpenedBackup> {
  // Each step reports itself and lets the screen draw it before the work starts (B-17).
  const t0 = nowMs();
  // Trace labels: JS unless a native wrapper (kdf.ts / bulkCrypto.ts) records otherwise during this open.
  lastPath.kdf = 'js';
  lastPath.aes = 'js';
  lastPath.inflate = 'js';
  let ticks = 0;
  const tick = async () => {
    const t = nowMs();
    await uiTick();
    ticks += nowMs() - t;
  };
  // KDF and AES run natively off the JS thread: React draws the step label while they run, no pause needed. Only
  // the synchronous JSON parse below gets one.
  // "Unlocking the backup…" while the password's key is made (310 000 rounds, the longest step of opening).
  onStep?.('unlocking');
  const tk = nowMs();
  const key = await keyForFile(file, password);
  const kdfMs = nowMs() - tk;
  onStep?.('reading');
  const crypto = bulkCrypto();
  const ta = nowMs();
  const zip = await openAsync(file, key, crypto.decrypt);
  const aesMs = nowMs() - ta;
  onStep?.('checking');
  await tick();
  const u: UnpackTiming = { inflateMs: 0, parseMs: 0, entries: 0, inflatedBytes: 0 };
  const { manifest, dump, files } = await unpackAsync(zip, crypto.inflate, u, crypto.sha256);
  const counts = countDump(dump);
  trace('backup.open', {
    totalMs: nowMs() - t0,
    kdfMs,
    kdf: lastPath.kdf,
    kdfIterations: key.iterations,
    kdfSelfCheckMs: lastPath.kdfCheckMs,
    kdfNativeOk: lastPath.kdfNativeOk,
    kdfImpl: lastPath.kdfImpl,
    aesMs,
    aes: lastPath.aes,
    inflateMs: u.inflateMs,
    inflate: lastPath.inflate,
    bulkSelfCheckMs: lastPath.bulkCheckMs,
    bulkNativeOk: lastPath.bulkNativeOk,
    parseMs: u.parseMs,
    uiTicksMs: ticks,
    fileKB: file.length / 1024,
    inflatedKB: u.inflatedBytes / 1024,
    entries: u.entries,
    orders: counts.orders,
  });
  return { manifest, dump, files, key, counts, createdAt: manifest.createdAt, bytes: file.length };
}

/**
 * "Replace": files to a staging folder, then all rows in one transaction (`bulkReplaceAllData`, B-13), then the staged
 * folders swap in. This phone's own settings (lock, folder, onboarding, device.*) are kept; the backup password
 * that opened the file becomes this phone's backup password.
 */
export async function restoreBackup(deps: BackupDeps, opened: OpenedBackup, onStep?: OnStep, onProgress?: (fraction: number) => void): Promise<void> {
  const { db, io } = deps;
  const t0 = nowMs();
  onStep?.('restoring');
  await io.deleteDir(RESTORE_STAGING);
  try {
    for (const [path, bytes] of Object.entries(opened.files)) await io.writeBytes(`${RESTORE_STAGING}/${path}`, bytes);
  } catch (e) {
    await io.deleteDir(RESTORE_STAGING);
    throw e;
  }

  const tStaged = nowMs();
  // Only the settings rows (B-17: reading every table of a big current database here cost seconds on the A13).
  const current = db.select().from(settingsTable).all().filter((r) => isDeviceRow(r.key));
  const keep = new Map(current.map((r) => [r.key, r.value]));
  for (const r of deviceRows(db)) keep.set(r.key, r.value);
  keep.set(DEVICE_KEYS.backupKey, keyToJson(opened.key));
  // The restored data is backed up as of the file's date (fact expo-device-bugs-checklist): "Last backup" = that file.
  keep.set('lastBackupAt', JSON.stringify(opened.createdAt));
  keep.set('lastBackupBytes', JSON.stringify(opened.bytes));
  const fromFile = (opened.dump.settings ?? []).filter((r) => !isDeviceRow(r.key));
  const merged: DataDump = { ...opened.dump, settings: [...fromFile, ...[...keep].map(([key, value]) => ({ key, value }))] };

  const tDb = nowMs();
  let connection = 'main';
  let written = { statements: 0, bound: 0 };
  try {
    const raw = openRestoreConnection(deps);
    connection = raw.close ? 'own' : 'main';
    try {
      written = await bulkReplaceAllData(raw, merged, onProgress);
    } finally {
      raw.close?.();
    }
  } catch (e) {
    await io.deleteDir(RESTORE_STAGING);
    throw e;
  }
  const tFiles = nowMs();
  try {
    for (const root of FILE_ROOTS) {
      await io.deleteDir(root);
      await io.moveDir(`${RESTORE_STAGING}/${root}`, root);
    }
    await io.deleteDir(RESTORE_STAGING);
  } finally {
    // Every table was replaced: announce all of them (after the files are in place, even if a move failed).
    deps.tablesChanged?.(TABLE_NAMES);
  }
  const tEnd = nowMs();
  trace('backup.restore', {
    totalMs: tEnd - t0,
    stageFilesMs: tStaged - t0,
    files: Object.keys(opened.files).length,
    prepareMs: tDb - tStaged,
    dbWriteMs: tFiles - tDb,
    connection,
    rows: dumpRowCount(merged),
    insertStatements: written.statements,
    boundValues: written.bound,
    moveFilesMs: tEnd - tFiles,
  });
}

/** The restore's own connection when the phone gives one (falls back to the app's connection if it can't open). */
function openRestoreConnection(deps: BackupDeps): RawSqlite {
  if (deps.openRestoreDb) {
    try {
      return deps.openRestoreDb();
    } catch {
      // Fall through: the main connection works too (one change event per row).
    }
  }
  return rawOf(deps.db);
}

/** One macrotask: lets React draw the new step label before a long synchronous step. */
const uiTick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Last backup line for S-23, or null ("No backup yet"). */
export function lastBackupInfo(db: AppDb): { at: string; bytes: number | null } | null {
  const s = getSettings(db);
  return s.lastBackupAt ? { at: s.lastBackupAt, bytes: s.lastBackupBytes } : null;
}

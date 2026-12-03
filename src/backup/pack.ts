/**
 * Inside the encrypted envelope: a zip with
 *   manifest.json — format, schema version, creation time, counts, and size + SHA-256 of every file
 *   data.json     — every table row (1C `dumpAll`, minus this phone's own settings)
 *   files/…       — the listing photos under listings/, same relative paths
 * Photos are stored without recompression (already JPEG); JSON is deflated.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';

import type { DataDump } from '@/db/repos/data';
import { assertAppPath } from '@/files/paths';

import journal from '../../drizzle/meta/_journal.json';
import type { BulkCrypto } from './bulkCrypto';
import { BackupError } from './format';
import { nowMs } from './trace';

/** Database schema version = number of migrations this app ships. A file from a newer schema can't be restored. */
export const SCHEMA_VERSION = journal.entries.length;
export const PACK_FORMAT = 1;

export interface Manifest {
  app: 'tallyshop';
  pack: number;
  schema: number;
  createdAt: string;
  appVersion: string | null;
  counts: { shops: number; orders: number; listings: number; files: number };
  files: Record<string, { size: number; sha256: string }>;
}

export interface PackInput {
  dump: DataDump;
  /** Relative path (listings/12.jpg) → bytes. */
  files: Record<string, Uint8Array>;
  createdAt: string;
  appVersion?: string | null;
  counts: { shops: number; orders: number; listings: number };
}

const STORED = /\.(jpe?g|png|webp|heic|pdf|zip)$/i;

export function pack(input: PackInput): Uint8Array {
  const manifest: Manifest = {
    app: 'tallyshop',
    pack: PACK_FORMAT,
    schema: SCHEMA_VERSION,
    createdAt: input.createdAt,
    appVersion: input.appVersion ?? null,
    counts: { ...input.counts, files: Object.keys(input.files).length },
    files: {},
  };
  const zip: Zippable = { 'data.json': [strToU8(JSON.stringify(input.dump)), { level: 6 }] };
  for (const [path, bytes] of Object.entries(input.files)) {
    assertAppPath(path);
    manifest.files[path] = { size: bytes.length, sha256: bytesToHex(sha256(bytes)) };
    zip[`files/${path}`] = [bytes, { level: STORED.test(path) ? 0 : 6 }];
  }
  zip['manifest.json'] = [strToU8(JSON.stringify(manifest)), { level: 6 }];
  return zipSync(zip);
}

/**
 * `pack` with the heavy work through `crypto` (native deflate / CRC-32 / SHA-256 on the phone, B-17): the same
 * entries, manifest and zip layout `unpack` / `unpackAsync` / fflate read.
 */
export async function packAsync(input: PackInput, crypto: Pick<BulkCrypto, 'deflate' | 'crc32' | 'sha256'>): Promise<Uint8Array> {
  const manifest: Manifest = {
    app: 'tallyshop',
    pack: PACK_FORMAT,
    schema: SCHEMA_VERSION,
    createdAt: input.createdAt,
    appVersion: input.appVersion ?? null,
    counts: { ...input.counts, files: Object.keys(input.files).length },
    files: {},
  };
  const entries: ZipWriteEntry[] = [];
  const add = async (name: string, data: Uint8Array, deflate: boolean) => {
    const crc = await crypto.crc32(data);
    const stored = deflate ? await crypto.deflate(data, 6) : data;
    entries.push({ name, method: deflate ? 8 : 0, data: stored, size: data.length, crc });
  };
  await add('data.json', strToU8(JSON.stringify(input.dump)), true);
  for (const [path, bytes] of Object.entries(input.files)) {
    assertAppPath(path);
    manifest.files[path] = { size: bytes.length, sha256: bytesToHex(await crypto.sha256(bytes)) };
    await add(`files/${path}`, bytes, !STORED.test(path));
  }
  await add('manifest.json', strToU8(JSON.stringify(manifest)), true);
  return writeZip(entries);
}

interface ZipWriteEntry {
  name: string;
  method: 0 | 8;
  /** As stored (deflated for method 8). */
  data: Uint8Array;
  /** Uncompressed size and CRC-32. */
  size: number;
  crc: number;
}

/** Plain zip (no zip64, no data descriptors, UTF-8 names, fixed 1980-01-01 time). */
export function writeZip(entries: ZipWriteEntry[]): Uint8Array {
  const names = entries.map((e) => strToU8(e.name));
  let total = 22;
  entries.forEach((e, i) => (total += 30 + names[i].length + e.data.length + 46 + names[i].length));
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  const u16 = (o: number, v: number) => dv.setUint16(o, v, true);
  const u32 = (o: number, v: number) => dv.setUint32(o, v >>> 0, true);
  const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
  const header = (o: number, e: ZipWriteEntry, name: Uint8Array) => {
    u16(o, 20); // version needed
    u16(o + 2, 0x0800); // UTF-8 names
    u16(o + 4, e.method);
    u16(o + 6, 0); // time
    u16(o + 8, DOS_DATE);
    u32(o + 10, e.crc);
    u32(o + 14, e.data.length);
    u32(o + 18, e.size);
    u16(o + 22, name.length);
    u16(o + 24, 0); // extra
  };
  let p = 0;
  const offsets: number[] = [];
  entries.forEach((e, i) => {
    offsets.push(p);
    u32(p, 0x04034b50);
    header(p + 4, e, names[i]);
    out.set(names[i], p + 30);
    out.set(e.data, p + 30 + names[i].length);
    p += 30 + names[i].length + e.data.length;
  });
  const cd = p;
  entries.forEach((e, i) => {
    u32(p, 0x02014b50);
    u16(p + 4, 20); // made by
    header(p + 6, e, names[i]);
    u16(p + 32, 0); // comment
    u16(p + 34, 0); // disk
    u16(p + 36, 0); // internal attrs
    u32(p + 38, 0); // external attrs
    u32(p + 42, offsets[i]);
    out.set(names[i], p + 46);
    p += 46 + names[i].length;
  });
  u32(p, 0x06054b50);
  u16(p + 8, entries.length);
  u16(p + 10, entries.length);
  u32(p + 12, p - cd);
  u32(p + 16, cd);
  return out;
}

export interface Unpacked {
  manifest: Manifest;
  dump: DataDump;
  files: Record<string, Uint8Array>;
}

/** Unzips and checks everything (schema version, JSON, every file's size + hash, safe paths) before any write. */
export function unpack(zipBytes: Uint8Array): Unpacked {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zipBytes);
  } catch {
    throw new BackupError('corrupt', 'zip');
  }
  return fromEntries(entries);
}

/**
 * Same as `unpack`, inflating through `inflate` (native on the phone, B-17) instead of fflate's JS inflate. Only
 * zips as `pack` writes them (stored / deflate, no zip64) — anything else is "corrupt".
 */
/** Step times of `unpackAsync` (B-17 trace). */
export interface UnpackTiming {
  inflateMs: number;
  /** UTF-8 decode + JSON.parse + checks (photo hashes included). */
  parseMs: number;
  entries: number;
  inflatedBytes: number;
}

export async function unpackAsync(
  zipBytes: Uint8Array,
  inflate: BulkCrypto['inflate'],
  timing?: UnpackTiming,
  sha256Of?: BulkCrypto['sha256'],
): Promise<Unpacked> {
  const t0 = nowMs();
  let raw: ZipEntry[];
  try {
    raw = readZip(zipBytes);
  } catch {
    throw new BackupError('corrupt', 'zip');
  }
  const entries: Record<string, Uint8Array> = {};
  for (const e of raw) {
    try {
      entries[e.name] = e.method === 0 ? e.data : await inflate(e.data, e.size);
    } catch {
      throw new BackupError('corrupt', 'zip');
    }
    if (entries[e.name].length !== e.size) throw new BackupError('corrupt', 'zip');
  }
  const t1 = nowMs();
  // Photo hashes through the given SHA-256 (native on the phone): ~0.4 s per 150 KB photo in JS without a JIT.
  let hashes: Map<string, string> | undefined;
  if (sha256Of) {
    hashes = new Map();
    for (const [name, bytes] of Object.entries(entries)) if (name.startsWith('files/')) hashes.set(name, bytesToHex(await sha256Of(bytes)));
  }
  const out = fromEntries(entries, hashes);
  if (timing) {
    timing.inflateMs = t1 - t0;
    timing.parseMs = nowMs() - t1;
    timing.entries = raw.length;
    timing.inflatedBytes = raw.reduce((n, e) => n + e.size, 0);
  }
  return out;
}

interface ZipEntry {
  name: string;
  /** 0 stored, 8 deflate. */
  method: 0 | 8;
  /** As stored in the zip (deflated for method 8); a view into the zip bytes. */
  data: Uint8Array;
  /** Uncompressed size. */
  size: number;
}

/** Central directory → entries. Throws on anything unexpected (the caller turns it into "corrupt"). */
export function readZip(zip: Uint8Array): ZipEntry[] {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const u16 = (o: number) => dv.getUint16(o, true);
  const u32 = (o: number) => dv.getUint32(o, true);
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65535); i--) {
    if (u32(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('no end of central directory');
  const count = u16(eocd + 10);
  let p = u32(eocd + 16);
  const out: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (u32(p) !== 0x02014b50) throw new Error('bad central header');
    const method = u16(p + 10);
    const csize = u32(p + 20);
    const size = u32(p + 24);
    const nameLen = u16(p + 28);
    const local = u32(p + 42);
    if (method !== 0 && method !== 8) throw new Error('method');
    if (csize === 0xffffffff || size === 0xffffffff || local === 0xffffffff) throw new Error('zip64');
    const name = strFromU8(zip.subarray(p + 46, p + 46 + nameLen));
    if (u32(local) !== 0x04034b50) throw new Error('bad local header');
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    if (start + csize > zip.length) throw new Error('truncated');
    out.push({ name, method, data: zip.subarray(start, start + csize), size });
    p += 46 + nameLen + u16(p + 30) + u16(p + 32);
  }
  return out;
}

/**
 * UTF-8 bytes → string. data.json is a few MB and almost all ASCII: pure-ASCII text goes through fromCharCode in 16 KB
 * slices (fflate falls back to one string append per character when the engine has no TextDecoder).
 */
export function utf8Text(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  for (let i = 0; i < bytes.length; i++) if (bytes[i] > 127) return strFromU8(bytes);
  let r = '';
  for (let i = 0; i < bytes.length; i += 16384) r += String.fromCharCode.apply(null, bytes.subarray(i, i + 16384) as unknown as number[]);
  return r;
}

function fromEntries(entries: Record<string, Uint8Array>, hashes?: Map<string, string>): Unpacked {
  const parse = <T>(name: string): T => {
    const e = entries[name];
    if (!e) throw new BackupError('corrupt', `missing ${name}`);
    try {
      return JSON.parse(utf8Text(e)) as T;
    } catch {
      throw new BackupError('corrupt', `bad ${name}`);
    }
  };
  const manifest = parse<Manifest>('manifest.json');
  if (manifest.app !== 'tallyshop') throw new BackupError('not_backup');
  if (manifest.pack > PACK_FORMAT || manifest.schema > SCHEMA_VERSION) throw new BackupError('newer_version');
  const dump = parse<DataDump>('data.json');
  if (!dump || typeof dump !== 'object' || !Array.isArray(dump.shops) || !Array.isArray(dump.orders)) throw new BackupError('corrupt', 'dump');

  const files: Record<string, Uint8Array> = {};
  for (const [path, meta] of Object.entries(manifest.files ?? {})) {
    try {
      assertAppPath(path);
    } catch {
      throw new BackupError('corrupt', 'path');
    }
    const bytes = entries[`files/${path}`];
    const hash = bytes ? (hashes?.get(`files/${path}`) ?? bytesToHex(sha256(bytes))) : null;
    if (!bytes || bytes.length !== meta.size || hash !== meta.sha256) throw new BackupError('corrupt', 'file');
    files[path] = bytes;
  }
  return { manifest, dump, files };
}

import { createCipheriv, createDecipheriv, createHash } from 'crypto';
import { unzipSync } from 'fflate';
import { crc32 as zlibCrc32, deflateRawSync, inflateRawSync } from 'zlib';

import { dumpAll } from '@/db/repos/data';
import { makeTestDb } from '@/db/testing/testDb';
import { loadSampleShops } from '@/sample';

import { crc32Js, installBulkCrypto, jsBulkCrypto, makeBulkCrypto, resetBulkCrypto, type NativeBulkCrypto } from '../bulkCrypto';
import { fastDumpAll, rawOf } from '../bulkRestore';
import { pack, packAsync, readZip, unpack, unpackAsync } from '../pack';
import { buildBackup, openBackup, setBackupPassword } from '../service';
import { bytes, makeFakeIO, testRng } from '../testing/fakes';

/** What the Android / iOS module does, with Node's OpenSSL + zlib. */
const nodeNative: Required<NativeBulkCrypto> = {
  async aesGcmDecrypt(key, nonce, aad, data) {
    const d = createDecipheriv('aes-256-gcm', key, nonce);
    d.setAAD(aad);
    d.setAuthTag(data.subarray(data.length - 16));
    return new Uint8Array(Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]));
  },
  inflateRaw: async (data) => new Uint8Array(inflateRawSync(data)),
  async aesGcmEncrypt(key, nonce, aad, data) {
    const c = createCipheriv('aes-256-gcm', key, nonce);
    c.setAAD(aad);
    return new Uint8Array(Buffer.concat([c.update(data), c.final(), c.getAuthTag()]));
  },
  deflateRaw: async (data, level) => new Uint8Array(deflateRawSync(data, { level })),
  crc32: async (data) => zlibCrc32(data),
  sha256: async (data) => new Uint8Array(createHash('sha256').update(data).digest()),
};

function sample() {
  const db = makeTestDb();
  loadSampleShops(db);
  return db;
}

const photos = () => ({ 'listings/1.jpg': bytes('jpeg '.repeat(3000)), 'listings/2.png': bytes('png'), 'listings/3.txt': bytes('notes '.repeat(50)) });

afterEach(() => resetBulkCrypto());

describe('B-17 making a backup: native AES-GCM seal / deflate / CRC-32 / SHA-256', () => {
  it('a matching native passes the write self-check; wrong or missing ones fall back to JS', async () => {
    expect(await makeBulkCrypto(nodeNative).writesNative()).toBe(true);
    const bad: NativeBulkCrypto[] = [
      { ...nodeNative, aesGcmEncrypt: async (...a) => (await nodeNative.aesGcmEncrypt(...a)).map((x, i) => (i === 3 ? x ^ 1 : x)) },
      { ...nodeNative, deflateRaw: async (d) => d },
      { ...nodeNative, crc32: async () => 0 },
      { ...nodeNative, sha256: async () => new Uint8Array(32) },
      { aesGcmDecrypt: nodeNative.aesGcmDecrypt, inflateRaw: nodeNative.inflateRaw }, // build from the open speed-up only
    ];
    for (const n of bad) expect(await makeBulkCrypto(n).writesNative()).toBe(false);
    // The read half still works on the open-only build.
    expect(await makeBulkCrypto(bad[4]).usesNative()).toBe(true);
  });

  it('JS CRC-32 = zlib', () => {
    for (const s of ['', 'a', 'Linen tote ü 日本', 'x'.repeat(100_000)]) expect(crc32Js(bytes(s))).toBe(zlibCrc32(bytes(s)));
  });

  it('packAsync writes a zip fflate, readZip and unpack read back exactly (stored photos, deflated JSON)', async () => {
    const db = sample();
    const dump = dumpAll(db);
    const input = { dump, files: photos(), createdAt: '2026-12-01T00:00:00Z', appVersion: '1.0', counts: { shops: 2, orders: dump.orders.length, listings: dump.listings.length } };
    for (const crypto of [makeBulkCrypto(nodeNative), jsBulkCrypto]) {
      const zip = await packAsync(input, crypto);
      const viaFflate = unzipSync(zip);
      expect(Object.keys(viaFflate).sort()).toEqual(['data.json', 'files/listings/1.jpg', 'files/listings/2.png', 'files/listings/3.txt', 'manifest.json']);
      expect(readZip(zip).find((e) => e.name === 'files/listings/1.jpg')!.method).toBe(0);
      expect(readZip(zip).find((e) => e.name === 'data.json')!.method).toBe(8);
      const a = unpack(zip);
      expect(a).toEqual(unpack(pack(input)));
      expect(await unpackAsync(zip, crypto.inflate, undefined, crypto.sha256)).toEqual(a);
    }
  });

  it('CRCs in the zip are right (checked with zlib)', async () => {
    const db = sample();
    const dump = dumpAll(db);
    const zip = await packAsync({ dump, files: photos(), createdAt: 'x', counts: { shops: 2, orders: 1, listings: 1 } }, makeBulkCrypto(nodeNative));
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const ref = unzipSync(zip);
    for (const e of readZip(zip)) {
      const cdCrc = (() => {
        // find this entry's local header: data starts right after it; crc at local+14
        const local = e.data.byteOffset - zip.byteOffset - 30 - bytes(e.name).length;
        return dv.getUint32(local + 14, true);
      })();
      expect(cdCrc).toBe(zlibCrc32(ref[e.name]));
    }
  });

  it('files made with native open with JS and the other way round', async () => {
    const db = sample();
    await setBackupPassword(db, 'backup password', testRng, 1000);
    const io = makeFakeIO(photos()).io;

    installBulkCrypto(makeBulkCrypto(nodeNative));
    const nativeMade = await buildBackup({ db, io, rng: testRng });
    resetBulkCrypto();
    const jsMade = await buildBackup({ db, io, rng: testRng });

    const a = await openBackup(nativeMade.bytes, 'backup password'); // JS opens the native-made file
    installBulkCrypto(makeBulkCrypto(nodeNative));
    const b = await openBackup(jsMade.bytes, 'backup password'); // native opens the JS-made file
    expect(a.dump).toEqual(b.dump);
    expect(a.files).toEqual(b.files);
    expect(Object.keys(a.files).sort()).toEqual(Object.keys(photos()).sort());
  });

  it('fastDumpAll = 1C dumpAll (same objects, same JSON)', () => {
    const db = sample();
    const fast = fastDumpAll(rawOf(db));
    expect(fast).toEqual(dumpAll(db));
    expect(JSON.stringify(fast)).toBe(JSON.stringify(dumpAll(db)));
  });
});

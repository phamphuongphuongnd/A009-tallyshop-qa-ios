import { createDecipheriv } from 'crypto';
import { strToU8, unzipSync } from 'fflate';
import { inflateRawSync } from 'zlib';

import { dumpAll } from '@/db/repos/data';
import { makeTestDb } from '@/db/testing/testDb';
import { loadSampleShops } from '@/sample';

import { installBulkCrypto, jsBulkCrypto, makeBulkCrypto, resetBulkCrypto, type NativeBulkCrypto } from '../bulkCrypto';
import { BackupError } from '../format';
import { pack, readZip, unpack, unpackAsync, utf8Text } from '../pack';
import { buildBackup, openBackup, setBackupPassword } from '../service';
import { bytes, makeFakeIO, testRng } from '../testing/fakes';

/** What the Android / iOS module does, with Node's OpenSSL + zlib. */
const goodNative: NativeBulkCrypto = {
  async aesGcmDecrypt(key, nonce, aad, data) {
    const d = createDecipheriv('aes-256-gcm', key, nonce);
    d.setAAD(aad);
    d.setAuthTag(data.subarray(data.length - 16));
    return new Uint8Array(Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]));
  },
  async inflateRaw(data, size) {
    const out = new Uint8Array(inflateRawSync(data));
    if (out.length !== size) throw new Error('size');
    return out;
  },
};

function packed() {
  const db = makeTestDb();
  loadSampleShops(db);
  const dump = dumpAll(db);
  const files = { 'listings/1.jpg': bytes('jpeg bytes'.repeat(50)), 'listings/2.jpg': bytes('more') };
  return { dump, files, zip: pack({ dump, files, createdAt: '2026-12-01T00:00:00Z', counts: { shops: 2, orders: dump.orders.length, listings: dump.listings.length } }) };
}

afterEach(() => resetBulkCrypto());

describe('B-17 native AES-GCM + inflate for opening a backup', () => {
  it('a native that matches passes the self-check and opens files exactly like JS', async () => {
    const native = makeBulkCrypto(goodNative);
    expect(await native.usesNative()).toBe(true);

    const db = makeTestDb();
    loadSampleShops(db);
    await setBackupPassword(db, 'backup password', testRng, 1000);
    const made = await buildBackup({ db, io: makeFakeIO({ 'listings/7.jpg': bytes('photo') }).io, rng: testRng });

    const viaJs = await openBackup(made.bytes, 'backup password');
    installBulkCrypto(native);
    const viaNative = await openBackup(made.bytes, 'backup password');
    expect(viaNative.dump).toEqual(viaJs.dump);
    expect(viaNative.files).toEqual(viaJs.files);
    expect(viaNative.manifest).toEqual(viaJs.manifest);

    // Damaged data: the native tag check says "corrupt", as JS does.
    const bad = made.bytes.slice();
    bad[bad.length - 40] ^= 1;
    await expect(openBackup(bad, 'backup password')).rejects.toMatchObject({ code: 'corrupt' });
    await expect(openBackup(made.bytes, 'wrong password')).rejects.toMatchObject({ code: 'wrong_password' });
  });

  it('a native that is wrong, accepts a tampered file, is missing or throws → JS is used', async () => {
    const wrongPlain: NativeBulkCrypto = { ...goodNative, aesGcmDecrypt: async (...a) => (await goodNative.aesGcmDecrypt(...a)).map((x) => x ^ 1) };
    const noTagCheck: NativeBulkCrypto = {
      ...goodNative,
      async aesGcmDecrypt(key, nonce, aad, data) {
        try {
          return await goodNative.aesGcmDecrypt(key, nonce, aad, data);
        } catch {
          return new Uint8Array(data.length - 16);
        }
      },
    };
    const badInflate: NativeBulkCrypto = { ...goodNative, inflateRaw: async (_d, size) => new Uint8Array(size) };
    const throwing: NativeBulkCrypto = { aesGcmDecrypt: () => Promise.reject(new Error('x')), inflateRaw: () => Promise.reject(new Error('x')) };
    const oldBuild = {} as NativeBulkCrypto;
    for (const n of [wrongPlain, noTagCheck, badInflate, throwing, oldBuild, null]) expect(await makeBulkCrypto(n).usesNative()).toBe(false);

    // JS fallback still opens.
    const p = packed();
    const c = makeBulkCrypto(badInflate);
    expect((await unpackAsync(p.zip, c.inflate)).dump).toEqual(p.dump);
  });

  it('readZip + inflate gives the same entries as fflate unzip (stored photos, deflated JSON)', async () => {
    const p = packed();
    const ref = unzipSync(p.zip);
    const entries = readZip(p.zip);
    expect(entries.map((e) => e.name).sort()).toEqual(Object.keys(ref).sort());
    for (const e of entries) {
      const got = e.method === 0 ? e.data : await jsBulkCrypto.inflate(e.data, e.size);
      expect(got).toEqual(ref[e.name]);
    }
    const a = await unpackAsync(p.zip, makeBulkCrypto(goodNative).inflate);
    const b = unpack(p.zip);
    expect(a).toEqual(b);
  });

  it('not a zip / cut short → "corrupt"', async () => {
    const p = packed();
    await expect(unpackAsync(strToU8('hello, not a zip at all, just text'), jsBulkCrypto.inflate)).rejects.toBeInstanceOf(BackupError);
    await expect(unpackAsync(p.zip.subarray(0, p.zip.length - 30), jsBulkCrypto.inflate)).rejects.toMatchObject({ code: 'corrupt' });
  });

  it('utf8Text decodes ASCII and non-ASCII, with or without TextDecoder', () => {
    const texts = ['{"name":"Linen tote"}'.repeat(2000), 'Café ü 日本 🧵 — "quote"', ''];
    const saved = globalThis.TextDecoder;
    try {
      for (const withTd of [true, false]) {
        if (!withTd) (globalThis as { TextDecoder?: unknown }).TextDecoder = undefined;
        for (const s of texts) expect(utf8Text(strToU8(s))).toBe(s);
      }
    } finally {
      globalThis.TextDecoder = saved;
    }
  });
});

import { createDecipheriv, pbkdf2Sync } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { inflateRawSync } from 'zlib';

import { loadSampleShops } from '@/sample';
import { makeTestDb } from '@/db/testing/testDb';

import { installBulkCrypto, makeBulkCrypto, resetBulkCrypto, type NativeBulkCrypto } from '../bulkCrypto';
import { installPbkdf2, makePbkdf2, resetPbkdf2 } from '../kdf';
import { buildBackup, openBackup, restoreBackup, setBackupPassword } from '../service';
import { makeFakeIO, testRng } from '../testing/fakes';
import { setTraceSink } from '../trace';

const nodeNative: NativeBulkCrypto = {
  async aesGcmDecrypt(key, nonce, aad, data) {
    const d = createDecipheriv('aes-256-gcm', key, nonce);
    d.setAAD(aad);
    d.setAuthTag(data.subarray(data.length - 16));
    return new Uint8Array(Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]));
  },
  inflateRaw: async (data) => new Uint8Array(inflateRawSync(data)),
};
const nodeKdf = {
  pbkdf2Sha256: async (p: string, s: string, it: number, len: number) => pbkdf2Sync(Buffer.from(p, 'hex'), Buffer.from(s, 'hex'), it, len, 'sha256').toString('hex'),
};

let lines: string[] = [];
beforeEach(() => {
  lines = [];
  setTraceSink((l) => lines.push(l));
});
afterEach(() => {
  setTraceSink(null);
  resetBulkCrypto();
  resetPbkdf2();
});

const field = (line: string, k: string) => new RegExp('(?:^| )' + k + '=([^ ]+)').exec(line)?.[1];

describe('B-17 trace lines (logcat ReactNativeJS "[tallyshop-perf]")', () => {
  it('open + restore: one line each with step times and native/js paths — no data, no password', async () => {
    installPbkdf2(makePbkdf2(nodeKdf));
    installBulkCrypto(makeBulkCrypto(nodeNative));
    const db = makeTestDb();
    loadSampleShops(db);
    await setBackupPassword(db, 'secret password 1', testRng, 1000);
    const made = await buildBackup({ db, io: makeFakeIO().io, rng: testRng });
    const opened = await openBackup(made.bytes, 'secret password 1');
    await restoreBackup({ db, io: makeFakeIO().io, rng: testRng }, opened);

    const open = lines.find((l) => l.startsWith('[tallyshop-perf] backup.open '))!;
    expect(open).toBeDefined();
    expect(field(open, 'kdf')).toBe('native');
    expect(field(open, 'aes')).toBe('native');
    expect(field(open, 'inflate')).toBe('native');
    expect(field(open, 'kdfNativeOk')).toBe('true');
    expect(field(open, 'bulkNativeOk')).toBe('true');
    for (const k of ['totalMs', 'kdfMs', 'aesMs', 'inflateMs', 'parseMs', 'uiTicksMs', 'fileKB', 'inflatedKB', 'orders']) expect(field(open, k)).toMatch(/^\d+$/);
    const restore = lines.find((l) => l.startsWith('[tallyshop-perf] backup.restore '))!;
    for (const k of ['totalMs', 'dbWriteMs', 'rows']) expect(field(restore, k)).toMatch(/^\d+$/);
    expect(field(restore, 'connection')).toBe('main');

    const all = lines.join('\n');
    expect(all).not.toContain('secret');
    expect(all).not.toMatch(/Willow|Cedar|Linen|@/); // no shop / listing names, no emails
  });

  it('a native module that fails its self-check shows as js + NativeOk=false', async () => {
    installBulkCrypto(makeBulkCrypto({ ...nodeNative, inflateRaw: async (_d, size) => new Uint8Array(size) }));
    const db = makeTestDb();
    loadSampleShops(db);
    await setBackupPassword(db, 'secret password 1', testRng, 1000);
    const made = await buildBackup({ db, io: makeFakeIO().io, rng: testRng });
    await openBackup(made.bytes, 'secret password 1');
    const open = lines.find((l) => l.includes('backup.open'))!;
    expect(field(open, 'bulkNativeOk')).toBe('false');
    expect(field(open, 'aes')).toBe('js');
    expect(field(open, 'inflate')).toBe('js');
    expect(field(open, 'kdf')).toBe('js');
  });

  const big = 'D:/Mobile App/apps/A009-tallyshop/qa/perf-data/large-5000.tallyshop';
  (existsSync(big) ? it : it.skip)('reference numbers on this PC for large-5000 (local file, not in git)', async () => {
    installPbkdf2(makePbkdf2(nodeKdf));
    installBulkCrypto(makeBulkCrypto(nodeNative));
    await openBackup(new Uint8Array(readFileSync(big)), 'perfpass1');
    console.log(lines.join('\n'));
    expect(lines.some((l) => l.includes('backup.open'))).toBe(true);
  });
});

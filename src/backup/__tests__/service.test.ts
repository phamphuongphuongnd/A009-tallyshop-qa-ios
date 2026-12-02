import { strToU8, zipSync } from 'fflate';

import { dumpAll, TABLE_NAMES } from '@/db/repos/data';
import { listShops } from '@/db/repos/shops';
import { getSettings, updateSettings } from '@/db/repos/settings';
import { makeTestDb } from '@/db/testing/testDb';
import { loadEngineData } from '@/db/toEngine';
import { allShopsInPeriod, buildModel, payoutsForShop, shopInPeriod } from '@/engine';
import { loadSampleShops } from '@/sample';
import { readDismissedCards, readPeriodChoice, readShopSelection, saveDismissedCards, savePeriodChoice } from '@/state/shopAndPeriodStore';

import { DEVICE_KEYS, getDeviceValue, setDeviceValue } from '../deviceStore';
import { seal, type BackupError } from '../format';
import { SCHEMA_VERSION, pack, unpack } from '../pack';
import {
  backupDump,
  backupFileName,
  buildBackup,
  hasBackupPassword,
  openBackup,
  recordBackup,
  restoreBackup,
  setBackupPassword,
  storedBackupKey,
} from '../service';
import { bytes, makeFakeIO, testRng } from '../testing/fakes';

const ITER = 1000;
const NOV = { from: '2026-11-01', to: '2026-11-30' };
const errCode = async (p: Promise<unknown>) => p.then(() => 'ok', (e: BackupError) => e.code);

/** Phone A: the §8 sample shops, a listing photo, this phone's own lock / folder settings. */
async function phoneWithData() {
  const db = makeTestDb();
  loadSampleShops(db);
  const ww = listShops(db).find((s) => s.name === 'Willow & Wick')!;
  updateSettings(db, {
    onboarded: true,
    currentShop: ww.id,
    adsHelpSeen: true,
    appLock: true,
    lockAfter: '5min',
    backupFolderUri: 'content://tree/old-phone',
  });
  savePeriodChoice(db, { kind: 'preset', preset: 'lastMonth' });
  saveDismissedCards(db, { heldNegative: '2026-11-30' });
  const { io, files } = makeFakeIO({ 'listings/1.jpg': bytes('jpeg-1'), 'listings/4.jpg': bytes('jpeg-4') });
  await setBackupPassword(db, 'backup password', testRng, ITER);
  return { db, io, files, wwId: ww.id };
}

/** Every §8.5 number the engine gives for a database. */
function sampleNumbers(db: ReturnType<typeof makeTestDb>) {
  const data = loadEngineData(db, { throughMonth: '2026-11' });
  const model = buildModel(data);
  const ids = data.shops.map((s) => s.id);
  return {
    shops: ids.map((id) => {
      const r = shopInPeriod(model, id, NOV);
      return [r.revenue, r.profitBeforeAds, r.adSpendCents, r.listingsNet, r.overheads, r.shopNet, payoutsForShop(model, id).heldByEtsyCents];
    }),
    all: (() => {
      const r = allShopsInPeriod(model, ids, NOV);
      return [r.revenue, r.profitBeforeAds, r.adSpendCents, r.listingsNet, r.shopNet];
    })(),
  };
}

describe('make a backup', () => {
  it('needs the backup password first', async () => {
    const db = makeTestDb();
    expect(hasBackupPassword(db)).toBe(false);
    expect(await errCode(buildBackup({ db, io: makeFakeIO().io, rng: testRng }))).toBe('no_password');
  });

  it("packs every row and photo, leaves this phone's own settings out, names the file by time", async () => {
    const { db, io } = await phoneWithData();
    const now = new Date(2026, 10, 30, 9, 5);
    const made = await buildBackup({ db, io, rng: testRng, now: () => now });
    expect(made.fileName).toBe('Tallyshop-backup-2026-11-30-0905.tallyshop');
    expect(made.counts).toEqual({ shops: 2, orders: expect.any(Number), listings: expect.any(Number), files: 2 });
    expect(made.counts.orders).toBeGreaterThan(0);
    const keys = backupDump(db).settings.map((r) => r.key);
    expect(keys).toEqual(expect.arrayContaining(['currentShop', 'adsHelpSeen']));
    for (const k of ['appLock', 'lockAfter', 'backupFolderUri', 'onboarded']) expect(keys).not.toContain(k);
    expect(keys.some((k) => k.startsWith('device.'))).toBe(false);
    // Encrypted: no listing name in the bytes.
    expect(Buffer.from(made.bytes).includes(Buffer.from('Cedar'))).toBe(false);

    recordBackup(db, made);
    expect(getSettings(db).lastBackupAt).toBe(made.createdAt);
    expect(getSettings(db).lastBackupBytes).toBe(made.bytes.length);
  });
});

describe('restore', () => {
  it('round-trips §8 onto another phone: same rows, same photos, same §8.5 numbers; the phone keeps its own lock / folder', async () => {
    const a = await phoneWithData();
    const made = await buildBackup({ db: a.db, io: a.io, rng: testRng });
    const beforeRows = dumpAll(a.db);
    const before = sampleNumbers(a.db);
    // Sanity: these are the §8.5 numbers (src/__tests__/sampleEndToEnd.test.ts).
    expect(before.all).toEqual([87654, 33617, 14200, 19417, 9817]);

    // Phone B: its own shop, other settings, an old photo, an old staging leftover.
    const db = makeTestDb();
    loadSampleShops(db);
    updateSettings(db, { onboarded: true, appLock: false, theme: 'dark' });
    savePeriodChoice(db, { kind: 'preset', preset: 'thisYear' });
    saveDismissedCards(db, { other: '2027-01-01' });
    setDeviceValue(db, DEVICE_KEYS.backupSnoozedUntil, '2027-01-08T00:00:00.000Z');
    const b = makeFakeIO({ 'listings/9.jpg': bytes('old'), 'restore-staging/listings/1.jpg': bytes('stale') });
    const changed: string[] = [];

    const opened = await openBackup(made.bytes, 'backup password');
    expect(opened.counts).toEqual({ shops: 2, orders: beforeRows.orders.length, listings: beforeRows.listings.length });
    await restoreBackup({ db, io: b.io, rng: testRng, tablesChanged: (t) => changed.push(...t) }, opened);

    const after = dumpAll(db);
    for (const table of TABLE_NAMES) if (table !== 'settings') expect(after[table]).toEqual(beforeRows[table]);
    expect(sampleNumbers(db)).toEqual(before);
    expect([...b.files.keys()].sort()).toEqual(['listings/1.jpg', 'listings/4.jpg']);
    expect(Buffer.from(b.files.get('listings/4.jpg')!).toString()).toBe('jpeg-4');
    expect(changed).toEqual(TABLE_NAMES); // open screens re-read every table

    const s = getSettings(db);
    expect(s.currentShop).toBe(a.wwId); // from the backup (ids match the restored rows)
    // 2C's state keys are replaced by the backup's.
    expect(readShopSelection(db)).toBe(a.wwId);
    expect(readPeriodChoice(db)).toEqual({ kind: 'preset', preset: 'lastMonth' });
    expect(readDismissedCards(db)).toEqual({ heldNegative: '2026-11-30' });
    expect(s.adsHelpSeen).toBe(true);
    expect(s.theme).toBe('system'); // backup's value (default there)
    expect(s.appLock).toBe(false); // this phone's
    expect(s.onboarded).toBe(true);
    expect(s.lastBackupAt).toBe(made.createdAt); // the data is backed up as of the restored file
    expect(s.lastBackupBytes).toBe(made.bytes.length);
    expect(s.backupFolderUri).toBeNull(); // the old phone's folder never comes along
    expect(getDeviceValue(db, DEVICE_KEYS.backupSnoozedUntil)).toBe('2027-01-08T00:00:00.000Z');
    // The password that opened the file is now this phone's backup password.
    expect(storedBackupKey(db)?.iterations).toBe(ITER);
  });

  it('wrong password / damaged file / not a backup / newer file: nothing on the phone changes', async () => {
    const a = await phoneWithData();
    const made = await buildBackup({ db: a.db, io: a.io, rng: testRng });
    expect(await errCode(openBackup(made.bytes, 'not the password'))).toBe('wrong_password');
    const damaged = made.bytes.slice();
    damaged[damaged.length - 40] ^= 0x55;
    expect(await errCode(openBackup(damaged, 'backup password'))).toBe('corrupt');
    expect(await errCode(openBackup(bytes('Sale Date,Item Name,Quantity\n11/02/26,Cedar,1\n'), 'backup password'))).toBe('not_backup');
    expect(await errCode(openBackup(new Uint8Array(0), 'backup password'))).toBe('not_backup');

    const key = storedBackupKey(a.db)!;
    const manifest = { app: 'tallyshop', pack: 1, schema: SCHEMA_VERSION + 1, createdAt: 'x', appVersion: null, counts: {}, files: {} };
    const newer = seal(zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), 'data.json': strToU8('{"shops":[],"orders":[]}') }), key, testRng);
    expect(await errCode(openBackup(newer, 'backup password'))).toBe('newer_version');

    const other = { ...manifest, app: 'evenlease', schema: SCHEMA_VERSION };
    const foreign = seal(zipSync({ 'manifest.json': strToU8(JSON.stringify(other)), 'data.json': strToU8('{}') }), key, testRng);
    expect(await errCode(openBackup(foreign, 'backup password'))).toBe('not_backup');
  });

  it('a failing file write leaves the old data and photos', async () => {
    const a = await phoneWithData();
    const made = await buildBackup({ db: a.db, io: a.io, rng: testRng });
    const db = makeTestDb();
    updateSettings(db, { theme: 'dark' });
    const b = makeFakeIO({ 'listings/9.jpg': bytes('keep me') });
    b.io.failWrites = true;
    const opened = await openBackup(made.bytes, 'backup password');
    await expect(restoreBackup({ db, io: b.io, rng: testRng }, opened)).rejects.toThrow();
    expect(getSettings(db).theme).toBe('dark');
    expect(listShops(db)).toHaveLength(0);
    expect([...b.files.keys()]).toEqual(['listings/9.jpg']);
  });
});

describe('pack', () => {
  const dump = () => dumpAll(makeTestDb());
  const counts = { shops: 0, orders: 0, listings: 0 };

  it('rejects a file whose bytes changed or whose path escapes the app folders', () => {
    const zip = pack({ dump: dump(), files: { 'listings/1.jpg': bytes('abc') }, createdAt: 't', counts });
    expect(unpack(zip).files['listings/1.jpg']).toEqual(bytes('abc'));
    expect(() => pack({ dump: dump(), files: { '../tallyshop.db': bytes('x') }, createdAt: 't', counts })).toThrow();

    const evil = {
      app: 'tallyshop',
      pack: 1,
      schema: SCHEMA_VERSION,
      createdAt: 't',
      appVersion: null,
      counts: {},
      files: { 'SQLite/tallyshop.db': { size: 1, sha256: 'x' } },
    };
    const z = zipSync({ 'manifest.json': strToU8(JSON.stringify(evil)), 'data.json': strToU8(JSON.stringify(dump())) });
    expect(() => unpack(z)).toThrow(expect.objectContaining({ code: 'corrupt' }));
    expect(() => unpack(strToU8('not a zip'))).toThrow(expect.objectContaining({ code: 'corrupt' }));
  });
});

describe('labels', () => {
  it('file name', () => {
    expect(backupFileName(new Date(2027, 0, 2, 23, 59))).toBe('Tallyshop-backup-2027-01-02-2359.tallyshop');
  });
});

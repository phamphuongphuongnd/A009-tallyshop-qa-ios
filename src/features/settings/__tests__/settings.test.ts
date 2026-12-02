import { setBackupPassword } from '@/backup/service';
import { testRng } from '@/backup/testing/fakes';
import { dumpAll, TABLE_NAMES } from '@/db/repos/data';
import { createOverhead } from '@/db/repos/entries';
import { getSettings, updateSettings } from '@/db/repos/settings';
import { archiveShop, createShop, listShops, updateShop } from '@/db/repos/shops';
import { makeTestDb, makeTestFiles } from '@/db/testing/testDb';
import { currentAppGate } from '@/features/onboarding/onboarding';
import { makeFakeNotifications } from '@/notifications/adapter';
import { listSampleShops } from '@/sample';
import { DEFAULT_PERIOD } from '@/state/shopAndPeriod';
import { readDismissedCards, readPeriodChoice, readShopSelection, saveDismissedCards, savePeriodChoice } from '@/state/shopAndPeriodStore';

import { aboutLine, appVersion, legalParagraphs, versionLabel } from '../about';
import { deleteEverything, isDeleteConfirmed } from '../deleteAll';
import { APPEARANCE_OPTIONS, loadSamples, removeSamples, sampleAction, setAppearance, settingsShop, settingsSummary, shopSettingsRoute } from '../settings';

const NOV_15 = new Date(2026, 10, 15, 12, 0);

describe('S-22 Appearance', () => {
  it('System / Light / Dark is stored for 1D', () => {
    const db = makeTestDb();
    expect(getSettings(db).theme).toBe('system');
    expect(APPEARANCE_OPTIONS).toEqual(['system', 'light', 'dark']);
    setAppearance(db, 'dark');
    expect(getSettings(db).theme).toBe('dark');
    expect(() => setAppearance(db, 'blue' as never)).toThrow();
  });
});

describe('S-22 Sample data', () => {
  it("Load → Remove; the seller's own shop stays", () => {
    const db = makeTestDb();
    const mine = createShop(db, { name: 'My shop', trackFrom: '2026-11-01' });
    updateSettings(db, { currentShop: mine.id });
    expect(sampleAction(db)).toBe('load');
    const ids = loadSamples(db);
    expect(ids).toHaveLength(2);
    expect(getSettings(db).currentShop).toBe(mine.id); // the switcher stays where it was
    expect(sampleAction(db)).toBe('remove');
    expect(removeSamples(db, makeTestFiles(['listings/1.jpg']))).toBe(2);
    expect(listShops(db).map((s) => s.id)).toEqual([mine.id]);
    expect(listSampleShops(db)).toHaveLength(0);
    expect(sampleAction(db)).toBe('load');
  });

  it('Load with nothing chosen shows the first sample shop', () => {
    const db = makeTestDb();
    const ids = loadSamples(db);
    expect(getSettings(db).currentShop).toBe(ids[0]);
  });
});

describe('S-22 subtitles', () => {
  it('as the mockup: shops, fee schedule, overheads, labor, reminder, appearance, lock, backup', () => {
    const db = makeTestDb();
    const ww = createShop(db, { name: 'Willow & Wick', trackFrom: '2026-11-01' });
    const old = createShop(db, { name: 'Old shop', trackFrom: '2026-01-01' });
    createShop(db, { name: 'Second', trackFrom: '2026-11-01' });
    archiveShop(db, old.id, '2026-11-02T10:00:00Z');
    updateShop(db, ww.id, { laborOn: true, laborRateCents: 1800 });
    createOverhead(db, { shopId: ww.id, month: '2026-11', name: 'Etsy Plus', amountCents: 1000, repeats: true, chargedByEtsy: true });
    createOverhead(db, { shopId: ww.id, month: '2026-10', name: 'Packaging', amountCents: 8600, repeats: true, chargedByEtsy: false });
    updateSettings(db, { currentShop: ww.id, lastBackupAt: new Date(2026, 10, 30, 9).toISOString(), lastBackupBytes: 2_100_000 });

    expect(settingsSummary(db, NOV_15)).toEqual({
      shopId: ww.id,
      askShop: false,
      shops: '2 shops · 1 archived',
      feeSchedule: 'US standard',
      overheads: '$96.00 in Nov',
      labor: 'On · $18.00/h',
      weeklyAds: 'Sunday · 7:00 PM',
      backupReminder: true,
      appearance: 'System',
      appLock: 'Off',
      backup: 'Last backup Nov 30, 2026',
      sample: 'load',
    });
  });

  it('no shop yet', () => {
    const db = makeTestDb();
    expect(settingsSummary(db, NOV_15)).toMatchObject({ shopId: null, askShop: false, shops: '0 shops', feeSchedule: null, overheads: null, labor: null, backup: 'No backup yet' });
  });

  it('All shops: the shop rows ask "Which shop?" instead of opening the first shop (gap #9)', () => {
    const db = makeTestDb();
    const a = createShop(db, { name: 'Willow & Wick', trackFrom: '2026-11-01' });
    const b = createShop(db, { name: 'Second', trackFrom: '2026-11-01' });
    updateShop(db, a.id, { laborOn: true, laborRateCents: 1800 });
    updateSettings(db, { currentShop: 'all' });
    expect(settingsShop(db)).toBeNull();
    expect(settingsSummary(db, NOV_15)).toMatchObject({ shopId: null, askShop: true, feeSchedule: null, overheads: null, labor: null });

    // The shop on screen is the one the rows open.
    updateSettings(db, { currentShop: b.id });
    expect(settingsSummary(db, NOV_15)).toMatchObject({ shopId: b.id, askShop: false, labor: 'Off' });
  });

  it('All shops with one active shop is that shop; an archived choice falls back to the first active shop', () => {
    const db = makeTestDb();
    const a = createShop(db, { name: 'Only', trackFrom: '2026-11-01' });
    const old = createShop(db, { name: 'Old', trackFrom: '2026-01-01' });
    archiveShop(db, old.id, '2026-11-02T10:00:00Z');
    updateSettings(db, { currentShop: 'all' });
    expect(settingsSummary(db, NOV_15)).toMatchObject({ shopId: a.id, askShop: false });
    updateSettings(db, { currentShop: old.id });
    expect(settingsShop(db)?.id).toBe(a.id);
  });

  it('shop rows go to S-20 / S-19 / S-02 for the chosen shop', () => {
    expect(shopSettingsRoute('feeSchedule', 7)).toBe('/settings/fees?shopId=7');
    expect(shopSettingsRoute('overheads', 7)).toBe('/settings/overheads?shopId=7');
    expect(shopSettingsRoute('labor', 7)).toBe('/shops/7/edit');
  });
});

describe('S-22 About / S-26 Legal', () => {
  it('version line and legal text', () => {
    const v = appVersion({ nativeApplicationVersion: '1.0.0', nativeBuildVersion: '3', expoConfig: { version: '0.9' } });
    expect(versionLabel(v)).toBe('Version 1.0.0 (3)');
    expect(aboutLine(v)).toBe('Version 1.0.0 (3) · Not affiliated with Etsy, Inc.');
    expect(aboutLine(appVersion({ expoConfig: { version: '1.0.0' } }))).toBe('Version 1.0.0 · Not affiliated with Etsy, Inc.');
    expect(aboutLine(appVersion({}))).toBe('Not affiliated with Etsy, Inc.');
    expect(legalParagraphs()).toEqual([
      "Tallyshop is a calculator. It doesn't give financial, tax or advertising advice.",
      'Your data stays on this phone and in backups you create. We have no servers and collect nothing.',
      'Not affiliated with Etsy, Inc. Etsy is a trademark of Etsy, Inc.',
    ]);
  });
});

describe('S-27 Delete all data', () => {
  it('needs "DELETE" typed exactly', () => {
    expect(isDeleteConfirmed('DELETE')).toBe(true);
    expect(isDeleteConfirmed('  DELETE ')).toBe(true);
    expect(isDeleteConfirmed('delete')).toBe(false);
    expect(isDeleteConfirmed('DELET')).toBe(false);
  });

  it('removes every row, photo, setting, notification and the lock → S-01', async () => {
    const db = makeTestDb();
    loadSamples(db);
    createShop(db, { name: 'Mine', trackFrom: '2026-11-01' });
    updateSettings(db, { onboarded: true, appLock: true, theme: 'dark', lastBackupAt: '2026-11-30T09:00:00Z' });
    await setBackupPassword(db, 'backup password', testRng, 1000);
    savePeriodChoice(db, { kind: 'preset', preset: 'lastYear' });
    saveDismissedCards(db, { heldNegative: '2026-11-30' });
    const files = makeTestFiles(['listings/1.jpg', 'listings/2.jpg']);
    const n = makeFakeNotifications('granted');
    await n.adapter.schedule({ id: 'reminder-backup', title: 't', body: 'b', trigger: { kind: 'date', at: new Date() }, channel: 'reminders', url: '/' });
    const changed: string[] = [];
    let lockDisabled = false;

    await expect(deleteEverything({ db, files }, 'nope')).rejects.toThrow();
    expect(listShops(db)).toHaveLength(3);

    await deleteEverything(
      {
        db,
        files,
        notifications: n.adapter,
        tablesChanged: (t) => changed.push(...t),
        lockDisabled: () => {
          lockDisabled = true;
        },
      },
      'DELETE',
    );
    const dump = dumpAll(db);
    for (const table of TABLE_NAMES) expect(dump[table]).toEqual([]);
    expect(files.files.size).toBe(0);
    expect(n.scheduled.size).toBe(0);
    expect(lockDisabled).toBe(true);
    expect(changed).toEqual(TABLE_NAMES);
    expect(getSettings(db)).toMatchObject({ onboarded: false, appLock: false, theme: 'system', lastBackupAt: null });
    expect(currentAppGate(db)).toBe('onboarding');
    // 2C's shop + period state is in the settings table too: gone with it.
    expect(readShopSelection(db)).toBeNull();
    expect(readPeriodChoice(db)).toEqual(DEFAULT_PERIOD);
    expect(readDismissedCards(db)).toEqual({});
    // Ids restart: the next shop is 1 again.
    expect(createShop(db, { name: 'Fresh', trackFrom: '2026-12-01' }).id).toBe(1);
  });
});

import { DEVICE_KEYS, getDeviceValue } from '@/backup/deviceStore';
import { getSettings, updateSettings } from '@/db/repos/settings';
import { createShop } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import { loadSampleShops } from '@/sample';

import { makeFakeNotifications } from '../adapter';
import { answerPrePromptAllow, answerPrePromptLater, prePromptInput, shouldShowPrePrompt } from '../prePrompt';
import { REMINDER_IDS } from '../reminders';

describe('notification pre-prompt card', () => {
  it('never before a shop exists; shows once the first shop is saved or samples are chosen', () => {
    const db = makeTestDb();
    expect(shouldShowPrePrompt(prePromptInput(db, 'undetermined'))).toBe(false);
    createShop(db, { name: 'Mine', trackFrom: '2026-11-01' });
    expect(shouldShowPrePrompt(prePromptInput(db, 'undetermined'))).toBe(true);
    const db2 = makeTestDb();
    loadSampleShops(db2);
    expect(shouldShowPrePrompt(prePromptInput(db2, 'undetermined'))).toBe(true);
  });

  it('not when already allowed / refused / asked, or the weekly reminder is off', () => {
    const db = makeTestDb();
    loadSampleShops(db);
    expect(shouldShowPrePrompt(prePromptInput(db, 'granted'))).toBe(false);
    expect(shouldShowPrePrompt(prePromptInput(db, 'denied'))).toBe(false);
    updateSettings(db, { reminders: { ...getSettings(db).reminders, weeklyAds: false } });
    expect(shouldShowPrePrompt(prePromptInput(db, 'undetermined'))).toBe(false);
    updateSettings(db, { reminders: { ...getSettings(db).reminders, weeklyAds: true }, notificationsAsked: true });
    expect(shouldShowPrePrompt(prePromptInput(db, 'undetermined'))).toBe(false);
  });

  it('Allow → the system dialog once, reminders planned, card gone', async () => {
    const db = makeTestDb();
    loadSampleShops(db);
    const f = makeFakeNotifications('undetermined');
    expect(await answerPrePromptAllow(db, f.adapter)).toBe(true);
    expect(f.asked()).toBe(1);
    expect(f.scheduled.has(REMINDER_IDS.weeklyAds)).toBe(true);
    expect(shouldShowPrePrompt(prePromptInput(db, 'undetermined'))).toBe(false);
  });

  it('Not now → no system dialog, card gone, S-22 still offers "Allow notifications"', () => {
    const db = makeTestDb();
    loadSampleShops(db);
    answerPrePromptLater(db);
    expect(getDeviceValue(db, DEVICE_KEYS.notificationPromptDone)).not.toBeNull();
    expect(getSettings(db).notificationsAsked).toBe(false);
    expect(shouldShowPrePrompt(prePromptInput(db, 'undetermined'))).toBe(false);
  });
});

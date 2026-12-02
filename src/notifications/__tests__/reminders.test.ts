import { getSettings, updateSettings } from '@/db/repos/settings';
import { createShop } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import { loadSampleShops } from '@/sample';

import { makeFakeNotifications } from '../adapter';
import { rescheduleAllNotifications } from '../afterRestore';
import {
  REMINDER_IDS,
  ensureNotificationPermission,
  parseTime,
  planReminders,
  reminderStatus,
  reminderTapTarget,
  setReminders,
  syncReminders,
  type ReminderInput,
} from '../reminders';
import { formatTime12, toHhmm, weeklyAdsSubtitle } from '../text';

const day = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 20, 15, 0); // Sun Dec 20, 2026 3 PM local
const ago = (d: number) => new Date(NOW.getTime() - d * day).toISOString();
const DEFAULT = { weeklyAds: true, weeklyAdsDay: 0, weeklyAdsTime: '19:00', backup: true };
const input = (over: Partial<ReminderInput['settings']> = {}, rest: Partial<ReminderInput> = {}): ReminderInput => ({
  settings: { reminders: DEFAULT, lastBackupAt: null, ...over },
  hasShops: true,
  firstDataAt: null,
  ...rest,
});
const byId = (plan: ReturnType<typeof planReminders>, id: string) => plan.find((n) => n.id === id);

describe('weekly ad spend reminder (§7)', () => {
  it('every week, default Sunday 7:00 PM, text as §7, tap → S-16 new ad spend', () => {
    const n = byId(planReminders(input(), NOW), REMINDER_IDS.weeklyAds)!;
    expect(n.trigger).toEqual({ kind: 'weekly', weekday: 0, hour: 19, minute: 0 });
    expect(n.body).toBe("Add this week's Etsy Ads spend to keep your profit accurate.");
    expect(n.url).toBe('/ads/new');
    expect(n.channel).toBe('reminders');
  });

  it('follows the chosen day and time; off or no shop → none', () => {
    const plan = planReminders(input({ reminders: { ...DEFAULT, weeklyAdsDay: 3, weeklyAdsTime: '08:30' } }), NOW);
    expect(byId(plan, REMINDER_IDS.weeklyAds)!.trigger).toEqual({ kind: 'weekly', weekday: 3, hour: 8, minute: 30 });
    expect(byId(planReminders(input({ reminders: { ...DEFAULT, weeklyAds: false } }), NOW), REMINDER_IDS.weeklyAds)).toBeUndefined();
    expect(byId(planReminders(input({}, { hasShops: false }), NOW), REMINDER_IDS.weeklyAds)).toBeUndefined();
  });

  it('labels: "Sunday · 7:00 PM"', () => {
    expect(weeklyAdsSubtitle(DEFAULT)).toBe('Sunday · 7:00 PM');
    expect(weeklyAdsSubtitle({ ...DEFAULT, weeklyAdsDay: 6, weeklyAdsTime: '00:05' })).toBe('Saturday · 12:05 AM');
    expect(weeklyAdsSubtitle({ ...DEFAULT, weeklyAds: false })).toBe('Off');
    expect(formatTime12('12:00')).toBe('12:00 PM');
    expect(toHhmm(7, 5)).toBe('07:05');
    expect(parseTime('25:00')).toEqual({ hour: 19, minute: 0 });
  });
});

describe('backup reminder (> 30 days)', () => {
  it('31 days after the last backup at 10:00, tap → S-23', () => {
    const n = byId(planReminders(input({ lastBackupAt: ago(5) }), NOW), REMINDER_IDS.backup)!;
    if (n.trigger.kind !== 'date') throw new Error('expected a date trigger');
    expect(n.trigger.at.getHours()).toBe(10);
    expect(Math.round((n.trigger.at.getTime() - new Date(ago(5)).getTime()) / day)).toBe(31);
    expect(n.body).toBe('Time to back up — last backup 31 days ago.');
    expect(n.url).toBe('/settings/backup');
  });

  it('already overdue → the next weekly repeat, never in the past', () => {
    const n = byId(planReminders(input({ lastBackupAt: ago(40) }), NOW), REMINDER_IDS.backup)!;
    if (n.trigger.kind !== 'date') throw new Error('expected a date trigger');
    expect(n.trigger.at.getTime()).toBeGreaterThan(NOW.getTime());
    expect(n.trigger.at.getTime() - NOW.getTime()).toBeLessThanOrEqual(7 * day);
    expect(n.body).toMatch(/^Time to back up — last backup \d+ days ago\.$/);
  });

  it('never backed up: counts from the first real shop; nothing with only sample shops; off → none', () => {
    expect(byId(planReminders(input(), NOW), REMINDER_IDS.backup)).toBeUndefined();
    const n = byId(planReminders(input({}, { firstDataAt: ago(2) }), NOW), REMINDER_IDS.backup)!;
    expect(n.body).toBe("Time to back up — you haven't made a backup yet.");
    expect(byId(planReminders(input({ lastBackupAt: ago(5), reminders: { ...DEFAULT, backup: false } }), NOW), REMINDER_IDS.backup)).toBeUndefined();
  });
});

describe('sync + permission', () => {
  it('never prompts at sync; schedules only when allowed; drops a reminder that was turned off', async () => {
    const db = makeTestDb();
    loadSampleShops(db);
    const f = makeFakeNotifications('undetermined');
    await syncReminders(db, f.adapter, NOW);
    expect(f.asked()).toBe(0);
    expect(f.scheduled.size).toBe(0);

    f.setPermission('granted');
    await syncReminders(db, f.adapter, NOW);
    expect([...f.scheduled.keys()]).toEqual([REMINDER_IDS.weeklyAds]); // sample shops only → no backup reminder yet

    createShop(db, { name: 'My shop', trackFrom: '2026-12-01' });
    updateSettings(db, { lastBackupAt: ago(3) });
    await syncReminders(db, f.adapter, NOW);
    expect([...f.scheduled.keys()].sort()).toEqual([REMINDER_IDS.backup, REMINDER_IDS.weeklyAds].sort());

    updateSettings(db, { reminders: { ...DEFAULT, weeklyAds: false } });
    await syncReminders(db, f.adapter, NOW);
    expect([...f.scheduled.keys()]).toEqual([REMINDER_IDS.backup]);

    updateSettings(db, { reminders: { ...DEFAULT, weeklyAds: false, backup: false } });
    await syncReminders(db, f.adapter, NOW);
    expect(f.scheduled.size).toBe(0);
  });

  it('asks the first time a reminder is turned on, only once; a refusal is respected', async () => {
    const db = makeTestDb();
    loadSampleShops(db);
    const f = makeFakeNotifications('undetermined');
    f.denyNextRequest();
    expect(await setReminders(db, f.adapter, { ...DEFAULT, weeklyAds: false, backup: false }, NOW)).toBe(false);
    expect(f.asked()).toBe(0); // turning reminders off never asks
    expect(await setReminders(db, f.adapter, { ...DEFAULT, backup: false }, NOW)).toBe(false);
    expect(f.asked()).toBe(1);
    expect(getSettings(db).notificationsAsked).toBe(true);
    expect(await setReminders(db, f.adapter, { ...DEFAULT, backup: true }, NOW)).toBe(false);
    expect(f.asked()).toBe(1); // asked once ever
    expect(reminderStatus(getSettings(db), 'denied')).toMatchObject({ blocked: true, canAsk: false });
  });

  it('allowed → schedules right away; changing the time reschedules; bad values are refused', async () => {
    const db = makeTestDb();
    loadSampleShops(db);
    const f = makeFakeNotifications('undetermined');
    expect(await setReminders(db, f.adapter, { ...DEFAULT, weeklyAdsDay: 5, weeklyAdsTime: '18:15' }, NOW)).toBe(true);
    expect(f.scheduled.get(REMINDER_IDS.weeklyAds)!.trigger).toEqual({ kind: 'weekly', weekday: 5, hour: 18, minute: 15 });
    await expect(setReminders(db, f.adapter, { ...DEFAULT, weeklyAdsTime: '7pm' }, NOW)).rejects.toThrow();
    await expect(setReminders(db, f.adapter, { ...DEFAULT, weeklyAdsDay: 7 }, NOW)).rejects.toThrow();
    expect(await ensureNotificationPermission(db, f.adapter)).toBe(true);
    expect(reminderStatus(getSettings(db), 'granted')).toMatchObject({ blocked: false });
  });

  it('defaults on but never asked: S-22 shows "Allow notifications" (the prompt can still show)', () => {
    const db = makeTestDb();
    expect(reminderStatus(getSettings(db), 'undetermined')).toMatchObject({ blocked: true, canAsk: true });
  });

  it('after a restore: everything old is cancelled, then planned again', async () => {
    const db = makeTestDb();
    loadSampleShops(db);
    const f = makeFakeNotifications('granted');
    await f.adapter.schedule({ id: 'old-other', title: 't', body: 'b', trigger: { kind: 'date', at: NOW }, channel: 'reminders', url: '/' });
    await rescheduleAllNotifications(db, f.adapter, NOW);
    expect([...f.scheduled.keys()]).toEqual([REMINDER_IDS.weeklyAds]);
  });

  it('a tap opens only our own screens', () => {
    expect(reminderTapTarget('/ads/new')).toBe('/ads/new');
    expect(reminderTapTarget('/settings/backup')).toBe('/settings/backup');
    expect(reminderTapTarget('/settings/delete-all')).toBeNull();
    expect(reminderTapTarget(42)).toBeNull();
  });
});

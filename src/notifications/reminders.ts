/**
 * product.md §7 reminders (F-16), planned as pure data then synced to the phone:
 * - "Add this week's Etsy Ads spend to keep your profit accurate." every week (default Sunday 7:00 PM) → S-16.
 * - "Time to back up — last backup 31 days ago." once the last backup is more than 30 days old → S-23.
 * Call `syncReminders` at start, when the app comes back to the front, after a backup / restore, after the Reminders
 * settings change, after sample shops load / go, and from the background task. The permission prompt shows only when
 * the seller turns a reminder on (`setReminders`), never at app start.
 */
import { firstDataAt } from '@/backup/auto';
import { getSettings, updateSettings, type AppSettings } from '@/db/repos/settings';
import { listShops } from '@/db/repos/shops';
import type { AppDb } from '@/db/types';
import { t } from '@/i18n';
import { routes } from '@/routes';

import { CHANNELS, type LocalNotification, type NotificationAdapter } from './adapter';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Last backup more than 30 days ago → the reminder fires on day 31. */
export const BACKUP_REMIND_DAYS = 31;
/** Once due, the backup reminder is planned again a week later (each sync) until the seller backs up. */
export const REPEAT_DAYS = 7;
export const BACKUP_REMIND_HOUR = 10;
export const REMINDER_IDS = { weeklyAds: 'reminder-weekly-ads', backup: 'reminder-backup' } as const;

export type Reminders = AppSettings['reminders'];

export interface ReminderInput {
  settings: Pick<AppSettings, 'reminders' | 'lastBackupAt'>;
  /** Any shop (sample ones too): no shop → nothing to remind about. */
  hasShops: boolean;
  /** Creation time of the first real (non-sample) shop: "never backed up" counts from there. */
  firstDataAt: string | null;
}

/** 'HH:MM' (24 h) → hour + minute; anything else → the default 19:00. */
export function parseTime(hhmm: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  const hour = m ? Number(m[1]) : NaN;
  const minute = m ? Number(m[2]) : NaN;
  if (!m || hour > 23 || minute > 59) return { hour: 19, minute: 0 };
  return { hour, minute };
}

const atHour = (d: Date, hour: number) => {
  const x = new Date(d);
  x.setHours(hour, 0, 0, 0);
  return x;
};

/** Calendar days between two times in the phone's zone. */
function calendarDays(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / DAY_MS);
}

/** `due` if still ahead, else the next weekly repeat after `now`. */
function nextFire(due: Date, now: Date): Date {
  if (due.getTime() > now.getTime()) return due;
  const steps = Math.floor((now.getTime() - due.getTime()) / (REPEAT_DAYS * DAY_MS)) + 1;
  return new Date(due.getTime() + steps * REPEAT_DAYS * DAY_MS);
}

export function planReminders(input: ReminderInput, now: Date): LocalNotification[] {
  const out: LocalNotification[] = [];
  const r = input.settings.reminders;

  if (r.weeklyAds && input.hasShops) {
    const weekday = Number.isInteger(r.weeklyAdsDay) && r.weeklyAdsDay >= 0 && r.weeklyAdsDay <= 6 ? r.weeklyAdsDay : 0;
    out.push({
      id: REMINDER_IDS.weeklyAds,
      title: t('system:notifications.weeklyAdsTitle'),
      body: t('system:notifications.weeklyAdsBody'),
      trigger: { kind: 'weekly', weekday, ...parseTime(r.weeklyAdsTime) },
      channel: CHANNELS.reminders,
      url: routes.adSpendNew() as string,
    });
  }

  const last = input.settings.lastBackupAt;
  const base = last ?? input.firstDataAt;
  if (r.backup && base) {
    const at = nextFire(atHour(new Date(new Date(base).getTime() + BACKUP_REMIND_DAYS * DAY_MS), BACKUP_REMIND_HOUR), now);
    out.push({
      id: REMINDER_IDS.backup,
      title: t('system:notifications.backupTitle'),
      body: last ? t('system:notifications.backupBody', { count: calendarDays(new Date(last), at) }) : t('system:notifications.backupNeverBody'),
      trigger: { kind: 'date', at },
      channel: CHANNELS.reminders,
      url: routes.backup() as string,
    });
  }
  return out;
}

export function reminderInput(db: AppDb): ReminderInput {
  return { settings: getSettings(db), hasShops: listShops(db, { includeArchived: true }).length > 0, firstDataAt: firstDataAt(db) };
}

/** Replaces the scheduled reminders with the current plan. Never prompts for permission. */
export async function syncReminders(db: AppDb, adapter: NotificationAdapter, now: Date = new Date()): Promise<LocalNotification[]> {
  const plan = planReminders(reminderInput(db), now);
  if ((await adapter.permission()) !== 'granted') return plan;
  const planned = new Set(plan.map((n) => n.id));
  for (const id of Object.values(REMINDER_IDS)) if (!planned.has(id)) await adapter.cancel(id);
  for (const n of plan) await adapter.schedule(n);
  return plan;
}

/**
 * The permission prompt, at most once (product.md §7: the first time a reminder is turned on, never at app start).
 * Returns whether notifications may be shown.
 */
export async function ensureNotificationPermission(db: AppDb, adapter: NotificationAdapter): Promise<boolean> {
  const state = await adapter.permission();
  if (state === 'granted') return true;
  if (state === 'denied' || getSettings(db).notificationsAsked) return false;
  updateSettings(db, { notificationsAsked: true });
  return (await adapter.requestPermission()) === 'granted';
}

export function validReminders(r: Reminders): boolean {
  return Number.isInteger(r.weeklyAdsDay) && r.weeklyAdsDay >= 0 && r.weeklyAdsDay <= 6 && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.weeklyAdsTime);
}

/**
 * S-22 Reminders (switches, day, time). Turning one on — or switching "on" a reminder that was on by default while
 * notifications were never asked — shows the permission prompt once. Returns whether notifications may show
 * (false → S-22 says how to allow them in the phone's settings).
 */
export async function setReminders(db: AppDb, adapter: NotificationAdapter, reminders: Reminders, now?: Date): Promise<boolean> {
  if (!validReminders(reminders)) throw new Error('invalid reminders');
  const before = getSettings(db).reminders;
  updateSettings(db, { reminders });
  const turnedOn = (reminders.weeklyAds && !before.weeklyAds) || (reminders.backup && !before.backup);
  const anyOn = reminders.weeklyAds || reminders.backup;
  const ask = anyOn && (turnedOn || !getSettings(db).notificationsAsked);
  const allowed = ask ? await ensureNotificationPermission(db, adapter) : (await adapter.permission()) === 'granted';
  await syncReminders(db, adapter, now);
  return allowed;
}

export interface ReminderStatus {
  reminders: Reminders;
  /** A reminder is on but notifications are not allowed: S-22 shows "Notifications are off for Tallyshop" + action. */
  blocked: boolean;
  /** The system prompt can still be shown (else the action opens the phone's settings). */
  canAsk: boolean;
}

export function reminderStatus(s: Pick<AppSettings, 'reminders' | 'notificationsAsked'>, permission: 'granted' | 'denied' | 'undetermined'): ReminderStatus {
  const anyOn = s.reminders.weeklyAds || s.reminders.backup;
  return { reminders: s.reminders, blocked: anyOn && permission !== 'granted', canAsk: permission === 'undetermined' && !s.notificationsAsked };
}

/** A tapped notification's path, only when it is one of ours (S-16 new ad spend, S-23 backup); else null. */
export function reminderTapTarget(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const ours = [routes.adSpendNew() as string, routes.backup() as string];
  return ours.includes(url) ? url : null;
}

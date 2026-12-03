/**
 * Local notifications (F-16): reminders, permission, channel, tap routing. Jest imports the inner files.
 * The root layout's first-frame parts (useNotificationSetup, useNotificationPrePrompt) live in ./startup — cold start.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { db } from '@/db/client';
import { useLive } from '@/db/useLive';
import { getSettings } from '@/db/repos/settings';

import type { PermissionState } from './adapter';
import { expoNotifications, openNotificationSettings } from './native';
import { ensureNotificationPermission, reminderStatus, setReminders, type Reminders, type ReminderStatus } from './reminders';
import { refreshReminders } from './startup';

export * from './adapter';
export { planReminders, syncReminders, ensureNotificationPermission, reminderStatus, REMINDER_IDS, type Reminders, type ReminderStatus } from './reminders';
export { WEEKDAYS, formatTime12, toHhmm, weekdayName, weeklyAdsSubtitle } from './text';
export { expoNotifications, openNotificationSettings } from './native';
export { refreshReminders, useNotificationPrePrompt, useNotificationSetup } from './startup';

/** Permission prompt at most once (a reminder turned on). Never throws. */
export function askNotificationPermission(): Promise<boolean> {
  return ensureNotificationPermission(db, expoNotifications).catch(() => false);
}

/** S-22 Reminders block: settings, "notifications are off" state, and the change action. */
export function useReminderSettings(): ReminderStatus & {
  save: (r: Reminders) => Promise<boolean>;
  /** "Allow notifications": the prompt when it can still show, else the phone's settings page. */
  allow: () => Promise<void>;
} {
  'use no memo';
  const s = useLive(() => getSettings(db), [], ['settings']);
  const [permission, setPermission] = useState<PermissionState>('granted');
  useEffect(() => {
    let alive = true;
    const read = () =>
      expoNotifications.permission().then(
        (p) => alive && setPermission(p),
        () => {},
      );
    read();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') read();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  const status = reminderStatus(s, permission);
  return {
    ...status,
    async save(r) {
      const ok = await setReminders(db, expoNotifications, r).catch(() => false);
      setPermission(await expoNotifications.permission().catch(() => permission));
      return ok;
    },
    async allow() {
      if (status.canAsk) {
        await askNotificationPermission();
        await refreshReminders();
        setPermission(await expoNotifications.permission().catch(() => permission));
      } else {
        await openNotificationSettings().catch(() => {});
      }
    },
  };
}


/**
 * Local notifications (F-16): reminders, permission, channel, tap routing. Jest imports the inner files.
 * Root layout plug-in (app/_layout.tsx, coordinator — TODO(merge 2E)): call `useNotificationSetup()` once inside the
 * root layout, after the database is migrated.
 */
import type { Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { db, useLive } from '@/db';
import { getSettings } from '@/db/repos/settings';
import { t } from '@/i18n';
import { router } from '@/services/router';

import type { PermissionState } from './adapter';
import { expoNotifications, onNotificationTap, openNotificationSettings, setupNativeNotifications } from './native';
import { answerPrePromptAllow, answerPrePromptLater, prePromptInput, shouldShowPrePrompt } from './prePrompt';
import { ensureNotificationPermission, reminderStatus, reminderTapTarget, setReminders, syncReminders, type Reminders, type ReminderStatus } from './reminders';

export * from './adapter';
export { planReminders, syncReminders, ensureNotificationPermission, reminderStatus, REMINDER_IDS, type Reminders, type ReminderStatus } from './reminders';
export { WEEKDAYS, formatTime12, toHhmm, weekdayName, weeklyAdsSubtitle } from './text';
export { expoNotifications, openNotificationSettings } from './native';

/** Re-plan the reminders now (after a backup, settings change, sample load / removal). Never throws. */
export function refreshReminders(): Promise<void> {
  return syncReminders(db, expoNotifications).then(
    () => undefined,
    () => undefined,
  );
}

/** Permission prompt at most once (a reminder turned on). Never throws. */
export function askNotificationPermission(): Promise<boolean> {
  return ensureNotificationPermission(db, expoNotifications).catch(() => false);
}

/**
 * Channel + foreground display + tap → screen (weekly reminder → S-16, backup reminder → S-23); re-plans the reminders
 * at start and every time the app comes back to the front (the seller may have allowed notifications in the phone's
 * settings meanwhile — A008 B-58). Never asks for permission here.
 */
export function useNotificationSetup(): void {
  useEffect(() => {
    setupNativeNotifications(t('system:notifications.channel'))
      .then(() => refreshReminders())
      .catch(() => {});
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refreshReminders();
    });
    const unsubscribeTap = onNotificationTap((url) => {
      const target = reminderTapTarget(url);
      if (target) router.push(target as Href);
    });
    return () => {
      app.remove();
      unsubscribeTap();
    };
  }, []);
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

/**
 * The one pre-prompt card after the first shop / sample shops ("Get a weekly reminder…?" [Allow] [Not now]); the root
 * layout shows it over the app (src/features/onboarding/screens/NotificationPrePrompt). Hidden until the permission state
 * is known.
 */
export function useNotificationPrePrompt(): { visible: boolean; allow: () => Promise<void>; later: () => void } {
  'use no memo';
  const [permission, setPermission] = useState<PermissionState | null>(null);
  useEffect(() => {
    let alive = true;
    expoNotifications.permission().then(
      (p) => alive && setPermission(p),
      () => alive && setPermission('denied'),
    );
    return () => {
      alive = false;
    };
  }, []);
  const input = useLive(() => (permission ? prePromptInput(db, permission) : null), [permission], ['settings', 'shops']);
  return {
    visible: !!input && shouldShowPrePrompt(input),
    async allow() {
      await answerPrePromptAllow(db, expoNotifications).catch(() => false);
      setPermission(await expoNotifications.permission().catch(() => 'denied' as const));
    },
    later: () => answerPrePromptLater(db),
  };
}

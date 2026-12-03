/**
 * The notification parts the root layout needs on the first frame (SystemGates, the pre-prompt card), apart from
 * `@/notifications` (reminder settings, adapters, re-exports) — cold start. Native calls run in effects / handlers.
 */
import type { Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { db } from '@/db/client';
import { useLive } from '@/db/useLive';
import { t } from '@/i18n';
import { router } from '@/services/router';

import type { PermissionState } from './adapter';
import { expoNotifications, onNotificationTap, setupNativeNotifications } from './native';
import { answerPrePromptAllow, answerPrePromptLater, prePromptInput, shouldShowPrePrompt } from './prePrompt';
import { reminderTapTarget, syncReminders } from './reminders';

/** Re-plan the reminders now (after a backup, settings change, sample load / removal). Never throws. */
export function refreshReminders(): Promise<void> {
  return syncReminders(db, expoNotifications).then(
    () => undefined,
    () => undefined,
  );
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

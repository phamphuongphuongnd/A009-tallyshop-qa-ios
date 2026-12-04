/**
 * expo-notifications on the phone (Jest never loads this file). Local only: no push registration.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { AppState, Linking, Platform } from 'react-native';

import { withLockSuspended } from '@/lock/controller';
import { openOutsideApp } from '@/lock/external';

import type { NotificationAdapter, PermissionState } from './adapter';
import type { TapSource, TapResponse } from './tapRouter';

const toState = (p: Notifications.NotificationPermissionsStatus): PermissionState =>
  p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';

function trigger(n: Parameters<NotificationAdapter['schedule']>[0]): Notifications.NotificationTriggerInput {
  if (n.trigger.kind === 'weekly') {
    // expo-notifications weekdays: 1 = Sunday … 7 = Saturday.
    return {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday: n.trigger.weekday + 1,
      hour: n.trigger.hour,
      minute: n.trigger.minute,
      channelId: n.channel,
    };
  }
  return { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.trigger.at, channelId: n.channel };
}

export const expoNotifications: NotificationAdapter = {
  async permission() {
    return toState(await Notifications.getPermissionsAsync());
  },
  async requestPermission() {
    const now = await Notifications.getPermissionsAsync();
    if (now.granted || !now.canAskAgain) return toState(now);
    // The system permission dialog is another screen: App lock stays off while it is up (B-46).
    return toState(await withLockSuspended(() => Notifications.requestPermissionsAsync()));
  },
  async schedule(n) {
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      // One notification per reminder kind (same id = same Android tag, it replaces the last one) in its own group, so
      // Android does not fold them under its own header — that header only launches the app (B-34).
      content: { title: n.title, body: n.body, data: { url: n.url }, threadIdentifier: n.id, autoDismiss: true },
      trigger: trigger(n),
    });
  },
  async cancel(id) {
    await Notifications.cancelScheduledNotificationAsync(id);
  },
  async scheduledIds() {
    return (await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier);
  },
  async cancelAll() {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
  },
};

/** Foreground display + the Android channel. Call once at start (root layout). */
export async function setupNativeNotifications(channelName: string): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('reminders', { name: channelName, importance: AndroidImportance.DEFAULT });
}

const toTap = (r: Notifications.NotificationResponse): TapResponse => ({
  id: r.notification.request.identifier,
  date: r.notification.date,
  action: r.actionIdentifier,
  url: r.notification.request.content.data?.url,
});

/** Notification taps as tapRouter reads them (B-34): listener, last response, app back in front. */
export function nativeTapSource(): TapSource {
  return {
    lastResponse() {
      const r = Notifications.getLastNotificationResponse();
      return r ? toTap(r) : null;
    },
    onResponse(cb) {
      const sub = Notifications.addNotificationResponseReceivedListener((r) => cb(toTap(r)));
      return () => sub.remove();
    },
    onActive(cb) {
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') cb();
      });
      return () => sub.remove();
    },
  };
}

/** Permission was refused for good: the phone's settings page for this app. */
export function openNotificationSettings(): Promise<void> {
  return openOutsideApp(() => Linking.openSettings());
}

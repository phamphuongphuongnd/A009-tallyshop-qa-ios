/**
 * expo-notifications on the phone (Jest never loads this file). Local only: no push registration.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import type { NotificationAdapter, PermissionState } from './adapter';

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
    return toState(await Notifications.requestPermissionsAsync());
  },
  async schedule(n) {
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: { title: n.title, body: n.body, data: { url: n.url } },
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

/** Tap on a notification → its in-app path (`data.url`). Also the tap that cold-started the app. */
export function onNotificationTap(open: (url: string) => void): () => void {
  const handle = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === 'string') open(url);
  };
  handle(Notifications.getLastNotificationResponse());
  Notifications.clearLastNotificationResponse();
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}

/** Permission was refused for good: the phone's settings page for this app. */
export function openNotificationSettings(): Promise<void> {
  return Linking.openSettings();
}

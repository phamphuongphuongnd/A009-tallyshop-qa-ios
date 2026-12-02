/**
 * The notification pre-prompt (coordinator decision, PLAN.md "Quyết định khi ghép Phase 2 logic"): no permission prompt at
 * app start. Once the seller has a shop (first shop saved, or sample shops chosen), ONE card asks "Get a weekly reminder to
 * add your Etsy Ads spend?" [Allow] [Not now]. Only Allow opens the system dialog; Not now leaves S-22's "Allow
 * notifications". Answered either way → never shown again on this phone (device row, kept on restore, gone on Delete all).
 */
import { DEVICE_KEYS, getDeviceValue, setDeviceValue } from '@/backup/deviceStore';
import { getSettings } from '@/db/repos/settings';
import { listShops } from '@/db/repos/shops';
import type { AppDb } from '@/db/types';

import type { NotificationAdapter, PermissionState } from './adapter';
import { ensureNotificationPermission, syncReminders } from './reminders';

export interface PrePromptInput {
  hasShops: boolean;
  done: boolean;
  notificationsAsked: boolean;
  weeklyAds: boolean;
  permission: PermissionState;
}

/** Show the card: a shop exists, never answered, the system prompt never shown and still possible, weekly reminder on. */
export function shouldShowPrePrompt(i: PrePromptInput): boolean {
  return i.hasShops && !i.done && !i.notificationsAsked && i.permission === 'undetermined' && i.weeklyAds;
}

export function prePromptInput(db: AppDb, permission: PermissionState): PrePromptInput {
  const s = getSettings(db);
  return {
    hasShops: listShops(db, { includeArchived: true }).length > 0,
    done: getDeviceValue(db, DEVICE_KEYS.notificationPromptDone) != null,
    notificationsAsked: s.notificationsAsked,
    weeklyAds: s.reminders.weeklyAds,
    permission,
  };
}

/** [Allow]: the system dialog (once), then the reminders are planned. Returns whether notifications may show. */
export async function answerPrePromptAllow(db: AppDb, adapter: NotificationAdapter, now: Date = new Date()): Promise<boolean> {
  setDeviceValue(db, DEVICE_KEYS.notificationPromptDone, now.toISOString());
  const allowed = await ensureNotificationPermission(db, adapter);
  await syncReminders(db, adapter, now);
  return allowed;
}

/** [Not now]: no system dialog; S-22 keeps "Allow notifications". */
export function answerPrePromptLater(db: AppDb, now: Date = new Date()): void {
  setDeviceValue(db, DEVICE_KEYS.notificationPromptDone, now.toISOString());
}

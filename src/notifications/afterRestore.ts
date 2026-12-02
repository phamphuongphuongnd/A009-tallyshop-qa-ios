/**
 * After S-23 "Replace" (or anything else that swaps all data): the scheduled notifications belong to the old data.
 * Cancel them all, then plan the reminders again from the restored settings. Never throws.
 */
import type { AppDb } from '@/db/types';

import type { NotificationAdapter } from './adapter';
import { syncReminders } from './reminders';

export async function rescheduleAllNotifications(db: AppDb, adapter: NotificationAdapter, now: Date = new Date()): Promise<void> {
  try {
    await adapter.cancelAll();
  } catch {
    // Nothing scheduled.
  }
  await syncReminders(db, adapter, now).catch(() => []);
}

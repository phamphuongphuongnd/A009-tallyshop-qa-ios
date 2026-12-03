/**
 * The backup reminder card (Overview S-04, S-23) on its own: no backup actions, crypto, files or native modules.
 * Cold start (1A analysis): Overview's first frame used to load all of `@/backup` (actions + KDF + crypto + native ~45 KB).
 */
import { db } from '@/db/client';
import { getSettings } from '@/db/repos/settings';
import { useLive } from '@/db/useLive';

import { backupReminder, backupSnoozedUntil, firstDataAt, snoozeBackupReminder, type BackupReminder } from './auto';

export function useBackupReminder(now: Date = new Date()): BackupReminder & { later: () => void } {
  'use no memo';
  const r = useLive(() => backupReminder(getSettings(db), firstDataAt(db), backupSnoozedUntil(db), now), [now.toDateString()], [
    'settings',
    'shops',
  ]);
  return { ...r, later: () => snoozeBackupReminder(db) };
}

export type { BackupReminder } from './auto';

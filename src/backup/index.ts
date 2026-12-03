/**
 * Backup on the phone (S-23): the actions bound to expo modules, plus hooks for S-23 and the S-22 "Backup & restore" row.
 * Jest imports the inner files (format, pack, service, auto, actions) directly.
 */
import Constants from 'expo-constants';

import { db, markTablesChanged, useLive } from '@/db';
import { getSettings } from '@/db/repos/settings';
import { excludeAppFilesFromIcloud } from '@/files/icloud';
import { t } from '@/i18n';
import { expoNotifications, refreshReminders } from '@/notifications';
import { rescheduleAllNotifications } from '@/notifications/afterRestore';
import { setThemePreference } from '@/theme/preference';

import { TallyshopCrypto } from '../../modules/tallyshop-crypto';
import { makeBackupActions } from './actions';
import { autoBackupFailedAt, backupReminder, backupSnoozedUntil, firstDataAt, snoozeBackupReminder, type BackupReminder } from './auto';
import { installBulkCrypto, makeBulkCrypto } from './bulkCrypto';
import { installPbkdf2, makePbkdf2 } from './kdf';
import {
  clearBackupCache,
  expoAppFileIO,
  folderPort,
  nativeRng,
  openRestoreConnection,
  pickBackupFile,
  pickBackupFolder,
  shareBackupFile,
  writeCacheFile,
} from './native';
import { hasBackupPassword, lastBackupInfo } from './service';

// A008 B-101: PBKDF2 in native code when the module is in this build and passes its self-check, else JS.
installPbkdf2(makePbkdf2(TallyshopCrypto));
// B-17: AES-GCM + inflate for opening a backup in native code once it passes its self-check, else JS.
installBulkCrypto(
  makeBulkCrypto(
    TallyshopCrypto?.aesGcmDecrypt && TallyshopCrypto.inflateRaw
      ? { aesGcmDecrypt: TallyshopCrypto.aesGcmDecrypt.bind(TallyshopCrypto), inflateRaw: TallyshopCrypto.inflateRaw.bind(TallyshopCrypto) }
      : null,
  ),
);

export const backupActions = makeBackupActions({
  db,
  io: expoAppFileIO,
  rng: nativeRng,
  appVersion: Constants.expoConfig?.version ?? null,
  folder: folderPort,
  pickFolder: pickBackupFolder,
  pickFile: pickBackupFile,
  writeCache: (name, bytes) => {
    clearBackupCache();
    return writeCacheFile(name, bytes);
  },
  share: (uri) => shareBackupFile(uri, t('system:s23.backUpNow')),
  refreshReminders,
  tablesChanged: markTablesChanged,
  openRestoreDb: openRestoreConnection,
  // The scheduled notifications belong to the old data: cancel them all, plan again from the restored settings.
  afterRestore: () => {
    // The restored Appearance (settings row) becomes 1D's theme preference; iOS: the new listings/ folder leaves iCloud backup.
    setThemePreference(getSettings(db).theme);
    excludeAppFilesFromIcloud();
    return rescheduleAllNotifications(db, expoNotifications);
  },
});

export { backupErrorText, autoBackupDue, AUTO_KEEP, REMIND_AFTER_DAYS } from './auto';
export { BackupError, validateBackupPassword, MIN_PASSWORD_LENGTH, BACKUP_KDF, type PasswordError } from './format';
export { type MadeBackup, type OpenedBackup, type BackupStep } from './service';
export { backupReminderText, backupRowSubtitle, backupStepText, formatBytes, formatDay, lastBackupLine, passwordErrorText, restoreConfirmText } from './text';

export interface BackupStatus {
  hasPassword: boolean;
  last: { at: string; bytes: number | null } | null;
  autoBackup: 'off' | 'weekly';
  folderLabel: string | null;
  /** Last automatic backup failed (show "choose the folder again"). */
  autoFailedAt: string | null;
}

/** S-23 state (and the S-22 row subtitle "Last backup Nov 30, 2026"). */
export function useBackupStatus(): BackupStatus {
  'use no memo';
  return useLive(
    () => {
      const s = getSettings(db);
      return {
        hasPassword: hasBackupPassword(db),
        last: lastBackupInfo(db),
        autoBackup: s.autoBackup,
        folderLabel: s.backupFolderUri ? backupActions.folderLabel() : null,
        autoFailedAt: autoBackupFailedAt(db),
      };
    },
    [],
    ['settings'],
  );
}

/** "Time to back up — last backup 34 days ago." [Back up now] [Later] (S-23 card; a screen may show it elsewhere). */
export function useBackupReminder(now: Date = new Date()): BackupReminder & { later: () => void } {
  'use no memo';
  const r = useLive(() => backupReminder(getSettings(db), firstDataAt(db), backupSnoozedUntil(db), now), [now.toDateString()], [
    'settings',
    'shops',
  ]);
  return { ...r, later: () => snoozeBackupReminder(db) };
}

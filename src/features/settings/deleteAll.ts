/**
 * S-27 Delete all data: type "DELETE" → every row (settings too), every listing photo, every scheduled notification,
 * the lock and the backup key on this phone → S-01 (the root gate sees `onboarded` cleared). Backup files the seller
 * made elsewhere are not touched.
 */
import { deleteAllData, TABLE_NAMES } from '@/db/repos/data';
import type { FileStore } from '@/db/files';
import type { AppDb } from '@/db/types';
import type { NotificationAdapter } from '@/notifications/adapter';

export const DELETE_WORD = 'DELETE';

/** The "Delete all data" button is enabled only once "DELETE" is typed (spaces around ignored, capitals required). */
export const isDeleteConfirmed = (typed: string) => typed.trim() === DELETE_WORD;

export interface DeleteAllDeps {
  db: AppDb;
  files: FileStore;
  notifications?: NotificationAdapter;
  /**
   * Open screens re-read every table (@/db `markTablesChanged`). A008 B-120: `DELETE FROM t` without WHERE is SQLite's
   * truncate shortcut — no change event, so the app sat on empty screens instead of going to S-01.
   */
  tablesChanged?: (tables: readonly string[]) => void;
  /** The lock store forgets its state (@/lock lockStore 'disabled'). */
  lockDisabled?: () => void;
}

export async function deleteEverything(deps: DeleteAllDeps, typed: string): Promise<void> {
  if (!isDeleteConfirmed(typed)) throw new Error('not confirmed');
  if (deps.notifications) {
    try {
      await deps.notifications.cancelAll();
    } catch {
      // Nothing scheduled.
    }
  }
  deleteAllData(deps.db, deps.files);
  deps.lockDisabled?.();
  deps.tablesChanged?.(TABLE_NAMES);
}

/**
 * S-23 lines as plain functions (no Expo import, unit-tested): "Last backup: Nov 30, 2026 · 2.1 MB", the restore
 * confirmation, progress steps. Dates in the phone's local time, US style (the app is English / USD only).
 */
import { t } from '@/i18n';

import type { BackupStep } from './service';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "Nov 30, 2026" for an ISO time (local day). */
export function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** "12.4 MB" · "850 KB" (decimal units, like the phone's Files app). */
export function formatBytes(n: number): string {
  if (n < 1000) return `${n} B`;
  if (n < 1_000_000) return `${Math.round(n / 1000)} KB`;
  if (n < 1_000_000_000) return `${(n / 1_000_000).toFixed(1)} MB`;
  return `${(n / 1_000_000_000).toFixed(1)} GB`;
}

/** S-23 "Last backup: Nov 30, 2026 · 2.1 MB" · "No backup yet". */
export function lastBackupLine(last: { at: string; bytes: number | null } | null): string {
  if (!last) return t('system:s23.noBackup');
  const day = formatDay(last.at);
  return last.bytes != null
    ? t('system:s23.lastBackupSize', { date: day, size: formatBytes(last.bytes) })
    : t('system:s23.lastBackup', { date: day });
}

/** S-22 row subtitle "Last backup Nov 30, 2026" · "No backup yet". */
export function backupRowSubtitle(last: { at: string } | null): string {
  return last ? t('system:s22.rows.backupLast', { date: formatDay(last.at) }) : t('system:s23.noBackup');
}

/** Restore confirm: "Backup from Nov 30, 2026 · 2 shops · 214 orders" (over "This replaces all data on this phone."). */
export function restoreConfirmText(opened: { createdAt: string; counts: { shops: number; orders: number } }): string {
  return t('system:s23.restore.from', {
    date: formatDay(opened.createdAt),
    shops: t('system:s23.restore.shops', { count: opened.counts.shops }),
    orders: t('system:s23.restore.orders', { count: opened.counts.orders }),
  });
}

/** Progress text while a backup / restore runs. */
export function backupStepText(step: BackupStep): string {
  return t(`system:s23.steps.${step}`);
}

/** "Time to back up — last backup 34 days ago." (null days = never backed up). */
export function backupReminderText(days: number | null): string {
  return days == null ? t('system:s23.reminderNever') : t('system:s23.reminder', { count: days });
}

/** First-backup password errors under the field. */
export function passwordErrorText(e: 'short' | 'mismatch'): string {
  return e === 'short' ? t('system:s23.errors.passwordShort', { min: 8 }) : t('system:s23.errors.passwordMismatch');
}

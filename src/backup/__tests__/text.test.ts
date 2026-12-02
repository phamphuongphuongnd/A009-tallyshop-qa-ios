import { backupErrorText } from '../auto';
import { BackupError, validateBackupPassword } from '../format';
import { backupReminderText, backupRowSubtitle, formatBytes, formatDay, lastBackupLine, passwordErrorText, restoreConfirmText } from '../text';

describe('S-23 wording', () => {
  it('"Last backup: Nov 30, 2026 · 2.1 MB"', () => {
    const at = new Date(2026, 10, 30, 21, 15).toISOString();
    expect(formatDay(at)).toBe('Nov 30, 2026');
    expect(lastBackupLine({ at, bytes: 2_100_000 })).toBe('Last backup: Nov 30, 2026 · 2.1 MB');
    expect(lastBackupLine({ at, bytes: null })).toBe('Last backup: Nov 30, 2026');
    expect(lastBackupLine(null)).toBe('No backup yet');
    expect(backupRowSubtitle({ at })).toBe('Last backup Nov 30, 2026');
    expect(formatBytes(12_400_000)).toBe('12.4 MB');
    expect(formatBytes(850_000)).toBe('850 KB');
    expect(formatBytes(12)).toBe('12 B');
  });

  it('restore confirm, reminder, password rules (≥ 8 characters, typed twice)', () => {
    expect(restoreConfirmText({ createdAt: new Date(2026, 10, 30).toISOString(), counts: { shops: 2, orders: 1 } })).toBe(
      'Backup from Nov 30, 2026 · 2 shops · 1 order',
    );
    expect(backupReminderText(31)).toBe('Time to back up — last backup 31 days ago.');
    expect(backupReminderText(null)).toBe("Time to back up — you haven't made a backup yet.");
    expect(validateBackupPassword('1234567', '1234567')).toBe('short');
    expect(validateBackupPassword('12345678', '12345679')).toBe('mismatch');
    expect(validateBackupPassword('12345678', '12345678')).toBeNull();
    expect(passwordErrorText('short')).toBe('Use at least 8 characters.');
    expect(backupErrorText(new BackupError('corrupt'))).toBe("This backup file is damaged and can't be restored.");
  });
});

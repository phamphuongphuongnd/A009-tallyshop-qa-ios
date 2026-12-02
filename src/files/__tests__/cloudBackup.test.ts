import { BACKUP_EXCLUDED_ROOTS, excludeAppDataFromBackup, excludeRootOf, rootOf, type CloudBackupPort } from '../cloudBackup';

const port = (fail: string[] = []) => {
  const flagged: string[] = [];
  const p: CloudBackupPort = {
    excludeDir(path) {
      if (fail.includes(path)) throw new Error('x');
      flagged.push(path);
    },
  };
  return { p, flagged };
};

describe('iCloud backup exclusion (iOS)', () => {
  it('flags listings/ and the database folder; never throws', () => {
    expect(BACKUP_EXCLUDED_ROOTS).toEqual(['listings', 'SQLite']);
    const a = port();
    expect(excludeAppDataFromBackup(a.p)).toEqual([]);
    expect(a.flagged).toEqual(['listings', 'SQLite']);
    expect(excludeAppDataFromBackup(port(['SQLite']).p)).toEqual(['SQLite']);
    expect(excludeAppDataFromBackup(null)).toEqual([]);
  });

  it('a file write flags its root folder only when it is one of ours', () => {
    const a = port();
    excludeRootOf(a.p, 'listings/4.jpg');
    excludeRootOf(a.p, 'restore-staging/listings/4.jpg');
    expect(a.flagged).toEqual(['listings']);
    expect(rootOf('listings/3.jpg')).toBe('listings');
  });
});

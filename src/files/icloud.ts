/**
 * The phone's CloudBackupPort (A008 G-05): iOS with modules/ios-files; null on Android (Auto Backup is off in app.json),
 * Jest and old builds. `excludeAppFilesFromIcloud()` runs at app start (root layout) and after a restore.
 */
import { Directory, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { IosFiles, type IosFilesNative } from '../../modules/ios-files';
import { excludeAppDataFromBackup, excludeRootOf, type CloudBackupPort } from './cloudBackup';

function makePort(native: IosFilesNative): CloudBackupPort {
  return {
    excludeDir(path) {
      const d = new Directory(Paths.document, path);
      d.create({ idempotent: true, intermediates: true });
      native.excludeFromBackup(d.uri);
    },
  };
}

export const cloudBackupPort: CloudBackupPort | null = Platform.OS === 'ios' && IosFiles ? makePort(IosFiles) : null;

/** listings/ + SQLite/ flagged "excluded from backup" (iOS). Never throws. */
export function excludeAppFilesFromIcloud(): void {
  excludeAppDataFromBackup(cloudBackupPort);
}

/** Before writing a file under `path` (a restored or re-created folder is backed up by default). */
export function excludeFolderOf(path: string): void {
  excludeRootOf(cloudBackupPort, path);
}

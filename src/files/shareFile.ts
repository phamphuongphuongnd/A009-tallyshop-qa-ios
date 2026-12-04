/**
 * Share one local file through the system share sheet, the same way everywhere (S-23 backup, S-21 report export).
 * iOS (B-111): the app's own share sheet (TallyshopIosFiles.shareFile) whose promise ALSO settles when an iPad popover is
 * tapped away — expo-sharing's never does, so the app waited forever (no "Did you save…?", App lock left suspended).
 * After it closes, a beat before anything else is presented (iOS can't present over a view controller still leaving).
 * Pure: the phone's parts come in as ports (./sharePorts.ts), so Jest runs it.
 */
import { settleModals } from '@/lock/settle';

export interface ShareOptions {
  mimeType: string;
  /** Apple uniform type identifier (expo-sharing only). */
  uti?: string;
  dialogTitle: string;
}

export interface SharePorts {
  isIos: boolean;
  /** Our iOS share sheet; undefined on Android, in Jest and in an iOS build made before it existed. */
  iosShare?: (uri: string, title: string) => Promise<void>;
  available: () => Promise<boolean>;
  expoShare: (uri: string, options: ShareOptions) => Promise<void>;
  settle?: (isIos: boolean) => Promise<void>;
}

/** true = the sheet was shown and closed (NOT that the file was saved); false = this device has no share sheet. */
export async function shareLocalFile(ports: SharePorts, uri: string, options: ShareOptions): Promise<boolean> {
  const settle = ports.settle ?? settleModals;
  if (ports.isIos && ports.iosShare) {
    try {
      await ports.iosShare(uri, options.dialogTitle);
      await settle(true);
      return true;
    } catch {
      // B-112: our sheet could not be shown (iPhone) — expo-sharing's one is the proven way; fall through to it.
    }
  }
  if (!(await ports.available())) return false;
  await ports.expoShare(uri, options);
  await settle(ports.isIos);
  return true;
}

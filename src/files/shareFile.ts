/**
 * Share one local file through the system share sheet, the same way everywhere (S-23 backup, S-21 report export).
 * iOS (B-111): the app's own share sheet (TallyshopIosFiles.shareFile) whose promise ALSO settles when an iPad popover is
 * tapped away — expo-sharing's never does, so the app waited forever (no "Did you save…?", App lock left suspended).
 * After it closes, a beat before anything else is presented (iOS can't present over a view controller still leaving).
 * Pure: the phone's parts come in as ports (./sharePorts.ts), so Jest runs it.
 */
import { withLockSuspended } from '@/lock/controller';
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
  /** Pause between two tries of our sheet (ms). Jest passes a no-op. */
  pause?: (ms: number) => Promise<void>;
}

/** B-116: our iOS sheet is tried this many times, with these pauses before tries 2 and 3, before expo-sharing's is used. */
export const IOS_SHARE_RETRY_MS = [1200, 2500];

/**
 * true = the sheet was shown and closed (NOT that the file was saved); false = this device has no share sheet.
 * The share sheet never counts as leaving the app for App lock (B-41: Reports → Export → BACK locked at "Immediately"),
 * whoever calls this (S-23 backup, S-21 reports).
 */
export function shareLocalFile(ports: SharePorts, uri: string, options: ShareOptions): Promise<boolean> {
  return withLockSuspended(() => shareUnsuspended(ports, uri, options));
}

async function shareUnsuspended(ports: SharePorts, uri: string, options: ShareOptions): Promise<boolean> {
  const settle = ports.settle ?? settleModals;
  const pause = ports.pause ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  if (ports.isIos && ports.iosShare) {
    // B-116: right after expo-print's WebView (iPhone SE, PDF) the first present is dropped while the web view is still
    // leaving; our sheet then reports "not shown". Try it again after a pause — expo-sharing's sheet, used as the
    // fallback, was seen opening but never settling on iPhone (the Export button stayed on "Creating…" for ever).
    for (let attempt = 0; attempt <= IOS_SHARE_RETRY_MS.length; attempt++) {
      try {
        await ports.iosShare(uri, options.dialogTitle);
        await settle(true);
        return true;
      } catch {
        // B-112: our sheet could not be shown (iPhone SE).
        if (attempt < IOS_SHARE_RETRY_MS.length) await pause(IOS_SHARE_RETRY_MS[attempt]);
      }
    }
    // Last resort: expo-sharing's sheet (shown, but its promise may never settle).
  }
  if (!(await ports.available())) return false;
  await ports.expoShare(uri, options);
  await settle(ports.isIos);
  return true;
}

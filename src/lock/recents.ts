/**
 * B-03 / S-24 "App content is hidden in the app switcher while lock is on". The AppState cover (usePrivacyCover) comes
 * too late on Android: the Recents thumbnail is taken before React re-renders. `modules/system-bars` (in every build
 * since 1A) does it natively: Android 13+ `setRecentsScreenshotEnabled(false)` (screenshots still work), older
 * versions FLAG_SECURE on the activity and every <Modal> window. iOS: the cover on `inactive` is enough (the snapshot is
 * taken after the app has gone inactive).
 */
export interface RecentsPort {
  setHideInRecents(hide: boolean): Promise<void>;
}

/**
 * Applies the App lock setting to the Recents thumbnail. No port (iOS, or a build without the module) → nothing.
 * Never throws: a failure only means the AppState cover is the fallback.
 */
export async function applyRecentsHiding(port: RecentsPort | null | undefined, appLock: boolean): Promise<boolean> {
  if (!port) return false;
  try {
    await port.setHideInRecents(appLock);
    return true;
  } catch {
    return false;
  }
}

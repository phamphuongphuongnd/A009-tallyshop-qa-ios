/**
 * Step 5 (B-42 / B-43): a few `[lock]` lines in logcat (`adb logcat -s ReactNativeJS`) so a device run shows which lifecycle
 * events the lock really saw (background / foreground / locked / lock screen shown). No data, only event names and
 * timings. TODO(final polish): remove once TC-077 / TC-078 pass on the A13.
 */
export function lockTrace(what: string, data?: Record<string, unknown>): void {
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) return;
  console.log(`[lock] ${what}${data ? ` ${JSON.stringify(data)}` : ''}`);
}

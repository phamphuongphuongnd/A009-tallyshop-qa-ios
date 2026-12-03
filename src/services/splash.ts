import * as SplashScreen from 'expo-splash-screen';

/**
 * Splash stays up until the first real frame (the root stack laid out: Overview header + skeleton, onboarding or the
 * lock screen), not just until the root layout renders — otherwise the seller sees an empty background while the
 * database migrates. A fallback timer hides it anyway (migration error card, anything unexpected).
 */
export const SPLASH_FALLBACK_MS = 3000;

let hidden = false;

/** Idempotent: the first call hides the splash, later calls do nothing. */
export function hideSplash(): void {
  if (hidden) return;
  hidden = true;
  SplashScreen.hideAsync().catch(() => {
    // Already hidden (fast refresh) or no splash on this platform.
  });
}

/** Test helper. */
export function resetSplashForTests(): void {
  hidden = false;
}

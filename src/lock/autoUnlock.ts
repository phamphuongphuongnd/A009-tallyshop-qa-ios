/**
 * B-44: the lock screen opens the system biometric prompt by itself when it comes up (and each time the app comes back
 * to the front while still locked); the Unlock button is only for trying again after a cancel / wrong scan. Pure part.
 */
import { unlockMethod, type AuthCapability, type UnlockMethod } from './lock';
import type { AppSettings } from '@/db/repos/settings';

/** Pause before the prompt so the lock screen is on the screen first (Android needs a resumed activity, iOS a settled modal). */
export const AUTO_UNLOCK_DELAY_MS = 350;

/**
 * Only a phone that unlocks through the system prompt gets it by itself. A phone that uses the app PIN waits for
 * the button (the PIN pad is a second modal; opening it unasked on iOS was B-110's trouble). `needs_pin` with a phone
 * passcode = biometrics were removed after the lock was turned on: the prompt then asks for the passcode.
 */
export function autoUnlockWanted(cap: AuthCapability | null, settings: Pick<AppSettings, 'appPinHash'>): boolean {
  if (!cap) return false;
  const method: UnlockMethod = unlockMethod(cap, settings);
  return method === 'system' || (method === 'needs_pin' && cap.deviceSecure);
}

export interface AutoUnlockContext {
  /** The lock screen is up. */
  locked: boolean;
  /** AppState is 'active' (a prompt over a background app is dropped by the system). */
  appActive: boolean;
  /** The PIN pad is open. */
  pinOpen: boolean;
}

/** Whether the prompt should be started now. */
export function autoUnlockDue(cap: AuthCapability | null, settings: Pick<AppSettings, 'appPinHash'>, ctx: AutoUnlockContext): boolean {
  return ctx.locked && ctx.appActive && !ctx.pinOpen && autoUnlockWanted(cap, settings);
}
